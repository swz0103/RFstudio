"""Four-port single-ended to mixed-mode analysis using scikit-rf.
Canonical output order D1,D2,C1,C2; no physical calibration claim.
"""
import argparse
import json
from pathlib import Path
import numpy as np
import skrf as rf
from calibration_engine import read_network, require

def solve(source, port_order, base=None):
    orders={"first":[0,2,1,3],"second":[0,1,2,3],"third":[0,1,3,2]}
    require(port_order in orders,"Explicit supported port order required")
    network,digest=read_network(source,4,base)
    canonical=network.copy()
    canonical.renumber(orders[port_order],list(range(4)))
    mixed=canonical.copy()
    mixed.se2gmm(p=2)
    require(np.isfinite(mixed.s).all() and np.isfinite(mixed.z0).all(),"Nonfinite mixed-mode result")
    restored=mixed.copy()
    restored.gmm2se(p=2,z0_se=canonical.z0.copy())
    delta=float(np.max(np.abs(restored.s-canonical.s)))
    require(np.array_equal(restored.f,canonical.f) and delta<=1e-10,"Mixed-mode roundtrip failed")
    def ri(x):
        return np.stack((x.real,x.imag),axis=-1).tolist()
    return dict(engine="scikit-rf",version=rf.__version__,source_sha256=digest,
        input_port_order=port_order,output_port_order=["D1","D2","C1","C2"],
        frequency_Hz=mixed.f.tolist(),reference_impedance_ri=ri(mixed.z0),
        SDD_ri=ri(mixed.s[:,:2,:2]),SDC_ri=ri(mixed.s[:,:2,2:]),
        SCD_ri=ri(mixed.s[:,2:,:2]),SCC_ri=ri(mixed.s[:,2:,2:]),
        roundtrip_maximum_complex_delta=delta,physical_qualification=False)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--port-order",required=True,choices=["first","second","third"])
    args=parser.parse_args()
    report=solve(str(args.source.resolve()),args.port_order)
    with args.output.open("x",encoding="utf-8") as out:
        json.dump(report,out,allow_nan=False)

if __name__=="__main__":
    main()
