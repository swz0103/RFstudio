"""Zero numeric configuration for a characterized Open/Short/Load/Thru.
This wrapper never claims a physical or firmware-qualified kit.
"""
import argparse,csv,json
from pathlib import Path
import numpy as np
import skrf as rf
from calibration_engine import read_network,require,write_verified_touchstone
from auto_characterize_cal_kit import automatic

def run(config,base,destination):
    require(isinstance(config,dict) and {"automatic_kit","kind","source"}<=set(config)<={"automatic_kit","kind","source","band_hz","reflection_minimax"}
        and config["automatic_kit"] is True,"Explicit automatic kit job required")
    kind=config["kind"]
    require(kind in ("open","short","load","thru"),"Select standard kind")
    source=config["source"]
    require(isinstance(source,dict) and set(source)=={"path","sha256"},"Hashed standard descriptor required")
    observed,digest=read_network(source,2 if kind=="thru" else 1,base)
    path=Path(base)/source["path"]
    band=config.get("band_hz")
    selected=observed.f>0
    if "band_hz" in config:
        require(isinstance(band,list) and len(band)==2
            and all(type(x) in (float,int) and np.isfinite(x) for x in band)
            and observed.f[0]<=band[0]<band[1]<=observed.f[-1],
            "Explicit band must lie within original SnP coverage")
        selected &= (observed.f>=band[0]) & (observed.f<=band[1])
    require(np.count_nonzero(selected)>=12,"At least 12 original positive frequency points required")
    require(type(config.get("reflection_minimax",False)) is bool,"Explicit boolean reflection minimax option required")
    report=automatic(kind,path,_band=band,_reflection_minimax=config.get("reflection_minimax",False))
    report["reflection_minimax_requested"]=config.get("reflection_minimax",False)
    report["automatic_requested_band_hz"]=band
    require(report["source_sha256"]==digest,"Source changed during fit")
    require(report["accepted"] is False and report["physical_parameter_status"]=="NOT_INDEPENDENTLY_VALIDATED",
        "Automatic candidate cannot be qualified")
    ix=np.asarray(report["original_indices"],int)
    require(np.array_equal(ix,np.flatnonzero(selected)) and np.array_equal(observed.f[ix],report["frequency_Hz"]),
        "Original positive frequency coverage required")
    modeled=np.asarray(report["modeled_ri"]);s=modeled[...,0]+1j*modeled[...,1]
    require(s.shape==observed.s[ix].shape and np.isfinite(s).all(),"Invalid candidate response")
    delta=np.abs(s-observed.s[ix])
    # Preserve a directly usable per-S-parameter error breakdown for a two-port Thru.
    report["measured_residual_by_s_parameter"]={
        f"S{row+1}{col+1}": {"max_abs_error":float(delta[:,row,col].max()),
                            "rms_abs_error":float(np.sqrt(np.mean(delta[:,row,col]**2)))}
        for row in range(s.shape[1]) for col in range(s.shape[2])}

    require(np.isclose(delta.max(),report["maxError"],rtol=1e-12,atol=1e-15),"Candidate residual mismatch")
    # Recheck the declared numerical acceptance against the measured grid.
    # A rejected candidate can have a small residual but fail other gates.
    limit=report["maxAllowedError"]
    require(type(limit) in (float,int) and np.isfinite(limit) and limit>0,
        "Invalid candidate residual limit")
    require(not report["candidate_fit_accepted"] or delta.max()<=limit,
        "Accepted candidate exceeds measured residual limit")
    destination=Path(destination);destination.mkdir(parents=True,exist_ok=False)
    report["physical_qualification"]=False
    report["workflow_status"]="EXPLORATORY_CANDIDATE" if report["candidate_fit_accepted"] else "MODEL_REJECTED_RETAIN_ORIGINAL"
    (destination/"automatic-kit.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    with (destination/"fit-diagnostics.csv").open("x",encoding="utf-8",newline="") as out:
        w=csv.writer(out);w.writerow(["original_index","frequency_Hz","max_abs_complex_error","within_tolerance"])
        for j,i in enumerate(ix):
            maximum=float(delta[j].max())
            w.writerow([int(i),float(observed.f[i]),maximum,maximum<=report["maxAllowedError"]])
    if not report["candidate_fit_accepted"]:return False
    model=rf.Network(frequency=observed[ix].frequency,s=s,z0=observed.z0[ix])
    write_verified_touchstone(model,destination,"exploratory-model")
    entries=report["instrument_entry"]
    # Research Load parameters have no native field mapping.
    if entries["mapping_status"]=="DOCUMENTED_DISPLAY_MULTIPLIERS" and entries["roundtrip"]["passed"]:
        with (destination/"exploratory-instrument-entry.csv").open("x",encoding="utf-8",newline="") as out:
            fields=["parameter","si_value","si_unit","display_multiplier_to_si","entry_value","entry_unit","mapping"]
            w=csv.DictWriter(out,fieldnames=fields);w.writeheader();w.writerows(entries["rows"])
    return True

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("manifest",type=Path);p.add_argument("output_directory",type=Path)
    a=p.parse_args();require(a.manifest.stat().st_size<=128*1024,"Manifest too large")
    if not run(json.loads(a.manifest.read_text(encoding="utf-8")),a.manifest.resolve().parent,a.output_directory):
        raise SystemExit("Automatic model rejected; retain original characterized SnP and inspect diagnostics")
