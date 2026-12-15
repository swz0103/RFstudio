"""Engineering repeatability study of distinct physical DUT acquisitions.

Uses the same mature SOL/SOLT solver and exact original measurement grid.
No interpolation, uncertainty certification, model selection or averaging
of independently invalid calibration results.
"""
import argparse
import copy
import csv
import json
from pathlib import Path
import numpy as np
from calibration_engine import solve, require, evidence, positive, complex_json


def run(config,base_dir=None):
    require(set(config)=={"calibration","dut_repeats","acquisition_evidence","max_pairwise_complex_delta"},
            "Explicit repeatability manifest required")
    base=config["calibration"]
    require(base.get("method") in ("sol","solt"),"Repeatability supports SOL/SOLT")
    require("dut" not in base and "verification" not in base,
            "DUT acquisitions must be supplied separately; independent accuracy is a separate study")
    repeats=config["dut_repeats"]
    require(isinstance(repeats,list) and 2<=len(repeats)<=32,"Two to 32 distinct acquisitions required")
    proof=evidence(config["acquisition_evidence"],"distinct physical acquisitions and unchanged calibration evidence")
    limit=positive(config["max_pairwise_complex_delta"],"complex repeatability tolerance")
    values=[];masks=[];raw=[];digests=[];first=None;freq=None;reference=None
    for source in repeats:
        net,report=solve(dict(copy.deepcopy(base),dut=source),base_dir)
        digest=report["source_sha256"]["dut"]
        standards={k:v for k,v in report["source_sha256"].items() if k!="dut"}
        require(digest not in digests and digest not in standards.values(),
                "Repeated acquisition duplicates another DUT or calibration source")
        if first is None:
            first=report;freq=net.f.copy();reference=net.z0.copy()
            original_standards=standards
        else:
            require(standards==original_standards,"Calibration source changed between acquisitions")
            require(np.array_equal(net.f,freq) and np.array_equal(net.z0,reference)
                and report["original_indices"]==first["original_indices"]
                and report["original_points"]==first["original_points"],
                "Repeat acquisitions must share exact original grid and reference")
            require(report["coefficients"]==first["coefficients"],
                "Calibration coefficients changed between acquisitions")
        digests.append(digest)
        values.append(net.s)
        masks.append(report["valid"])
        ri=np.asarray(report["raw_dut_ri"])
        raw.append(ri[...,0]+1j*ri[...,1])
    stack=np.asarray(values);raw=np.asarray(raw)
    valid=np.asarray(masks,dtype=bool).all(axis=0)
    count=len(freq)
    # O(repeats^2 * points) time but O(points * ports^2) extra storage:
    # no allocation of a full pairwise repeat-by-repeat frequency tensor.
    raw_peak=np.zeros_like(raw[0].real)
    corrected_peak=np.zeros_like(raw_peak)
    for i in range(len(repeats)):
        for j in range(i):
            np.maximum(raw_peak,np.abs(raw[i]-raw[j]),out=raw_peak)
            corrected_peak[valid]=np.maximum(corrected_peak[valid],np.abs(stack[i,valid]-stack[j,valid]))
    mean=stack[:,valid].mean(axis=0)
    rms=np.sqrt(np.mean(np.abs(stack[:,valid]-mean)**2,axis=0))
    require(np.isfinite(mean).all() and np.isfinite(rms).all()
        and np.isfinite(corrected_peak[valid]).all(),"Nonfinite repeatability statistics")
    mask_array=np.asarray(masks,dtype=bool)
    rows=[];cursor=0
    for i,ok in enumerate(valid):
        row=dict(frequency_Hz=float(freq[i]),original_index=first["original_indices"][i],
                 valid_acquisitions=int(mask_array[:,i].sum()),
                 raw_pairwise_max=raw_peak[i].tolist(),status="invalid",
                 corrected_pairwise_max=None,corrected_rms_about_mean=None,corrected_mean_ri=None)
        if ok:
            row.update(status="pass" if corrected_peak[i].max()<=limit else "fail",
                corrected_pairwise_max=corrected_peak[i].tolist(),
                corrected_rms_about_mean=rms[cursor].tolist(),
                corrected_mean_ri=complex_json(mean[cursor]))
            cursor+=1
        rows.append(row)
    passed=sum(r["status"]=="pass" for r in rows)
    return dict(method=base["method"],acquisitions=len(repeats),dut_sha256=digests,
        calibration_source_sha256=original_standards,acquisition_evidence=proof,
        points=count,jointly_valid=int(valid.sum()),passed=passed,full_pass=passed==count,
        max_allowed_pairwise_complex_delta=limit,
        raw_max_pairwise_complex_delta=float(raw_peak.max()),
        corrected_max_pairwise_complex_delta=float(corrected_peak[valid].max()) if valid.any() else None,
        corrected_element_max_pairwise_delta=corrected_peak[valid].max(axis=0).tolist() if valid.any() else None,
        corrected_element_rms_about_mean=np.sqrt(np.mean(rms**2,axis=0)).tolist() if valid.any() else None,
        reference_ohms=first["target_ohms"],rows=rows,physical_qualification=False,
        scope="Repeatability of declared acquisitions with common calibration; not absolute accuracy, traceability, uncertainty or a corrected aggregate DUT")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    report=run(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"repeatability.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    fields=list(report["rows"][0])
    with (args.output_directory/"repeatability.csv").open("x",encoding="utf-8",newline="") as stream:
        writer=csv.DictWriter(stream,fieldnames=fields);writer.writeheader()
        for row in report["rows"]:
            writer.writerow({k:json.dumps(v,allow_nan=False) if isinstance(v,list) else v for k,v in row.items()})
    if not report["full_pass"]:
        raise SystemExit("Repeatability gate refused; inspect diagnostic report")


if __name__=="__main__":
    main()
