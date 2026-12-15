"""Research-only frequency-dependent Load termination models.

Su et al., Front. Phys. (2021), DOI 10.3389/fphy.2020.595732,
Eq. (22): series R-L. Parallel R-C is the shunt-C / terminating-R
subset of the NIST StatistiCAL equivalent circuit (publisher URL below).
No native VNA coefficient mapping is claimed. Fit only characterized S1P.
"""
import argparse
import json
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.optimize import least_squares
from calibration_engine import require, evidence, positive, read_network, complex_json, write_verified_touchstone
from characterize_cal_kit import line

REFERENCES={
    "series-rl":"https://doi.org/10.3389/fphy.2020.595732",
    "parallel-rc":"https://www.nist.gov/system/files/documents/2017/05/09/StatistiCALAlgorithm.pdf",
}


def fit_load(config,base_dir=None):
    require(config.get("kind")=="load","Frequency-dependent model requires Load")
    model=config["load_network_model"]
    require(model in REFERENCES,"Unsupported Load circuit")
    require(set(config)=={"kind","load_network_model","source","band_hz",
        "max_abs_s_error","characterization_evidence","reference_plane_evidence",
        "offset_ps_loss_gohm_s_z0","fixed_offset_evidence",
        "load_bounds","load_initial","load_bounds_evidence"},
        "Explicit Load circuit configuration required")
    proof=evidence(config["characterization_evidence"],"independent characterization evidence")
    plane=evidence(config["reference_plane_evidence"],"reference plane evidence")
    offset_proof=evidence(config["fixed_offset_evidence"],"fixed offset evidence")
    bounds_proof=evidence(config["load_bounds_evidence"],"circuit bound evidence")
    n,digest=read_network(config["source"],1,base_dir)
    band=config["band_hz"]
    require(isinstance(band,list) and len(band)==2 and all(type(v) in (float,int)
        and np.isfinite(v) for v in band),"Explicit finite band required")
    lo,hi=band
    require(0<lo<hi and n.f[0]<=lo<=hi<=n.f[-1],"Invalid characterized frequency band")
    ix=np.flatnonzero((n.f>=lo)&(n.f<=hi))
    require(len(ix)>=8,"At least eight characterized frequency points required")
    limit=positive(config["max_abs_s_error"],"complex S tolerance")
    require(limit<1,"Tolerance must be below unity")
    f=n.f[ix]; observed=n.s[ix]
    freq=rf.Frequency.from_f(f,unit="hz")
    z=float(n.z0[0,0].real)
    offset=np.asarray(config["offset_ps_loss_gohm_s_z0"],float)
    require(offset.shape==(3,),"Three explicit offset parameters required")
    fixture=line(freq,offset,z)
    bounds=np.asarray(config["load_bounds"],float)
    initial=np.asarray(config["load_initial"],float)
    require(bounds.shape==(2,2) and initial.shape==(2,) and np.isfinite(bounds).all()
        and np.isfinite(initial).all() and np.all(bounds[0]<bounds[1])
        and np.all(initial>=bounds[0]) and np.all(initial<=bounds[1])
        and bounds[0,0]>0 and bounds[0,1]>=0,
        "Explicit positive resistance and nonnegative reactance parameter bounds required")
    # Scaled fit coordinates: resistance in ohms, L in pH or C in fF.
    scale=np.maximum(np.abs(initial),1.)
    train=np.arange(len(f))%2==0
    hold=~train

    def evaluate(x,mask):
        resistance,reactive=x*scale
        omega=2*np.pi*f[mask]
        impedance=(resistance+1j*omega*reactive*1e-12 if model=="series-rl"
                   else 1/(1/resistance+1j*omega*reactive*1e-15))
        termination=rf.Network(frequency=rf.Frequency.from_f(f[mask],unit="hz"),
            s=((impedance-z)/(impedance+z))[:,None,None],z0=z)
        return rf.network.connect(fixture[mask],1,termination,0).s

    def residual(x):
        d=(evaluate(x,train)-observed[train]).ravel()
        return np.r_[d.real,d.imag]
    opt=least_squares(residual,initial/scale,bounds=(bounds[0]/scale,bounds[1]/scale),
        method="trf",jac="3-point",x_scale="jac",ftol=1e-12,gtol=1e-12,xtol=1e-12,max_nfev=300)
    modeled=evaluate(opt.x,slice(None))
    require(np.isfinite(modeled).all(),"Nonfinite model")
    error=np.abs(modeled-observed)
    sv=np.linalg.svd(opt.jac,compute_uv=False)
    rank=int(np.sum(sv>sv[0]*max(opt.jac.shape)*np.finfo(float).eps)) if len(sv) else 0
    rcond=float(sv[-1]/sv[0]) if len(sv) and sv[0]>0 else 0.
    maximum=float(error.max())
    reasons=[]
    if not opt.success:reasons.append("solver-not-converged")
    if rank!=2 or rcond<np.sqrt(np.finfo(float).eps):reasons.append("ill-conditioned-scaled-jacobian")
    if maximum>limit:reasons.append("complex-model-error-exceeds-tolerance")
    r,x=opt.x*scale
    params={"R_ohm":float(r),"L_H" if model=="series-rl" else "C_F":float(x*(1e-12 if model=="series-rl" else 1e-15))}
    report=dict(kind="load",load_network_model=model,model_reference=REFERENCES[model],
        source_sha256=digest,referenceZ0=z,frequency_Hz=f.tolist(),original_indices=ix.tolist(),
        characterization_evidence=proof,reference_plane_evidence=plane,fixed_offset_evidence=offset_proof,
        load_bounds_evidence=bounds_proof,load_bounds=bounds.tolist(),load_initial=initial.tolist(),
        offset_ps_loss_gohm_s_z0=offset.tolist(),parametersSI=params,
        accepted=not reasons,rejection_reasons=reasons,solver_success=bool(opt.success),
        jacobian_rank=rank,jacobian_rcond=rcond,nfev=int(opt.nfev),
        train_points=int(train.sum()),holdout_points=int(hold.sum()),
        train_max=float(error[train].max()),holdout_max=float(error[hold].max()),
        maxError=maximum,maxAllowedError=limit,rmsError=float(np.sqrt(np.mean(error**2))),
        observed_ri=complex_json(observed),modeled_ri=complex_json(modeled),
        physical_parameter_status="NOT_INDEPENDENTLY_VALIDATED",
        instrument_entry_status="DATA_BASED_ONLY_NO_NATIVE_MAPPING",
        scope="Passive lumped circuit research hypothesis; fixed offset; interleaved characterization holdout; no DUT-based fitting or physical qualification")
    return rf.Network(frequency=freq,s=modeled,z0=z),report


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    config=json.loads(args.manifest.read_text(encoding="utf-8"))
    model,report=fit_load(config,args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"load-model.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if not report["accepted"]:
        raise SystemExit("Load circuit model refused; retain original characterized S1P.")
    # This file represents a fitted network, not the original measurement.
    # No native instrument coefficients are exported by this research CLI.
    write_verified_touchstone(model,args.output_directory,"fitted-load-model")


if __name__=="__main__":
    main()
