"""Research-only Thru comparison on original characterized S2P.
Keysight 5989-4840 offset line convention (delay, skin-effect loss, Z0).
A cascade of two equal-delay sections is an exploratory distributed model,
not a native single-section instrument coefficient representation.
"""
import argparse
import json
from pathlib import Path
import numpy as np
from scipy.optimize import differential_evolution
import skrf as rf
from calibration_engine import read_network, require, complex_json
from characterize_cal_kit import library_line

REFERENCE="https://www.keysight.com/tw/zh/assets/7018-01375/application-notes/5989-4840.pdf"

def _sections(model,x,z):
    if model=="matched-lossless":return [[x[0],0.,z]]
    if model=="uniform-lossy":return [list(x)]
    return [[x[0]/2,x[1],x[2]],[x[0]/2,x[1],x[3]]]

def _fast(f,z,sections):
    # Standard transmission-line ABCD conversion; independently reconstruct
    # with scikit-rf DistributedCircuit and cascades after optimization.
    a=np.broadcast_to(np.eye(2,dtype=complex),(len(f),2,2)).copy()
    for delay,loss,zoff in sections:
        if delay==0:continue
        t=delay*1e-12;w=2*np.pi*f
        r=loss*1e9*t*np.sqrt(f/1e9)
        series=r+1j*(w*t*zoff+r);shunt=1j*w*t/zoff
        gamma=np.sqrt(series*shunt);zc=np.sqrt(series/shunt)
        sec=np.empty_like(a);sec[:,0,0]=sec[:,1,1]=np.cosh(gamma)
        sec[:,0,1]=zc*np.sinh(gamma);sec[:,1,0]=np.sinh(gamma)/zc
        a=a@sec
    A,B,C,D=a[:,0,0],a[:,0,1]/z,a[:,1,0]*z,a[:,1,1]
    den=A+B+C+D
    s=np.empty_like(a);s[:,0,0]=(A+B-C-D)/den;s[:,1,1]=(-A+B-C+D)/den
    s[:,1,0]=s[:,0,1]=2/den
    return s

def compare(config,base=None):
    require(isinstance(config,dict) and config.get("thru_model_comparison") is True and config.get("kind")=="thru"
        and {"thru_model_comparison","kind","source"}<=set(config)<={"thru_model_comparison","kind","source","band_hz"},"Expected automatic Thru comparison job")
    n,digest=read_network(config["source"],2,base)
    indices=np.flatnonzero(n.f>0)
    if "band_hz" in config:
        band=config["band_hz"]
        require(isinstance(band,list) and len(band)==2 and all(type(v) in (int,float) and np.isfinite(v) for v in band)
            and n.f[0]<=band[0]<band[1]<=n.f[-1],"Invalid explicit band")
        indices=indices[(n.f[indices]>=band[0])&(n.f[indices]<=band[1])]
    require(12<=len(indices)<=4096,"Comparison requires 12–4096 original positive frequency knots")
    f=n.f[indices];obs=n.s[indices];z=float(n.z0[0,0].real)
    training=np.arange(len(f))%3!=1;training[-1]=True
    # Both directions and both reflections contribute to the objective.
    # Prediction symmetry imposes an unavoidable lower bound (triangle inequality).
    asym=abs(obs[:,0,0]-obs[:,1,1])/2
    nonrecip=abs(obs[:,1,0]-obs[:,0,1])/2
    floor=np.maximum(asym,nonrecip)
    bounds={"matched-lossless":[(0.,500.)],"uniform-lossy":[(0.,500.),(0.,20.),(.7*z,1.5*z)],
        "two-section":[(0.,500.),(0.,20.),(.7*z,1.5*z),(.7*z,1.5*z)]}
    candidates=[]
    for model,limits in bounds.items():
        def objective(x):
            with np.errstate(all="ignore"):
                trial=_fast(f[training],z,_sections(model,x,z))
                return float(np.max(abs(trial-obs[training]))) if np.isfinite(trial).all() else 1e6
        opt=differential_evolution(objective,limits,popsize=15,maxiter=240,seed=23,tol=1e-9,polish=False,workers=1)
        sections=_sections(model,[float(v) for v in opt.x],z)
        freq=rf.Frequency.from_f(f,unit="hz");independent=library_line(freq,sections[0],z)
        for sec in sections[1:]:independent=independent**library_line(freq,sec,z)
        modeled=independent.s
        discrepancy=float(np.max(abs(_fast(f,z,sections)-modeled)))
        require(np.isfinite(modeled).all() and discrepancy<=1e-10,"Independent scikit-rf cascade mismatch")
        error=abs(modeled-obs);tr=float(error[training].max());hold=float(error[~training].max())
        lower=nonrecip if model=="two-section" else floor
        require(np.all(error.max(axis=(1,2))+1e-10>=lower),"Model error below theoretical lower bound")
        candidates.append(dict(model=model,reference=REFERENCE,sections_ps_loss_gohm_s_z0=sections,bounds=limits,
            training_max=tr,holdout_max=hold,maxError=float(error.max()),numerical_gate=bool(tr<=.01 and hold<=.01),
            unavoidable_training_floor=float(lower[training].max()),unavoidable_holdout_floor=float(lower[~training].max()),
            independent_solver_max_delta=discrepancy,nfev=int(opt.nfev),search_converged=bool(opt.success),
            modeled_ri=complex_json(modeled),physical_qualification="NOT_ESTABLISHED"))
    best=min(candidates,key=lambda c:c["training_max"])
    return dict(format="RF Studio Thru Research Comparison",version=1,kind="thru",source_sha256=digest,referenceZ0=z,
        original_indices=indices.tolist(),frequency_Hz=f.tolist(),training_indices=indices[training].tolist(),
        holdout_indices=indices[~training].tolist(),observed_ri=complex_json(obs),maxAllowedError=.01,
        selected_model=best["model"],selection_basis="training minimax across S11 S21 S12 S22; no holdout selection",
        symmetry_floor_by_frequency=asym.tolist(),reciprocity_floor_by_frequency=nonrecip.tolist(),candidates=candidates,
        numerical_status="NUMERICAL_CANDIDATE_ONLY" if best["numerical_gate"] else "MODEL_REJECTED_RETAIN_ORIGINAL",
        physical_qualification="NOT_ESTABLISHED",export_policy="DIAGNOSTIC_JSON_ONLY_NO_SNP_OR_INSTRUMENT_PARAMETERS",
        scope="Exploratory bounded single uniform line or equal-delay asymmetric two-section cascade; parameters not uniquely or physically established.")

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("manifest",type=Path);p.add_argument("output",type=Path);args=p.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    report=compare(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output.mkdir(parents=True,exist_ok=False)
    (args.output/"thru-model-comparison.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")

if __name__=="__main__":main()
