"""Four-port SOLT via scikit-rf MultiportCal; exploratory engineering only."""
import argparse
import json
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import MultiportCal, SOLT
from calibration_engine import read_network, require, write_verified_touchstone

def solve(config,base=None):
    require(set(config)=={"dut","pairs","isolation"},"Expected DUT, pairs and isolation")
    dut,dh=read_network(config["dut"],4,base)
    hashes={"dut":dh}
    def load(role,source,ports):
        n,h=read_network(source,ports,base)
        require(h!=dh and np.array_equal(n.f,dut.f) and np.all(n.z0==dut.z0[0,0]),
                "Distinct standard and exact common frequency/reference required")
        hashes[role]=h
        return n
    pairs=config["pairs"]
    require(isinstance(pairs,dict) and set(pairs)=={"1-2","1-3","1-4"},
            "Explicit common port 1 star calibration required")
    cal_dict={}
    for i in (2,3,4):
        key=f"1-{i}"
        pair=pairs[key]
        require(set(pair)=={"measured","known"},"Expected measured and known standards")
        require(set(pair["measured"])==set(pair["known"])=={"open","short","load","thru"},
                "Explicit OSLT standards required for each pair")
        measured=[load(key+"-measured-"+k,pair["measured"][k],2) for k in ("open","short","load","thru")]
        known=[load(key+"-known-"+k,pair["known"][k],2) for k in ("open","short","load","thru")]
        require(len({hashes[key+"-measured-"+k] for k in ("open","short","load","thru")})==4,
                "Distinct measured standards required")
        cal_dict[(0,i-1)]=dict(method=SOLT,measured=measured,ideals=known,n_thrus=1)
    iso=config["isolation"]
    require(isinstance(iso,dict),"Explicit isolation policy required")
    if iso=={"state":"explicit-zero"}:
        isolation=None
    else:
        require(set(iso)=={"state","source"} and iso["state"]=="measured","Invalid isolation policy")
        isolation=load("isolation",iso["source"],4)
    cal=MultiportCal(cal_dict,isolation=isolation)
    cal.run()
    corrected=cal.apply_cal(dut.copy())
    require(corrected.nports==4 and np.array_equal(corrected.f,dut.f)
            and np.array_equal(corrected.z0,dut.z0) and np.isfinite(corrected.s).all(),
            "Invalid corrected four-port network")
    return corrected,dict(method="MultiportCal-SOLT",engine="scikit-rf",version=rf.__version__,
        source_sha256=hashes,frequency_Hz=dut.f.tolist(),isolation_state=iso["state"],
        common_port=1,physical_qualification=False,
        scope="Common-port multiport error model; independent physical DUT validation required")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    corrected,report=solve(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    write_verified_touchstone(corrected,args.output_directory,"exploratory-corrected")
    (args.output_directory/"multiport-solt.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")

if __name__=="__main__":
    main()
