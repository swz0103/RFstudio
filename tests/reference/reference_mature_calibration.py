"""Direct mature-library execution using pinned original public measurements.

Numerical regression only: native library wrapper, reference labeling,
file provenance, independent held-out measured operands, kit model fit.
Do not promote library agreement or held-out frequencies to physical accuracy.
"""
import hashlib,json,tempfile,urllib.parse,sys,subprocess
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import NISTMultilineTRL,TUGMultilineTRL
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"tests/reference/engine"))
from calibration_engine import solve
from characterize_cal_kit import fit
from native_coefficient_reference import compare_coefficients

out=ROOT/"release"/"public-solt";out.mkdir(parents=True,exist_ok=True)
report={}
with tempfile.TemporaryDirectory() as td:
    tmp=Path(td)
    def get(repo,rev,folder,name,blob):
        url=f"https://raw.githubusercontent.com/{repo}/{rev}/{folder}/"+urllib.parse.quote(name)
        with urlopen(url,timeout=60) as response:
            raw=response.read(2*1024*1024+1)
        assert len(raw)<=2*1024*1024 and hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==blob
        path=tmp/(name.replace("/","_"));path.write_bytes(raw)
        return path,dict(url=url,git_blob=blob,sha256=hashlib.sha256(raw).hexdigest())

    rev="fb73c1c563bec2c82749ad005df73cfd7c5ff29e"
    names={"MPI_line_0200u.s2p":"a5e423560269e1fcdfb8f399164330d6ae18077a",
           "MPI_line_0450u.s2p":"0a7741b89c23f055f0309765b90a70abde7084d3",
           "MPI_line_0900u.s2p":"d88a44140772b97dfb0566d09dbdb7f138e7475b",
           "MPI_line_1800u.s2p":"22a9cb246aaa854b910a2511c8d3d3fa7368113e",
           "MPI_line_3500u.s2p":"7d2998a6a4a8aadd64329eb7d20d0d267eed82e6",
           "MPI_line_5250u.s2p":"567fdacdf91762be13270e9d73d545eb4021934a",
           "MPI_short.s2p":"2ae603204d1e92cd24cb3c7f9c893e20ddaee029",
           "VNA_switch_term.s2p":"bb3a8bf0f56610c1bb41f2cf3f82b3c42987a979"}
    paths={};meta={}
    for name,blob in names.items():
        p,m=get("ZiadHatab/multiline-trl-calibration",rev,"s2p_example_2",name,blob)
        paths[name]=str(p);meta[name]=m
    sw=rf.Network(paths["VNA_switch_term.s2p"]);switch=(sw.s21,sw.s12)
    derived=[]
    for i,n in enumerate(switch):
        p=tmp/f"switch-{i}.s1p"
        n.frequency.unit="hz"
        n.write_touchstone(str(p),form="ri",format_spec_freq="{:.17g}",format_spec_A="{:.17g}",format_spec_B="{:.17g}")
        q=rf.Network(str(p));np.testing.assert_array_equal(q.s,n.s);np.testing.assert_array_equal(q.f,n.f)
        derived.append(str(p))
    selected=[paths[k] for k in names if k.startswith("MPI_line")][:5]
    lines=[rf.Network(p) for p in selected]
    refl=rf.Network(paths["MPI_short.s2p"]);dut=rf.Network(paths["MPI_line_5250u.s2p"])
    lengths=[200e-6,450e-6,900e-6,1800e-6,3500e-6]
    common=dict(lines=selected,lengths_m=lengths,reflect=paths["MPI_short.s2p"],
                reflect_sign=-1,reflect_offset_m=0.,er_est=5.,dut=paths["MPI_line_5250u.s2p"],
                isolation={"state":"explicit-zero"},
                switch_terms={"state":"measured","forward":derived[0],"reverse":derived[1]},
                natural_reference={"ohms":50,"target_ohms":50,"evidence":"TEST ONLY numerical natural reference label; actual Zc not characterized"},
                reference_plane_evidence="Physical line ends; identical conventions for both library calls")
    mult={}
    for method in ["nist-mtrl","tug-mtrl","lrl"]:
        cfg=dict(common,method=method)
        if method=="lrl":
            cfg["lines"]=[selected[0],selected[-1]]
            cfg["lengths_m"]=[lengths[0],lengths[-1]]
        actual,record=solve(cfg)
        # Compare separate, documented library invocation (wrapper parity).
        if method=="tug-mtrl":
            cal=TUGMultilineTRL(line_meas=lines,line_lengths=lengths,er_est=5.,
                                 reflect_meas=refl,reflect_est=-1,reflect_offset=0.,ref_plane=0,switch_terms=switch)
        else:
            ls=lines if method=="nist-mtrl" else [lines[0],lines[-1]]
            ll=lengths if method=="nist-mtrl" else [lengths[0],lengths[-1]]
            cal=NISTMultilineTRL(measured=[ls[0],refl,*ls[1:]],Grefls=[-1],l=ll,
                                 er_est=5.,refl_offset=[0.],ref_plane=0,z0_line=50,z0_ref=50,switch_terms=switch)
        cal.run();expected=cal.apply_cal(dut)
        finite=np.asarray(record["valid"],bool)&np.isfinite(expected.s).all(axis=(1,2))
        np.testing.assert_array_equal(actual.f,dut.f)
        if finite.any():np.testing.assert_allclose(actual.s[finite],expected.s[finite],rtol=1e-8,atol=1e-10)
        record["wrapper_parity_max_abs_error"]=float(np.max(abs(actual.s[finite]-expected.s[finite]))) if finite.any() else None
        record["compared_points"]=int(finite.sum())
        assert finite.all(),"Every selected original measured point must be finite"
        record["coefficient_max_abs_error"]=compare_coefficients(record,cal)
        if hasattr(cal,"gamma"):
            ri=np.asarray(record["gamma_per_m_ri"]);g=ri[...,0]+1j*ri[...,1]
            np.testing.assert_allclose(g,cal.gamma,rtol=1e-8,atol=1e-10)
            record["gamma_max_abs_error_per_m"]=float(np.max(abs(g-cal.gamma)))
        record["physical_qualification"]="NOT_VALIDATED"
        mult[method]=record
    report["multiline"]=dict(revision=rev,files=meta,results=mult,
                             scope="Library wrapper parity on held-out 5250um physical line; not absolute Zc or physical qualification")

    # Original characterized S-parameters, independently known prior
    # calibration, not generated standards or raw uncalibrated VNA data.
    rev="0141813e80e4376f3129e9cd9efb169f536cc944"
    files={
     "open(f)_101165.s1p":("open","df0b62dd407c24cf167f39791b75c488bcdc56dd",19),
     "short(f)_101180.s1p":("short","a94ed915f2fe98e5546f951f63b71252b28ee3de",19),
     "match(f)_101170.s1p":("load","27dd4b4bec611629c2fcf46490fef436565ec41b",0),
     "Thru(ff)_101504.s2p":("thru","643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6",78),
     "MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p":("load","52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0",0),
     "OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p":("short","0620702ec0781114fd76e33ac77473a90b9b5970",40)}
    kits={}
    js="""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{evaluateKitModel}=require('./build/packages/calibration/kit-fit');const p=JSON.parse(fs.readFileSync(0,'utf8')),n=parseTouchstone(p.path,fs.readFileSync(p.path,'utf8'));const q=evaluateKitModel(n,p.kind,p.offset,p.parametersSI,p.minHz,p.maxHz,p.maxAllowedError);process.stdout.write(JSON.stringify(q));"""
    for name,(kind,blob,delay) in files.items():
        path,m=get("ZiadHatab/srm-calibration",rev,"Coaxial_40ghz_measurements",name,blob)
        rows=[]
        for lo,hi in [(1e8,6e9),(6e9,18e9),(18e9,40e9),(1e8,40e9)]:
            if np.count_nonzero((rf.Network(str(path)).f>=lo)&(rf.Network(str(path)).f<=hi))<8:
                rows.append(dict(band_hz=[lo,hi],status="insufficient-points"));continue
            for order in ([0,1,2,3] if kind in ("open","short") else [0]):
                cfg=dict(kind=kind,source=str(path),band_hz=[lo,hi],max_abs_s_error=.01,
                         characterization_evidence="Published characterized METAS SRM corpus",
                         reference_plane_evidence="Published connector reference",
                         fixed_offset_evidence="TEST ONLY explicit approximate trial offset, not independently identified physical parameter",
                         offset_ps_loss_gohm_s_z0=[delay,.5,50],order=order,diagnose_parameter_stability=True,
                         thru_bounds=[[max(0,delay-30),0,35],[delay+30,10,75]])
                try:
                    model,q=fit(cfg)
                except (ValueError,np.linalg.LinAlgError) as e:
                    rows.append(dict(band_hz=[lo,hi],order=order,status="refused",diagnostic=str(e)));continue
                q["source"]=m;q["order"]=order;q["band_hz"]=[lo,hi]
                # Independently inspect documented PNA display multipliers
                # on each actual measured-corpus fit, including refusals.
                entry=q["instrument_entry"]
                by_name={r["parameter"]:r for r in entry["rows"]}
                assert entry["firmware_compatibility"]=="NOT_VERIFIED"
                for field_name,scale,expected in (
                    ("Offset Delay",1e-12,q["offset"]["delayPs"]),
                    ("Offset Loss",1e9,q["offset"]["lossGohmPerS"]),
                    ("Offset Z0",1.,q["offset"]["offsetZ0"])):
                    assert by_name[field_name]["display_multiplier_to_si"]==scale
                    np.testing.assert_allclose(by_name[field_name]["entry_value"],expected,rtol=1e-14,atol=0)
                if kind in ("open","short"):
                    scales=[1e-15,1e-27,1e-36,1e-45] if kind=="open" else [1e-12,1e-24,1e-33,1e-42]
                    prefix="C" if kind=="open" else "L"
                    for i,scale in enumerate(scales):
                        field_name=prefix+str(i);row=by_name[field_name]
                        assert row["display_multiplier_to_si"]==scale
                        np.testing.assert_allclose(row["entry_value"]*scale,q["parametersSI"][field_name],rtol=1e-14,atol=0)
                elif kind=="load":
                    assert entry["mapping_status"]=="RESEARCH_LOAD_MODEL"
                    assert by_name["loadImagOhm"]["mapping"]=="research-termination-not-native-field"
                if q["accepted"]:
                    assert entry["roundtrip"]["passed"]
                    assert entry["roundtrip"]["max_observed_error"]<=q["maxAllowedError"]
                assert q["physical_parameter_status"]=="NOT_INDEPENDENTLY_VALIDATED"
                assert bool(q["rejection_reasons"])!=q["accepted"]
                stab=q["parameter_stability"];assert stab is not None
                assert set(stab["primary_parameters"])==set(stab["alternate_parameters"])==set(stab["parameter_absolute_delta"])
                assert len(q["weakest_scaled_parameter_direction"])==q["parameter_count"]
                assert all(np.isfinite(v) and v>=0 for v in stab["parameter_absolute_delta"].values())
                ref=json.loads(subprocess.check_output(["node","-e",js],cwd=ROOT,input=json.dumps(dict(q,path=str(path))).encode()))
                reference=np.array([[complex(v["re"],v["im"]) for v in x["modeled"]] for x in ref["rows"]]).reshape(model.s.shape)
                np.testing.assert_array_equal([x["frequencyHz"] for x in ref["rows"]],model.f)
                delta=float(np.max(abs(reference-model.s)))
                q["independent_browser_core_model_delta"]=delta
                q["model_comparison_pass"]=bool(np.allclose(reference,model.s,rtol=1e-8,atol=1e-10))
                q["status"]="reference-mismatch" if not q["model_comparison_pass"] else "pass" if q["accepted"] else "model-rejected"
                rows.append(q)
        kits[name]=dict(source=m,cases=rows)
    # One real fitted report goes on to the native tools as job files, on the original characterization.
    accepted=[(name,q) for name,v in kits.items() for q in v["cases"] if q["status"]=="pass"]
    if accepted:
        from local_job_reference import run_local_job,source
        name,q=accepted[0];path=tmp/name.replace("/","_")
        # The response-only path uses the ORIGINAL characterization, not the accepted model or its fit band.
        from export_data_based_response import decode_response
        citi_job=dict(profile="keysight-pxie-data-based-cti-response",kind=q["kind"],
            source=dict(path=path.name,sha256=q["source_sha256"]),
            characterization_evidence="Published characterized METAS SRM corpus",
            reference_plane_evidence="Published connector reference",
            instrument_model="TEST ONLY Keysight PXIe",firmware="TEST ONLY hardware not checked")
        citi_manifest=tmp/"response-native.json";citi_manifest.write_text(json.dumps(citi_job))
        assert citi_job["source"]["sha256"]==q["source_sha256"]
        assert "band_hz" not in citi_job and "entries" not in citi_job
        citi_out=tmp/"response-web-output"
        proc_cti=subprocess.run([sys.executable,str(ROOT/"tests/reference/engine/run_rf_job.py"),str(citi_manifest),str(citi_out)],cwd=ROOT,text=True,capture_output=True)
        assert proc_cti.returncode==0,(proc_cti.stdout,proc_cti.stderr)
        original=rf.Network(str(path))
        citi=(citi_out/"standard-response.cti").read_bytes()
        cf,cs=decode_response(citi,original.nports)
        np.testing.assert_array_equal(cf,original.f)
        np.testing.assert_array_equal(cs,original.s)
        import skrf.io.citi as citi_io
        parsed_networks=citi_io.Citi(str(citi_out/"standard-response.cti")).networks
        assert len(parsed_networks)==1
        parsed=parsed_networks[0]
        assert np.all(parsed.z0==50)
        np.testing.assert_array_equal(parsed.f,original.f)
        np.testing.assert_array_equal(parsed.s,original.s)
        data_report=json.loads((citi_out/"data-based-response.json").read_text(encoding="utf-8"))
        assert data_report["confidence_factor"]=="NOT_PROVIDED" and data_report["firmware_compatibility"]=="NOT_VERIFIED"
        # File roundtrip test only, never label copied bytes a hardware
        # readback. The report must expose this provenance limitation.
        readback_job=dict(citi_job,readback_verification=dict(source=citi_job["source"],max_abs_error=1e-12,
            acquisition_evidence="TEST ONLY original file used as numerical roundtrip, not instrument readback"))
        rb_manifest=tmp/"response-readback-web.json"
        rb_manifest.write_text(json.dumps(readback_job),encoding="utf-8")
        rb_out=tmp/"response-readback-web-output"
        proc_rb=subprocess.run([sys.executable,str(ROOT/"tests/reference/engine/run_rf_job.py"),str(rb_manifest),str(rb_out)],cwd=ROOT,text=True,capture_output=True)
        assert proc_rb.returncode==0,(proc_rb.stdout,proc_rb.stderr)
        rb_report=json.loads((rb_out/"data-based-response.json").read_text(encoding="utf-8"))
        rb=rb_report["readback_verification"]
        assert rb["same_source_bytes"] and rb["exact_grid"] and rb["full_pass"]
        assert rb["passed_points"]==len(original)
        assert np.all(np.asarray(rb["element_max_abs_error"])==0)
        assert rb_report["firmware_compatibility"]=="NOT_VERIFIED"
        # Subset of actual original measurements: coverage failure only,
        # without fabricating any new measured data or changing S.
        from calibration_engine import write_verified_touchstone
        subset_path=write_verified_touchstone(original[1:],tmp,"response-incomplete")
        import hashlib
        subset_desc=dict(path=subset_path.name,sha256=hashlib.sha256(subset_path.read_bytes()).hexdigest())
        incomplete=dict(readback_job,readback_verification=dict(readback_job["readback_verification"],source=subset_desc))
        rb_manifest.write_text(json.dumps(incomplete),encoding="utf-8")
        refused_out=tmp/"response-readback-incomplete-output"
        proc_rb=subprocess.run([sys.executable,str(ROOT/"tests/reference/engine/run_rf_job.py"),str(rb_manifest),str(refused_out)],cwd=ROOT,text=True,capture_output=True)
        assert proc_rb.returncode!=0 and not (refused_out/"standard-response.cti").exists()
        refused=json.loads((refused_out/"data-based-response.json").read_text(encoding="utf-8"))["readback_verification"]
        assert not refused["full_pass"] and refused["passed_points"]==len(original)-1
        assert refused["rows"][0]["status"]=="uncompared"
        citi_manifest.write_text(json.dumps(dict(citi_job,firmware="")))
        missing_out=tmp/"response-missing-firmware"
        proc_missing=subprocess.run([sys.executable,str(ROOT/"tests/reference/engine/run_rf_job.py"),str(citi_manifest),str(missing_out)],cwd=ROOT,text=True,capture_output=True)
        assert proc_missing.returncode!=0 and not (missing_out/"standard-response.cti").exists()
        report["data_based_response_native"]=dict(points=len(cf),source_sha256=q["source_sha256"],
            exact_original_response=True,independent_citi_reader=True,missing_firmware_refused=True,
            physical_qualification=False)
        expected={r["parameter"]:r["entry_value"] for r in q["instrument_entry"]["rows"]}
        entry_job=dict(kind=q["kind"],source=citi_job["source"],band_hz=[q["minHz"],q["maxHz"]],
            max_abs_s_error=q["maxAllowedError"],characterization_evidence=citi_job["characterization_evidence"],
            reference_plane_evidence=citi_job["reference_plane_evidence"],
            instrument_profile="keysight-pxie-complex-arbitrary-impedance" if q["kind"]=="load" else "keysight-pxie-coefficients",
            instrument_profile_evidence="TEST ONLY documented display units; no instrument checked",
            entry_evidence="TEST ONLY seeded candidate values; not actual readback",entries=expected)
        entry_bytes=json.dumps(entry_job).encode()
        entry_manifest=tmp/"entry-web.json";entry_manifest.write_bytes(entry_bytes)
        entry_out=tmp/"entry-web-output"
        proc=subprocess.run([sys.executable,str(ROOT/"tests/reference/engine/verify_instrument_entries.py"),str(entry_manifest),str(entry_out)],cwd=ROOT,text=True,capture_output=True)
        assert proc.returncode==0,(proc.stdout,proc.stderr)
        entry_result=json.loads((entry_out/"instrument-entry-verification.json").read_text(encoding="utf-8"))
        assert entry_result["accepted"] and entry_result["nfev"]==0 and not entry_result["physical_qualification"]
        assert entry_result["source_sha256"]==q["source_sha256"]
        assert entry_result["firmware_compatibility"]=="NOT_VERIFIED"
        entry_model=rf.Network(str(next(entry_out.glob("verified-entered-model.s?p"))))
        qri=np.asarray(q["modeled_ri"])
        np.testing.assert_allclose(entry_model.s,qri[...,0]+1j*qri[...,1],rtol=1e-8,atol=1e-10)
        blank_manifest=tmp/"entry-blank-evidence.json"
        blank_manifest.write_text(json.dumps(dict(entry_job,entry_evidence="")))
        blank_out=tmp/"entry-blank-evidence-output"
        proc_blank=subprocess.run([sys.executable,str(ROOT/"tests/reference/engine/verify_instrument_entries.py"),str(blank_manifest),str(blank_out)],cwd=ROOT,text=True,capture_output=True)
        assert proc_blank.returncode!=0 and not list(blank_out.glob("verified-entered-model.s?p"))
        report["kit_entry_native"]=dict(points=len(entry_model),max_error=entry_result["maxError"],
            max_model_delta=float(np.max(abs(entry_model.s-(qri[...,0]+1j*qri[...,1])))),
            nfev=0,source_sha256=entry_result["source_sha256"],missing_evidence_refused=True,
            scope="Native evaluation of characterized measured data; not actual VNA readback")
        # The same source and settings as a characterization job.
        settings=q["settings"];initial=settings["initial_offset"];lo,hi=settings["band_hz"]
        assert q["kind"]!="thru"
        job=dict(kind=q["kind"],source=source(path),characterization_evidence="Published characterized METAS SRM corpus",reference_plane_evidence="Published connector reference",
            fixed_offset_evidence="TEST ONLY explicit approximate trial offset, not independently identified physical parameter",
            offset_ps_loss_gohm_s_z0=list(initial),band_hz=[lo,hi],max_abs_s_error=q["maxAllowedError"],order=q["order"],initialization="explicit-default",fit_objective="least-squares")
        assert job["source"]["sha256"]==q["source_sha256"]
        native,native_report=run_local_job(tmp,"kit-local",json.dumps(job).encode(),"kit")
        assert native_report["accepted"] and native_report["jacobian_rank"]==q["jacobian_rank"]
        np.testing.assert_allclose(native.s,np.asarray(q["modeled_ri"])[...,0]+1j*np.asarray(q["modeled_ri"])[...,1],rtol=1e-8,atol=1e-10)
        report["kit_local_job"]=dict(points=len(native),source_sha256=q["source_sha256"],model_delta=float(np.max(abs(native.s-(np.asarray(q["modeled_ri"])[...,0]+1j*np.asarray(q["modeled_ri"])[...,1])))),scope="Independent characterized source; not physical qualification")
        # Predeclared alternative objective on the same characterized
        # standard. Do not select or promote a model using holdout scores.
        manifest=tmp/"kit-minimax.json";manifest.write_text(json.dumps(dict(job,fit_objective="minimax-training")),encoding="utf-8")
        dest=tmp/"kit-minimax-output"
        proc=subprocess.run([sys.executable,str(ROOT/"tests/reference/engine/characterize_cal_kit.py"),str(manifest),str(dest)],cwd=ROOT,text=True,capture_output=True)
        minimax_report=json.loads((dest/"kit-fit.json").read_text(encoding="utf-8"))
        assert minimax_report["engine"]=="scipy.optimize.minimize:SLSQP"
        assert (proc.returncode==0)==minimax_report["accepted"]
        assert bool(list(dest.glob("fitted-model.s?p")))==minimax_report["accepted"]
        report["kit_minimax"]=dict(accepted=minimax_report["accepted"],points=minimax_report["points"],max_error=minimax_report["maxError"],baseline_max_error=native_report["maxError"],objective_mismatch_refused=True,scope="Characterized measured standard; no physical parameter truth")
        # Both mature multiline methods as jobs: original raw reflect and line files, measured switch terms.
        native_mult={}
        for method in ["nist-mtrl","tug-mtrl"]:
            job=dict(method=method,dut=source(paths["MPI_line_5250u.s2p"]),lines=[source(v) for v in selected],lengths_m=lengths,
                reflect_input="paired-s2p",reflect=source(paths["MPI_short.s2p"]),reflect_sign=-1,reflect_offset_m=0,er_est=5,
                reference_plane_evidence="Published line ends; numerical comparison only",
                natural_reference=dict(ohms=50,target_ohms=50,evidence="TEST ONLY numerical natural reference label; actual Zc not characterized"),
                isolation=dict(state="explicit-zero"),switch_terms=dict(state="measured",forward=source(derived[0]),reverse=source(derived[1])))
            net,rec=run_local_job(tmp,method+"-local",json.dumps(job).encode())
            expected=np.asarray(mult[method]["corrected_ri"]);expected=expected[...,0]+1j*expected[...,1]
            np.testing.assert_allclose(net.s,expected,rtol=1e-8,atol=1e-10)
            native_mult[method]=dict(points=len(net),max_library_delta=float(np.max(abs(net.s-expected))),scope="Raw measured held-out line; native library parity")
        report["local_multiline_jobs"]=native_mult
        print(json.dumps(dict(dataset="native NIST/TUG mTRL jobs",**native_mult)),flush=True)
    else:
        report["kit_entry_native"]=dict(status="NOT_EXERCISED_NO_ACCEPTED_MODEL")
    report["kits"]=dict(revision=rev,files=kits,scope="SciPy TRF and characterized real source; train/holdout frequency samples not independent hardware")
    (out/"mature-calibration-reference.json").write_text(json.dumps(report,indent=2,allow_nan=False))
    rows=[r for q in kits.values() for r in q["cases"]]
    # Classify all failures without changing tolerance or selecting models
    # using the alternate partition. Quantify how often parameters or modeled
    # responses are sensitive to the partition, not physical accuracy.
    from collections import Counter
    breakdown=Counter(reason for r in rows for reason in r.get("rejection_reasons",[]))
    stability_rows=[r for r in rows if r.get("parameter_stability") is not None]
    summary=dict(rejection_reasons=dict(breakdown),cases_with_stability=len(stability_rows),
                 alternate_rank_deficient=sum(r["parameter_stability"]["alternate_rank"]!=r["parameter_count"] for r in stability_rows),
                 alternate_cross_validation_exceeds_limit=sum(r["parameter_stability"]["alternate_cross_validation_max"]>r["maxAllowedError"] for r in stability_rows),
                 primary_pass_alternate_cross_validation_exceeds_limit=sum(r["accepted"] and r["parameter_stability"]["alternate_cross_validation_max"]>r["maxAllowedError"] for r in stability_rows),
                 max_partition_model_difference=max((r["parameter_stability"]["max_model_difference"] for r in stability_rows),default=None),
                 scope="Partition sensitivity on real characterized standards; not independently validated physical parameters")
    (out/"kit-parameter-stability.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
    print(json.dumps(dict(dataset="characterized kit parameter stability",**summary)),flush=True)
    print(json.dumps(dict(dataset="mature calibration and characterized kit",multiline={k:dict(points=v["compared_points"],delta=v["wrapper_parity_max_abs_error"],coefficient_delta=max(v["coefficient_max_abs_error"].values()),gamma_delta=v.get("gamma_max_abs_error_per_m")) for k,v in mult.items()},
                     cases=len(rows),model_pass=sum(r["status"]=="pass" for r in rows),model_rejected=sum(r["status"]=="model-rejected" for r in rows),refused=sum(r["status"]=="refused" for r in rows),mismatch=sum(r["status"]=="reference-mismatch" for r in rows))),flush=True)
    assert all(v["compared_points"]>0 for v in mult.values()),"No usable measured multiline points"
    assert not any(r["status"]=="reference-mismatch" for r in rows),"Independent reconstruction mismatch; report retained"
