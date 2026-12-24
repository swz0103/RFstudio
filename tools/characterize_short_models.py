"""Research-only characterized Offset Short model comparison.

Keysight 5989-4840 terminated transmission-line/inductance model; constant
resistance plus inductance and a two-section offset are exploratory passive
equivalent networks, not native coefficient definitions. No DUT fitting.
"""
import argparse
import json
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.optimize import differential_evolution
from calibration_engine import read_network, require, complex_json
from characterize_cal_kit import library_line

REFERENCE="https://www.keysight.com/tw/zh/assets/7018-01375/application-notes/5989-4840.pdf"

def _parameters(f,lo,hi,model,x):
    delay,loss,z1=x[:3]
    resistance=0.;inductance=0.;sections=[[delay,loss,z1]]
    if model=="inductive":inductance=x[3]
    elif model=="series-rl":resistance,inductance=x[3:5]
    elif model=="linear-inductance":inductance=x[3]+(x[4]-x[3])*(f-lo)/(hi-lo)
    elif model=="two-section-rl":
        resistance,inductance=x[3:5]
        sections=[[delay/2,loss,z1],[delay/2,loss,x[5]]]
    return sections,resistance,inductance

def _fast(f,z,lo,hi,model,x):
    sections,resistance,inductance=_parameters(f,lo,hi,model,x)
    impedance=resistance+1j*2*np.pi*f*inductance*1e-12
    term=(impedance-z)/(impedance+z)
    # Cascade the terminated lines from the far end toward the reference plane.
    for delay,loss,zoff in reversed(sections):
        if delay==0:continue
        t=delay*1e-12;omega=2*np.pi*f
        r=loss*1e9*t*np.sqrt(f/1e9)
        series=r+1j*(omega*t*zoff+r);shunt=1j*omega*t/zoff
        gamma=np.sqrt(series*shunt);zc=np.sqrt(series/shunt)
        propagation=np.exp(-gamma);rho=(zc-z)/(zc+z)
        den=1-rho*rho*propagation*propagation
        a=rho*(1-propagation*propagation)/den;b=(1-rho*rho)*propagation/den
        term=a+b*b*term/(1-a*term)
    return term

def compare(config,base=None):
    require(isinstance(config,dict) and config.get("short_model_comparison") is True and config.get("kind")=="short"
        and {"short_model_comparison","kind","source"}<=set(config)<={"short_model_comparison","kind","source","band_hz"},
        "Expected automatic Offset Short comparison job")
    n,digest=read_network(config["source"],1,base)
    indices=np.flatnonzero(n.f>0)
    if "band_hz" in config:
        band=config["band_hz"]
        require(isinstance(band,list) and len(band)==2 and all(type(v) in (int,float) and np.isfinite(v) for v in band)
            and n.f[0]<=band[0]<band[1]<=n.f[-1],"Invalid explicit band")
        indices=indices[(n.f[indices]>=band[0])&(n.f[indices]<=band[1])]
    require(12<=len(indices)<=4096,"Comparison needs 12–4096 original positive frequency knots")
    f=n.f[indices];obs=n.s[indices,0,0];z=float(n.z0[0,0].real);lo=float(f[0]);hi=float(f[-1])
    training=np.arange(len(f))%3!=1;training[-1]=True
    # Fixed, disclosed passive numeric envelopes; not measured physical bounds.
    common=[(0.,500.),(0.,20.),(.7*z,1.5*z)]
    limits={"ideal-short":common,"inductive":common+[(0.,100.)],
        "series-rl":common+[(0.,5.),(0.,100.)],
        "linear-inductance":common+[(0.,100.),(0.,100.)],
        "two-section-rl":common+[(0.,5.),(0.,100.),(.7*z,1.5*z)]}
    candidates=[]
    for model,bounds in limits.items():
        def objective(x):
            with np.errstate(all="ignore"):
                prediction=_fast(f[training],z,lo,hi,model,x)
                return float(np.max(abs(prediction-obs[training]))) if np.isfinite(prediction).all() else 1e6
        opt=differential_evolution(objective,bounds,popsize=15,maxiter=260,seed=42,tol=1e-9,polish=False,workers=1)
        parameters=[float(v) for v in opt.x]
        sections,resistance,inductance=_parameters(f,lo,hi,model,parameters)
        freq=rf.Frequency.from_f(f,unit="hz")
        impedance=resistance+1j*2*np.pi*f*inductance*1e-12
        termination=rf.Network(frequency=freq,s=np.broadcast_to((impedance-z)/(impedance+z),(len(f),))[:,None,None],z0=z)
        network=termination
        for section in reversed(sections):network=rf.network.connect(library_line(freq,section,z),1,network,0)
        response=network.s[:,0,0]
        delta=float(np.max(abs(response-_fast(f,z,lo,hi,model,parameters))))
        require(np.isfinite(response).all() and delta<=1e-10,"Independent scikit-rf terminated cascade mismatch")
        err=abs(response-obs);tr=float(err[training].max());hold=float(err[~training].max())
        lvals=np.broadcast_to(np.asarray(inductance,float),(len(f),))
        candidates.append(dict(model=model,reference=REFERENCE,sections_ps_loss_gohm_s_z0=sections,
            termination_R_ohm=float(resistance),termination_L_H_at_band_ends=[float(lvals[0]*1e-12),float(lvals[-1]*1e-12)],
            bounds=bounds,training_max=tr,holdout_max=hold,maxError=float(err.max()),numerical_gate=bool(tr<=.01 and hold<=.01),
            independent_solver_max_delta=delta,nfev=int(opt.nfev),search_converged=bool(opt.success),
            modeled_ri=complex_json(response),worst_original_index=int(indices[np.argmax(err)]),
            physical_qualification="NOT_ESTABLISHED"))
    best=min(candidates,key=lambda r:r["training_max"])
    return dict(format="RF Studio Offset Short Research Comparison",version=1,kind="short",
        source_sha256=digest,referenceZ0=z,original_indices=indices.tolist(),frequency_Hz=f.tolist(),observed_ri=complex_json(obs),
        training_indices=indices[training].tolist(),holdout_indices=indices[~training].tolist(),candidates=candidates,
        selected_model=best["model"],maxAllowedError=.01,selection_basis="Original training minimax only; holdout not used to choose",
        numerical_status="NUMERICAL_CANDIDATE_ONLY" if best["numerical_gate"] else "MODEL_REJECTED_RETAIN_ORIGINAL",
        physical_qualification="NOT_ESTABLISHED",export_policy="DIAGNOSTIC_JSON_ONLY_NO_SNP_OR_INSTRUMENT_PARAMETERS",
        scope="Passive research equivalents within the explicit original positive-frequency band; no claimed uniqueness or native coefficient mapping. Numeric delay search capped at 500 ps; longer offsets require independent bounds.")

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("manifest",type=Path);p.add_argument("output",type=Path);args=p.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    report=compare(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output.mkdir(parents=True,exist_ok=False)
    (args.output/"short-model-comparison.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")

if __name__=="__main__":main()
