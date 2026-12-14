"""Zero-numeric-configuration exploratory kit characterization.

Input must already be calibrated at the intended reference plane.
Search limits are numerical heuristics, not independently measured bounds.
Never promote these candidates to qualified instrument parameters.
"""
import argparse
import json
from pathlib import Path
import numpy as np
from calibration_engine import read_network, require, write_verified_touchstone
import skrf as rf
from characterize_cal_kit import fit


def select_order(reports, tolerance):
    """Choose the smallest identifiable model meeting selection tolerance.

    Never inspect final holdout or full-grid acceptance during selection.
    """
    def identifiable(r):
        return (r["solver_success"] and r["jacobian_rank"] == r["parameter_count"]
                and r["jacobian_rcond"] >= np.sqrt(np.finfo(float).eps))
    return min(reports, key=lambda r: (not identifiable(r),
        r["selection_max"] > tolerance,
        r["settings"]["polynomial_order"] if r["selection_max"] <= tolerance else r["selection_max"],
        r["settings"]["polynomial_order"], r["parameter_count"], r["selection_max"]))


def automatic(kind, source, *, _band=None):
    require(kind in ("open","short","load","thru"), "Select standard kind")
    n, digest = read_network(source, 2 if kind == "thru" else 1)
    positive_indices = np.flatnonzero(n.f > 0)
    if _band is not None:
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
    if kind in ("open", "short"):
        reports = []
        failures = []
        for order in range(4):
            matched = dict(cfg, order=order,
                reflection_offset_fit=dict(bounds=[[0.,0.,z],[delay_max,1e4,z]],
                    bounds_evidence="Exploratory matched offset model; not independent geometry"))
            # Independently try each model and initialization. Deembedding
            # uses only training observations in the mature fitter.
            for name, job in (("joint",dict(cfg,order=order)),
                              ("matched",matched),
                              ("matched-deembedded",dict(matched,initialization="deembed-training"))):
                try:
                    candidate = fit(job)[1]
                    candidate["automatic_offset_model"] = name
                    reports.append(candidate)
                except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
                    failures.append(dict(order=order,model=name,reason=str(exc)))
        require(bool(reports), "All candidate orders refused: " + json.dumps(failures))
        report = select_order(reports, cfg["max_abs_s_error"])
        cfg["order"] = report["settings"]["polynomial_order"]
        report["order_candidates"] = [
            dict(order=r["settings"]["polynomial_order"],
                 model=r.get("automatic_offset_model","joint"),
                 selection_max=r["selection_max"],
                 solver_success=r["solver_success"],
                 rank=r["jacobian_rank"], parameter_count=r["parameter_count"],
                 rcond=r["jacobian_rcond"]) for r in reports]
        report["order_candidate_failures"] = failures
    else:
        _, report = fit(cfg)
        if kind == "thru":
            # Peak complex error is the acceptance metric. Compare the
            # mature minimax training solver against least squares without
            # using the final holdout for model selection.
            try:
                _, alternative = fit(dict(cfg, fit_objective="minimax-training", multistart=False))
                def score_thru(r):
                    identifiable = (r["solver_success"] and r["jacobian_rank"] == r["parameter_count"]
                                    and r["jacobian_rcond"] >= np.sqrt(np.finfo(float).eps))
                    return (not identifiable, r["selection_max"])
                candidates = [report, alternative]
                report = min(candidates, key=score_thru)
                report["thru_objective_candidates"] = [
                    dict(objective=name, selection_max=r["selection_max"], solver_success=r["solver_success"])
                    for name,r in zip(("least-squares","minimax-training"),candidates)]
                report["selected_thru_objective"] = "minimax-training" if report is alternative else "least-squares"
            except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
                report["thru_objective_candidate_failure"] = str(exc)
        if kind == "load":
            # A matched, lossless offset is a nested instrument model.
            # Compare using selection points only, never final holdout.
            reduced = dict(cfg, offset_ps_loss_gohm_s_z0=[max(delay,delay_max*1e-8),0.,z],
                reflection_offset_fit=dict(bounds=[[0.,0.,z],[delay_max,0.,z]],
                    bounds_evidence="Exploratory matched lossless offset model; not independent geometry"))
            try:
                _, alternative = fit(reduced)
                def score(r):
                    identifiable = (r["solver_success"] and r["jacobian_rank"] == r["parameter_count"]
                                    and r["jacobian_rcond"] >= np.sqrt(np.finfo(float).eps))
                    return (not identifiable, r["selection_max"] > cfg["max_abs_s_error"],
                            r["parameter_count"] if r["selection_max"] <= cfg["max_abs_s_error"] else r["selection_max"])
                candidates = [report, alternative]
                report = min(candidates,key=score)
                report["load_model_candidates"] = [
                    dict(model=name, selection_max=r["selection_max"], parameter_count=r["parameter_count"])
                    for name,r in zip(("joint","matched-lossless"),candidates)]
                report["selected_load_model"] = "matched-lossless" if report is alternative else "joint"
            except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
                report["load_model_candidate_failure"] = str(exc)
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
    a=p.parse_args()
    report=automatic(a.kind,a.source)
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
