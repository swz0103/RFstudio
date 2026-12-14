"""Local IEEE 370 SE NZC 2xThru workflow using scikit-rf 2.0.0.
Input: measured 2xThru and fixture-DUT-fixture S2P on identical grids.
No physical qualification is inferred from fixture self-deembedding.
"""
import argparse
import json
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration.deembedding import IEEEP370_SE_NZC_2xThru, IEEEP370_SE_ZC_2xThru
from calibration_engine import read_network, require, write_verified_touchstone

def solve(config, base=None):
    require(set(config) in ({"two_x_thru","fixture_dut_fixture"}, {"two_x_thru","fixture_dut_fixture","method"}), "Expected two measured S2P sources and optional method")
    method=config.get("method","nzc")
    require(method in ("nzc","zc"), "Select nzc or zc")
    thru, th = read_network(config["two_x_thru"],2,base)
    fdf, dh = read_network(config["fixture_dut_fixture"],2,base)
    require(th != dh, "DUT measurement must be distinct from 2xThru")
    require(np.array_equal(thru.f,fdf.f) and np.array_equal(thru.z0,fdf.z0),
            "Exact common frequency and reference impedance required")
    require(len(thru.f)>=3 and thru.f[0]>0, "Positive frequency grid required")
    step=np.diff(thru.f)
    require(np.allclose(step,step[0],rtol=1e-8,atol=0) and np.isclose(thru.f[0],step[0],rtol=1e-8,atol=0),
            "Uniform harmonic grid required; no implicit resampling")
    z0=float(thru.z0[0,0].real)
    engine=(IEEEP370_SE_NZC_2xThru(thru,z0=z0) if method=="nzc"
            else IEEEP370_SE_ZC_2xThru(thru,fdf,z0=z0))
    corrected=engine.deembed(fdf)
    residual=engine.deembed(thru)
    ideal=np.zeros_like(residual.s)
    ideal[:,0,1]=ideal[:,1,0]=1
    require(np.array_equal(corrected.f,fdf.f) and np.array_equal(corrected.z0,fdf.z0)
            and np.array_equal(residual.f,thru.f) and np.isfinite(corrected.s).all()
            and np.isfinite(residual.s).all(), "Invalid deembedding result")
    delta=np.max(np.abs(residual.s-ideal),axis=(1,2))
    report=dict(method=f"IEEE370-SE-{method.upper()}-2xThru",engine="scikit-rf",version=rf.__version__,
                source_sha256=dict(two_x_thru=th,fixture_dut_fixture=dh),
                frequency_Hz=fdf.f.tolist(),self_deembed_max_abs_delta=delta.tolist(),
                maximum_self_deembed_delta=float(delta.max()),
                physical_qualification=False,
                scope="Exploratory engineering result; self-deembedding is not independent DUT validation",
                impedance_correction_uses_fdf=method=="zc")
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
    write_verified_touchstone(corrected,args.output_directory,"exploratory-corrected")

if __name__=="__main__":
    main()
