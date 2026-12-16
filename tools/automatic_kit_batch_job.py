"""Hashed complete exploratory OSL/OSLT batch job on original measured grids."""
import argparse,json
from pathlib import Path
import numpy as np
from calibration_engine import read_network,require
from auto_kit_batch import batch,export_candidate_kit

def run(config,base,dest):
    require(isinstance(config,dict) and {"automatic_kit_batch","standards"}<=set(config)<={"automatic_kit_batch","standards","band_hz","reflection_minimax"} and config["automatic_kit_batch"] is True,
            "Explicit automatic kit batch required")
    standards=config["standards"]
    require(isinstance(standards,dict) and set(standards) in ({"open","short","load"},{"open","short","load","thru"}),"Exactly OSL or OSLT required")
    band=config.get("band_hz")
    if "band_hz" in config:
        require(isinstance(band,list) and len(band)==2 and all(type(x) in (int,float) and np.isfinite(x) for x in band) and 0<=band[0]<band[1],"Invalid explicit frequency band")
    common=None
    hashes=set()
    z=None
    cases=[]
    for kind in ("open","short","load","thru"):
        if kind not in standards:continue
        source=standards[kind]
        require(isinstance(source,dict) and set(source)=={"path","sha256"},"Expected hashed original")
        n,digest=read_network(source,2 if kind=="thru" else 1,base)
        require(digest not in hashes,"Distinct standard acquisitions required")
        hashes.add(digest)
        ix=n.f>0
        if band is not None:
            require(n.f[0]<=band[0]<band[1]<=n.f[-1],"Requested band outside a standard's original grid")
            ix &= (n.f>=band[0]) & (n.f<=band[1])
        require(int(ix.sum())>=12,"At least twelve positive points per standard required")
        require(np.isfinite(n.z0).all() and np.all(n.z0.imag==0) and np.all(n.z0==n.z0[0,0]) and n.z0[0,0].real>0,"Common positive real reference required")
        if z is None:z=float(n.z0[0,0].real)
        require(z==float(n.z0[0,0].real),"Reference impedance mismatch between standards")
        common=n.f[ix] if common is None else np.intersect1d(common,n.f[ix],assume_unique=True)
        cases.append(dict(kind=kind,source=source))
    require(len(common)>=12,"At least twelve exactly shared frequencies required; no interpolation")
    require(type(config.get("reflection_minimax",False)) is bool,"Explicit boolean reflection minimax option required")
    result=batch(cases,base,band=band,_reflection_minimax=config.get("reflection_minimax",False))
    eligible=all(c["status"]=="candidate-pass" for c in result["cases"])
    dest=Path(dest);dest.mkdir(parents=True,exist_ok=False)
    report=dict(**result,physical_qualification=False,requested_band_hz=band,
                reflection_minimax_requested=config.get("reflection_minimax",False),
                exact_common_frequency_Hz=common.tolist(),referenceZ0=z,
                complete_candidate_pass=eligible)
    (dest/"automatic-kit-batch.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if eligible:
        export_candidate_kit(result,dest/"exploratory-kit")
    return eligible

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("manifest",type=Path);p.add_argument("output_directory",type=Path)
    a=p.parse_args()
    require(a.manifest.stat().st_size<=128*1024,"Manifest too large")
    if not run(json.loads(a.manifest.read_text(encoding="utf-8")),a.manifest.resolve().parent,a.output_directory):
        raise SystemExit("One or more candidate fits failed; see batch report; no complete model kit exported")
