"""Pinned physical PCB microstrip cross-method study (Hatab et al.).

Source: https://github.com/ZiadHatab/srm-calibration, revision below.
DOI: 10.1109/TIM.2026.3664542, example_ms_w_model_fit.py.
Use the author's TUG reference-plane and impedance normalization recipe.
The derived OSLT definitions and held-out DUT reference share the same TUG
calibration, so this is a cross-method comparison, NOT independent truth.
"""
import hashlib
import json
from pathlib import Path
import tempfile
import urllib.request
import sys
import subprocess
import numpy as np
import skrf as rf
from skrf.calibration import TUGMultilineTRL, SOLT

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
from calibration_engine import solve, write_verified_touchstone, complex_json

REV="0141813e80e4376f3129e9cd9efb169f536cc944"
BASE="https://raw.githubusercontent.com/ZiadHatab/srm-calibration/"+REV+"/Microstrip_measurements/"
FILES={
    "trl_line_0_0mm.s2p":"b17ca8c6541f96f4ef4c68d47de6adfb966f3fee",
    "trl_line_0_5mm.s2p":"271a84acfb46fadcc42acd9b3716fe5c94b68167",
    "trl_line_4_0mm.s2p":"e078fb3f9b5f4a5ab29bc6ca22107b4447ead6f0",
    "trl_line_5_5mm.s2p":"3d265571b099e3895aeef6c4080c44a8cd6ca7c8",
    "trl_line_6_5mm.s2p":"0a8eb169e01316959b295f4faa8656513d1d5b0d",
    "trl_line_8_5mm.s2p":"3cf8bbd8eabf7d9a47b6dfb8c261f3581ab59555",
    "srm_open.s2p":"9bdc07d2183f3c1b2c9cbda38533b1bbb0e1b171",
    "srm_short.s2p":"c1d8126db143e0b45360332e522abd8420b3f0e2",
    "srm_match.s2p":"cb588a5950a0f87ed3173c437e82558591769841",
    "srm_line.s2p":"5d3d0eb1fcaca5d35b0dbb7b2bb0563ea6a6abde",
    "dut_stepline.s2p":"3e885099f206e20496ef6efc3d735a60126210a9",
    "microstrip_sim_gamma_z0.csv":"75ab43657ed2437ac84adeb71a0297bc662e2a18",
}
LENGTHS=np.array([0.,.5,4.,5.5,6.5,8.5])*1e-3
REFLECTS=["srm_short.s2p","srm_match.s2p","srm_open.s2p"]


def run(folder):
    folder=Path(folder)
    metadata={};nets={}
    for name,blob in FILES.items():
        url=BASE+name
        with urllib.request.urlopen(url,timeout=60) as response:
            payload=response.read(8*1024*1024+1)
        assert len(payload)<=8*1024*1024
        assert hashlib.sha1(b"blob "+str(len(payload)).encode()+b"\0"+payload).hexdigest()==blob,name
        path=folder/name;path.write_bytes(payload)
        metadata[name]=dict(url=url,git_blob=blob,sha256=hashlib.sha256(payload).hexdigest())
        if name.endswith(".s2p"):nets[name]=rf.Network(str(path))
    dut=nets["dut_stepline.s2p"];f=dut.f
    assert all(np.array_equal(n.f,f) and np.all(n.z0==50) for n in nets.values())
    lines=[nets[name] for name in FILES if name.startswith("trl_line_")]
    assert len(lines)==len(LENGTHS)
    tug=TUGMultilineTRL(line_meas=lines,line_lengths=LENGTHS,er_est=2.5,
        reflect_meas=nets["srm_open.s2p"],reflect_est=1,reflect_offset=0)
    # Author explicitly interpolates the SIMULATION anchor, not measured S.
    # Refuse extrapolation beyond that simulation's characterized span.
    sim=np.loadtxt(folder/"microstrip_sim_gamma_z0.csv",delimiter=",",skiprows=1)
    sf=sim[:,0]
    assert np.isfinite(sim).all() and np.all(np.diff(sf)>0)
    # The published last simulation frequency is 49999999999.99999 Hz,
    # one representable float below the 50 GHz measured endpoint.
    # Snap ONLY a one-ULP endpoint discrepancy in the simulation query.
    # Never round measured S frequencies or permit actual extrapolation.
    assert np.nextafter(sf[0],-np.inf)<=f[0] and f[-1]<=np.nextafter(sf[-1],np.inf)
    anchor_f=np.clip(f,sf[0],sf[-1])
    endpoint_adjustments=int(np.count_nonzero(anchor_f!=f))
    def interpolate(col):
        return np.interp(anchor_f,sf,sim[:,col])+1j*np.interp(anchor_f,sf,sim[:,col+1])
    gamma_sim=interpolate(1);zc_sim=interpolate(3)
    zc=gamma_sim*zc_sim/tug.gamma
    assert np.isfinite(zc).all() and np.all(zc.real>0)
    tug.renormalize(z0_old=zc,z0_new=50*np.ones_like(f))
    ref=tug.apply_cal(dut)
    def save(n,stem):
        # Serialize only exact original measured frequency grids.
        return str(write_verified_touchstone(n,folder,stem))
    known_pairs=[];measured_pairs=[];known=[];measured=[]
    for i,name in enumerate(REFLECTS):
        raw=nets[name];corrected=tug.apply_cal(raw)
        m=[raw.s11,raw.s22];k=[corrected.s11,corrected.s22]
        measured_pairs.append([save(n,f"measured-{i}-{j}") for j,n in enumerate(m)])
        known_pairs.append([save(n,f"known-{i}-{j}") for j,n in enumerate(k)])
        measured.append(rf.network.two_port_reflect(*m))
        known.append(rf.network.two_port_reflect(*k))
    thru=nets["srm_line.s2p"]
    kthru=tug.apply_cal(thru)
    # Distinct line and stepped-impedance DUT; neither is a TUG line input.
    assert metadata["srm_line.s2p"]["sha256"] not in [metadata[n]["sha256"] for n in FILES if n.startswith("trl_line_")]
    cfg=dict(method="solt",dut=str(folder/"dut_stepline.s2p"),
        reflect_input="separate-s1p",known_grid="exact",
        measured_reflect_pairs=measured_pairs,known_reflect_pairs=known_pairs,
        measured_thrus=[str(folder/"srm_line.s2p")],known_thrus=[save(kthru,"known-thru")],
        n_thrus=1,isolation={"state":"explicit-zero"},
        directional_measurement_evidence="Published PCB S2P driven diagonal observations; no measured isolation supplied",
        known_standard_evidence="TUG calibrated PCB standards; same calibration used for cross-method reference",
        reference_plane_evidence="Author TUG plane and simulation-assisted impedance anchor")
    actual,ar=solve(cfg)
    oracle=SOLT(measured=[*measured,thru],ideals=[*known,kthru],n_thrus=1)
    oracle.run();expected=oracle.apply_cal(dut)
    valid=np.asarray(ar["valid"],bool)
    assert valid.any()
    np.testing.assert_allclose(actual.s[valid],expected.s[valid],rtol=1e-8,atol=1e-10)
    # Verify the documented Marks relation independently against the
    # library's own diagnostic on the same physical observations.
    quality=ar["twelve_term_consistency"]
    residual=np.asarray(oracle.verify_12term)
    np.testing.assert_array_equal(np.asarray(quality["residual_ri"]),complex_json(residual))
    np.testing.assert_array_equal(quality["residual_magnitude"],np.abs(residual))
    assert not quality["gate_enabled"] and quality["accepted"] is None
    # Predetermined engineering stress gate, not a physical tolerance.
    # Preserve the solved coefficients; only validity may change.
    gate_limit=1e-12
    gated,gated_report=solve(dict(cfg,maximum_12term_consistency_error=gate_limit))
    qg=gated_report["twelve_term_consistency"]
    expected_mask=np.abs(residual)<=gate_limit
    np.testing.assert_array_equal(qg["accepted"],expected_mask)
    np.testing.assert_array_equal(gated_report["valid"],valid&expected_mask)
    np.testing.assert_array_equal(gated.s,actual.s)
    assert gated_report["coefficients"]==ar["coefficients"]
    for i,ok in enumerate(expected_mask):
        if not ok:
            assert "twelve-term-consistency" in gated_report["invalid_reasons"][i]
            assert gated_report["corrected_ri"][i] is None
    for bad in (0,-1,None):
        try:
            solve(dict(cfg,maximum_12term_consistency_error=bad))
        except ValueError:
            pass
        else:
            raise AssertionError("Invalid 12-term threshold accepted")
    print(json.dumps(dict(dataset="PCB SOLT 12-term consistency",
        points=len(f),maximum_residual=quality["max_finite_magnitude"],
        stress_limit=gate_limit,accepted=int(expected_mask.sum()),
        coefficients_unchanged=True,physical_qualification=False)),flush=True)
    # Actual measured cross-method networks exercise the sensitivity gate.
    # This is a gate boundary regression, not a physical uncertainty claim.
    from auto_kit_batch import model_impact
    impact=model_impact(actual[valid],ref[valid])
    independent=np.abs(actual.s[valid]-ref.s[valid])
    assert impact["maximum"]==float(independent.max()) and impact["maximum"]>0
    np.testing.assert_array_equal(impact["per_frequency_maximum"],independent.max(axis=(1,2)))
    np.testing.assert_array_equal(impact["element_maximum"],independent.max(axis=0))
    assert impact["full_pass"] is None and model_impact(actual[valid],ref[valid],impact["maximum"])["full_pass"]
    refused=model_impact(actual[valid],ref[valid],impact["maximum"]/2)
    assert refused["full_pass"] is False
    np.testing.assert_array_equal(refused["valid"],independent.max(axis=(1,2))<=impact["maximum"]/2)
    delta=abs(actual.s[valid]-ref.s[valid])
    result=dict(source="Hatab PCB microstrip physical measurements",
        revision=REV,files=metadata,lengths_m=LENGTHS.tolist(),points=len(f),
        valid=int(valid.sum()),start_Hz=float(f[0]),stop_Hz=float(f[-1]),
        max_library_delta=float(np.max(abs(actual.s[valid]-expected.s[valid]))),
        max_cross_method_delta=float(delta.max()),element_max_cross_method_delta=delta.max(axis=0).tolist(),
        element_rms_cross_method_delta=np.sqrt(np.mean(delta**2,axis=0)).tolist(),
        simulation_anchor_interpolated=True,measured_s_interpolated=False,
        simulation_anchor_endpoint_adjustments=endpoint_adjustments,
        simulation_anchor_max_adjustment_Hz=float(np.max(abs(anchor_f-f))),
        scope="SOLT vs TUG with shared TUG-derived known standards and DUT reference; simulation impedance anchor, no measured switch terms or isolation; not independent physical qualification",
        physical_qualification=False,rows=[
            dict(frequency_Hz=float(hz),valid=bool(ok),reference_ri=complex_json(ref.s[i]),
                 solt_ri=ar["corrected_ri"][i],invalid_reasons=ar["invalid_reasons"][i])
            for i,(hz,ok) in enumerate(zip(f,valid))])
    result["twelve_term_consistency"]=dict(quality=quality,stress_limit=gate_limit,stress_accepted=int(expected_mask.sum()),coefficients_unchanged=True)
    # The packaged automatic comparison consumes the exact same measured
    # operands; the derived known standards are not independent physical truth.
    from stage_native_package import stage
    from run_rf_job import validate_sources
    def pin(path):
        p=Path(path);return dict(path=p.name,sha256=hashlib.sha256(p.read_bytes()).hexdigest())
    order=(2,0,1)
    cfg_auto=dict(cfg,band_hz=[float(f[0]),float(f[20])],
        candidate_reflect_order=["open","short","load"],dut=pin(cfg["dut"]),
        known_reflect_pairs=[[pin(x) for x in cfg["known_reflect_pairs"][i]] for i in order],
        measured_reflect_pairs=[[pin(x) for x in cfg["measured_reflect_pairs"][i]] for i in order],
        known_thrus=[pin(cfg["known_thrus"][0])],measured_thrus=[pin(cfg["measured_thrus"][0])])
    cfg_auto["maximum_model_delta"]=.01 # Explicit regression-only model sensitivity limit.
    job=dict(automatic_solt=True,solt=dict(cfg_auto,allow_hybrid=True,reflection_minimax=True))
    assert validate_sources(job,folder)=="automatic_solt_job.py"
    package=stage(folder/"automatic-solt-package")
    manifest=folder/"automatic-solt.json";manifest.write_text(json.dumps(job))
    dest=folder/"automatic-solt-result"
    process=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(manifest),str(dest)],cwd=folder,capture_output=True,text=True)
    summary=json.loads((dest/"automatic-solt-summary.json").read_text())
    assert summary["physical_qualification"] is False
    diagnostics=summary["standard_fit_summary"]
    assert len(diagnostics)==7
    for port in (1,2):
        report=json.loads((dest/f"port{port}-fit.json").read_text())
        for case in report["cases"]:
            row=next(x for x in diagnostics if x["port"]==port and x["kind"]==case["kind"])
            assert row["status"]==case["status"]
            if "report" in case:
                fit=case["report"]
                assert row["maximum_abs_error"]==fit["maxError"]
                assert row["rejection_reasons"]==fit["rejection_reasons"]
                assert row["holdout_max"]==fit["holdout_max"]
                if case["kind"]!="thru":
                    refinement=fit["reflection_minimax_comparison"]
                    assert row["reflection_minimax_comparison"]==refinement
                    assert refinement["final_full_max"]==fit["maxError"]
                    if refinement["selected"]:assert refinement["candidate_identifiable"] and fit["fit_objective"]=="minimax-training"
                    warm=next(x for x in refinement["candidates"] if x["model"]=="selected-structure")
                    assert "reason" not in warm,warm
                    assert warm["minimax"]["warm_start"] and warm["minimax"]["least_squares_nfev"]==0
                    assert warm["minimax"]["final_training_max"]<=warm["minimax"]["initial_training_max"]+1e-5 or not warm["solver_success"]
                    if case["kind"]=="short":
                        options=refinement["candidates"]
                        assert 1<=len(options)<=3
                        assert len({x["model"] for x in options})==len(options)
                        for option in options:
                            if "reason" not in option:
                                assert option["minimax"]["warm_start"] and option["minimax"]["least_squares_nfev"]==0
                        usable=[x for x in options if x["identifiable"]]
                        if usable:
                            winner=min(usable,key=lambda x:(x["selection_max"],x["parameter_count"]))
                            assert refinement["candidate_model"]==winner["model"]
                            if refinement["selected"]:assert fit["settings"]["polynomial_order"]==winner["polynomial_order"]
                    if case["kind"]=="load":
                        options=refinement["candidates"]
                        assert {x["model"] for x in options}=={"selected-structure","joint-real-termination","matched-real-termination","matched-lossless-real-termination"}
                        usable=[x for x in options if x["identifiable"]]
                        if usable:
                            winner=min(usable,key=lambda x:(x["selection_max"],x["parameter_count"]))
                            assert refinement["candidate_model"]==winner["model"]
                            assert refinement["candidate_selection_max"]==winner["selection_max"]
                        if refinement["selected"] and refinement["candidate_model"].endswith("-real-termination"):
                            assert fit["parametersSI"]["loadImagOhm"]==0 and fit["fixed_termination_scaled_values"]=={"loadImagOhm":0.}
                            assert fit["selected_load_model"]==refinement["candidate_model"]
                if case["kind"]=="thru":
                    options=fit["thru_objective_candidates"]
                    usable=[x for x in options if x["identifiable"]]
                    if usable:
                        assert fit["selected_thru_objective"]==min(usable,key=lambda x:x["selection_max"])["objective"]
                    warm=next((x for x in options if x["objective"]=="minimax-warm-training"),None)
                    if warm is not None:
                        assert warm["minimax"]["warm_start"] and warm["minimax"]["least_squares_nfev"]==0
                    else:
                        assert any(x["model"]=="minimax-warm-training" for x in fit["thru_objective_candidate_failures"])
                    print(json.dumps(dict(dataset="Measured PCB Thru objective comparison",selected=fit["selected_thru_objective"],candidates=options,maximum=fit["maxError"])),flush=True)
                    observed=np.asarray(fit["observed_ri"])
                    observed=observed[...,0]+1j*observed[...,1]
                    bound=max(float(np.max(abs(observed[:,0,0]-observed[:,1,1]))/2),float(np.max(abs(observed[:,0,1]-observed[:,1,0]))/2))
                    assert row["structural_minimax_lower_bound"]==bound
                    assert row["structural_limit_exceeded"]==(bound>fit["maxAllowedError"])
    assert (process.returncode==0)==(summary["status"] in ("comparison-complete","hybrid-complete")),process.stderr
    if summary.get("rejected_standards"):
        assignments=summary["hybrid_assignments"]
        assert len(assignments)==7
        rejected={(x["port"],x["kind"]) for x in summary["rejected_standards"]}
        assert {(a["port"],a["kind"]) for a in assignments if a["mode"]=="data-based"}==rejected
        assert summary["status"] in ("hybrid-complete","hybrid-refused")
        assert not (dest/"comparison"/"exploratory-model-corrected.s2p").exists()
        assert (dest/"comparison"/"exploratory-hybrid-corrected.s2p").exists()==(summary["status"]=="hybrid-complete")
    expected,base_report=solve(cfg_auto,folder)
    assert summary["baseline_export"] is not None
    original=rf.Network(str(dest/summary["baseline_export"]))
    np.testing.assert_array_equal(original.f,expected.f)
    np.testing.assert_allclose(original.s,expected.s,rtol=1e-10,atol=1e-12)
    assert not (dest/"comparison"/"exploratory-model-corrected.s2p").exists() or summary["status"]=="comparison-complete"
    if "model_impact" in summary:
        import csv
        impact=summary["model_impact"]
        sensitivity=summary["individual_standard_impact"]
        assert json.loads((dest/"comparison"/"individual-standard-impact.json").read_text())==sensitivity
        if summary.get("hybrid_assignments"):
            assignments=[a for a in summary["hybrid_assignments"] if a["mode"]=="coefficient-model"]
            assert len(sensitivity["rows"])==len(assignments)
            for a in assignments:
                role="shared-thru" if a["kind"]=="thru" else f'p{a["port"]}-{a["kind"]}'
                row=next(x for x in sensitivity["rows"] if x["role"]==role)
                assert row["status"]=="computed",row
                pairs=[list(p) for p in cfg_auto["known_reflect_pairs"]]
                thrus=list(cfg_auto["known_thrus"])
                if a["kind"]=="thru":thrus[0]=a["source"]
                else:pairs[["open","short","load"].index(a["kind"])][a["port"]-1]=a["source"]
                one,_=solve(dict(cfg_auto,known_grid="exact-subset",known_reflect_pairs=pairs,known_thrus=thrus),folder)
                np.testing.assert_allclose(row["impact"]["per_frequency_maximum"],np.abs(one.s-expected.s).max(axis=(1,2)),rtol=1e-10,atol=1e-12)
        with (dest/"comparison"/"model-impact.csv").open(newline="",encoding="utf-8") as file:
            rows=list(csv.DictReader(file))
        assert len(rows)==len(original.f)
        assert [float(row["maximum"]) for row in rows]==impact["per_frequency_maximum"]
        assert [row["within_model_impact_limit"]=="True" for row in rows]==impact["valid"]
        if not impact["full_pass"]:assert summary["status"] in ("model-impact-refused","hybrid-refused")
    result["automatic_solt_workflow"]=summary
    # SOLR uses only a predeclared approximate reciprocal transmission
    # phase, not the TUG-characterized Thru definition. The 8.5 mm
    # simulation line is a research branch estimate, not a measured length
    # certification of the separate reciprocal standard.
    phase_guess=np.zeros_like(dut.s)
    phase_guess[:,1,0]=phase_guess[:,0,1]=np.exp(-1j*gamma_sim.imag*8.5e-3)
    guess=rf.Network(frequency=dut.frequency,s=phase_guess,z0=50)
    guess_path=save(guess,"approximate-reciprocal-thru-phase")
    solr_cfg=dict(cfg,method="solr",thru_phase_estimate=guess_path,
        reciprocal_thru_evidence="Published reciprocal SRM line standard",
        thru_phase_estimate_evidence="Predeclared 8.5 mm simulation line phase hypothesis; not characterized Thru",
        switch_terms={"state":"explicit-zero"},
        switch_term_evidence="Research assumption only; publisher does not supply raw switch-term files for this PCB dataset",
        maximum_thru_phase_estimate_error_deg=89.,
        maximum_thru_reciprocity_error=1e-8)
    solr_cfg.pop("known_thrus")
    solr_actual,solr_report=solve(solr_cfg)
    from skrf.calibration import UnknownThru
    solr_oracle=UnknownThru(measured=[*measured,thru],ideals=[*known,guess])
    solr_oracle.run()
    solr_expected=solr_oracle.apply_cal(dut)
    solr_valid=np.asarray(solr_report["valid"],bool)
    # Retain numerical results even when branch hypothesis is refused.
    if solr_valid.any():
        np.testing.assert_allclose(solr_actual.s[solr_valid],solr_expected.s[solr_valid],rtol=1e-8,atol=1e-10)
    diagnostics=solr_report["unknown_thru_diagnostics"]
    assert all(r["channels"]=="driven-reflections-only" for r in solr_report["standard_reconstruction"]["standards"])
    assert "known_thru_0" not in solr_report["source_sha256"]
    assert solr_report["switch_state"]=="explicit-zero"
    result["solr"]=dict(points=len(f),valid=int(solr_valid.sum()),
        library_max_delta=float(np.max(abs(solr_actual.s[solr_valid]-solr_expected.s[solr_valid]))) if solr_valid.any() else None,
        element_max_cross_method_delta=abs(solr_actual.s[solr_valid]-ref.s[solr_valid]).max(axis=0).tolist() if solr_valid.any() else None,
        phase_estimate_error_deg=diagnostics["phase_estimate_error_deg"],
        reciprocity_delta=diagnostics["reciprocity_delta"],
        scope="Measured PCB SOLR with assumed zero switch terms and simulated phase hypothesis; shared TUG-derived known reflects; no independent physical qualification")
    # Diagnostic only: Marks 12/8-term conversion of the *known-Thru*
    # SOLT solution. This explicitly uses knowledge SOLR normally lacks.
    # Never substitute these estimates for independently measured switches.
    from skrf.calibration import EightTerm
    from skrf.calibration.calibration import convert_12term_2_8term
    converted=convert_12term_2_8term(oracle.coefs_12term,redundant_k=True)
    keys=("forward switch term","reverse switch term")
    inferred=[np.asarray(converted[k]) for k in keys]
    assert all(v.shape==(len(f),) and np.isfinite(v).all() for v in inferred)
    inferred_networks=tuple(rf.Network(frequency=dut.frequency,s=v[:,None,None],z0=50) for v in inferred)
    k_first=np.asarray(converted["k first"]);k_second=np.asarray(converted["k second"])
    assert np.isfinite(k_first).all() and np.isfinite(k_second).all()
    # Hold the actual standard observations, reference plane, and branch
    # estimate fixed; vary ONLY the switch assumption in UnknownThru.
    with_switch=UnknownThru(measured=[*measured,thru],ideals=[*known,guess],switch_terms=inferred_networks)
    with_switch.run()
    switch_corrected=with_switch.apply_cal(dut)
    switch_thru=with_switch.apply_cal(thru)
    # Known-Thru eight-term control with identical inferred switches.
    eight=EightTerm(measured=[*measured,thru],ideals=[*known,kthru],switch_terms=inferred_networks)
    eight.run();eight_corrected=eight.apply_cal(dut)

    # Exercise common-port diagnostic on actual measured-data solutions.
    # These are alternative two-port solutions, NOT three physically
    # measured four-port pairs. Only the diagnostic math is tested here.
    from multiport_solt import common_port_consistency
    observations={"known-thru-solt":oracle.coefs_8term,"known-thru-eight-term":eight.coefs_8term,
        "unknown-thru":with_switch.coefs_8term}
    cc=common_port_consistency(observations)
    for name,row in cc["terms"].items():
        values=[np.asarray(c[name]) for c in observations.values()]
        independent=np.maximum.reduce([abs(values[i]-values[j]) for i in range(len(values)) for j in range(i+1,len(values))])
        np.testing.assert_array_equal(row["per_frequency_max"],independent)
        assert row["maximum_pairwise_delta"]==float(independent.max())
    loose=common_port_consistency(observations,1.)
    strict=common_port_consistency(observations,1e-14)
    assert loose["full_pass"] and not strict["full_pass"]
    result["common_port_diagnostic_measured_operands"]=dict(points=len(f),
        maxima={name:row["maximum_pairwise_delta"] for name,row in cc["terms"].items()},
        loose_gate_pass=loose["full_pass"],strict_gate_pass=strict["full_pass"],
        physical_four_port_qualification=False,scope="Actual PCB two-port solutions; diagnostic arithmetic only, not a four-port acquisition")
    print(json.dumps(dict(dataset="Common-port diagnostic measured two-port operands",**result["common_port_diagnostic_measured_operands"])),flush=True)

    # Validate closure arithmetic using the actual measured PCB SOLT
    # coefficient set with a reference normalization k_1=1. The alternate
    # measured two-port solution is a diagnostic operand only, not a
    # claimed independently acquired non-star four-port pair.
    from multiport_solt import pair_closure
    terms=oracle.coefs_8term
    ports=[dict({k:terms[d+" "+k] for k in ("directivity","source match","reflection tracking")},
                **{"switch term":terms[other+" switch term"],
                   "k":np.ones(len(f),complex) if d=="forward" else terms["k"]})
           for d,other in (("forward","reverse"),("reverse","forward"))]
    identity=pair_closure(ports,(0,1),terms,1e-14)
    assert identity["full_pass"] and all(t["maximum_delta"]==0 for t in identity["terms"].values())
    alternate=pair_closure(ports,(0,1),with_switch.coefs_8term,1e-14)
    for name,row in alternate["terms"].items():
        expected=np.abs(terms[name]-with_switch.coefs_8term[name])
        np.testing.assert_array_equal(row["per_frequency_delta"],expected)
    assert not alternate["full_pass"]
    result["pair_closure_measured_operands"]=dict(points=len(f),identity_exact=True,alternate_refused=True,
        maximum_deltas={k:v["maximum_delta"] for k,v in alternate["terms"].items()},
        physical_four_port_qualification=False,scope="Measured two-port coefficient arithmetic; not independent non-star four-port acquisitions")
    print(json.dumps(dict(dataset="Pair closure measured two-port operands",**result["pair_closure_measured_operands"])),flush=True)


    # Preserve all outcomes, including worsening or a sign-branch failure.
    # No DUT-driven selection, threshold relaxation, or physical qualification.
    def difference(a,b):
        d=np.abs(a.s-b.s)
        assert np.isfinite(d).all()
        return dict(element_max=d.max(axis=0).tolist(),
                    element_rms=np.sqrt(np.mean(d**2,axis=0)).tolist(),
                    max=float(d.max()))
    inferred_phase=np.abs(np.angle(switch_thru.s[:,1,0]/guess.s[:,1,0],deg=True))
    inferred_reciprocity=np.abs(switch_thru.s[:,1,0]-switch_thru.s[:,0,1])
    inferred_valid=np.isfinite(inferred_phase)&np.isfinite(inferred_reciprocity)&(inferred_phase<=89.)&(inferred_reciprocity<=1e-8)

    # Exercise the new multiport SOLR branch acceptance on the existing
    # actual PCB two-port solution. Inferred switches remain diagnostic;
    # this test is not a four-port or independently measured switch test.
    from multiport_solt import solr_branch_check
    branch=solr_branch_check("1-2",with_switch,89.,1e-8)
    np.testing.assert_array_equal(branch["phase_error_deg"],inferred_phase)
    np.testing.assert_array_equal(branch["reciprocity_residual"],inferred_reciprocity)
    assert branch["valid_points"]==int(inferred_valid.sum())
    assert branch["full_pass"]==bool(inferred_valid.all())
    result["multiport_solr_branch_measured_operand"]=dict(points=len(f),
        valid=branch["valid_points"],exact_diagnostic_parity=True,physical_qualification=False)
    print(json.dumps(dict(dataset="Multiport SOLR branch measured two-port operand",**result["multiport_solr_branch_measured_operand"])),flush=True)

    result["solr_switch_sensitivity"]=dict(
        source="Marks 12-to-8-term conversion using same characterized Thru as SOLT; not independent switch measurements",
        reference="https://scikit-rf-official.readthedocs.io/en/latest/skrf/calibration/generated/skrf.calibration.calibration.convert_12term_2_8term.html",
        points=len(f),inferred_switch_max_magnitude=[float(np.max(abs(v))) for v in inferred],
        redundant_k_max_delta=float(np.max(abs(k_first-k_second))),
        characterized_thru_reciprocity_max=float(np.max(abs(kthru.s[:,1,0]-kthru.s[:,0,1]))),
        inferred_switch_branch_and_reciprocity_valid=int(inferred_valid.sum()),
        zero_switch_vs_tug=difference(solr_actual,ref),
        inferred_switch_vs_tug=difference(switch_corrected,ref),
        inferred_switch_vs_zero=difference(switch_corrected,solr_actual),
        known_thru_eight_term_vs_tug=difference(eight_corrected,ref),
        known_thru_eight_term_vs_solt=difference(eight_corrected,actual),
        inferred_switch_solr_vs_known_thru_eight_term=difference(switch_corrected,eight_corrected),
        physical_qualification=False,
        scope="Diagnostic counterfactual on measured PCB data; shared TUG characterization and known-Thru-derived switches; no independent DUT truth or measured switch terms")
    result["solr_switch_sensitivity_rows"]=[
        dict(frequency_Hz=float(hz),forward_switch_ri=complex_json(inferred[0][i]),
            reverse_switch_ri=complex_json(inferred[1][i]),
            redundant_k_delta=float(abs(k_first[i]-k_second[i])),
            phase_error_deg=float(inferred_phase[i]),reciprocity_delta=float(inferred_reciprocity[i]),
            inferred_branch_valid=bool(inferred_valid[i]),zero_switch_ri=complex_json(solr_actual.s[i]),
            inferred_switch_ri=complex_json(switch_corrected.s[i]),known_thru_eight_term_ri=complex_json(eight_corrected.s[i]))
        for i,hz in enumerate(f)]
    print(json.dumps(dict(dataset="PCB SOLR switch sensitivity",**result["solr_switch_sensitivity"])),flush=True)

    # Counterfactual only: impose the UnknownThru reciprocity assumption
    # on the TUG-derived known standard while retaining the two reflection
    # coefficients and the complex transmission product. This is not a
    # new characterization of the physical Thru or a production correction.
    known_s=kthru.s.copy()
    forward_s=known_s[:,1,0].copy();reverse_s=known_s[:,0,1].copy()
    assert np.all(abs(forward_s)>0) and np.all(abs(reverse_s)>0)
    common_tx=np.sqrt(forward_s*reverse_s)
    # Choose the sign against the same predeclared phase hypothesis used
    # by SOLR, not the held-out DUT error.
    common_tx=np.where(np.real(common_tx*np.conj(guess.s[:,1,0]))>=0,common_tx,-common_tx)
    known_s[:,0,1]=known_s[:,1,0]=common_tx
    np.testing.assert_allclose(known_s[:,0,1]*known_s[:,1,0],forward_s*reverse_s,rtol=1e-12,atol=1e-14)
    reciprocal_hypothesis=kthru.copy();reciprocal_hypothesis.s=known_s
    reciprocal_eight=EightTerm(measured=[*measured,thru],ideals=[*known,reciprocal_hypothesis],switch_terms=inferred_networks)
    reciprocal_eight.run()
    reciprocal_dut=reciprocal_eight.apply_cal(dut)
    raw_nonreciprocity=np.abs(forward_s-reverse_s)
    result["solr_reciprocity_counterfactual"]=dict(points=len(f),
        reference_thru_nonreciprocity_max=float(raw_nonreciprocity.max()),
        reference_thru_nonreciprocity_rms=float(np.sqrt(np.mean(raw_nonreciprocity**2))),
        original_known_thru_vs_tug=difference(eight_corrected,ref),
        reciprocal_hypothesis_vs_tug=difference(reciprocal_dut,ref),
        reciprocal_hypothesis_vs_original=difference(reciprocal_dut,eight_corrected),
        reciprocal_hypothesis_vs_solr=difference(reciprocal_dut,switch_corrected),
        transmission_product_preserved=True,reflection_values_preserved=True,
        physical_qualification=False,
        scope="Counterfactual only: enforce reciprocity on shared TUG-derived known Thru without altering raw measurements, held-out DUT, switch estimates or branch evidence; never export as a characterized standard")
    print(json.dumps(dict(dataset="PCB SOLR reciprocity assumption sensitivity",**result["solr_reciprocity_counterfactual"])),flush=True)

    # Browser exports the same SOLR job on real PCB measurement sources.
    # Known reflect characterization and phase estimate remain derived
    # references with explicitly declared scope, not independent hardware.
    from playwright.sync_api import sync_playwright
    import os
    inputs=[Path(p) for pair in measured_pairs+known_pairs for p in pair]
    inputs += [folder/"srm_line.s2p",folder/"dut_stepline.s2p",Path(guess_path)]
    def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("RF_CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
        page=browser.new_page(accept_downloads=True)
        page.goto((ROOT/"release/RF_Studio_R2_M1_preview.html").as_uri())
        page.locator("#file").set_input_files([str(p) for p in inputs])
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        page.get_by_role("link",name="RF 分析",exact=True).click()
        if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
        page.locator('.analysis-launch [data-tool="-1"]').click()
        page.locator("#soltReflectMode").select_option("separate")
        page.locator("#soltStandardMode").select_option("known")
        for i,k in enumerate(("Short","Load","Open")):
            for j in range(2):
                page.locator(f"#soltMeasured{k}P{j+1}").select_option(digest(measured_pairs[i][j]))
                page.locator(f"#soltKnown{k}P{j+1}").select_option(digest(known_pairs[i][j]))
        page.locator("#soltMeasuredThru").select_option(digest(folder/"srm_line.s2p"))
        page.locator("#soltDut").select_option(digest(folder/"dut_stepline.s2p"))
        page.locator("#soltKnownGrid").select_option("exact")
        page.locator("#solrPhaseEstimate").select_option(digest(guess_path))
        page.locator("#solrSwitchState").select_option("explicit-zero")
        page.locator("#solrIsolationState").select_option("explicit-zero")
        for field,value in {
            "soltLocalKnownEvidence":solr_cfg["known_standard_evidence"],
            "soltLocalPlaneEvidence":solr_cfg["reference_plane_evidence"],
            "solrReciprocalEvidence":solr_cfg["reciprocal_thru_evidence"],
            "solrPhaseEvidence":solr_cfg["thru_phase_estimate_evidence"],
            "solrSwitchEvidence":solr_cfg["switch_term_evidence"],
            "solrPhaseLimit":"89","solrReciprocityLimit":"1e-8"}.items():
            page.locator("#"+field).fill(value)
        assert not page.locator("#soltKnownThru").input_value()
        with page.expect_download(timeout=60000) as ev:page.locator("#solrLocalJob").click()
        payload=Path(ev.value.path()).read_bytes();job=json.loads(payload)
        assert job["method"]=="solr" and "known_thrus" not in job
        assert job["thru_phase_estimate"]["sha256"]==digest(guess_path)
        assert job["switch_terms"]=={"state":"explicit-zero"}
        manifest=folder/"solr-browser.json";manifest.write_bytes(payload)
        dest=folder/"solr-browser-output"
        # Run through the common Web-job launcher from a different CWD.
        proc=subprocess.run([sys.executable,str(ROOT/"tools/run_rf_job.py"),str(manifest),str(dest)],cwd=ROOT,text=True,capture_output=True)
        assert proc.returncode==0,(proc.stdout,proc.stderr)
        # Existing destination and invalid descriptors must fail before
        # solver execution; never modify the original published report.
        original_report=(dest/"calibration.json").read_bytes()
        duplicate=subprocess.run([sys.executable,str(ROOT/"tools/run_rf_job.py"),str(manifest),str(dest)],cwd=ROOT,text=True,capture_output=True)
        assert duplicate.returncode!=0 and "Output directory already exists" in duplicate.stderr
        assert (dest/"calibration.json").read_bytes()==original_report
        for label,descriptor in (
            ("absolute",dict(job["dut"],path=str(folder/"dut_stepline.s2p"))),
            ("hash",dict(job["dut"],sha256="0"*64))):
            bad=folder/("solr-launcher-"+label+".json")
            bad.write_text(json.dumps(dict(job,dut=descriptor)),encoding="utf-8")
            refused=subprocess.run([sys.executable,str(ROOT/"tools/run_rf_job.py"),str(bad)],cwd=ROOT,text=True,capture_output=True)
            assert refused.returncode!=0 and not bad.with_name(bad.stem+"-output").exists()
            assert ("basename" if label=="absolute" else "SHA-256 mismatch") in refused.stderr
        result["local_job_launcher"]=dict(method="solr",overwrite_refused=True,absolute_path_refused=True,wrong_hash_refused=True)
        # Package the actual browser-exported manifest and exact original
        # measured files. No generated measurement data or interpolation.
        with page.expect_download(timeout=60000) as ev:
            page.locator("#nativeJobBundleFile").set_input_files(str(manifest))
        bundle=folder/"pcb-portable.rfjob"
        bundle.write_bytes(Path(ev.value.path()).read_bytes())
        bundle_dest=folder/"pcb-portable-output"
        proc_bundle=subprocess.run([sys.executable,str(ROOT/"tools/run_rf_job.py"),str(bundle),str(bundle_dest)],cwd=ROOT,text=True,capture_output=True)
        assert proc_bundle.returncode==0,(proc_bundle.stdout,proc_bundle.stderr)
        assert (bundle_dest/"calibration.json").read_bytes()==(dest/"calibration.json").read_bytes()
        np.testing.assert_array_equal(rf.Network(str(bundle_dest/"corrected.s2p")).s,rf.Network(str(dest/"corrected.s2p")).s)
        extracted=folder/"pcb-portable-sources"
        assert json.loads((extracted/"job.json").read_text(encoding="utf-8"))==job
        for p in inputs:
            assert (extracted/p.name).read_bytes()==p.read_bytes()
        bad_bundle=folder/"pcb-corrupt.rfjob"
        damaged=bytearray(bundle.read_bytes());damaged[-1]^=1;bad_bundle.write_bytes(damaged)
        bad_run=subprocess.run([sys.executable,str(ROOT/"tools/run_rf_job.py"),str(bad_bundle)],cwd=ROOT,text=True,capture_output=True)
        assert bad_run.returncode!=0 and "Bundle source hash mismatch" in bad_run.stderr
        assert not (folder/"pcb-corrupt-sources").exists()
        result["portable_job_bundle"]=dict(source_count=len(inputs),bundle_bytes=bundle.stat().st_size,
            exact_original_bytes=True,calibration_report_byte_exact=True,corrupt_source_refused=True)
        native=json.loads((dest/"calibration.json").read_text(encoding="utf-8"))
        assert native["source_sha256"]==solr_report["source_sha256"]
        assert native["valid"]==solr_report["valid"]
        np.testing.assert_array_equal(native["corrected_ri"],solr_report["corrected_ri"])
        # Check native report viewer on the original measured DUT.
        report_path=dest/"calibration.json"
        page.locator("#nativeReportFile").set_input_files(str(report_path))
        page.wait_for_function("document.querySelector('#nativeReportStatus').textContent.includes('DUT RI') && !document.querySelector('#nativeReportMetric').disabled")
        page.locator("#nativeReportMetric").select_option(label="SOLR phase estimate error (°)")
        page.locator("#nativeReportIndex").fill("7")
        sample=page.locator("#nativeReportSample").text_content()
        np.testing.assert_allclose(float(sample.rsplit(" = ",1)[-1]),native["unknown_thru_diagnostics"]["phase_estimate_error_deg"][7],rtol=1e-14)
        altered=json.loads(report_path.read_text(encoding="utf-8"))
        altered["raw_dut_ri"][0][0][0][0]+=0.01
        corrupt=folder/"report-bad-raw.json"
        corrupt.write_text(json.dumps(altered),encoding="utf-8")
        page.locator("#nativeReportFile").set_input_files(str(corrupt))
        page.wait_for_function("document.querySelector('#nativeReportStatus').textContent.includes('Raw DUT RI differs')")
        assert page.locator("#nativeReportMetric").is_disabled()
        assert page.locator("#nativeReportPlot svg").count()==0
        result["native_report_browser"]=dict(points=len(f),raw_ri_tamper_refused=True)
        page.locator("#solrPhaseLimit").fill("90")
        page.locator("#solrLocalJob").click()
        assert "below 90" in page.locator("#solrLocalStatus").text_content()
        page.locator("#solrPhaseLimit").fill("89")
        page.locator("#solrPhaseEstimate").select_option(digest(folder/"srm_line.s2p"))
        page.locator("#solrLocalJob").click()
        assert "reuse raw Thru" in page.locator("#solrLocalStatus").text_content()
        browser.close()
    result["solr_browser"]=dict(points=len(f),valid=int(solr_valid.sum()),max_native_delta=0.,
        phase_limit_refused=True,raw_thru_reuse_refused=True,
        scope="Measured PCB cross-method study; derived known reflects and simulated phase hypothesis; zero-switch assumption")
    return result


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as tmp:
        result=run(tmp)
    out=ROOT/"release"/"public-solt";out.mkdir(parents=True,exist_ok=True)
    (out/"pcb-microstrip-solt-tug-cross-method.json").write_text(json.dumps(result,indent=2,allow_nan=False),encoding="utf-8")
    print(json.dumps({k:v for k,v in result.items() if k not in ("files","rows","solr_switch_sensitivity_rows")}),flush=True)
