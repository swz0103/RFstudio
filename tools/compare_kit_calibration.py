"""Compare data-based and fitted-coefficient SOL/SOLT on the SAME raw DUT.

Offline engineering study. Never select fit settings using DUT results.
Only independently characterized standards are eligible. No synthetic data
or interpolated frequency samples are introduced.
"""
import argparse
import copy
import json
from pathlib import Path
import tempfile
import time

import numpy as np
from calibration_engine import require, positive, solve, write_verified_touchstone
from characterize_cal_kit import fit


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


def run(config,base_dir=None):
    require(set(config)=={"calibration","fits","max_calibration_delta"},"Explicit comparison manifest required")
    cal=copy.deepcopy(config["calibration"])
    require("verification" in cal,"Independent DUT reference required")
    require(cal.get("known_grid","exact") in ("exact","exact-subset"),"Invalid known grid policy")
    limit=positive(config["max_calibration_delta"],"calibration comparison tolerance")
    plan=roles(cal)
    require(isinstance(config["fits"],dict) and set(config["fits"])=={r[0] for r in plan},
            "One predeclared fit configuration per characterized role required")
    start=time.perf_counter()
    a,ar=solve(cal,base_dir)
    elapsed=time.perf_counter()-start
    report=dict(method=cal["method"],status="fit-refused",physical_qualification=False,
                data_based=ar,coefficient_based=None,comparison=None,fit_reports={},
                elapsed_seconds={"data_based":elapsed},scope="Same raw measurement, independent DUT reference; no model selection using DUT; numerical engineering comparison, not physical qualification")
    with tempfile.TemporaryDirectory(prefix="rfstudio-kit-") as td:
        candidate=copy.deepcopy(cal)
        candidate["known_grid"]="exact-subset"
        start=time.perf_counter()
        for index,(role,path,expected) in enumerate(plan):
            fc=copy.deepcopy(config["fits"][role])
            require(fc["kind"]==expected if expected else fc["kind"] in ("open","short","load"),
                    f"{role}: standard type mismatch")
            model,fr=fit(fc,base_dir)
            require(fr["source_sha256"]==ar["source_sha256"][role],
                    f"{role}: fit must use exact baseline characterized bytes")
            require(fr["referenceZ0"]==ar["target_ohms"],f"{role}: reference mismatch")
            report["fit_reports"][role]=fr
            if fr["accepted"]:
                require(np.isin(a.f,model.f).all(),f"{role}: fitted band must cover every original selected DUT frequency")
                path_out=write_verified_touchstone(model,Path(td),f"model-{index}")
                replace_role(candidate,path,str(path_out.resolve()))
        report["elapsed_seconds"]["fits"]=time.perf_counter()-start
        if not all(fr["accepted"] for fr in report["fit_reports"].values()):
            return report
        start=time.perf_counter()
        b,br=solve(candidate,base_dir)
        report["elapsed_seconds"]["coefficient_based"]=time.perf_counter()-start
        # Reject source mutation between the two runs; only the declared
        # characterized standard roles may change.
        keys={role for role,_,_ in plan}
        require({k:v for k,v in ar["source_sha256"].items() if k not in keys}
                =={k:v for k,v in br["source_sha256"].items() if k not in keys},
                "Raw measurement bytes changed between runs")
        require(ar["verification"]["reference_sha256"]==br["verification"]["reference_sha256"],
                "Independent reference changed between runs")
        report["coefficient_based"]=br
        report["comparison"]=compare_networks(a,ar,b,br,limit)
        report["status"]="pass" if (ar["verification"]["full_pass"] and br["verification"]["full_pass"]
                                    and report["comparison"]["full_pass"]) else "comparison-failed"
        return report


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    config=json.loads(args.manifest.read_text(encoding="utf-8"))
    report=run(config,args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"kit-calibration-comparison.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if report["status"]!="pass":
        raise SystemExit("Comparison not accepted; inspect report")


if __name__=="__main__":
    main()
