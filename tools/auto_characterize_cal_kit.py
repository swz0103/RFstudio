"""Zero-numeric-configuration exploratory kit characterization.

Input must already be calibrated at the intended reference plane.
Search limits are numerical heuristics, not independently measured bounds.
Never promote these candidates to qualified instrument parameters.
"""
import argparse
import json
from time import perf_counter
from pathlib import Path
import numpy as np
from calibration_engine import read_network, require, write_verified_touchstone
import skrf as rf
from characterize_cal_kit import fit


def identifiable(r):
    return (r["solver_success"] and r["jacobian_rank"] == r["parameter_count"]
            and r["jacobian_rcond"] >= np.sqrt(np.finfo(float).eps))


def select_order(reports, tolerance):
    """Choose the smallest identifiable model meeting selection tolerance.

    Never inspect final holdout or full-grid acceptance during selection.
    """
    return min(reports, key=lambda r: (not identifiable(r),
        r["selection_max"] > tolerance,
        r["settings"]["polynomial_order"] if r["selection_max"] <= tolerance else r["selection_max"],
        r["settings"]["polynomial_order"], r["parameter_count"], r["selection_max"]))


def automatic(kind, source, *, _band=None, _exhaustive_orders=False, _reflection_minimax=False):
    require(kind in ("open","short","load","thru"), "Select standard kind")
    n, digest = read_network(source, 2 if kind == "thru" else 1)
    positive_indices = np.flatnonzero(n.f > 0)
    if _band is not None:
        require(isinstance(_band,(list,tuple)) and len(_band)==2
                and all(type(x) in (float,int) and np.isfinite(x) for x in _band)
                and n.f[0]<=_band[0]<_band[1]<=n.f[-1], "Explicit band must lie within original SnP coverage")
        positive_indices = positive_indices[(n.f[positive_indices]>=_band[0]) & (n.f[positive_indices]<=_band[1])]
    f = n.f[positive_indices]
    require(len(f)>=12, "At least 12 positive frequency points required")
    # Seed from the same every-third-index training partition as the fitter.
    z = float(n.z0[0,0].real)
    # Numerical search envelope only; phase aliasing remains possible.
    delay_max = float(1e12/(2*np.max(np.diff(f))))
    require(np.isfinite(delay_max) and delay_max>0, "Invalid delay search envelope")
    seed_indices = positive_indices[::3]
    g = n.s[seed_indices,1,0] if kind=="thru" else n.s[seed_indices,0,0]
    slope = np.polyfit(f[::3]-f[0], np.unwrap(np.angle(g)), 1)[0]
    delay = float(np.clip(-slope*1e12/(2*np.pi*(1 if kind=="thru" else 2)),0,delay_max))
    bounds = [[0.,0.,z/10],[delay_max,1e4,z*10]]
    cfg = dict(kind=kind,source=dict(path=str(Path(source).resolve()),sha256=digest),
               characterization_evidence="Input assumed independently calibrated; not verified",
               reference_plane_evidence="Input reference plane assumed; not verified",
               band_hz=[float(f[0]),float(f[-1])],max_abs_s_error=0.01,
               offset_ps_loss_gohm_s_z0=[max(delay,delay_max*1e-8),1.,z])
    if kind=="thru":
        cfg["thru_bounds"]=bounds
    else:
        cfg["reflection_offset_fit"]=dict(bounds=bounds,bounds_evidence="Exploratory numerical search envelope; not independent physical bounds")
        if kind in ("open","short"):
            cfg["order"]=1
    cfg['partition_policy']='interleaved-three-way'
    cfg['multistart']=True
    refinement_job=None
    if kind in ("open", "short"):
        reports = []
        reflection_jobs = {}
        failures = []
        started=perf_counter();attempts=0;last_order=3
        for order in range(4):
            matched = dict(cfg, order=order,
                reflection_offset_fit=dict(bounds=[[0.,0.,z],[delay_max,1e4,z]],
                    bounds_evidence="Exploratory matched offset model; not independent geometry"))
            # Independently try each model and initialization. Deembedding
            # uses only training observations in the mature fitter.
            for name, job in (("joint",dict(cfg,order=order)),
                              ("matched",matched),
                              ("matched-deembedded",dict(matched,initialization="deembed-training"))):
                attempts+=1
                try:
                    candidate = fit(job)[1]
                    candidate["automatic_offset_model"] = name
                    reports.append(candidate)
                    reflection_jobs[(order,name)]=job
                except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
                    failures.append(dict(order=order,model=name,reason=str(exc)))
            # The existing lexicographic score first requires identifiability
            # and selection tolerance, then prefers the smallest order.
            # Finish ALL variants at this order. A greater order cannot win
            # once any identifiable candidate meets the selection limit.
            # No holdout, full-grid error or DUT response is consulted.
            if not _exhaustive_orders and any(identifiable(r) and r["selection_max"]<=cfg["max_abs_s_error"] for r in reports):
                last_order=order;break
        require(bool(reports), "All candidate orders refused: " + json.dumps(failures))
        report = select_order(reports, cfg["max_abs_s_error"])
        order=report["settings"]["polynomial_order"]
        matched=dict(cfg,order=order,reflection_offset_fit=dict(bounds=[[0.,0.,z],[delay_max,1e4,z]],
                    bounds_evidence="Exploratory matched offset model; not independent geometry"))
        refinement_job={"joint":dict(cfg,order=order),"matched":matched,
                        "matched-deembedded":dict(matched,initialization="deembed-training")}[report["automatic_offset_model"]]
        cfg["order"] = report["settings"]["polynomial_order"]
        report["order_candidates"] = [
            dict(order=r["settings"]["polynomial_order"],
                 model=r.get("automatic_offset_model","joint"),
                 selection_max=r["selection_max"],
                 solver_success=r["solver_success"],
                 rank=r["jacobian_rank"], parameter_count=r["parameter_count"],
                 rcond=r["jacobian_rcond"]) for r in reports]
        report["order_candidate_failures"] = failures
        report["order_search_execution"]=dict(attempted_candidates=attempts,skipped_higher_orders=list(range(last_order+1,4)),
            exhaustive_requested=bool(_exhaustive_orders),elapsed_seconds=perf_counter()-started,
            policy="Complete each order; stop only after identifiable selection-pass; same lexicographic selection as exhaustive")
    else:
        jobs=[("least-squares" if kind=="thru" else "joint",cfg)]
        if kind=="thru":
            jobs.append(("minimax-training",dict(cfg,fit_objective="minimax-training",multistart=False)))
        else:
            for name,loss_upper in (("matched",1e4),("matched-lossless",0.)):
                jobs.append((name,dict(cfg,
                    offset_ps_loss_gohm_s_z0=[max(delay,delay_max*1e-8),min(1.,loss_upper),z],
                    reflection_offset_fit=dict(bounds=[[0.,0.,z],[delay_max,loss_upper,z]],
                        bounds_evidence="Exploratory matched offset model; not independent geometry"))))
        candidates=[]
        failures=[]
        for name,job in jobs:
            try:
                candidates.append((name,fit(job)[1]))
            except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
                failures.append(dict(model=name,reason=str(exc)))
        # Compare cold and exact training warm-start minimax for Thru.
        # Only the existing opt-in refinement workflow adds this candidate;
        # selection uses the same identifiable/selection-error policy.
        if kind=="thru" and _reflection_minimax:
            prior=next((r for name,r in candidates if name=="least-squares" and identifiable(r)),None)
            if prior is not None:
                try:
                    candidate=fit(dict(cfg,fit_objective="minimax-training",multistart=False),_minimax_seed=prior)[1]
                    candidates.append(("minimax-warm-training",candidate))
                except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
                    failures.append(dict(model="minimax-warm-training",reason=str(exc)))
            else:
                failures.append(dict(model="minimax-warm-training",reason="No identifiable least-squares training solution"))
        require(bool(candidates),"All candidate models refused: "+json.dumps(failures))
        def score(item):
            _,r=item
            identifiable=(r["solver_success"] and r["jacobian_rank"]==r["parameter_count"]
                          and r["jacobian_rcond"]>=np.sqrt(np.finfo(float).eps))
            if kind=="thru":
                return (not identifiable,r["selection_max"])
            meets=r["selection_max"]<=cfg["max_abs_s_error"]
            return (not identifiable,not meets,r["parameter_count"] if meets else r["selection_max"],r["selection_max"])
        selected,report=min(candidates,key=score)
        if kind=="load":refinement_job=next(job for name,job in jobs if name==selected)
        prefix="thru_objective" if kind=="thru" else "load_model"
        report[prefix+"_candidates"]=[
            dict(**{("objective" if kind=="thru" else "model"):name},selection_max=r["selection_max"],
                 solver_success=r["solver_success"],parameter_count=r["parameter_count"],
                 identifiable=bool(identifiable(r)),
                 **({"minimax":r.get("minimax"),"rank":r["jacobian_rank"],"rcond":r["jacobian_rcond"]} if kind=="thru" else {}))
            for name,r in candidates]
        report["selected_"+prefix]=selected
        report[prefix+"_candidate_failures"]=failures
    if _reflection_minimax and refinement_job is not None:
        # Predeclared alternative objective on exactly the chosen model.
        # Compare on selection only; no holdout-driven retry or DUT selection.
        baseline=report
        detail=dict(objective="minimax-training",selected=False,baseline_selection_max=baseline["selection_max"])
        variants=[("selected-structure",refinement_job,baseline)]
        if kind=="short":
            # Refine the two strongest other identifiable LS structures
            # from the existing search, with their own exact training seeds.
            # The shortlist is fixed by selection error only, not holdout.
            alternatives=sorted((r for r in reports if r is not baseline and identifiable(r)),
                key=lambda r:(r["selection_max"],r["parameter_count"],r["settings"]["polynomial_order"],r["automatic_offset_model"]))[:2]
            for prior in alternatives:
                order=prior["settings"]["polynomial_order"];name=prior["automatic_offset_model"]
                variants.append((f"order-{order}-{name}",reflection_jobs[(order,name)],prior))
        if kind=="load":
            # A real termination is a predeclared reduced physical model,
            # NOT an independently known resistance or proof of zero reactance.
            # The existing complex-load/offset fit can be locally unidentifiable.
            # Test fewer free parameters before adding more model complexity.
            for name,job in jobs:
                variants.append((name+"-real-termination",dict(job,
                    fixed_termination_scaled_values={"loadImagOhm":0.},
                    fixed_termination_evidence="Exploratory real termination hypothesis; not independently characterized"),None))
        evaluated=[];records=[]
        for name,job,prior in variants:
            try:
                candidate=fit(dict(job,fit_objective="minimax-training",multistart=False),
                              _minimax_seed=prior)[1]
                ok=bool(identifiable(candidate))
                records.append(dict(model=name,selection_max=candidate["selection_max"],identifiable=ok,
                    solver_success=candidate["solver_success"],rank=candidate["jacobian_rank"],
                    parameter_count=candidate["parameter_count"],rcond=candidate["jacobian_rcond"],
                    minimax=candidate["minimax"],polynomial_order=candidate["settings"]["polynomial_order"],
                    seed_selection_max=prior["selection_max"] if prior is not None else None))
                evaluated.append((name,candidate))
            except (ValueError,RuntimeError,OSError,np.linalg.LinAlgError,FloatingPointError) as exc:
                records.append(dict(model=name,reason=str(exc),identifiable=False))
        detail["candidates"]=records
        if evaluated:
            name,refined=min(evaluated,key=lambda item:(not identifiable(item[1]),item[1]["selection_max"],item[1]["parameter_count"]))
            detail.update(candidate_model=name,candidate_selection_max=refined["selection_max"],candidate_identifiable=bool(identifiable(refined)))
            if identifiable(refined) and (not identifiable(baseline) or refined["selection_max"]<baseline["selection_max"]):
                metadata={k:v for k,v in baseline.items() if k.startswith(("order_","load_model","selected_load_model","automatic_offset_model"))}
                report=dict(refined,**metadata);detail["selected"]=True
                if kind=="load" and name!="selected-structure":report["selected_load_model"]=name
                if kind=="short" and name!="selected-structure":
                    report["automatic_offset_model"]=name.split("-",2)[2]
                    cfg["order"]=report["settings"]["polynomial_order"]
        else:detail["reason"]="All refinement structures refused"
        detail.update(baseline_full_max=baseline["maxError"],final_full_max=report["maxError"],
                      baseline_holdout_max=baseline["holdout_max"],final_holdout_max=report["holdout_max"])
        report["reflection_minimax_comparison"]=detail
    require(np.array_equal(report["original_indices"], positive_indices)
            and np.array_equal(report["frequency_Hz"], f), "Positive-frequency fit coverage mismatch")
    report["frequency_coverage"] = dict(
        original_points=len(n.f), modeled_positive_points=len(f),
        excluded_dc_original_indices=np.flatnonzero(n.f == 0).tolist())
    # Selection frequencies choose the start; final holdout never chooses it.
    report["candidate_fit_accepted"]=report["accepted"]
    report["accepted"]=False
    report["automatic_status"]="EXPLORATORY_ONLY"
    report["physical_parameter_status"]="NOT_INDEPENDENTLY_VALIDATED"
    report["automatic_policy"]=dict(order=cfg.get("order"),tolerance=0.01,
        bounds=bounds,scope="Heuristic bounds and phase seed; not physical evidence or unique identification")
    return report


def automatic_subbands(kind, source):
    """Predeclared dyadic halves, independently fitted; no holdout-driven search.

    Full-band failure is preserved. Subband candidates never qualify the kit.
    """
    n, digest = read_network(source, 2 if kind=="thru" else 1)
    f=n.f[n.f>0]
    reports=[]
    for indices in np.array_split(np.arange(len(f)),2):
        if len(indices)<12:
            continue
        band=[float(f[indices[0]]),float(f[indices[-1]])]
        try:
            r=automatic(kind,source,_band=band)
            require(r["source_sha256"]==digest,"Source changed during subband fit")
            reports.append(dict(band_hz=band,report=r))
        except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
            reports.append(dict(band_hz=band,reason=str(exc)))
    return reports


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("kind",choices=["open","short","load","thru"])
    p.add_argument("source",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument('--reconstructed-directory',type=Path,help='Optional exploratory model SnP; never qualified kit')
    p.add_argument('--subbands',action='store_true',help='Also fit two predetermined positive-frequency subbands; exploratory only')
    p.add_argument('--band-hz',nargs=2,type=float,metavar=('START','STOP'),help='Explicit fit band inside original measured coverage')
    p.add_argument('--minimax',action='store_true',help='Compare training-only minimax refinement without changing acceptance gates')
    a=p.parse_args()
    require(not (a.subbands and a.band_hz is not None),'Choose explicit band or full-band subband diagnostics')
    report=automatic(a.kind,a.source,_band=a.band_hz,_reflection_minimax=a.minimax)
    if a.subbands:
        report['independent_subband_candidates']=automatic_subbands(a.kind,a.source)
    # Always preserve the numerical report, including rejected candidates.
    with a.output.open("x",encoding="utf-8") as out:
        json.dump(report,out,indent=2,allow_nan=False)
    if a.reconstructed_directory is not None:
        require(report['candidate_fit_accepted'], 'Candidate rejected; no reconstructed SnP; see JSON report')
        ri=np.asarray(report['modeled_ri'])
        model=rf.Network(frequency=rf.Frequency.from_f(report['frequency_Hz'],unit='hz'),s=ri[...,0]+1j*ri[...,1],z0=report['referenceZ0'])
        a.reconstructed_directory.mkdir(parents=True,exist_ok=False)
        write_verified_touchstone(model,a.reconstructed_directory,'exploratory-model')


if __name__=="__main__":
    main()
