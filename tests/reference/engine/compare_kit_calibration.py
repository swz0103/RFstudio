"""Compare data-based and fitted-coefficient SOL/SOLT on the SAME raw DUT.

Offline engineering study. Never select fit settings using DUT results.
Only independently characterized standards are eligible. No synthetic data
or interpolated frequency samples are introduced.
"""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import time

import numpy as np
from calibration_engine import require, positive, solve, write_verified_touchstone, read_network, evidence
from characterize_cal_kit import fit
from characterize_load_network import fit_load
from verify_instrument_entries import evaluate as evaluate_entered


def roles(cal):
    method=cal.get("method")
    require(method in ("sol","solt"),"Only SOL and separate-S1P SOLT supported")
    if method=="sol":
        return [(f"known_{i}",("known",i),None) for i in range(len(cal["known"]))]
    require(cal.get("reflect_input")=="separate-s1p","SOLT requires separate S1P reflect standards")
    return ([(f"known_reflect_pairs_{i}_p{j+1}",("known_reflect_pairs",i,j),None)
             for i,pair in enumerate(cal["known_reflect_pairs"]) for j in range(len(pair))]
            +[(f"known_thru_{i}",("known_thrus",i),"thru") for i in range(len(cal["known_thrus"]))])


def replace_role(config,path,value):
    node=config
    for key in path[:-1]:
        node=node[key]
    node[path[-1]]=value


def compare_networks(a,ar,b,br,limit):
    require(np.array_equal(a.f,b.f) and np.array_equal(a.z0,b.z0)
            and ar["original_indices"]==br["original_indices"],"Comparison grid or reference mismatch")
    valid=np.asarray(ar["valid"],bool)&np.asarray(br["valid"],bool)
    rows=[]
    for i,ok in enumerate(valid):
        delta=np.abs(a.s[i]-b.s[i]) if ok else None
        rows.append(dict(original_index=ar["original_indices"][i],frequency_Hz=float(a.f[i]),
                         status=("pass" if delta.max()<=limit else "fail") if ok else "invalid",
                         element_abs_delta=delta.tolist() if ok else None,
                         max_abs_delta=float(delta.max()) if ok else None))
    delta=np.abs(a.s[valid]-b.s[valid])
    count=sum(row["status"]=="pass" for row in rows)
    return dict(points=len(a),jointly_valid=int(valid.sum()),passed=count,
                full_pass=count==len(a),max_allowed_delta=limit,
                max_abs_delta=float(delta.max()) if len(delta) else None,
                rms_abs_delta=float(np.sqrt(np.mean(delta**2))) if len(delta) else None,
                element_max_abs_delta=delta.max(axis=0).tolist() if len(delta) else None,
                element_order="S[row=receiving port,column=driving port]",rows=rows)


def repeat_reference(cal,settings,result,report,base_dir):
    """Same physical Thru repeat, explicitly NOT independent DUT validation."""
    require(cal["method"]=="solt" and set(settings)=={"known_thru_index","max_abs_s_error","acquisition_evidence"},
            "Repeatability requires an explicit SOLT known Thru role")
    i=settings["known_thru_index"]
    require(type(i) is int and 0<=i<len(cal["known_thrus"]),"Invalid repeat Thru index")
    proof=evidence(settings["acquisition_evidence"],"distinct repeat acquisition evidence")
    ref,digest=read_network(cal["known_thrus"][i],2,base_dir)
    require(digest==report["source_sha256"][f"known_thru_{i}"],
            "Repeat reference bytes differ from baseline characterized Thru")
    require(np.all(ref.z0==result.z0[0,0]),"Repeat reference impedance mismatch")
    ix=np.searchsorted(ref.f,result.f)
    require(np.all(ix<len(ref.f)) and np.array_equal(ref.f[ix],result.f),
            "Repeat reference lacks exact selected frequency grid")
    limit=positive(settings["max_abs_s_error"],"repeatability tolerance")
    return ref[ix],digest,proof,limit


def verification_summary(record):
    """Distinguish lack of exact reference coverage from numeric disagreement."""
    rows=record["rows"]
    counts={status:sum(r["status"]==status for r in rows)
            for status in ("pass","fail","invalid","uncompared")}
    require(sum(counts.values())==len(rows),"Unexpected verification row status")
    compared=counts["pass"]+counts["fail"]+counts["invalid"]
    return dict(points=len(rows),compared=compared,**counts,
                coverage_fraction=compared/len(rows),
                overlap_pass=compared>0 and counts["pass"]==compared,
                full_pass=counts["pass"]==len(rows),
                max_abs_delta=record["max_abs_delta"])


def check_source_identity(baseline,other,replaced,models,independent):
    expected=dict(baseline["source_sha256"])
    expected.update({k:models[k]["sha256"] for k in replaced})
    require(other["source_sha256"]==expected,
            "Calibration source changed outside declared model substitution")
    if independent:
        require(baseline["verification"]["reference_sha256"]==other["verification"]["reference_sha256"],
                "Independent reference changed between runs")


def export_candidate_kit(cal,all_roles,models,report,destination,base_dir):
    """Portable engineering standard set, never raw DUT or native VNA kit."""
    require(report["status"]=="pass" and report["comparison"]["full_pass"],
            "Independent full selected-grid comparison required for candidate kit export")
    require("verification_coverage" in report and
            all(report["verification_coverage"][key]["full_pass"]
                for key in ("data_based","coefficient_based")),
            "Independent DUT reference coverage incomplete")
    destination=Path(destination)
    require(not destination.exists(),"Candidate kit destination already exists")
    destination.parent.mkdir(parents=True,exist_ok=True)
    records=[]
    with tempfile.TemporaryDirectory(prefix=".kit-stage-",dir=destination.parent) as temp:
        stage=Path(temp)/"candidate-kit"
        stage.mkdir()
        for index,(role,path,expected) in enumerate(all_roles):
            source=cal
            for key in path:
                source=source[key]
            if role in models:
                source=models[role]
            source_path=Path(source["path"] if isinstance(source,dict) else source)
            if base_dir is not None and not source_path.is_absolute():
                source_path=Path(base_dir)/source_path
            payload=source_path.read_bytes()
            digest=hashlib.sha256(payload).hexdigest()
            require(digest==report["coefficient_based"]["source_sha256"][role],
                    f"{role}: candidate bytes changed before export")
            suffix=".s2p" if expected=="thru" else ".s1p"
            filename=f"standard-{index:02d}{suffix}"
            (stage/filename).write_bytes(payload)
            _,verified=read_network(dict(path=filename,sha256=digest),2 if expected=="thru" else 1,stage)
            require(verified==digest,"Export roundtrip hash mismatch")
            records.append(dict(role=role,model=report["standard_model_roles"][role],
                parameter_source=report["candidate_parameter_sources"][role],
                source=dict(path=filename,sha256=digest),
                characterized_source_sha256=report["data_based"]["source_sha256"][role]))
        manifest=dict(schema=1,method=cal["method"],known_grid="exact-subset",
            standards=records,frequency_Hz=report["data_based"]["frequency_Hz"],
            original_indices=report["data_based"]["original_indices"],
            reference_ohms=report["data_based"]["target_ohms"],
            reference_plane_evidence=cal["reference_plane_evidence"],
            independent_reference_sha256=report["data_based"]["verification"]["reference_sha256"],
            physical_qualification=False,
            scope="Portable candidate standards only, validated on listed selected frequencies; not native VNA kit or independent physical qualification")
        (stage/"candidate-kit.json").write_text(json.dumps(manifest,indent=2,allow_nan=False),encoding="utf-8")
        stage.rename(destination)
    return dict(directory=destination.name,standard_count=len(records),
                manifest_sha256=hashlib.sha256((destination/"candidate-kit.json").read_bytes()).hexdigest())


def run(config,base_dir=None,export_directory=None):
    require({"calibration","fits","max_calibration_delta"} <= set(config) <= {"calibration","fits","max_calibration_delta","repeatability","diagnose_standard_impact","data_based_roles","standard_impact_limits"},"Explicit comparison manifest required")
    cal=copy.deepcopy(config["calibration"])
    repeat=config.get("repeatability")
    require(("verification" in cal) != (repeat is not None),
            "Choose independent DUT verification OR explicit same-Thru repeatability")
    require(repeat is None or isinstance(repeat,dict),"Invalid repeatability settings")
    require(cal.get("known_grid","exact") in ("exact","exact-subset"),"Invalid known grid policy")
    limit=positive(config["max_calibration_delta"],"calibration comparison tolerance")
    all_roles=roles(cal)
    role_names={r[0] for r in all_roles}
    retained=config.get("data_based_roles",[])
    require(isinstance(retained,list) and all(isinstance(r,str) for r in retained)
            and len(set(retained))==len(retained) and set(retained)<role_names,
            "Explicit retained data-based roles must be a proper subset of known roles")
    plan=[r for r in all_roles if r[0] not in retained]
    diagnose=config.get("diagnose_standard_impact",False)
    require(type(diagnose) is bool,"Explicit boolean impact diagnostic required")
    impact_limits=config.get("standard_impact_limits",{})
    require(isinstance(impact_limits,dict) and set(impact_limits)<={r[0] for r in plan},
            "Impact limits must name explicitly substituted roles")
    require(not impact_limits or diagnose,"Standard impact limits require explicit individual impact diagnostics")
    impact_limits={role:positive(value,f"{role} downstream complex S impact limit") for role,value in impact_limits.items()}
    require(not diagnose or len(plan)<=32,"At most 32 individual substitutions per diagnostic run")
    require(isinstance(config["fits"],dict) and set(config["fits"])=={r[0] for r in plan}
            and all(isinstance(v,dict) for v in config["fits"].values()),
            "One predeclared fit or entered-value configuration per non-retained characterized role required")
    require(all(not ("entries" in v and "load_network_model" in v) for v in config["fits"].values()),
            "Entered values cannot be combined with a research circuit fit")
    start=time.perf_counter()
    a,ar=solve(cal,base_dir)
    elapsed=time.perf_counter()-start
    report=dict(method=cal["method"],status="fit-refused",physical_qualification=False,
                data_based=ar,coefficient_based=None,comparison=None,fit_reports={},
                elapsed_seconds={"data_based":elapsed},scope="Same raw measurement, independent DUT reference; no model selection using DUT; numerical engineering comparison, not physical qualification")
    if repeat is None:
        report["verification_coverage"]={"data_based":verification_summary(ar["verification"]),"coefficient_based":None}
    report["candidate_model_mode"]="hybrid" if retained else "all-coefficient"
    report["standard_model_roles"]={role:("data-based" if role in retained else "coefficient-based") for role,_,_ in all_roles}
    report["candidate_parameter_sources"]={role:("original-characterization" if role in retained else
        "explicit-entered-values" if "entries" in config["fits"][role] else "fitted-model") for role,_,_ in all_roles}
    ref=None
    if repeat is not None:
        ref,digest,proof,repeat_limit=repeat_reference(cal,repeat,a,ar,base_dir)
        ref_report=dict(valid=[True]*len(ref),original_indices=ar["original_indices"])
        report.update(scope="Same physical Thru repeat only; not independent DUT or physical qualification",
                      repeatability=dict(reference_sha256=digest,acquisition_evidence=proof,
                        data_based=compare_networks(a,ar,ref,ref_report,repeat_limit),
                        coefficient_based=None))
    with tempfile.TemporaryDirectory(prefix="rfstudio-kit-") as td:
        candidate=copy.deepcopy(cal)
        candidate["known_grid"]="exact-subset"
        start=time.perf_counter()
        cache={}
        models={}
        for index,(role,path,expected) in enumerate(plan):
            fc=copy.deepcopy(config["fits"][role])
            require(fc["kind"]==expected if expected else fc["kind"] in ("open","short","load"),
                    f"{role}: standard type mismatch")
            cache_key=json.dumps(fc,sort_keys=True,allow_nan=False)
            if cache_key not in cache:
                # Entered coefficients are evaluated as supplied, not refitted.
                evaluator=(evaluate_entered if "entries" in fc else fit_load if "load_network_model" in fc else fit)
                cache[cache_key]=evaluator(fc,base_dir)
            model,fr=cache[cache_key]
            require(fr["source_sha256"]==ar["source_sha256"][role],
                    f"{role}: fit must use exact baseline characterized bytes")
            require(fr["referenceZ0"]==ar["target_ohms"],f"{role}: reference mismatch")
            report["fit_reports"][role]=fr
            if fr["accepted"]:
                require(np.isin(a.f,model.f).all(),f"{role}: fitted band must cover every original selected DUT frequency")
                path_out=write_verified_touchstone(model,Path(td),f"model-{index}")
                models[role]=dict(path=str(path_out.resolve()),sha256=hashlib.sha256(path_out.read_bytes()).hexdigest())
                replace_role(candidate,path,models[role])
        report["elapsed_seconds"]["fits"]=time.perf_counter()-start
        if diagnose:
            diagnostics=[]
            impact_start=time.perf_counter()
            for role,path,_ in plan:
                entry=dict(role=role,kind=config["fits"][role]["kind"],status="fit-refused")
                diagnostics.append(entry)
                if role not in models:
                    continue
                single=copy.deepcopy(cal)
                single["known_grid"]="exact-subset"
                replace_role(single,path,models[role])
                try:
                    c,cr=solve(single,base_dir)
                except (ValueError,np.linalg.LinAlgError) as exc:
                    entry.update(status="solver-refused",diagnostic=str(exc))
                    continue
                check_source_identity(ar,cr,{role},models,repeat is None)
                impact=compare_networks(a,ar,c,cr,impact_limits.get(role,limit))
                measured=(compare_networks(c,cr,ref,ref_report,repeat_limit)
                          if repeat is not None else cr["verification"])
                entry.update(status="compared",comparison=impact,
                    reference_summary=verification_summary(measured))
            report["standard_impact"]=dict(cases=diagnostics,
                scope="One predeclared role replaced at a time; interactions are not additive and no DUT-based selection")
            if impact_limits:
                checks={e["role"]:dict(limit=impact_limits[e["role"]],
                    status=e["status"],full_pass=bool(e.get("comparison",{}).get("full_pass",False)),
                    max_abs_delta=e.get("comparison",{}).get("max_abs_delta"))
                    for e in diagnostics if e["role"] in impact_limits}
                report["standard_impact_acceptance"]=dict(roles=checks,full_pass=all(v["full_pass"] for v in checks.values()),
                    scope="Explicit per-role downstream perturbation limit relative to characterized-data baseline; not independent DUT accuracy")
            report["elapsed_seconds"]["standard_impact"]=time.perf_counter()-impact_start
        if not all(fr["accepted"] for fr in report["fit_reports"].values()):
            return report
        start=time.perf_counter()
        b,br=solve(candidate,base_dir)
        report["elapsed_seconds"]["coefficient_based"]=time.perf_counter()-start
        check_source_identity(ar,br,{role for role,_,_ in plan},models,repeat is None)
        report["coefficient_based"]=br
        report["comparison"]=compare_networks(a,ar,b,br,limit)
        if repeat is not None:
            rb=compare_networks(b,br,ref,ref_report,repeat_limit)
            report["repeatability"]["coefficient_based"]=rb
            report["status"]="repeatability-pass" if (report["repeatability"]["data_based"]["full_pass"]
                and rb["full_pass"] and report["comparison"]["full_pass"]) else "repeatability-failed"
        else:
            report["verification_coverage"]["coefficient_based"]=verification_summary(br["verification"])
            av=report["verification_coverage"]["data_based"]
            bv=report["verification_coverage"]["coefficient_based"]
            report["coverage_only_refusal"]=bool(av["overlap_pass"] and bv["overlap_pass"]
                and report["comparison"]["full_pass"] and not (av["full_pass"] and bv["full_pass"]))
            report["status"]="pass" if (ar["verification"]["full_pass"] and br["verification"]["full_pass"]
                                        and report["comparison"]["full_pass"]) else "comparison-failed"
        if impact_limits and not report["standard_impact_acceptance"]["full_pass"]:
            report["status"]="standard-impact-failed"
        if export_directory is not None and report["status"]=="pass":
            report["candidate_kit_export"]=export_candidate_kit(cal,all_roles,models,report,export_directory,base_dir)
        return report


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    parser.add_argument("--export-candidate-kit",action="store_true",help="Export portable standards only after independent full selected-grid comparison")
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    config=json.loads(args.manifest.read_text(encoding="utf-8"))
    require(not args.output_directory.exists(),"Output directory already exists")
    report=run(config,args.manifest.resolve().parent,
               args.output_directory/"candidate-kit" if args.export_candidate_kit else None)
    args.output_directory.mkdir(parents=True,exist_ok="candidate_kit_export" in report)
    (args.output_directory/"kit-calibration-comparison.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if report["status"] not in ("pass","repeatability-pass"):
        raise SystemExit("Comparison not accepted; inspect report")


if __name__=="__main__":
    main()
