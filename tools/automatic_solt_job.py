"""Automatic OSLT candidate comparison, retaining independent data-based SOLT.

No model is promoted to a qualified kit. The baseline uses original known
standards; all candidate fits use only those standards, not the DUT.
"""
import argparse,hashlib,json
import skrf as rf
from pathlib import Path
import numpy as np
from calibration_engine import read_network,require,solve,write_verified_touchstone
from auto_kit_batch import batch,export_candidate_kit,compare_solt_models,compare_solt_configurations

def standard_fit_summary(results):
    """Expose the actual fit failure mechanism without selecting on DUT data."""
    rows=[]
    for port,result in enumerate(results,1):
        for case in result["cases"]:
            r=case.get("report",{})
            d=r.get("thru_model_diagnostics",{})
            structural=d.get("all",{}).get("structural_minimax_lower_bound")
            rows.append(dict(port=port,kind=case["kind"],status=case["status"],
                reason=case.get("reason"),rejection_reasons=r.get("rejection_reasons",[]),
                maximum_abs_error=r.get("maxError"),training_max=r.get("train_max"),
                selection_max=r.get("selection_max"),holdout_max=r.get("holdout_max"),
                jacobian_rank=r.get("jacobian_rank"),parameter_count=r.get("parameter_count"),
                jacobian_rcond=r.get("jacobian_rcond"),structural_minimax_lower_bound=structural,
                structural_limit_exceeded=bool(d.get("lower_bound_exceeds_tolerance",False)),
                reflection_minimax_comparison=r.get("reflection_minimax_comparison")))
    return rows

def run(job,base,dest):
    require(isinstance(job,dict) and set(job)=={"automatic_solt","solt"} and job["automatic_solt"] is True,"Explicit automatic SOLT job required")
    c=job["solt"]
    require(c.get("method")=="solt" and c.get("reflect_input")=="separate-s1p" and c.get("n_thrus")==1,"Separate-S1P twelve-term SOLT required")
    require(c.get("candidate_reflect_order")==["open","short","load"],"Explicit Open, Short, Load order required")
    require(not any(k in c for k in ("candidate_kit","candidate_port2_directory","candidate_shared_port_evidence","known","measured")),"No external candidate override")
    require(len(c["known_reflect_pairs"])==len(c["measured_reflect_pairs"])==3 and len(c["known_thrus"])==len(c["measured_thrus"])==1,"Exactly seven known and seven measured standard roles required")
    dut,_=read_network(c["dut"],2,base)
    band=c.get("band_hz",[float(dut.f[0]),float(dut.f[-1])])
    require(isinstance(band,list) and len(band)==2 and all(type(x) in (float,int) and np.isfinite(x) for x in band) and 0<band[0]<band[1],"Specify a positive original DUT band")
    require(dut.f[0]<=band[0]<band[1]<=dut.f[-1],"Requested band outside DUT grid")
    selected=dut.f[(dut.f>=band[0])&(dut.f<=band[1])]
    require(len(selected)>=12,"At least twelve original DUT points required")
    if "maximum_model_delta" in c:
        limit=c["maximum_model_delta"]
        require(type(limit) in (float,int) and np.isfinite(limit) and limit>0,"Explicit positive model impact tolerance required")
    require(type(c.get("allow_hybrid",False)) is bool,"Explicit boolean hybrid option required")
    require(type(c.get("reflection_minimax",False)) is bool,"Explicit boolean reflection minimax option required")
    c=dict(c,band_hz=band)
    # First solve and record the original data-based calibration. A model
    # rejection must never erase the independently eligible baseline.
    baseline,br=solve(c,base)
    require(np.array_equal(baseline.f,selected),"Baseline grid changed")
    dest=Path(dest).resolve();dest.mkdir(parents=True,exist_ok=False)
    def write(name,data):
        (dest/name).write_text(json.dumps(data,indent=2,allow_nan=False),encoding="utf-8")
    write("data-based-calibration.json",br)
    baseline_ok=all(br["valid"]) and (br.get("verification") is None or br["verification"]["full_pass"])
    baseline_file=write_verified_touchstone(baseline,dest,"data-based-corrected").name if baseline_ok else None
    status=dict(physical_qualification=False,baseline_export=baseline_file,frequency_Hz=selected.tolist(),
        scope="Candidate sensitivity against original characterized standards; not independent hardware accuracy")
    if not baseline_ok:
        write("automatic-solt-summary.json",dict(status,status="baseline-refused"));return False
    results=[];fit_cache={}
    for port in range(2):
        cases=[dict(kind=k,source=p[port]) for k,p in zip(("open","short","load"),c["known_reflect_pairs"],strict=True)]
        if port==0:cases.append(dict(kind="thru",source=c["known_thrus"][0]))
        result=batch(cases,base,band=band,_fit_cache=fit_cache,_reflection_minimax=c.get("reflection_minimax",False))
        results.append(result);write(f"port{port+1}-fit.json",result)
    status["fit_execution"]={k:sum(r["fit_execution"][k] for r in results) for k in ("solver_calls","reused","solver_seconds","elapsed_seconds")}
    status["standard_fit_summary"]=standard_fit_summary(results)
    rejected=[dict(port=i+1,kind=x["kind"],status=x["status"]) for i,result in enumerate(results) for x in result["cases"] if x["status"]!="candidate-pass"]
    if rejected:
        status["rejected_standards"]=rejected
        if not c.get("allow_hybrid",False):
            write("automatic-solt-summary.json",dict(status,status="model-rejected"));return False
        # Only the standard-only fit verdict determines the assignment.
        # Neither DUT nor verification errors influence model selection.
        assignments=[];pairs=[list(p) for p in c["known_reflect_pairs"]];thrus=list(c["known_thrus"])
        try:
            models=dest/"hybrid-standards";models.mkdir()
            for port,result in enumerate(results):
                for i,case in enumerate(result["cases"]):
                    source=case["source"];kind=case["kind"];mode="data-based"
                    original,digest=read_network(source,2 if kind=="thru" else 1,base)
                    role="known_thru_0" if kind=="thru" else f"known_reflect_pairs_{i}_p{port+1}"
                    require(digest==br["source_sha256"][role],"Original standard changed since baseline solve")
                    if case["status"]=="candidate-pass":
                        r=case["report"];f=np.asarray(r["frequency_Hz"]);ix=np.searchsorted(f,selected)
                        require(np.all(ix<len(f)) and np.array_equal(f[ix],selected),"Hybrid model lacks exact DUT coverage")
                        ri=np.asarray(r["modeled_ri"])[ix]
                        n=rf.Network(frequency=rf.Frequency.from_f(selected,unit="hz"),s=ri[...,0]+1j*ri[...,1],z0=r["referenceZ0"])
                        oi=np.searchsorted(original.f,selected)
                        require(np.all(oi<len(original.f)) and np.array_equal(original.f[oi],selected) and np.all(original.z0==n.z0[0,0]),"Hybrid original grid or impedance mismatch")
                        require(digest==r["source_sha256"] and np.max(np.abs(n.s-original.s[oi]))<=0.01,"Hybrid model residual or digest mismatch")
                        path=write_verified_touchstone(n,models,f"p{port+1}-{kind}")
                        source=dict(path=str(path),sha256=hashlib.sha256(path.read_bytes()).hexdigest());mode="coefficient-model"
                    assignments.append(dict(port=port+1,kind=kind,mode=mode,original_sha256=digest,source=source))
                    if kind=="thru":thrus[0]=source
                    else:pairs[i][port]=source
            status["hybrid_assignments"]=assignments
            write("hybrid-assignments.json",assignments)
            require(any(a["mode"]=="coefficient-model" for a in assignments),"No accepted models for hybrid")
            candidate=dict(c,known_grid="exact-subset",known_reflect_pairs=pairs,known_thrus=thrus,
                known_standard_evidence="Explicit hybrid: passing exploratory fits and original characterized standards")
            report=compare_solt_configurations(c,candidate,dest/"comparison",base,hybrid=True,baseline_result=(baseline,br))
            accepted=report["exports"]["exploratory-hybrid-corrected"]["status"]=="exported"
            write("automatic-solt-summary.json",dict(status,status="hybrid-complete" if accepted else "hybrid-refused",
                 model_impact=report["model_impact"],maximum_model_delta=report["max_abs_delta"],individual_standard_impact=report["individual_standard_impact"]))
            return accepted
        except (ValueError,RuntimeError,OSError,np.linalg.LinAlgError,FloatingPointError) as exc:
            write("automatic-solt-summary.json",dict(status,status="hybrid-refused",reason=str(exc)));return False
    try:
        # Exact measured frequency coverage; no model extrapolation.
        for port,result in enumerate(results,1):
            for case in result["cases"]:
                f=np.asarray(case["report"]["frequency_Hz"])
                require(np.isin(selected,f).all(),"Candidate lacks exact DUT frequency coverage")
            export_candidate_kit(result,dest/f"port{port}")
        report=compare_solt_models(dict(c,candidate_port2_directory=str(dest/"port2")),dest/"port1",dest/"comparison",base,baseline_result=(baseline,br))
        accepted=report["exports"]["exploratory-model-corrected"]["status"]=="exported"
        reason="comparison-complete" if accepted else ("model-impact-refused" if report["model_impact"]["full_pass"] is False else "model-verification-refused")
        write("automatic-solt-summary.json",dict(status,status=reason,maximum_model_delta=report["max_abs_delta"],model_impact=report["model_impact"],individual_standard_impact=report["individual_standard_impact"]))
        return accepted
    except (ValueError,RuntimeError,OSError,np.linalg.LinAlgError,FloatingPointError) as exc:
        write("automatic-solt-summary.json",dict(status,status="comparison-refused",reason=str(exc)));return False

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("manifest",type=Path);p.add_argument("output_directory",type=Path)
    a=p.parse_args();require(a.manifest.stat().st_size<=128*1024,"Manifest too large")
    if not run(json.loads(a.manifest.read_text(encoding="utf-8")),a.manifest.resolve().parent,a.output_directory):
        raise SystemExit("Candidate SOLT not accepted; inspect summary and retained eligible baseline")
