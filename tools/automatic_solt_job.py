"""Automatic OSLT candidate comparison, retaining independent data-based SOLT.

No model is promoted to a qualified kit. The baseline uses original known
standards; all candidate fits use only those standards, not the DUT.
"""
import argparse,json
from pathlib import Path
import numpy as np
from calibration_engine import read_network,require,solve,write_verified_touchstone
from auto_kit_batch import batch,export_candidate_kit,compare_solt_models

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
        result=batch(cases,base,band=band,_fit_cache=fit_cache)
        results.append(result);write(f"port{port+1}-fit.json",result)
    status["fit_execution"]={k:sum(r["fit_execution"][k] for r in results) for k in ("solver_calls","reused","solver_seconds","elapsed_seconds")}
    rejected=[dict(port=i+1,kind=x["kind"],status=x["status"]) for i,result in enumerate(results) for x in result["cases"] if x["status"]!="candidate-pass"]
    if rejected:
        write("automatic-solt-summary.json",dict(status,status="model-rejected",rejected_standards=rejected));return False
    try:
        # Exact measured frequency coverage; no model extrapolation.
        for port,result in enumerate(results,1):
            for case in result["cases"]:
                f=np.asarray(case["report"]["frequency_Hz"])
                require(np.isin(selected,f).all(),"Candidate lacks exact DUT frequency coverage")
            export_candidate_kit(result,dest/f"port{port}")
        report=compare_solt_models(dict(c,candidate_port2_directory=str(dest/"port2")),dest/"port1",dest/"comparison",base)
        accepted=report["exports"]["exploratory-model-corrected"]["status"]=="exported"
        reason="comparison-complete" if accepted else ("model-impact-refused" if report["model_impact"]["full_pass"] is False else "model-verification-refused")
        write("automatic-solt-summary.json",dict(status,status=reason,maximum_model_delta=report["max_abs_delta"],model_impact=report["model_impact"]))
        return accepted
    except (ValueError,RuntimeError,OSError,np.linalg.LinAlgError,FloatingPointError) as exc:
        write("automatic-solt-summary.json",dict(status,status="comparison-refused",reason=str(exc)));return False

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("manifest",type=Path);p.add_argument("output_directory",type=Path)
    a=p.parse_args();require(a.manifest.stat().st_size<=128*1024,"Manifest too large")
    if not run(json.loads(a.manifest.read_text(encoding="utf-8")),a.manifest.resolve().parent,a.output_directory):
        raise SystemExit("Candidate SOLT not accepted; inspect summary and retained eligible baseline")
