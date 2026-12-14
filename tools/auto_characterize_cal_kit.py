"""Zero-numeric-configuration exploratory kit characterization.

Input must already be calibrated at the intended reference plane.
Search limits are numerical heuristics, not independently measured bounds.
Never promote these candidates to qualified instrument parameters.
"""
import argparse
import json
from pathlib import Path
import numpy as np
from calibration_engine import read_network, require
from characterize_cal_kit import fit


def automatic(kind, source):
    require(kind in ("open","short","load","thru"), "Select standard kind")
    n, digest = read_network(source, 2 if kind == "thru" else 1)
    f = n.f
    require(len(f)>=12 and f[0]>0, "At least 12 positive frequency points required")
    # Seed from the same even-index training partition as the fitter.
    z = float(n.z0[0,0].real)
    # Numerical search envelope only; phase aliasing remains possible.
    delay_max = float(1e12/(2*np.max(np.diff(f))))
    require(np.isfinite(delay_max) and delay_max>0, "Invalid delay search envelope")
    g = n.s[::2,1,0] if kind=="thru" else n.s[::2,0,0]
    slope = np.polyfit(f[::2]-f[0], np.unwrap(np.angle(g)), 1)[0]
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
    _, report = fit(cfg)
    # The existing fitter uses interleaved holdout; no independent third
    # partition or multistart selection is claimed in this initial entrypoint.
    report["candidate_fit_accepted"]=report["accepted"]
    report["accepted"]=False
    report["automatic_status"]="EXPLORATORY_ONLY"
    report["physical_parameter_status"]="NOT_INDEPENDENTLY_VALIDATED"
    report["automatic_policy"]=dict(order=cfg.get("order"),tolerance=0.01,
        bounds=bounds,scope="Heuristic bounds and phase seed; not physical evidence or unique identification")
    return report


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("kind",choices=["open","short","load","thru"])
    p.add_argument("source",type=Path)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    report=automatic(a.kind,a.source)
    with a.output.open("x",encoding="utf-8") as out:
        json.dump(report,out,indent=2,allow_nan=False)


if __name__=="__main__":
    main()
