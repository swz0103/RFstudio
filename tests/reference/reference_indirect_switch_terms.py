"""Published ZVA67 four-receiver switch-term measurement corpus.
No synthetic accuracy measurements. The DUT is excluded from switch estimation.
Direct switch measurements are the independent comparison; calibrated DUT
comparison shares the same line standards and is not absolute S-parameter truth.
"""
import hashlib,json,tempfile,urllib.request,sys
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import TUGMultilineTRL
from skrf.calibration.calibration import compute_switch_terms
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"tools"))
from estimate_switch_terms import estimate
REV="c719d9fbf4c35873335adbd8927f7ad42188a25c"
FILES={
    "Gamma_21.s1p":"acc795be4cc6329bc78608d06de494e92c7c1adb",
    "Gamma_12.s1p":"1f20ddcce11d8557bad5566aca001487c3eba1c6",
    "line_0_0mm.s2p":"fac3914e39820c0ba4d11a239f42cc212c17bec9",
    "line_2_5mm.s2p":"c82fb59f4af9dbdb06f7059718d1acea8ffe373b",
    "line_10_0mm.s2p":"aeb0d8a997ec33f34093ac20262256644455db44",
    "line_15_0mm.s2p":"46b345447316a40b2af21dd7e02ff635b7353979",
    "line_50_0mm.s2p":"5acf3e9b472daadcdbecb39acc1e0e9a53682def",
    "short_0_0mm.s2p":"d7c8422f8cc09fd3918f466f76cf6fbdffbfedbe",
    "step_line.s2p":"6aecb69cd9c2f9951c815c2e01505248039d8944",
    "shunt_series.s2p":"d7acde69565f2f9ce031b201a063e0e1f11e9f9f",
    "series_shunt.s2p":"5f64f50aaf1bcc7fb63568a81f131d4fc8179531"}
BASE="https://raw.githubusercontent.com/ZiadHatab/vna-switch-terms/"+REV+"/Measurements/"
def stats(v):
    x=np.abs(v)
    return dict(max=float(x.max()),rms=float(np.sqrt(np.mean(x*x))),median=float(np.median(x)))
def run(folder):
    folder=Path(folder);nets={};sources={}
    for name,pin in FILES.items():
        with urllib.request.urlopen(BASE+name,timeout=60) as response:
            data=response.read(1024*1024+1)
        assert len(data)<=1024*1024 and hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==pin
        path=folder/name;path.write_bytes(data);nets[name]=rf.Network(str(path))
        sources[name]=dict(path=name,sha256=hashlib.sha256(data).hexdigest())
    dut=nets["step_line.s2p"];f=dut.f
    assert len(f)==399 and f[0]==1e8 and f[-1]==20e9
    assert all(np.array_equal(n.f,f) and np.all(n.z0==1) for n in nets.values())
    devices=["shunt_series.s2p","series_shunt.s2p","line_50_0mm.s2p"]
    cfg=dict(reciprocal_devices=[sources[k] for k in devices],
        reciprocity_evidence="Published Hatab et al. reciprocal devices, exact author-selected combination",
        acquisition_evidence="Published same ZVA67 raw wave-ratio measurements, 2023-06-01",
        minimum_transmission=1e-6,minimum_rank3_rcond=1e-10)
    terms,report=estimate(cfg,folder)
    assert report["accepted"] and report["valid_points"]==len(f)
    direct=[nets["Gamma_21.s1p"],nets["Gamma_12.s1p"]]
    # Verify the line-family arguments of the four-port wrapper against
    # standalone mature two-port solvers on original measured operands.
    # This is deliberately not a synthetic S4P calibration or absolute Zc
    # claim. The wave-ratio metadata of 1 ohm is unchanged for this test.
    from multiport_line import line_arguments,line_quality
    from skrf.calibration import TRL,NISTMultilineTRL
    ix=np.flatnonzero((f>=4e9)&(f<=6e9))
    subset=lambda name:nets[name][ix]
    observed=[subset(k) for k in ("line_0_0mm.s2p","line_2_5mm.s2p","line_10_0mm.s2p","line_15_0mm.s2p")]
    refl=subset("short_0_0mm.s2p");held=subset("step_line.s2p")
    sw=tuple(n[ix] for n in direct)
    length_cases={"trl":([observed[0],observed[2]],[0.,.01]),
                  "lrl":([observed[1],observed[2]],[.0025,.01]),
                  "nist-mtrl":(observed,[0.,.0025,.01,.015]),
                  "tug-mtrl":(observed,[0.,.0025,.01,.015])}
    line_cases={}
    for method,(measure,length) in length_cases.items():
        lengths=np.asarray(length)
        args=line_arguments(method,measure,refl,lengths,-1,3.5,sw,1.)
        klass=args.pop("method")
        actual=klass(**args);actual.run()
        if method=="trl":
            medium=rf.media.DefinedGammaZ0(frequency=held.frequency,z0=1.,
                gamma=1j*2*np.pi*held.f*np.sqrt(3.5)/299792458)
            expected=TRL(measured=[measure[0],refl,measure[1]],
                ideals=[None,-1,medium.line(length[-1],unit="m")],switch_terms=sw)
        elif method=="tug-mtrl":
            expected=TUGMultilineTRL(line_meas=measure,line_lengths=length,reflect_meas=refl,
                reflect_est=-1,reflect_offset=0.,ref_plane=0.,er_est=3.5,switch_terms=sw)
        else:
            expected=NISTMultilineTRL(measured=[measure[0],refl,*measure[1:]],Grefls=[-1],
                l=length,er_est=3.5,refl_offset=[0.],ref_plane=[0.,0.],z0_line=1.,z0_ref=1.,switch_terms=sw)
        expected.run()
        delta=abs(actual.apply_cal(held).s-expected.apply_cal(held).s)
        assert np.isfinite(delta).all()
        np.testing.assert_allclose(actual.apply_cal(held).s,expected.apply_cal(held).s,rtol=1e-10,atol=1e-12)
        for key,val in expected.coefs_8term.items():
            np.testing.assert_allclose(actual.coefs_8term[key],val,rtol=1e-10,atol=1e-12)
        if method!="trl":np.testing.assert_allclose(actual.gamma,expected.gamma,rtol=1e-10,atol=1e-12)
        quality=line_quality(method,actual,lengths,20.)
        assert quality["passed_points"]==sum(v is not None and v>=20. for v in quality["phase_margin_deg"])
        line_cases[method]=dict(points=len(ix),maximum_complex_delta=float(delta.max()),
            phase_margin_passed=quality["passed_points"],physical_qualification=False)
    print(json.dumps(dict(dataset="Four-port line argument regression on ZVA67 measured two-port operands",
        cases=line_cases,scope="Pair API and conditioning only, no four-port measurement or characterized absolute impedance")),flush=True)
    library=compute_switch_terms([nets[k] for k in devices])
    for a,b in zip(terms,library,strict=True):
        np.testing.assert_array_equal(a.f,f)
        np.testing.assert_allclose(a.s,b.s,rtol=1e-12,atol=1e-14)
    measured_error=[stats(a.s-b.s) for a,b in zip(terms,direct,strict=True)]
    zero_error=[stats(b.s) for b in direct]
    # Independent complex cofactor evaluation on the pinned original files.
    # These are observed baseline statistics, not acceptance tolerances.
    np.testing.assert_allclose([r["rms"] for r in measured_error],[0.005623229712295535,0.005315499139743288],rtol=1e-8,atol=1e-12)
    np.testing.assert_allclose([r["max"] for r in measured_error],[0.0667645335490694,0.07517674033037285],rtol=1e-8,atol=1e-12)
    assert all(a["rms"]<b["rms"] for a,b in zip(measured_error,zero_error,strict=True))
    # Optional independent direct receiver reference, on the full original
    # grid. Predetermined loose and strict regression gates are not universal
    # instrument accuracy tolerances; never select a gate from DUT residuals.
    proof=dict(forward=sources["Gamma_21.s1p"],reverse=sources["Gamma_12.s1p"],
        acquisition_evidence="Published independent fourth receiver measurements")
    confirmed,confirmed_report=estimate(dict(cfg,direct_verification=dict(proof,max_abs_error=.1)),folder)
    check=confirmed_report["direct_verification"]
    assert confirmed is not None and check["full_pass"] and check["passed_points"]==len(f)
    np.testing.assert_allclose(check["element_max_abs_error"],[r["max"] for r in measured_error],rtol=1e-12)
    np.testing.assert_allclose(check["element_rms_abs_error"],[r["rms"] for r in measured_error],rtol=1e-12)
    refused_direct,strict_report=estimate(dict(cfg,direct_verification=dict(proof,max_abs_error=.001)),folder)
    strict=strict_report["direct_verification"]
    expected_mask=np.all(np.column_stack([abs(a.s[:,0,0]-b.s[:,0,0]) for a,b in zip(terms,direct,strict=True)])<=.001,axis=1)
    assert refused_direct is None and not strict["full_pass"] and strict["passed_points"]==int(expected_mask.sum())
    assert strict_report["valid_points"]==len(f) and not strict_report["accepted"]
    np.testing.assert_array_equal([r["status"]=="pass" for r in strict["rows"]],expected_mask)
    for a,b in zip(confirmed,terms,strict=True):np.testing.assert_array_equal(a.s,b.s)
    print(json.dumps(dict(dataset="ZVA67 independent direct switch gate",points=len(f),
        loose_passed=check["passed_points"],strict_passed=strict["passed_points"],
        estimate_unchanged=True,physical_qualification=False)),flush=True)
    # Refusal with measured operands, no fabricated calibration standards.
    refused,gate=estimate(dict(cfg,minimum_rank3_rcond=.999),folder)
    assert refused is None and not gate["accepted"] and gate["valid_points"]<len(f)
    try:estimate(dict(cfg,reciprocal_devices=[sources[devices[0]]]*3),folder)
    except ValueError:pass
    else:raise AssertionError("Duplicate reciprocal device accepted")
    # Compare author's three switch-state scenarios on the excluded DUT.
    # All results remain at the natural line reference, not absolute 50 ohms.
    names=["line_0_0mm.s2p","line_2_5mm.s2p","line_10_0mm.s2p","line_15_0mm.s2p","line_50_0mm.s2p"]
    def correct(switch):
        cal=TUGMultilineTRL(line_meas=[nets[k] for k in names],
            line_lengths=np.array([0,2.5,10,15,50])*1e-3,
            reflect_meas=nets["short_0_0mm.s2p"],reflect_est=-1,reflect_offset=0.,
            er_est=3.5,ref_plane=0,switch_terms=switch)
        cal.run()
        corrected=cal.apply_cal(dut)
        assert np.array_equal(corrected.f,f) and np.isfinite(corrected.s).all()
        return corrected.s
    truth=correct(tuple(direct));indirect=correct(tuple(terms));zero=correct(None)
    # Predeclared physical designs: retain the author's complementary
    # asymmetric reciprocal structures, then add all finite uniform lines
    # or all lines including the zero-length thru. No best-subset search
    # against direct switch observations or held-out DUT.
    designs={
        "author_three":devices,
        "asymmetric_plus_all_finite_lines":[*devices[:2],*names[1:]],
        "asymmetric_plus_all_lines":[*devices[:2],*names],
    }
    design_results={}
    def compare_design(selected):
        est,diag=estimate(dict(cfg,reciprocal_devices=[sources[k] for k in selected]),folder)
        entry=dict(devices=selected,points=len(f),valid_points=diag["valid_points"],accepted=diag["accepted"],
            minimum_rank3_rcond=min((r["rank3_rcond"] for r in diag["rows"] if r["rank3_rcond"] is not None),default=None),
            maximum_nullspace_ratio=max((r["nullspace_ratio"] for r in diag["rows"] if r["nullspace_ratio"] is not None),default=None))
        if est is None:return entry
        expected=compute_switch_terms([nets[k] for k in selected])
        for a,b in zip(est,expected,strict=True):np.testing.assert_allclose(a.s,b.s,rtol=1e-12,atol=1e-14)
        error=np.column_stack([abs(a.s[:,0,0]-b.s[:,0,0]) for a,b in zip(est,direct,strict=True)])
        corrected=correct(tuple(est));delta=np.abs(corrected-truth)
        entry.update(switch_error=[stats(a.s-b.s) for a,b in zip(est,direct,strict=True)],
            pass_counts={str(t):int(np.all(error<=t,axis=1).sum()) for t in (.1,.01,.005,.001)},
            worst_frequency_hz=float(f[np.argmax(error.max(axis=1))]),
            error_at_12_15GHz=error[np.flatnonzero(f==12.15e9)[0]].tolist(),
            dut_element_max=delta.max(axis=0).tolist(),dut_element_rms=np.sqrt(np.mean(delta**2,axis=0)).tolist(),
            per_frequency=[dict(frequency_Hz=float(hz),forward_abs_error=float(e[0]),reverse_abs_error=float(e[1]),
                rank3_rcond=row["rank3_rcond"],nullspace_ratio=row["nullspace_ratio"])
                for hz,e,row in zip(f,error,diag["rows"],strict=True)])
        return entry
    for label,selected in designs.items():design_results[label]=compare_design(selected)
    assert design_results["author_three"]["pass_counts"]=={"0.1":399,"0.01":384,"0.005":311,"0.001":31}
    # A nullspace gate applies only to overdetermined observations.
    # Stress test the full predefined design without changing coefficients.
    over_cfg=dict(cfg,reciprocal_devices=[sources[k] for k in designs["asymmetric_plus_all_lines"]])
    _,over_report=estimate(over_cfg,folder)
    _,over_gated=estimate(dict(over_cfg,maximum_nullspace_ratio=1e-8),folder)
    expected_valid=[row["valid"] and row["nullspace_ratio"] is not None and row["nullspace_ratio"]<=1e-8 for row in over_report["rows"]]
    np.testing.assert_array_equal([row["valid"] for row in over_gated["rows"]],expected_valid)
    assert over_gated["valid_points"]==sum(expected_valid)
    print(json.dumps(dict(dataset="ZVA67 predeclared overdetermined reciprocal-device study",
        designs={k:{field:v for field,v in d.items() if field!="per_frequency"} for k,d in design_results.items()},
        nullspace_stress_passed=over_gated["valid_points"],physical_qualification=False)),flush=True)
    # First-class native state: estimates are derived from original
    # reciprocal sources in the same solve, never marked measured.
    from calibration_engine import solve
    import subprocess
    job=dict(method="tug-mtrl",dut=sources["step_line.s2p"],
        lines=[sources[k] for k in names],lengths_m=[0.,.0025,.01,.015,.05],
        reflect_input="paired-s2p",reflect=sources["short_0_0mm.s2p"],
        reflect_sign=-1,reflect_offset_m=0.,er_est=3.5,
        isolation={"state":"explicit-zero"},
        switch_terms={"state":"indirect-reciprocal","estimation":cfg},
        natural_reference={"ohms":1.,"target_ohms":1.,"evidence":"TEST ONLY unchanged natural reference metadata; no independently characterized impedance"},
        reference_plane_evidence="Published line ends; natural reference only")
    output,integrated=solve(job,folder)
    assert all(integrated["valid"]) and integrated["switch_state"]=="indirect-reciprocal"
    assert integrated["indirect_switch_estimation"]==report
    for i,k in enumerate(devices):
        assert integrated["source_sha256"]["switch_reciprocal_"+str(i)]==sources[k]["sha256"]
    np.testing.assert_allclose(output.s,indirect,rtol=1e-10,atol=1e-12)
    manifest=folder/"integrated-switch-mtrl.json"
    manifest.write_text(json.dumps(job),encoding="utf-8")
    dest=folder/"integrated-switch-output"
    proc=subprocess.run([sys.executable,str(ROOT/"tools/run_rf_job.py"),str(manifest),str(dest)],cwd=ROOT,text=True,capture_output=True)
    assert proc.returncode==0,(proc.stdout,proc.stderr)
    saved=rf.Network(str(dest/"corrected.s2p"))
    np.testing.assert_array_equal(saved.s,output.s)
    native=json.loads((dest/"calibration.json").read_text(encoding="utf-8"))
    assert native["indirect_switch_estimation"]==report
    for bad in (dict(cfg,minimum_rank3_rcond=.999),
                dict(cfg,reciprocal_devices=[sources["step_line.s2p"],*cfg["reciprocal_devices"][1:]])):
        try:solve(dict(job,switch_terms={"state":"indirect-reciprocal","estimation":bad}),folder)
        except ValueError:pass
        else:raise AssertionError("Invalid indirect switch acquisition accepted")
    # Browser uses the same pinned physical observations and explicit
    # native-only switch state, without importing a manufactured switch S1P.
    from playwright.sync_api import sync_playwright,TimeoutError as PlaywrightTimeout
    import os
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("RF_CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
        page=browser.new_page(accept_downloads=True)
        page.goto((ROOT/"release/RF_Studio_R2_M1_preview.html").as_uri())
        page.locator("#file").set_input_files([str(folder/k) for k in FILES])
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        page.get_by_role("link",name="RF 分析",exact=True).click()
        if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
        page.locator('.analysis-launch [data-tool="-1"]').click()
        steps=page.locator('[aria-label="多線 TRL 操作步驟"] button')
        steps.nth(1).click()
        page.locator("#mtrlCount").fill("5")
        for i,k in enumerate(names):
            page.locator("#mtrlSource"+str(i)).select_option(sources[k]["sha256"])
            page.locator("#mtrlLength"+str(i)).fill(str(job["lengths_m"][i]*1000))
        page.locator("#mtrlLocalReflectFormat").select_option("paired-s2p")
        page.locator("#mtrlLocalPairedReflect").select_option(sources["short_0_0mm.s2p"]["sha256"])
        page.locator("#mtrlDut").select_option(sources["step_line.s2p"]["sha256"])
        page.locator("#mtrlSwitch").select_option("indirect-reciprocal")
        page.locator("#mtrlIso").select_option("explicit-zero-assumption")
        page.locator("#mtrlPlane").select_option("thru-ends")
        page.locator("#mtrlReflect").select_option("short")
        page.locator("#mtrlLocalMethod").select_option("tug-mtrl")
        for i,k in enumerate(devices):page.locator("#mtrlIndirectDevice"+str(i)).select_option(sources[k]["sha256"])
        for key,value in {
            "mtrlIndirectReciprocity":cfg["reciprocity_evidence"],
            "mtrlIndirectAcquisition":cfg["acquisition_evidence"],
            "mtrlIndirectMinTransmission":str(cfg["minimum_transmission"]),
            "mtrlIndirectMinRcond":str(cfg["minimum_rank3_rcond"]),
            "mtrlLocalEr":"3.5","mtrlLocalReflectOffset":"0",
            "mtrlLocalPlane":job["reference_plane_evidence"],
            "mtrlNaturalZ":"1","mtrlTargetZ":"1",
            "mtrlReferenceEvidence":job["natural_reference"]["evidence"]}.items():
            page.locator("#"+key).fill(value)
        page.locator("#mtrlAttest").check()
        page.locator("#mtrlReferenceAttest").check()
        assert page.locator("#mtrlRun").is_disabled()
        link=page.locator("#downloadFallbackLink");before=link.get_attribute("href")
        try:
            with page.expect_download(timeout=10000) as ev:page.locator("#mtrlLocalJob").click()
        except PlaywrightTimeout:
            page.wait_for_function("(old)=>{const a=document.querySelector('#downloadFallbackLink');return a.href.startsWith('blob:')&&a.getAttribute('href')!==old&&!document.querySelector('#downloadFallback').hidden}",arg=before)
            with page.expect_download(timeout=60000) as ev:link.click()
        web_job=json.loads(Path(ev.value.path()).read_bytes())
        assert web_job==job
        web_output,web_report=solve(web_job,folder)
        np.testing.assert_array_equal(web_output.s,output.s)
        assert web_report["indirect_switch_estimation"]==report
        steps.nth(1).click()
        page.locator("#mtrlIndirectDevice0").select_option(sources["step_line.s2p"]["sha256"])
        assert not page.locator("#mtrlAttest").is_checked()
        page.locator("#mtrlAttest").check();page.locator("#mtrlReferenceAttest").check()
        page.locator("#mtrlLocalJob").click()
        assert "DUT must be excluded" in page.locator("#mtrlReferenceStatus").text_content()
        browser.close()
    integrated_delta=float(np.max(abs(output.s-indirect)))
    def matrix_stats(delta):
        return dict(element_max=abs(delta).max(axis=0).tolist(),
            element_rms=np.sqrt(np.mean(abs(delta)**2,axis=0)).tolist())
    result=dict(source_revision=REV,points=len(f),band_hz=[float(f[0]),float(f[-1])],
        source_hashes=sources,estimated_vs_direct=measured_error,zero_vs_direct=zero_error,
        reciprocal_designs=design_results,overdetermined_nullspace_stress_passed=over_gated["valid_points"],
        direct_verification_loose=check["passed_points"],direct_verification_strict=strict["passed_points"],
        minimum_rank3_rcond=float(min(r["rank3_rcond"] for r in report["rows"])),
        integrated_mtrl_max_delta=integrated_delta,launcher_roundtrip_exact=True,web_manifest_exact=True,web_solver_exact=True,web_dut_reuse_refused=True,
        gated_valid_points=gate["valid_points"],indirect_mtrl_vs_direct_switch=matrix_stats(indirect-truth),
        zero_mtrl_vs_direct_switch=matrix_stats(zero-truth),physical_qualification=False,
        scope="Direct receiver switch-term comparison; natural-line mTRL cross-method DUT only; no independent absolute DUT truth",
        rows=[dict(**row,direct_forward_ri=[float(direct[0].s[i,0,0].real),float(direct[0].s[i,0,0].imag)],
            direct_reverse_ri=[float(direct[1].s[i,0,0].real),float(direct[1].s[i,0,0].imag)])
            for i,row in enumerate(report["rows"])])
    return result
if __name__=="__main__":
    with tempfile.TemporaryDirectory() as temp:result=run(temp)
    out=ROOT/"release"/"public-solt";out.mkdir(parents=True,exist_ok=True)
    (out/"indirect-switch-terms-measured.json").write_text(json.dumps(result,indent=2,allow_nan=False),encoding="utf-8")
    print(json.dumps(dict(dataset="Published ZVA67 direct/indirect switch terms",**{k:v for k,v in result.items() if k not in ("rows","source_hashes","reciprocal_designs")})),flush=True)
