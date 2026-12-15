"""Indirect VNA switch-term estimation from measured reciprocal two-ports.

Hatab, Gadringer and Bosch (2023), doi / preprint:
https://arxiv.org/abs/2306.07066
Use scikit-rf compute_switch_terms; no independently derived production solver.
Output ratios are indirect estimates, not direct receiver observations.
"""
import argparse,json
from pathlib import Path
import numpy as np
from skrf.calibration.calibration import compute_switch_terms
from calibration_engine import read_network,require,evidence,positive,complex_json,write_verified_touchstone

def estimate(config,base=None):
    required={"reciprocal_devices","reciprocity_evidence","acquisition_evidence","minimum_transmission","minimum_rank3_rcond"}
    require(isinstance(config,dict) and required<=set(config)<=required|{"maximum_nullspace_ratio","direct_verification"},"Invalid indirect switch-term settings")
    paths=config["reciprocal_devices"]
    require(isinstance(paths,list) and 3<=len(paths)<=16,"At least three distinct reciprocal devices required")
    rec=evidence(config["reciprocity_evidence"],"reciprocity evidence")
    acq=evidence(config["acquisition_evidence"],"same raw acquisition evidence")
    min_tx=positive(config["minimum_transmission"],"minimum raw transmission")
    min_rank=positive(config["minimum_rank3_rcond"],"minimum rank-three reciprocal condition")
    require(min_rank<1,"Rank-three reciprocal condition must be below one")
    limit=config.get("maximum_nullspace_ratio")
    if "maximum_nullspace_ratio" in config:
        limit=positive(limit,"maximum nullspace singular-value ratio")
        require(len(paths)>=4 and limit<1,"Nullspace ratio requires four or more devices and a threshold below one")
    loaded=[read_network(p,2,base) for p in paths]
    networks,hashes=zip(*loaded)
    require(len(set(hashes))==len(hashes),"Distinct reciprocal device source bytes required")
    n=networks[0];f=n.f;z=float(n.z0[0,0].real)
    require(all(np.array_equal(a.f,f) and np.all(a.z0==z) for a in networks),"Exact common original grid and reference required")
    # Standard-only conditioning diagnostics for the published system H.
    # This is NOT a second switch-term solver. Do not divide by zero or
    # substitute/interpolate any unidentifiable observation.
    s=np.stack([a.s for a in networks],axis=1)
    tx=np.minimum(abs(s[:,:,1,0]),abs(s[:,:,0,1])).min(axis=1)
    valid_tx=np.isfinite(tx)&(tx>=min_tx)
    indices=np.flatnonzero(valid_tx)
    rank3=np.full(len(f),np.nan);nullratio=np.full(len(f),np.nan)
    if len(indices):
        v=s[indices];r=v[:,:,0,1]/v[:,:,1,0]
        H=np.stack((-v[:,:,0,0]*r,-v[:,:,1,1],np.ones_like(r),r),axis=-1)
        singular=np.linalg.svd(H,compute_uv=False)
        rank3[indices]=singular[:,2]/singular[:,0]
        if len(networks)>=4:
            nullratio[indices]=np.divide(singular[:,3],singular[:,2],out=np.full(len(indices),np.inf),where=singular[:,2]>0)
    valid=valid_tx & np.isfinite(rank3)&(rank3>=min_rank)
    if limit is not None:valid &= np.isfinite(nullratio)&(nullratio<=limit)
    selected=np.flatnonzero(valid)
    terms=[np.full(len(f),np.nan+1j*np.nan,dtype=complex) for _ in range(2)]
    if len(selected):
        with np.errstate(divide="ignore",invalid="ignore",over="ignore"):
            estimated=compute_switch_terms([a[selected] for a in networks])
        for dest,term in zip(terms,estimated,strict=True):
            dest[selected]=term.s[:,0,0]
    valid &= np.isfinite(terms[0])&np.isfinite(terms[1])
    verification=None
    if "direct_verification" in config:
        v=config["direct_verification"]
        require(isinstance(v,dict) and set(v)=={"forward","reverse","max_abs_error","acquisition_evidence"},"Invalid direct switch verification settings")
        proof=evidence(v["acquisition_evidence"],"independent direct switch measurement evidence")
        tolerance=positive(v["max_abs_error"],"direct switch complex error tolerance")
        references=[read_network(v[k],1,base) for k in ("forward","reverse")]
        ref_nets,ref_hashes=zip(*references)
        require(len(set([*hashes,*ref_hashes]))==len(hashes)+2,"Direct switch reference must be distinct from estimation sources and other direction")
        require(all(np.array_equal(a.f,f) and np.all(a.z0==z) for a in ref_nets),"Direct switch reference requires exact original grid/reference metadata")
        observed=np.stack([a.s[:,0,0] for a in ref_nets],axis=1)
        delta=np.abs(np.stack(terms,axis=1)-observed)
        comparable=valid & np.isfinite(delta).all(axis=1)
        passed=comparable & (delta<=tolerance).all(axis=1)
        verification=dict(source_sha256=dict(zip(("forward","reverse"),ref_hashes)),acquisition_evidence=proof,
            max_allowed_error=tolerance,comparable_points=int(comparable.sum()),passed_points=int(passed.sum()),
            full_pass=bool(passed.all()),element_max_abs_error=[float(x) for x in delta[comparable].max(axis=0)] if comparable.any() else None,
            element_rms_abs_error=[float(x) for x in np.sqrt(np.mean(delta[comparable]**2,axis=0))] if comparable.any() else None,
            rows=[dict(original_index=i,frequency_Hz=float(hz),status="pass" if passed[i] else "fail" if comparable[i] else "unavailable",
                forward_reference_ri=complex_json(observed[i,0]),reverse_reference_ri=complex_json(observed[i,1]),
                forward_abs_error=float(delta[i,0]) if comparable[i] else None,reverse_abs_error=float(delta[i,1]) if comparable[i] else None)
                for i,hz in enumerate(f)],scope="Declared direct receiver measurements on exact original grid; no independent DUT or uncertainty certification")
    rows=[]
    def real(v):return float(v) if np.isfinite(v) else None
    for i,hz in enumerate(f):
        rows.append(dict(original_index=i,frequency_Hz=float(hz),valid=bool(valid[i]),
            minimum_transmission=real(tx[i]),rank3_rcond=real(rank3[i]),nullspace_ratio=real(nullratio[i]),
            forward_ri=complex_json(terms[0][i]) if valid[i] else None,
            reverse_ri=complex_json(terms[1][i]) if valid[i] else None))
    report=dict(method="indirect-reciprocal-switch-terms",engine="scikit-rf",source_sha256=list(hashes),
        frequency_Hz=f.tolist(),reference_ohms=z,reciprocity_evidence=rec,acquisition_evidence=acq,
        minimum_transmission=min_tx,minimum_rank3_rcond=min_rank,maximum_nullspace_ratio=limit,
        points=len(f),valid_points=int(valid.sum()),accepted=bool(valid.all() and (verification is None or verification["full_pass"])),rows=rows,
        physical_qualification=False,scope="Indirect reciprocal-device estimate; no direct receiver reference or uncertainty certification")
    if verification is not None:report["direct_verification"]=verification
    if not report["accepted"]:return None,report
    # Gamma is a measured wave ratio, not a renormalizable device impedance.
    # Match the raw input reference metadata without renormalizing the ratio.
    import skrf as rf
    result=[rf.Network(frequency=n.frequency,s=t[:,None,None],z0=z) for t in terms]
    return result,report

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("manifest",type=Path);p.add_argument("output_directory",type=Path)
    a=p.parse_args()
    require(a.manifest.stat().st_size<=128*1024,"Manifest too large")
    result,report=estimate(json.loads(a.manifest.read_text(encoding="utf-8")),a.manifest.resolve().parent)
    a.output_directory.mkdir(parents=True,exist_ok=False)
    (a.output_directory/"indirect-switch-terms.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if result is None:raise SystemExit("Indirect switch-term estimate refused; inspect conditioning diagnostics")
    for term,name in zip(result,("estimated-forward-switch","estimated-reverse-switch"),strict=True):
        write_verified_touchstone(term,a.output_directory,name)

if __name__=="__main__":
    main()
