"""Local IEEE 370 SE/MM NZC/ZC 2xThru workflow using scikit-rf 2.0.0.
Input: measured 2xThru and fixture-DUT-fixture S2P or S4P on identical grids.
No physical qualification is inferred from fixture self-deembedding.
"""
import argparse
import csv
import json
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration.deembedding import (IEEEP370_SE_NZC_2xThru, IEEEP370_SE_ZC_2xThru,
    IEEEP370_MM_NZC_2xThru, IEEEP370_MM_ZC_2xThru)
from calibration_engine import read_network, require, write_verified_touchstone

def solve(config, base=None):
    required={"two_x_thru","fixture_dut_fixture"}
    require(required<=set(config) and set(config)<=required|{"method","port_order","verification","maximum_self_deembed_delta"}, "Invalid manifest")
    method=config.get("method","nzc")
    require(method in ("nzc","zc","mm-nzc","mm-zc"), "Select nzc, zc, mm-nzc or mm-zc")
    mixed=method.startswith("mm-")
    ports=4 if mixed else 2
    order=config.get("port_order")
    require((mixed and order in ("first","second","third")) or (not mixed and "port_order" not in config),
            "Explicit port_order required for mixed mode only")
    thru, th = read_network(config["two_x_thru"],ports,base)
    fdf, dh = read_network(config["fixture_dut_fixture"],ports,base)
    require(th != dh, "DUT measurement must be distinct from 2xThru")
    require(np.array_equal(thru.f,fdf.f) and np.array_equal(thru.z0,fdf.z0),
            "Exact common frequency and reference impedance required")
    require(len(thru.f)>=3 and thru.f[0]>0, "Positive frequency grid required")
    step=np.diff(thru.f)
    require(np.allclose(step,step[0],rtol=1e-8,atol=0) and np.isclose(thru.f[0],step[0],rtol=1e-8,atol=0),
            "Uniform harmonic grid required; no implicit resampling")
    z0=float(thru.z0[0,0].real)
    if not mixed:
        engine=(IEEEP370_SE_NZC_2xThru(thru,z0=z0) if method=="nzc"
                else IEEEP370_SE_ZC_2xThru(thru,fdf,z0=z0))
    if mixed:
        engine=(IEEEP370_MM_NZC_2xThru(thru,z0=z0,port_order=order) if method=="mm-nzc"
                else IEEEP370_MM_ZC_2xThru(thru,fdf,z0=z0,port_order=order))
    corrected=engine.deembed(fdf.copy())
    residual=engine.deembed(thru.copy())
    ideal=np.zeros_like(residual.s)
    pairs={"first":((0,1),(2,3)),"second":((0,2),(1,3)),"third":((0,3),(1,2))}[order] if mixed else ((0,1),)
    for a,b in pairs:
        ideal[:,a,b]=ideal[:,b,a]=1
    require(np.array_equal(corrected.f,fdf.f) and np.array_equal(corrected.z0,fdf.z0)
            and np.array_equal(residual.f,thru.f) and np.isfinite(corrected.s).all()
            and np.isfinite(residual.s).all(), "Invalid deembedding result")
    delta=np.max(np.abs(residual.s-ideal),axis=(1,2))
    report=dict(method=f"IEEE370-{method.upper() if mixed else 'SE-'+method.upper()}-2xThru",ports=ports,port_order=order,engine="scikit-rf",version=rf.__version__,
                source_sha256=dict(two_x_thru=th,fixture_dut_fixture=dh),
                frequency_Hz=fdf.f.tolist(),self_deembed_max_abs_delta=delta.tolist(),
                maximum_self_deembed_delta=float(delta.max()),
                physical_qualification=False,
                scope="Exploratory engineering result; self-deembedding is not independent DUT validation",
                impedance_correction_uses_fdf=method in ("zc","mm-zc"))
    if "maximum_self_deembed_delta" in config:
        limit=config["maximum_self_deembed_delta"]
        require(type(limit) in (float,int) and np.isfinite(limit) and limit>0,
                "Positive explicit self-deembedding tolerance required")
        report["self_deembed_gate"]=dict(maximum_allowed_delta=float(limit),
            valid=(delta<=limit).tolist(),full_pass=bool(np.all(delta<=limit)),
            scope="Fixture consistency only, not independent DUT accuracy")
    if "verification" in config:
        v=config["verification"]
        require(isinstance(v,dict) and set(v)=={"reference","maximum_complex_delta"}, "Invalid verification descriptor")
        limit=v["maximum_complex_delta"]
        require(isinstance(limit,(int,float)) and not isinstance(limit,bool) and np.isfinite(limit) and limit>0,
                "Positive explicit verification tolerance required")
        reference,rh=read_network(v["reference"],ports,base)
        require(rh not in (th,dh), "Independent reference must differ from fixture measurements")
        require(np.array_equal(reference.f,corrected.f) and np.array_equal(reference.z0,corrected.z0),
                "Independent reference must share exact grid and impedance")
        error=np.abs(corrected.s-reference.s)
        per_point=np.max(error,axis=(1,2))
        report["verification"]=dict(reference_sha256=rh,maximum_complex_delta=float(limit),
            maximum_observed_delta=float(per_point.max()),rms_complex_delta=float(np.sqrt(np.mean(error**2))),
            per_frequency_maximum=per_point.tolist(),valid=(per_point<=limit).tolist(),
            full_pass=bool(np.all(per_point<=limit)),
            scope="Numerical comparison; independent physical provenance must be established separately")
    return corrected,report

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    config=json.loads(args.manifest.read_text(encoding="utf-8"))
    corrected,report=solve(config,args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"deembedding.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    with (args.output_directory/"deembedding-diagnostics.csv").open("w",newline="",encoding="utf-8") as file:
        w=csv.writer(file)
        w.writerow(["original_index","frequency_Hz","self_deembed_max_abs_delta","self_deembed_pass",
            "independent_max_abs_delta","independent_pass"])
        check=report.get("verification");gate=report.get("self_deembed_gate")
        for i,f in enumerate(report["frequency_Hz"]):
            w.writerow([i,f,report["self_deembed_max_abs_delta"][i],gate["valid"][i] if gate else "",
                check["per_frequency_maximum"][i] if check else "",check["valid"][i] if check else ""])
    if "self_deembed_gate" in report and not report["self_deembed_gate"]["full_pass"]:
        raise SystemExit("Fixture consistency gate failed; no corrected Touchstone published")
    if "verification" in report and not report["verification"]["full_pass"]:
        raise SystemExit("Independent comparison failed; no corrected Touchstone published")
    write_verified_touchstone(corrected,args.output_directory,"exploratory-corrected")

if __name__=="__main__":
    main()
