"""Four-port SOLT via scikit-rf MultiportCal; exploratory engineering only."""
import argparse
import json
import warnings
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import MultiportCal, SOLT
from calibration_engine import read_network, require, write_verified_touchstone, reflection_identifiability, compare_independent_dut, evidence

def solve(config,base=None):
    require({"dut","pairs","isolation"} <= set(config) <= {"dut","pairs","isolation","minimum_reflection_rcond","verification","reference_plane_evidence"},"Expected DUT, pairs and isolation")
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
    reflection_quality={}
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
        require(all(np.all(n.s[:,0,1]==0) and np.all(n.s[:,1,0]==0) for n in known[:-1]),
                f"{key}: known reflect standards must be isolated")
        valid,quality=reflection_identifiability(measured,known,2,1,config.get("minimum_reflection_rcond"))
        require(np.all(valid),f"{key}: unidentifiable reflection standards at {np.count_nonzero(~valid)} frequency points")
        reflection_quality[key]=quality
        cal_dict[(0,i-1)]=dict(method=SOLT,measured=measured,ideals=known,n_thrus=1)
    iso=config["isolation"]
    require(isinstance(iso,dict),"Explicit isolation policy required")
    if iso=={"state":"explicit-zero"}:
        isolation=None
    else:
        require(set(iso)=={"state","source"} and iso["state"]=="measured","Invalid isolation policy")
        isolation=load("isolation",iso["source"],4)
    cal=MultiportCal(cal_dict,isolation=isolation)
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        cal.run()
        corrected=cal.apply_cal(dut.copy())
    solver_warnings=[dict(category=w.category.__name__,message=str(w.message)) for w in caught]
    require(corrected.nports==4 and np.array_equal(corrected.f,dut.f)
            and np.array_equal(corrected.z0,dut.z0) and np.isfinite(corrected.s).all(),
            "Invalid corrected four-port network")
    verification=None
    if "verification" in config:
        evidence(config.get("reference_plane_evidence"),"calibration reference plane evidence")
        verification=compare_independent_dut(
            corrected,np.ones(len(corrected),dtype=bool),np.arange(len(corrected)),
            hashes,config["verification"],float(dut.z0[0,0].real),base)
    return corrected,dict(method="MultiportCal-SOLT",engine="scikit-rf",version=rf.__version__,
        source_sha256=hashes,frequency_Hz=dut.f.tolist(),isolation_state=iso["state"],
        common_port=1,physical_qualification=False,reflection_quality=reflection_quality,
        solver_warnings=solver_warnings,independent_dut_verification=verification,reference_plane_evidence=config.get("reference_plane_evidence"),
        scope="Common-port multiport error model; independent physical DUT validation required")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    corrected,report=solve(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    publish_result(corrected,report,args.output_directory)


def publish_result(corrected,report,destination):
    """Preserve diagnostics and refuse corrected S4P on failed requested DUT verification."""
    destination=Path(destination)
    (destination/"multiport-solt.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    verification=report["independent_dut_verification"]
    if verification is not None and not verification["full_pass"]:
        raise SystemExit("Requested DUT verification did not pass the entire selected grid; see multiport-solt.json. No corrected S4P.")
    return write_verified_touchstone(corrected,destination,"exploratory-corrected")

if __name__=="__main__":
    main()
