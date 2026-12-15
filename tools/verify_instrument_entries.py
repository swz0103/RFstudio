"""Check actual manually entered Keysight coefficient values against characterized SnP.

No optimizer, inferred precision, instrument communication or automatic approval.
The entered numbers are explicitly supplied in the documented display units.
Use the instrument's readback values if available; this tool does not read hardware.
"""
import argparse
import csv
import json
from pathlib import Path
import numpy as np
from calibration_engine import require, evidence, positive, read_network, complex_json, write_verified_touchstone
from characterize_cal_kit import (instrument_entry_rows, reconstruct_instrument_entries,
    PNA_REFERENCE, PXIE_STANDARDS_REFERENCE, PXIE_LOAD_PROFILE, PXIE_FIXED_LOAD_PROFILE)

COEFFICIENT_PROFILE="keysight-pxie-coefficients"


def evaluate(config,base_dir=None):
    required={"kind","source","band_hz","max_abs_s_error","characterization_evidence",
        "reference_plane_evidence","instrument_profile","instrument_profile_evidence",
        "entry_evidence","entries"}
    require(isinstance(config,dict) and set(config)==required,"Explicit entered coefficient manifest required")
    kind=config["kind"];profile=config["instrument_profile"]
    require(kind in ("open","short","load","thru"),"Unsupported standard kind")
    require(profile in (PXIE_LOAD_PROFILE,PXIE_FIXED_LOAD_PROFILE) if kind=="load"
        else profile==COEFFICIENT_PROFILE,"Unsupported instrument profile for standard kind")
    proof=evidence(config["characterization_evidence"],"independent characterization evidence")
    plane=evidence(config["reference_plane_evidence"],"reference plane evidence")
    profile_proof=evidence(config["instrument_profile_evidence"],"instrument model/firmware and field availability evidence")
    entry_proof=evidence(config["entry_evidence"],"actual entered values or explicitly declared rounding-study evidence")
    n,sha=read_network(config["source"],2 if kind=="thru" else 1,base_dir)
    band=config["band_hz"]
    require(isinstance(band,list) and len(band)==2 and all(type(v) in (int,float) and np.isfinite(v) for v in band),
        "Explicit finite band required")
    lo,hi=band
    require(0<lo<hi and n.f[0]<=lo and hi<=n.f[-1],"Band outside original characterized data")
    ix=np.flatnonzero((n.f>=lo)&(n.f<=hi))
    require(len(ix)>=8,"At least eight original positive frequency points required")
    limit=positive(config["max_abs_s_error"],"complex S error tolerance")
    require(limit<1,"Complex S tolerance must be below one")
    z=float(n.z0[0,0].real)
    fields={"Offset Delay","Offset Loss","Offset Z0"}
    names=([f"C{i}" for i in range(4)] if kind=="open" else [f"L{i}" for i in range(4)] if kind=="short"
        else ["loadRealOhm","loadImagOhm"] if profile==PXIE_LOAD_PROFILE else [])
    fields.update(names)
    entries=config["entries"]
    require(isinstance(entries,dict) and set(entries)==fields and
        all(type(v) in (int,float) and np.isfinite(v) for v in entries.values()),
        "Exactly the documented finite display fields required; no missing or extra coefficients")
    offset=[entries[k] for k in ("Offset Delay","Offset Loss","Offset Z0")]
    require(offset[0]>=0 and offset[1]>=0 and offset[2]>0,"Invalid entered offset")
    if profile==PXIE_FIXED_LOAD_PROFILE:
        require(offset==[0.,0.,z],"This profile covers only the default zero-offset ideal Fixed Load")
    if profile==PXIE_LOAD_PROFILE:
        require(entries["loadRealOhm"]>=0,"Negative resistance is not a passive Load")
    # Use the same canonical display-unit definitions as the fitting engine.
    # Preserve the actual entered display values; do not fit or infer digits.
    template=instrument_entry_rows(kind,offset,{k:0. for k in names},profile)
    rows=[]
    for field in template:
        v=float(entries[field["parameter"]])
        si=v*field["display_multiplier_to_si"]
        require(np.isfinite(si),"Entered SI value overflow")
        rows.append(dict(field,entry_value=v,si_value=si))
    selected=n[ix]
    model=reconstruct_instrument_entries(kind,selected.frequency,z,rows)
    require(np.array_equal(model.f,selected.f) and np.array_equal(model.z0,selected.z0)
        and np.isfinite(model.s).all(),"Entered coefficient reconstruction failed")
    errors=np.abs(model.s-selected.s)
    require(np.isfinite(errors).all(),"Nonfinite residual")
    peak=errors.max(axis=(1,2))
    accepted=peak<=limit
    report=dict(kind=kind,engine="entered-values-evaluation:no-optimizer",source_sha256=sha,
        instrument_profile=profile,instrument_profile_evidence=profile_proof,entry_evidence=entry_proof,
        characterization_evidence=proof,reference_plane_evidence=plane,referenceZ0=z,
        frequency_Hz=selected.f.tolist(),original_indices=ix.tolist(),band_hz=list(band),
        points=len(ix),passed_points=int(accepted.sum()),accepted=bool(accepted.all()),
        maxError=float(peak.max()),rmsError=float(np.sqrt(np.mean(errors**2))),maxAllowedError=limit,
        element_max_abs_error=errors.max(axis=0).tolist(),nfev=0,
        entries=rows,reference=PNA_REFERENCE,standards_reference=PXIE_STANDARDS_REFERENCE,
        firmware_compatibility="NOT_VERIFIED",physical_qualification=False,
        scope="Explicit entered display values evaluated against characterized samples; no actual instrument communication or independent DUT accuracy certification",
        rows=[dict(original_index=int(i),frequency_Hz=float(f),status="pass" if ok else "fail",
            max_abs_error=float(p),element_abs_error=e.tolist(),
            measured_ri=complex_json(m),modeled_ri=complex_json(v))
            for i,f,ok,p,e,m,v in zip(ix,selected.f,accepted,peak,errors,selected.s,model.s)])
    return model,report


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    config=json.loads(args.manifest.read_text(encoding="utf-8"))
    model,report=evaluate(config,args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"instrument-entry-verification.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    fields=list(report["rows"][0])
    with (args.output_directory/"instrument-entry-verification.csv").open("x",encoding="utf-8",newline="") as stream:
        writer=csv.DictWriter(stream,fieldnames=fields);writer.writeheader()
        for row in report["rows"]:
            writer.writerow({k:json.dumps(v,allow_nan=False) if isinstance(v,list) else v for k,v in row.items()})
    if not report["accepted"]:
        raise SystemExit("Entered values exceed tolerance; no model Touchstone exported")
    write_verified_touchstone(model,args.output_directory,"verified-entered-model")


if __name__=="__main__":
    main()
