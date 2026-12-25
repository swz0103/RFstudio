"""Independent mTRL holdout: NIST TN 2255 §6 and data DOI 10.18434/mds2-2970.

    pip install scikit-rf==2.0.0 numpy==2.3.5 scipy==1.17.0
    python tests/reference/reference_nist_2970_mtrl.py <fixture-cache> <report-dir> --download

NIST data v1.0.0 accessed 2026-12-13; see the pinned publisher README
for source and use terms. No raw measurements are redistributed here.
The check attenuator is never used to solve or tune the calibration.
This is a scikit-rf reference baseline, not a product test or MUF recreation.
Published systematic bounds are descriptive, not a product acceptance threshold.
Use the CSVs to inspect every residual, including failures; never select switch
ordering by minimizing DUT residual. The swapped run is sensitivity only.
Observed baseline: 520/520 within the published bounds, maximum residual
0.007506783 dB and median absolute residual 0.000056131 dB. Swapped order:
277/520 within bounds. This does not establish product calibration accuracy.
"""
import argparse
import csv
import hashlib
import json
import subprocess
import tempfile
import sys
from pathlib import Path
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen

import numpy as np
from scipy.constants import epsilon_0
import skrf as rf
from skrf.calibration import NISTMultilineTRL

BASE = "https://data.nist.gov/od/ds/mds2-2970/"
LINES = {"A003_c1.s2p": 25.00619, "A005_c1.s2p": 28.99361,
         "A007_c1.s2p": 30.97264, "A008_c1.s2p": 32.99411,
         "A684_c1.s2p": 74.98632}
PINS = {
    '2970_README.txt': 'fb1466249a608b0b5834da697cd6dc8d784bbc7dbc7692cf5fc493988e754d22',
    'A003_c1.s2p': '04f5a3f055b8d62b2e2c7cf547a5f82224f63fa9a83818ba103bed99e65916cb',
    'A005_c1.s2p': '0893728e630c9dda5c4f983ccde3634280aa41e045e3edb712edf732c54c5b60',
    'A007_c1.s2p': 'b73008c89afd8970dda737cedadac317d3eff74fbbf98a8926c911a7374c585e',
    'A008_c1.s2p': '4e3fcb50aa48cf865b21e48ae71075b6181c51f0c5772aa053ff3c0614fa31aa',
    'A684_c1.s2p': '8491309be4a2548daeceb6eb3d13c25b8d4cfc937359ad800ce4cf6f0b342945',
    'C24201_rev_c1.s2p': '8c26a443164c220443a1eb15e5df861621cd78f85162c88ca50d6fe8cebe2d54',
    'CalibrationStandardDefinitions.txt': 'b09d42ca61cd980f377ef8af1f45dc74aa5c01fd29600be17c4fea5a323a0fb4',
    'Fig_15_S21_20dBAttenuator_Current.txt': 'e879381435383a625177fbb34cf4bd7251b664cf8af3bed411414a5245f7898b',
    'FlushShort_M_95472_c1.s2p': '7f222261e706dd2b1d7bd8a599dfafc649382d922b91542d2ee934c573e321fc',
    'SwitchTerms_c1.s2p': 'ce4cc4d53089de27e9386af13799943e0bce96979d9fd5d0296292967bb5cf45',
}
REFLECT = "FlushShort_M_95472_c1.s2p"
DUT = "C24201_rev_c1.s2p"
SWITCH = "SwitchTerms_c1.s2p"
FIG = "Fig_15_S21_20dBAttenuator_Current.txt"


def grid(values):
    """Normalize decimal serialization noise to integer Hz; no interpolation."""
    hz = values * 1e9
    key = np.rint(hz).astype(np.int64)
    if not np.all(np.abs(hz - key) < 1e-4) or not np.all(np.diff(key) > 0):
        raise ValueError("Invalid or nonmonotonic frequency grid")
    return key


def table(root, name):
    x = np.loadtxt(root / name, skiprows=0 if name == DUT else 1)
    if x.shape[1] != 9 or not np.all(np.isfinite(x)):
        raise ValueError(f"Invalid raw file: {name}")
    return grid(x[:, 0]), x[:, 1::2] + 1j * x[:, 2::2]


def network(f, data):
    s = data[:, [0, 2, 1, 3]].reshape(-1, 2, 2)
    return rf.Network(frequency=f, s=s, z0=50)


def stats(rows):
    finite = [r for r in rows if np.isfinite(r[2])]
    delta = np.abs([r[6] for r in finite])
    return dict(points=len(rows), finite=len(finite),
                within_published_systematic_interval=sum(r[4] <= r[2] <= r[5] for r in finite),
                max_abs_db=float(np.max(delta)) if len(delta) else None,
                median_abs_db=float(np.median(delta)) if len(delta) else None)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("input", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--download", action="store_true")
    a = p.parse_args()
    if rf.__version__ != "2.0.0":
        raise SystemExit("Use scikit-rf 2.0.0")
    if a.download:
        a.input.mkdir(parents=True, exist_ok=True)
    for name, digest in PINS.items():
        path = a.input / name
        if a.download and not path.exists():
            with urlopen(BASE + name, timeout=30) as response:
                payload = response.read(1_000_001)
            if hashlib.sha256(payload).hexdigest() != digest:
                raise ValueError(f"Downloaded SHA-256 mismatch: {name}")
            path.write_bytes(payload)
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"SHA-256 mismatch: {name}")

    raw = {name: table(a.input, name) for name in (*LINES, REFLECT, SWITCH, DUT)}
    fig = np.loadtxt(a.input / FIG, delimiter=",", skiprows=1)
    if not np.all(np.isfinite(fig)) or fig.shape[1] != 4 or not np.all(
            (fig[:, 2] <= fig[:, 1]) & (fig[:, 1] <= fig[:, 3])):
        raise ValueError("Invalid Figure 15 reference")
    figf = grid(fig[:, 0])
    common = figf
    for f, _ in raw.values():
        common = np.intersect1d(common, f, assume_unique=True)
    if not len(common):
        raise ValueError("No common frequencies")
    data = {name: x[np.searchsorted(f, common)] for name, (f, x) in raw.items()}
    f = rf.Frequency.from_f(common, unit="hz")
    fit_names = [next(iter(LINES)), REFLECT, *list(LINES)[1:]]
    assert DUT not in fit_names
    # Lossless coaxial capacitance per length from TN 2255 nominal geometry.
    c0 = 2 * np.pi * epsilon_0 / np.log(2.4000 / 1.0423)
    reference = fig[np.searchsorted(figf, common)]
    report = dict(dataset=BASE, scikit_rf=rf.__version__,
                  numpy=np.__version__, fit_names=fit_names, held_out=DUT,
                  raw_grid_counts={n: len(f) for n, (f, _) in raw.items()},
                  reference_points=len(fig), common_points=len(common),
                  unmatched_reference_hz=np.setdiff1d(figf, common).tolist(),
                  first_hz=int(common[0]), last_hz=int(common[-1]),
                  c0_F_per_m=c0, target_z0_ohm=50,
                  switch_convention="Gamma indices interpreted by inactive port; Gamma2 forward, Gamma1 reverse; swapped sensitivity separately",
                  reference_plane_mm_per_port=-LINES[fit_names[0]] / 2,
                  scope="Independent scikit-rf diagnostic; simplified TEM coax, not MUF reproduction or RF Studio acceptance",
                  cases={})
    a.output.mkdir(parents=True, exist_ok=True)
    for label, indices in (("inactive_port", (1, 0)), ("swapped_sensitivity", (0, 1))):
        switches = tuple(rf.Network(frequency=f, s=data[SWITCH][:, i, None, None], z0=50)
                         for i in indices)
        # scikit-rf automatically subtracts half the absolute Thru length;
        # ref_plane=0 here avoids double application of NIST's translation.
        cal = NISTMultilineTRL([network(f, data[n]) for n in fit_names],
                               Grefls=-1, l=[mm * 1e-3 for mm in LINES.values()],
                               er_est=1, ref_plane=0, c0=c0, z0_ref=50,
                               switch_terms=switches)
        corrected = cal.apply_cal(network(f, data[DUT]))
        with np.errstate(divide="ignore", invalid="ignore"):
            db = 20 * np.log10(abs(corrected.s[:, 1, 0]))
            raw_db = 20 * np.log10(abs(data[DUT][:, 1]))
        rows = [(int(hz), float(raw), float(out), float(mid), float(lo),
                 float(hi), float(out - mid))
                for hz, raw, out, (_, mid, lo, hi) in zip(common, raw_db, db, reference)]
        with (a.output / f"{label}.csv").open("w", newline="") as dest:
            writer = csv.writer(dest)
            writer.writerow(("frequency_hz", "raw_s21_db", "corrected_s21_db", "nist_s21_db",
                             "nist_systematic_lower_db", "nist_systematic_upper_db", "residual_db"))
            writer.writerows(rows)
        report["cases"][label] = dict(all=stats(rows),
                                      below_2GHz=stats([r for r in rows if r[0] < 2e9]),
                                      at_or_above_2GHz=stats([r for r in rows if r[0] >= 2e9]))
    # Actual mature product engine, independently documented NIST TEM C0.
    # Publisher tables are not all valid Touchstone as-is. Encode exact
    # original common measured complex samples in Hz/RI; preserve input pins.
    root=Path(__file__).resolve().parents[2]
    sys.path.insert(0,str(root/"tests/reference/engine"))
    from calibration_engine import solve,write_verified_touchstone
    with tempfile.TemporaryDirectory() as td:
        folder=Path(td)
        descriptors={}
        def source(role,n):
            path=write_verified_touchstone(n,folder,role)
            descriptors[role]=dict(path=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
            return descriptors[role]
        line_sources=[source("line-"+str(i),network(f,data[name])) for i,name in enumerate(LINES)]
        reflection=source("reflect",network(f,data[REFLECT]))
        measured_dut=source("dut",network(f,data[DUT]))
        sw_sources=[source(role,rf.Network(frequency=f,s=data[SWITCH][:,i,None,None],z0=50)) for role,i in (("forward",1),("reverse",0))]
        config=dict(method="nist-mtrl",lines=line_sources,lengths_m=[mm*1e-3 for mm in LINES.values()],
                    reflect_input="paired-s2p",reflect=reflection,reflect_sign=-1,reflect_offset_m=0.,er_est=1.,dut=measured_dut,
                    isolation={"state":"explicit-zero"},
                    switch_terms={"state":"measured","forward":sw_sources[0],"reverse":sw_sources[1]},
                    natural_reference={"kind":"tem-capacitance-per-length","capacitance_F_per_m":float(c0),"assumption":"TEM-G-per-length-zero","target_ohms":50,"evidence":"NIST TN 2255 nominal coax geometry and TEM capacitance model"},
                    reference_plane_evidence="NIST TN 2255 line ends; no additional ref_plane shift")
        native,native_report=solve(config,folder)
        independent=NISTMultilineTRL([network(f,data[n]) for n in fit_names],Grefls=-1,
                    l=[mm*1e-3 for mm in LINES.values()],er_est=1,ref_plane=0,c0=c0,z0_ref=50,
                    switch_terms=tuple(rf.Network(frequency=f,s=data[SWITCH][:,i,None,None],z0=50) for i in (1,0)))
        independent.run();expected_native=independent.apply_cal(network(f,data[DUT]))
        assert all(native_report["valid"])
        np.testing.assert_array_equal(native.f,common)
        np.testing.assert_allclose(native.s,expected_native.s,rtol=1e-8,atol=1e-10)
        # NIST published shortest-line half-length translation, fixed before
        # examining DUT residuals. Compare wrapper with direct library call.
        shift=[-float(next(iter(LINES.values())))*0.5e-3]*2
        original_shift=tuple(shift)
        shifted,shift_report=solve(dict(config,reference_plane_shift_m=shift,
            reference_plane_shift_evidence="NIST TN 2255 shortest-line half-length translation; diagnostic convention comparison"),folder)
        assert tuple(shift)==original_shift, "Solver mutated caller reference plane settings"
        direct_shift=NISTMultilineTRL([network(f,data[n]) for n in fit_names],Grefls=-1,
                    l=[mm*1e-3 for mm in LINES.values()],er_est=1,ref_plane=list(shift),c0=c0,z0_ref=50,
                    switch_terms=tuple(rf.Network(frequency=f,s=data[SWITCH][:,i,None,None],z0=50) for i in (1,0)))
        direct_shift.run()
        expected_shift=direct_shift.apply_cal(network(f,data[DUT]))
        assert all(shift_report["valid"])
        np.testing.assert_allclose(shifted.s,expected_shift.s,rtol=1e-8,atol=1e-10)
        shifted_db=20*np.log10(abs(shifted.s[:,1,0]))
        shifted_rows=[(int(hz),float(20*np.log10(abs(raw))),float(v),float(mid),float(lo),float(hi),float(v-mid))
                     for hz,raw,v,(_,mid,lo,hi) in zip(common,data[DUT][:,1],shifted_db,reference)]
        shift_report.update(publisher_reference=stats(shifted_rows),
            max_full_complex_s_library_difference=float(np.max(abs(shifted.s-expected_shift.s))),
            scope="Predeclared plane convention diagnostic; not selection or independent full complex S qualification")
        (a.output/"nist-reference-plane-shift.json").write_text(json.dumps(shift_report,indent=2,allow_nan=False))
        print(json.dumps(dict(dataset="NIST reference plane diagnostic",shift_m=shift,**stats(shifted_rows))),flush=True)
        def from_ri(v):
            a=np.asarray(v);return a[...,0]+1j*a[...,1]
        np.testing.assert_allclose(from_ri(native_report["characteristic_impedance_ri"]),independent.z0,rtol=1e-8,atol=1e-10)
        np.testing.assert_allclose(from_ri(native_report["gamma_per_m_ri"]),independent.gamma,rtol=1e-8,atol=1e-10)
        np.testing.assert_allclose(from_ri(native_report["effective_permittivity_ri"]),independent.er_eff,rtol=1e-8,atol=1e-10)
        assert set(native_report["coefficients"])==set(independent.coefs)
        coefficient_delta={}
        for key,value in independent.coefs.items():
            actual=from_ri(native_report["coefficients"][key])
            np.testing.assert_allclose(actual,value,rtol=1e-8,atol=1e-10)
            coefficient_delta[key]=float(np.max(abs(actual-value)))
        db=20*np.log10(abs(native.s[:,1,0]))
        rows_native=[(int(hz),float(20*np.log10(abs(raw))),float(v),float(mid),float(lo),float(hi),float(v-mid))
                     for hz,raw,v,(_,mid,lo,hi) in zip(common,data[DUT][:,1],db,reference)]
        native_stats=stats(rows_native)
        native_report.update(publisher_reference=native_stats,publisher_pins=PINS,
            exact_ri_source_descriptors=descriptors,coefficient_max_delta=coefficient_delta,
            max_full_complex_s_library_difference=float(np.max(abs(native.s-expected_native.s))),
            scope="NIST independent physical attenuator S21 magnitude published interval comparison; other S terms and extracted parameters library parity only, not full physical qualification")
        (a.output/"native-nist-attenuator.json").write_text(json.dumps(native_report,indent=2,allow_nan=False))
        with (a.output/"native-nist-attenuator.csv").open("w",newline="") as dest:
            w=csv.writer(dest);w.writerow(("frequency_hz","raw_s21_db","corrected_s21_db","nist_s21_db","nist_systematic_lower_db","nist_systematic_upper_db","residual_db"));w.writerows(rows_native)
        report["native_nist_attenuator"]=dict(**native_stats,max_full_complex_s_library_difference=native_report["max_full_complex_s_library_difference"],coefficient_max_delta=max(coefficient_delta.values()))
        print(json.dumps(dict(dataset="NIST mature engine physical attenuator",**report["native_nist_attenuator"])),flush=True)
        assert native_stats["within_published_systematic_interval"]==len(common),"Native NIST attenuator outside published interval"
        # Verify the derived distributed model on actual measured gamma/Zc.
        # C and G are model assumptions, not independent material measurements.
        distributed=native_report["distributed_line_model"]
        assert distributed["available_points"]==len(common)
        rl=distributed["rows"]
        R,L,G,C=(np.asarray([row[key] for row in rl]) for key in
                 ("R_ohm_per_m","L_H_per_m","G_S_per_m","C_F_per_m"))
        omega=2*np.pi*common
        np.testing.assert_allclose(R+1j*omega*L,independent.gamma*independent.z0,rtol=1e-12,atol=1e-10)
        np.testing.assert_allclose(G+1j*omega*C,independent.gamma/independent.z0,rtol=1e-12,atol=1e-10)
        np.testing.assert_allclose(C,c0,rtol=1e-12,atol=1e-20)
        np.testing.assert_allclose(G,0,rtol=0,atol=1e-10)
        # Reconstruct the wave quantities with the published distributed
        # circuit model. Compare squared quantities to avoid claiming
        # independent verification of the square-root branch convention.
        media=rf.media.DistributedCircuit(frequency=f,R=R,L=L,G=G,C=C)
        np.testing.assert_allclose(media.gamma**2,independent.gamma**2,rtol=1e-10,atol=1e-8)
        np.testing.assert_allclose(media.z0**2,independent.z0**2,rtol=1e-10,atol=1e-8)

        quality=native_report["multiline_conditioning"]
        np.testing.assert_allclose(quality["metric"],independent.nstd,rtol=1e-12,atol=1e-12)
        assert quality["metric_name"]=="nist_normalized_standard_deviation"
        lengths=np.asarray(list(LINES.values()))*1e-3
        phase=np.remainder(np.rad2deg(independent.gamma.imag[:,None]*
            np.asarray([lengths[j]-lengths[i] for i in range(len(lengths))
                        for j in range(i+1,len(lengths))])[None,:]),180.)
        distances=np.minimum(phase,180.-phase)
        np.testing.assert_allclose(quality["best_pair_phase_margin_deg"],distances.max(axis=1),rtol=1e-12,atol=1e-12)
        np.testing.assert_array_equal(quality["pairs_at_least_20deg"],(distances>=20).sum(axis=1))
        assert quality["pair_count"]==10
        # Diagnostic test threshold from standard-only nstd, not from DUT.
        threshold=float(np.median(independent.nstd))
        gated,gate_report=solve(dict(config,maximum_normalized_std=threshold),folder)
        expected_mask=np.asarray(independent.nstd)<=threshold
        np.testing.assert_array_equal(gate_report["valid"],expected_mask)
        np.testing.assert_allclose(gated.s,native.s,rtol=1e-12,atol=1e-12)
        assert all("multiline-conditioning" in reasons for ok,reasons in
                   zip(expected_mask,gate_report["invalid_reasons"]) if not ok)
        print(json.dumps(dict(dataset="NIST measured multiline conditioning",
            points=len(common),nstd_min=float(np.min(independent.nstd)),
            nstd_median=threshold,nstd_max=float(np.max(independent.nstd)),
            best_phase_min=float(distances.max(axis=1).min()),
            threshold_test_accepted=int(expected_mask.sum()))),flush=True)

        # Predeclared leave-one-line-out study on the same raw independent
        # attenuator. Retain the shortest line so the plane stays fixed.
        # No DUT-driven selection, no replacement of the full-line solution.
        omitted_cases=[]
        for omitted in range(1,len(line_sources)):
            selected=[i for i in range(len(line_sources)) if i!=omitted]
            record=dict(omitted_name=list(LINES)[omitted],
                selected_names=[list(LINES)[i] for i in selected])
            omitted_cases.append(record)
            try:
                trial,rr=solve(dict(config,lines=[line_sources[i] for i in selected],
                    lengths_m=[list(LINES.values())[i]*1e-3 for i in selected]),folder)
            except (ValueError,np.linalg.LinAlgError) as exc:
                record.update(status="solver-refused",diagnostic=str(exc));continue
            np.testing.assert_array_equal(trial.f,common)
            valid=np.asarray(rr["valid"],bool)
            with np.errstate(divide="ignore",invalid="ignore"):
                db=20*np.log10(abs(trial.s[:,1,0]))
            rows=[]
            for i,(ok,v,(_,mid,lo,hi)) in enumerate(zip(valid,db,reference,strict=True)):
                finite=bool(ok and np.isfinite(v))
                rows.append(dict(frequency_Hz=int(common[i]),valid=bool(ok),
                    s21_db=float(v) if finite else None,
                    nist_s21_db=float(mid),nist_lower_db=float(lo),nist_upper_db=float(hi),
                    residual_db=float(v-mid) if finite else None,
                    within_published_interval=bool(finite and lo<=v<=hi),
                    max_complex_s_delta_from_full=float(np.max(abs(trial.s[i]-native.s[i]))) if ok else None))
            record.update(status="all-valid" if valid.all() else "contains-invalid",
                valid_points=int(valid.sum()),within_published_interval=sum(row["within_published_interval"] for row in rows),
                max_abs_db=max((abs(row["residual_db"]) for row in rows if row["residual_db"] is not None),default=None),
                gamma_per_m_ri=rr.get("gamma_per_m_ri"),characteristic_impedance_ri=rr.get("characteristic_impedance_ri"),
                distributed_line_model=rr.get("distributed_line_model"),invalid_reasons=rr["invalid_reasons"],rows=rows)
        assert len(omitted_cases)==len(line_sources)-1
        (a.output/"nist-line-omission-sensitivity.json").write_text(json.dumps(dict(publisher_pins=PINS,
            scope="Fixed shortest line and reference plane; independent published S21 magnitude only; no DUT-driven selection",
            cases=omitted_cases),indent=2,allow_nan=False))
        report["line_omission_sensitivity"]=[{k:v for k,v in c.items() if k in
            ("omitted_name","selected_names","status","valid_points","within_published_interval","max_abs_db","diagnostic")} for c in omitted_cases]
        print(json.dumps(dict(dataset="NIST measured line omission sensitivity",cases=report["line_omission_sensitivity"])),flush=True)

        # Compare the same physical attenuator using TUG and NIST with
        # independently documented common TEM capacitance and reference plane.
        # TUG is never selected by its DUT residual. Keep both outcomes.
        from skrf.calibration import TUGMultilineTRL
        tug,tug_report=solve(dict(config,method="tug-mtrl"),folder)
        direct_tug=TUGMultilineTRL(line_meas=[network(f,data[name]) for name in LINES],
            line_lengths=[mm*1e-3 for mm in LINES.values()],er_est=1.,
            reflect_meas=network(f,data[REFLECT]),reflect_est=-1,reflect_offset=0.,
            ref_plane=0,switch_terms=tuple(rf.Network(frequency=f,
                s=data[SWITCH][:,i,None,None],z0=50) for i in (1,0)))
        direct_tug.run()
        direct_zc=direct_tug.gamma/(1j*2*np.pi*common*c0)
        direct_tug.renormalize(direct_zc,50)
        tug_expected=direct_tug.apply_cal(network(f,data[DUT]))
        np.testing.assert_array_equal(tug.f,common)
        np.testing.assert_allclose(tug.s,tug_expected.s,rtol=1e-8,atol=1e-10)
        np.testing.assert_allclose(from_ri(tug_report["characteristic_impedance_ri"]),direct_zc,rtol=1e-8,atol=1e-10)
        np.testing.assert_allclose(tug_report["multiline_conditioning"]["metric"],direct_tug.effective_phase_deg,rtol=1e-12,atol=1e-12)
        assert all(tug_report["valid"])
        assert tug_report["distributed_line_model"]["available_points"]==len(common)
        tdb=20*np.log10(abs(tug.s[:,1,0]))
        trows=[(int(hz),float(20*np.log10(abs(raw))),float(v),float(mid),float(lo),float(hi),float(v-mid))
                  for hz,raw,v,(_,mid,lo,hi) in zip(common,data[DUT][:,1],tdb,reference)]
        cross=dict(publisher_pins=PINS,frequency_Hz=common.tolist(),
            scope="Same measured standards and physical attenuator, common TEM C0 model; published reference covers S21 magnitude only. No DUT-based method selection.",
            nist_publisher_reference=native_stats,tug_publisher_reference=stats(trows),
            max_complex_s_delta=float(np.max(abs(tug.s-native.s))),
            element_max_complex_s_delta=np.max(abs(tug.s-native.s),axis=0).tolist(),
            max_gamma_delta_per_m=float(np.max(abs(direct_tug.gamma-independent.gamma))),
            max_zc_delta_ohms=float(np.max(abs(direct_zc-independent.z0))),
            tug_wrapper_parity=float(np.max(abs(tug.s-tug_expected.s))),
            rows=[dict(frequency_Hz=int(hz),nist_s21_db=float(n),tug_s21_db=float(t),
                       publisher_mid_db=float(mid),publisher_lower_db=float(lo),publisher_upper_db=float(hi),
                       complex_s_abs_delta=abs(tug.s[i]-native.s[i]).tolist())
                for i,(hz,n,t,(_,mid,lo,hi)) in enumerate(zip(common,20*np.log10(abs(native.s[:,1,0])),tdb,reference))],
            tug_report=tug_report)
        (a.output/"nist-tug-anchored-crosscheck.json").write_text(json.dumps(cross,indent=2,allow_nan=False))
        report["nist_tug_anchored_crosscheck"]={k:v for k,v in cross.items()
            if k not in ("publisher_pins","frequency_Hz","rows","tug_report")}
        print(json.dumps(dict(dataset="NIST/TUG anchored measured attenuator",
            **report["nist_tug_anchored_crosscheck"])),flush=True)

        # Separate physical comparison across EVERY finite LRL
        # pair. Predeclare nominal TEM phase windows from physical lengths
        # and er=1 before evaluating the held-out attenuator. Retain all
        # comparisons, failures and uncovered frequencies; never choose a
        # preferred calibration using DUT residuals.
        pair_rows=[]
        lengths_mm=list(LINES.values())
        from itertools import combinations
        for i,j in combinations(range(len(line_sources)),2):
            delta_m=(lengths_mm[j]-lengths_mm[i])*1e-3
            nominal=np.remainder(360*common*delta_m/299792458.,180.)
            nominal=np.minimum(nominal,180.-nominal)
            eligible=np.flatnonzero(nominal>=20)
            runs=np.split(eligible,np.flatnonzero(np.diff(eligible)!=1)+1) if len(eligible) else []
            pair=dict(line_lengths_mm=[lengths_mm[i],lengths_mm[j]],nominal_eligible_points=len(eligible),
                      nominal_excluded_indices=np.flatnonzero(nominal<20).tolist(),bands=[])
            for run in runs:
                item=dict(original_indices=run.tolist(),band_hz=[float(common[run[0]]),float(common[run[-1]])])
                pair["bands"].append(item)
                if len(run)<3:
                    item.update(status="insufficient-contiguous-samples");continue
                try:
                    candidate,rec=solve(dict(config,method="lrl",lines=[line_sources[i],line_sources[j]],
                        lengths_m=[lengths_mm[i]*1e-3,lengths_mm[j]*1e-3],band_hz=item["band_hz"],
                        minimum_lrl_phase_margin_deg=20.),folder)
                except (ValueError,np.linalg.LinAlgError) as exc:
                    item.update(status="solver-refused",diagnostic=str(exc));continue
                np.testing.assert_array_equal(candidate.f,common[run])
                np.testing.assert_array_equal(rec["original_indices"],run)
                valid=np.asarray(rec["valid"],bool)
                with np.errstate(divide="ignore",invalid="ignore"):
                    db=20*np.log10(abs(candidate.s[:,1,0]))
                comparison=[]
                for k,ok,v,(_,mid,lo,hi) in zip(run,valid,db,reference[run],strict=True):
                    comparison.append(dict(original_index=int(k),frequency_hz=int(common[k]),
                        valid=bool(ok),solved_s21_db=float(v) if ok and np.isfinite(v) else None,
                        nist_s21_db=float(mid),nist_lower_db=float(lo),nist_upper_db=float(hi),
                        residual_db=float(v-mid) if ok and np.isfinite(v) else None,
                        within_published_interval=bool(ok and np.isfinite(v) and lo<=v<=hi)))
                item.update(status="all-valid" if valid.all() else "contains-invalid",
                    valid_points=int(valid.sum()),within_published_interval=sum(q["within_published_interval"] for q in comparison),
                    max_abs_db=max((abs(q["residual_db"]) for q in comparison if q["residual_db"] is not None),default=None),
                    solved_phase_margin_deg=rec["line_condition"]["solved_phase_distance_from_180_deg"],
                    gamma_per_m_ri=rec.get("gamma_per_m_ri"),characteristic_impedance_ri=rec.get("characteristic_impedance_ri"),
                    effective_permittivity_ri=rec.get("effective_permittivity_ri"),
                    corrected_ri=rec["corrected_ri"],invalid_reasons=rec["invalid_reasons"],rows=comparison)
            pair_rows.append(pair)
        assert len(pair_rows)==len(line_sources)*(len(line_sources)-1)//2
        (a.output/"lrl-nist-all-pairs.json").write_text(json.dumps(dict(publisher_pins=PINS,
            scope="All predeclared finite line pairs; nominal phase selection only; independent physical attenuator comparison, no DUT-based selection",pairs=pair_rows),indent=2,allow_nan=False))
        report["lrl_pair_diagnostics"]=[dict(line_lengths_mm=p["line_lengths_mm"],nominal_eligible_points=p["nominal_eligible_points"],
            valid_points=sum(b.get("valid_points",0) for b in p["bands"]),within_published_interval=sum(b.get("within_published_interval",0) for b in p["bands"]),
            refused_bands=sum(b["status"]!="all-valid" for b in p["bands"]),max_abs_db=max((b["max_abs_db"] for b in p["bands"] if b.get("max_abs_db") is not None),default=None)) for p in pair_rows]
        print(json.dumps(dict(dataset="LRL all predeclared measured line pairs",pairs=report["lrl_pair_diagnostics"])),flush=True)

        # The same calibration as a job file through the command line tool, on the pinned publisher
        # observations. No derived reference is used for fitting.
        from local_job_reference import run_local_job
        run_job=lambda name,job,**options:run_local_job(folder,name,json.dumps(job).encode(),**options)
        # Direct library results are numerical references only; the
        # publisher's S21 interval above remains the physical evidence.
        verification_full=source("numerical-reference-full",expected_native)
        verification_partial=source("numerical-reference-partial",expected_native[:26])
        exported,web_report=run_job("nist-c0",config)
        np.testing.assert_array_equal(exported.f,common)
        np.testing.assert_allclose(exported.s,native.s,rtol=1e-8,atol=1e-10)
        np.testing.assert_allclose(from_ri(web_report["characteristic_impedance_ri"]),independent.z0,rtol=1e-8,atol=1e-10)
        web_db=20*np.log10(abs(exported.s[:,1,0]))
        assert np.all((reference[:,2]<=web_db)&(web_db<=reference[:,3]))
        verification=dict(reference=verification_full,grid_policy="exact",max_abs_s_error=1e-6,
            characterization_evidence="TEST ONLY direct scikit-rf numerical reference; not independent physical characterization",
            reference_plane_evidence=config["reference_plane_evidence"])
        verified,verified_report=run_job("nist-c0-verified",dict(config,verification=verification))
        assert verified_report["verification"]["full_pass"]
        np.testing.assert_array_equal(verified.s,exported.s)
        _,refused=run_job("nist-c0-partial-refused",dict(config,verification=dict(verification,reference=verification_partial,grid_policy="exact-overlap")),refuse_verification=True)
        assert not refused["verification"]["full_pass"]
        band_hz=[float(common[0]),float(common[25])]
        selected,selected_report=run_job("nist-c0-band",dict(config,band_hz=band_hz))
        np.testing.assert_array_equal(selected.f,common[:26])
        np.testing.assert_array_equal(selected_report["original_indices"],np.arange(26))
        expected_band,_=solve(dict(config,band_hz=band_hz),folder)
        np.testing.assert_allclose(selected.s,expected_band.s,rtol=1e-8,atol=1e-10)
        # A signed move of the reference planes, then the same with the method's own quality gate,
        # which refuses every point here: the gate must agree with the library call point by point.
        shift=dict(config,band_hz=band_hz,reference_plane_shift_m=[1e-4,-1e-4],
            reference_plane_shift_evidence="TEST ONLY predeclared signed reference translation; not a measured fixture dimension")
        shifted,_=run_job("nist-c0-shift",shift);expected_shift,_=solve(shift,folder)
        np.testing.assert_allclose(shifted.s,expected_shift.s,rtol=1e-8,atol=1e-10)
        assert np.max(abs(shifted.s-selected.s))>1e-6
        gated=dict(shift,maximum_normalized_std=0.7);_,expected_gate=solve(gated,folder)
        manifest=folder/"nist-c0-gate.json";manifest.write_text(json.dumps(gated));dest=folder/"nist-c0-gate-output"
        call=subprocess.run([sys.executable,str(root/"tests/reference/engine"/"calibration_engine.py"),str(manifest),str(dest)],cwd=root,text=True,capture_output=True)
        np.testing.assert_array_equal(json.loads((dest/"calibration.json").read_text())["valid"],expected_gate["valid"])
        assert (call.returncode==0)==(dest/"corrected.s2p").exists()==all(expected_gate["valid"])
        # Same independent C0 anchor, full measured band, TUG method.
        tug_job=dict(config,method="tug-mtrl")
        tug_web,tug_web_report=run_job("tug-c0",tug_job)
        np.testing.assert_array_equal(tug_web.f,common)
        np.testing.assert_allclose(tug_web.s,tug.s,rtol=1e-8,atol=1e-10)
        np.testing.assert_allclose(from_ri(tug_web_report["characteristic_impedance_ri"]),direct_zc,rtol=1e-8,atol=1e-10)
        tug_web_db=20*np.log10(abs(tug_web.s[:,1,0]))
        assert np.all((reference[:,2]<=tug_web_db)&(tug_web_db<=reference[:,3]))
        strict_bytes=json.dumps(dict(tug_job,minimum_effective_phase_deg=90)).encode()
        strict_manifest=folder/"tug-phase-refused.json";strict_manifest.write_bytes(strict_bytes)
        strict_dest=folder/"tug-phase-refused-output"
        proc=subprocess.run([sys.executable,str(root/"tests/reference/engine"/"calibration_engine.py"),str(strict_manifest),str(strict_dest)],cwd=root,text=True,capture_output=True)
        assert proc.returncode!=0 and "Invalid frequencies" in proc.stderr,proc.stderr
        strict_report=json.loads((strict_dest/"calibration.json").read_text())
        np.testing.assert_array_equal(strict_report["valid"],np.asarray(tug_web_report["multiline_conditioning"]["metric"])>=90)
        assert not list(strict_dest.glob("corrected.s?p"))
        report["native_job_tug_c0"]=dict(points=len(tug_web),within_published_interval=len(tug_web),
            max_native_delta=float(np.max(abs(tug_web.s-tug.s))),
            strict_valid_points=sum(strict_report["valid"]),gated_nist_valid_points=int(sum(expected_gate["valid"])),
            scope="Measured attenuator and published S21 magnitude only; explicit conditioning gate and signed translation software tests")
        print(json.dumps(dict(dataset="TUG C0 job physical attenuator",**report["native_job_tug_c0"])),flush=True)
        # LRL uses a fixed physical pair and predeclared 3–10 GHz
        # interval, chosen from nominal electrical length separation,
        # never from the held-out attenuator residual.
        pair=(0,3)
        ix=np.flatnonzero((common>=3e9)&(common<=10e9))
        assert len(ix)>2
        line_names=list(LINES)
        physical_lengths=[LINES[line_names[i]] for i in pair]
        subfreq=rf.Frequency.from_f(common[ix],unit="hz")
        lrl_reference=NISTMultilineTRL(
            [network(subfreq,data[line_names[pair[0]]][ix]),network(subfreq,data[REFLECT][ix]),network(subfreq,data[line_names[pair[1]]][ix])],
            Grefls=-1,l=[v*1e-3 for v in physical_lengths],er_est=1,ref_plane=0,c0=c0,z0_ref=50,
            switch_terms=tuple(rf.Network(frequency=subfreq,s=data[SWITCH][ix,i,None,None],z0=50) for i in (1,0)))
        lrl_reference.run()
        lrl_expected=lrl_reference.apply_cal(network(subfreq,data[DUT][ix]))
        phase_distance=np.abs(np.angle(np.exp(-1j*lrl_reference.gamma.imag*(physical_lengths[1]-physical_lengths[0])*1e-3),deg=True))
        phase_distance=np.minimum(phase_distance,180-phase_distance)
        assert np.all(phase_distance>=20)
        lrl_job=dict(config,method="lrl",lines=[line_sources[i] for i in pair],lengths_m=[v*1e-3 for v in physical_lengths],
            band_hz=[float(common[ix[0]]),float(common[ix[-1]])],minimum_lrl_phase_margin_deg=20)
        lrl_export,lrl_report=run_job("lrl-c0",lrl_job)
        np.testing.assert_array_equal(lrl_export.f,common[ix])
        np.testing.assert_array_equal(lrl_report["original_indices"],ix)
        condition=lrl_report["line_condition"]
        np.testing.assert_allclose(condition["solved_phase_distance_from_180_deg"],phase_distance,rtol=1e-8,atol=1e-10)
        assert all(condition["recommended_20deg_margin"])
        assert condition["retry_band_candidates"]==[dict(band_hz=[float(common[ix[0]]),float(common[ix[-1]])],original_index_start=int(ix[0]),original_index_end=int(ix[-1]),points=len(ix))]
        # Strict deliberate refusal exercises the production gate without
        # altering any real measurement or the calibrated result.
        strict_margin=(90+float(phase_distance.min()))/2
        rejected_bytes=json.dumps(dict(lrl_job,minimum_lrl_phase_margin_deg=strict_margin)).encode()
        manifest=folder/"lrl-phase-refused.json";manifest.write_bytes(rejected_bytes)
        rejected_dir=folder/"lrl-phase-refused-output"
        proc=subprocess.run([sys.executable,str(root/"tests/reference/engine"/"calibration_engine.py"),str(manifest),str(rejected_dir)],cwd=root,text=True,capture_output=True)
        assert proc.returncode!=0 and "Invalid frequencies" in proc.stderr,proc.stderr
        rejected=json.loads((rejected_dir/"calibration.json").read_text())
        np.testing.assert_array_equal(rejected["valid"],phase_distance>=strict_margin)
        assert not list(rejected_dir.glob("corrected.s?p"))
        np.testing.assert_allclose(lrl_export.s,lrl_expected.s,rtol=1e-8,atol=1e-10)
        np.testing.assert_allclose(from_ri(lrl_report["characteristic_impedance_ri"]),lrl_reference.z0,rtol=1e-8,atol=1e-10)
        np.testing.assert_allclose(from_ri(lrl_report["gamma_per_m_ri"]),lrl_reference.gamma,rtol=1e-8,atol=1e-10)
        from native_coefficient_reference import compare_coefficients
        lrl_coef_delta=compare_coefficients(lrl_report,lrl_reference)
        lrl_db=20*np.log10(abs(lrl_export.s[:,1,0]))
        lrl_rows=[(int(common[k]),float(20*np.log10(abs(data[DUT][k,1]))),float(db),float(mid),float(lo),float(hi),float(db-mid))
                  for k,db,(_,mid,lo,hi) in zip(ix,lrl_db,reference[ix],strict=True)]
        with (a.output/"lrl-nist-attenuator.csv").open("w",newline="") as dest:
            writer=csv.writer(dest);writer.writerow(("frequency_hz","raw_s21_db","corrected_s21_db","nist_s21_db","nist_systematic_lower_db","nist_systematic_upper_db","residual_db"));writer.writerows(lrl_rows)
        lrl_report.update(publisher_reference=stats(lrl_rows),publisher_pins=PINS,
            line_lengths_mm=physical_lengths,minimum_solved_phase_margin_deg=float(phase_distance.min()),
            coefficient_max_delta=lrl_coef_delta,max_full_complex_s_library_difference=float(np.max(abs(lrl_export.s-lrl_expected.s))),
            scope="LRL on fixed two measured lines and independent attenuator; published mTRL S21 interval descriptive, not LRL physical qualification")
        (a.output/"lrl-nist-attenuator.json").write_text(json.dumps(lrl_report,indent=2,allow_nan=False))
        report["native_job_lrl_c0"]=dict(**stats(lrl_rows),line_lengths_mm=physical_lengths,selected_band_Hz=[float(common[ix[0]]),float(common[ix[-1]])],
            minimum_solved_phase_margin_deg=float(phase_distance.min()),max_library_delta=lrl_report["max_full_complex_s_library_difference"],coefficient_max_delta=max(lrl_coef_delta.values()))
        print(json.dumps(dict(dataset="LRL C0 job physical attenuator",**report["native_job_lrl_c0"])),flush=True)
        report["native_job_nist_c0"]=dict(points=len(exported),within_published_interval=len(exported),max_native_delta=float(np.max(abs(exported.s-native.s))),selected_points=len(selected),selected_band_Hz=band_hz,scope="Physical attenuator S21 interval; other complex terms and impedance numerical parity only")
        print(json.dumps(dict(dataset="NIST C0 job",**report["native_job_nist_c0"])),flush=True)

    # Product research solver: independent physical attenuator never used in
    # fitting; compare at the natural line impedance, not the published 50-ohm
    # systematic interval. The latter requires a separate validated renormalization.
    from skrf.calibration import unterminate
    switches = tuple(rf.Network(frequency=f, s=data[SWITCH][:, i, None, None], z0=50)
                     for i in (1, 0))
    natural = NISTMultilineTRL([network(f, data[n]) for n in fit_names],
                              Grefls=-1, l=[mm * 1e-3 for mm in LINES.values()],
                              er_est=1, ref_plane=0, switch_terms=switches)
    natural.run()
    expected = natural.apply_cal(network(f, data[DUT])).s
    corrected_lines = [unterminate(network(f, data[n]), *switches).s for n in LINES]
    corrected_reflect = unterminate(network(f, data[REFLECT]), *switches).s
    corrected_dut = unterminate(network(f, data[DUT]), *switches).s
    def c(v): return dict(re=float(v.real), im=float(v.imag))
    def matrix(v): return [[c(z) for z in row] for row in v]
    cases = [dict(lines=[dict(lengthM=mm*1e-3, measured=matrix(s[i]))
                         for mm,s in zip(LINES.values(),corrected_lines)],
                  referenceOhms=50, frequencyHz=int(hz),
                  phaseVelocityMin=2.8e8, phaseVelocityMax=3.1e8,
                  measurementState='common-error-boxes-switch-terms-resolved',
                  isolation='explicit-zero-assumption', measuredPort1Reflect=c(corrected_reflect[i,0,0]),
                  measuredPort2Reflect=c(corrected_reflect[i,1,1]), reflectOffsetM=0,
                  expectedReflectPhaseRad=float(np.pi), outputPlane='thru-ends',
                  dut=matrix(corrected_dut[i])) for i,hz in enumerate(common)]
    js = """const fs=require('node:fs'),{prepareMultilineResearchTrl}=require('./build/packages/calibration/trl-multiline-research');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>{try{const p=prepareMultilineResearchTrl(q);return {status:'estimated',diagnostics:p.diagnostics,calibrated:p.apply(q.dut)}}catch(e){return {status:'refused',diagnostic:e.message}}})));"""
    root = Path(__file__).resolve().parents[2]
    result = json.loads(subprocess.run(['node','-e',js],cwd=root,input=json.dumps(cases),
                                     text=True,capture_output=True,check=True).stdout)
    assert len(result)==len(common)
    errors=[];gamma_errors=[];db_errors=[];rows=[]
    for i,(hz,q) in enumerate(zip(common,result)):
        row=dict(frequency_Hz=int(hz),result=q)
        if q['status']=='estimated':
            actual=np.array([[complex(v['re'],v['im']) for v in r] for r in q['calibrated']])
            assert np.isfinite(actual).all()
            err=float(np.max(np.abs(actual-expected[i])));errors.append(err)
            g=q['diagnostics']['gammaPerM'];ge=float(abs(complex(g['re'],g['im'])-natural.gamma[i]));gamma_errors.append(ge)
            row.update(natural_reference_s=matrix(expected[i]),max_complex_s_error=err,gamma_abs_error_per_m=ge)
            if abs(actual[1,0])>0 and abs(expected[i,1,0])>0:
                db=float(20*np.log10(abs(actual[1,0])/abs(expected[i,1,0])));db_errors.append(abs(db));row['s21_delta_db']=db
        rows.append(row)
    product=dict(scope='experimental common eigenspace, natural line reference only; not NIST MultiCal or TUG solver; independent attenuator holdout; no physical qualification',
                 points=len(common),estimated=len(errors),refused=len(common)-len(errors),
                 max_complex_s_error=max(errors,default=None),median_complex_s_error=float(np.median(errors)) if errors else None,
                 max_gamma_error_per_m=max(gamma_errors,default=None),median_gamma_error_per_m=float(np.median(gamma_errors)) if gamma_errors else None,
                 max_s21_delta_db=max(db_errors,default=None),median_s21_delta_db=float(np.median(db_errors)) if db_errors else None,
                 rows=rows)
    (a.output/'rf-studio-multiline-research.json').write_text(json.dumps(product,indent=2,allow_nan=False))
    report['rf_studio_multiline_research']={k:v for k,v in product.items() if k!='rows'}
    from reference_multiline_joint import compare_joint
    independent_shortest=compare_joint([network(f,data[name]) for name in LINES],network(f,data[REFLECT]),network(f,data[DUT]),
                              [mm*1e-3 for mm in LINES.values()],0,switches,velocity=(2.8e8,3.1e8),er_est=1)
    (a.output/'rf-studio-shortest-dual-reference.json').write_text(json.dumps(independent_shortest,indent=2,allow_nan=False))
    report['rf_studio_shortest_dual_reference']={k:v for k,v in independent_shortest.items() if k!='rows'}
    alternative=compare_joint([network(f,data[name]) for name in LINES],network(f,data[REFLECT]),network(f,data[DUT]),
                              [mm*1e-3 for mm in LINES.values()],0,switches,method='all-pair-trace',velocity=(2.8e8,3.1e8),er_est=1)
    (a.output/'rf-studio-all-pair-trace.json').write_text(json.dumps(alternative,indent=2,allow_nan=False))
    report['rf_studio_all_pair_trace']={k:v for k,v in alternative.items() if k!='rows'}
    print(json.dumps(report, indent=2, allow_nan=False))
    (a.output / "report.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
