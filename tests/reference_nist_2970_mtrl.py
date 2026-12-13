"""Independent mTRL holdout: NIST TN 2255 §6 and data DOI 10.18434/mds2-2970.

    pip install scikit-rf==2.0.0 numpy==2.3.5 scipy==1.17.0
    python tests/reference_nist_2970_mtrl.py <fixture-cache> <report-dir> --download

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
from urllib.request import urlopen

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
    root=Path(__file__).resolve().parents[1]
    sys.path.insert(0,str(root/"tools"))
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
                    reflect=reflection,reflect_sign=-1,reflect_offset_m=0.,er_est=1.,dut=measured_dut,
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
    root = Path(__file__).resolve().parents[1]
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
