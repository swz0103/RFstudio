"""Relative line impedance from two independent multiline calibrations.

Hatab et al., IEEE OJIM 2023, doi:10.1109/OJIM.2023.3315349.
Uses the three explicit transition models in the authors' main.py (pinned
021e7359b77c33507a407f6b35205dbe9152e467). No inference of absolute
impedance without a separately characterized anchor. No automatic DUT-driven
choice of transition model or transition offset.
"""
import argparse,json,csv
from pathlib import Path
import numpy as np
from skrf.calibration import TUGMultilineTRL
from calibration_engine import read_network,require,evidence,positive,complex_json

REFERENCE="https://doi.org/10.1109/OJIM.2023.3315349"
AUTHOR="https://github.com/ZiadHatab/verification-multiline-trl-calibration/blob/021e7359b77c33507a407f6b35205dbe9152e467/main.py"

MODELS={"tug-symmetric-transition","tug-y-z-transition","tug-z-y-transition"}

def transition_gamma(diagonal,lower,upper,method,minimum_denominator):
    """Published normalized T-parameter transition equations (no DUT selection)."""
    if method=="tug-symmetric-transition":
        numerator=lower+upper;denominator=diagonal+1
    else:
        determinant=4*(diagonal-lower*upper)
        total=(diagonal+1+lower+upper)**2 if method=="tug-y-z-transition" else (diagonal+1-lower-upper)**2
        numerator=total-determinant
        if method=="tug-z-y-transition":numerator=-numerator
        denominator=total+determinant
    valid=np.isfinite(numerator)&np.isfinite(denominator)&(abs(denominator)>=minimum_denominator)
    out=np.full(diagonal.shape,np.nan+1j*np.nan,complex)
    out[valid]=numerator[valid]/denominator[valid]
    return out,valid&np.isfinite(out)

def boxes(coefs):
    """Normalized wave-cascade A and transposed B factors of the author's X.

    X=B_transpose kron A, X[3,3]=1. Overall k cancels in the normalized
    relative transformation. Signs follow the author's error_coef mapping.
    """
    df,sf,rf,dr,sr,rr=(np.asarray(coefs[key]) for key in
        ("forward directivity","forward source match","forward reflection tracking",
         "reverse directivity","reverse source match","reverse reflection tracking"))
    require(df.ndim==1 and all(v.shape==df.shape and np.isfinite(v).all() for v in (df,sf,rf,dr,sr,rr)),
        "Finite aligned eight-term coefficients required")
    a=np.stack((rf-df*sf,df,-sf,np.ones_like(df)),axis=-1).reshape(-1,2,2)
    b=np.stack((rr-dr*sr,-dr,sr,np.ones_like(df)),axis=-1).reshape(-1,2,2)
    return a,b

def transition_ratio(reference,step,gamma_reference,gamma_step,offset_reference,offset_step,
                     maximum_side_disagreement,minimum_rcond,minimum_denominator,method="tug-symmetric-transition"):
    """Explicit transition model, preserving both independent sides.

    Uses batched 2x2 solves instead of building and inverting Kronecker
    products. This gives the same normalized transition factors as the
    published 4x4 transformation. Failed points retain finite candidates
    but are never treated as accepted relative impedance values.
    """
    require(method in MODELS,"Explicit supported transition model required")
    a,b=boxes(reference);c,d=boxes(step)
    gr,gs=np.asarray(gamma_reference),np.asarray(gamma_step)
    require(a.shape==b.shape==c.shape==d.shape and gr.shape==gs.shape==(len(a),)
        and np.isfinite(gr).all() and np.isfinite(gs).all(),"Exact shared gamma grid required")
    singular_a=np.linalg.svd(a,compute_uv=False);singular_b=np.linalg.svd(b,compute_uv=False)
    rcond=np.minimum(singular_a[:,-1]/singular_a[:,0],singular_b[:,-1]/singular_b[:,0])
    usable=np.isfinite(rcond)&(rcond>=minimum_rcond)
    left=np.full(len(a),np.nan+1j*np.nan,complex);right=left.copy()
    normal=np.zeros(len(a),bool)
    with np.errstate(divide="ignore",invalid="ignore",over="ignore"):
        if usable.any():
            u=np.linalg.solve(a[usable],c[usable]);v=np.linalg.solve(b[usable],d[usable])
            valid=np.isfinite(u).all(axis=(1,2))&np.isfinite(v).all(axis=(1,2))
            valid &= (abs(u[:,1,1])>=minimum_denominator)&(abs(v[:,1,1])>=minimum_denominator)
            indices=np.flatnonzero(usable)[valid];u=u[valid];v=v[valid]
            u=u/u[:,1,1,None,None];v=v/v[:,1,1,None,None]
            er=np.exp(2*gr[indices]*offset_reference);es=np.exp(2*gs[indices]*offset_step)
            gl,vl=transition_gamma(u[:,0,0]*er*es,u[:,1,0]*es,u[:,0,1]*er,method,minimum_denominator)
            gright,vr=transition_gamma(v[:,0,0]*er*es,-v[:,1,0]*es,-v[:,0,1]*er,method,minimum_denominator)
            left[indices]=gl;right[indices]=gright
            normal[indices]=vl&vr
        disagreement=abs(left-right)
        mean=(left+right)/2
        ratio=(1+mean)/(1-mean)
    finite=normal&np.isfinite(left)&np.isfinite(right)&np.isfinite(ratio)&(ratio.real>0)&(abs(1-mean)>=minimum_denominator)
    valid=finite&(disagreement<=maximum_side_disagreement)
    return dict(left=left,right=right,mean=mean,ratio=ratio,rcond=rcond,finite=finite,valid=valid,disagreement=disagreement)

def phase_diversity(gamma,lengths):
    """Best pair distance from n*pi at each frequency, in degrees.
    This standard-only diagnostic is not an uncertainty estimate.
    """
    g=np.asarray(gamma)
    l=np.asarray(lengths,dtype=float)
    require(g.ndim==1 and np.isfinite(g).all() and len(l)>=3,"Finite gamma and three line lengths required")
    i,j=np.triu_indices(len(l),1)
    phase=np.remainder(g.imag[:,None]*(l[j]-l[i])[None,:],np.pi)
    margins=np.minimum(phase,np.pi-phase)*180/np.pi
    require(np.isfinite(margins).all(),"Nonfinite line phase diversity")
    return margins.max(axis=1)

def compare_step_reference(report,reference):
    """Compare accepted anchored rows to a separate, exact-grid reference.
    Never fill missing rows, interpolate, or choose a transition model.
    A simulation comparison is explicitly not independent metrology.
    """
    require(report["absolute_anchor_provided"],"Absolute reference anchor required")
    require(isinstance(reference,dict) and set(reference)=={"frequency_Hz","impedance_ohm_ri","evidence","source_class","maximum_difference_ohm"}
        and reference["source_class"] in ("independent-characterization","simulation-reference"),"Explicit step reference and tolerance required")
    evidence(reference["evidence"],"Step impedance comparison evidence")
    limit=positive(reference["maximum_difference_ohm"],"Maximum step impedance difference (ohm)")
    f=reference["frequency_Hz"];ri=reference["impedance_ohm_ri"]
    require(isinstance(f,list) and isinstance(ri,list) and 2<=len(f)==len(ri)<=50000
        and all(type(x) in (float,int) and np.isfinite(x) and x>0 for x in f)
        and all(isinstance(row,list) and len(row)==2 and all(type(x) in (float,int) and np.isfinite(x) for x in row) and row[0]>0 for row in ri),
        "Finite positive-real step reference required")
    f=np.asarray(f,float);ri=np.asarray(ri,float)
    require(np.all(np.diff(f)>0),"Step reference frequency must be strictly increasing")
    rows=[]
    for row in report["rows"]:
        hz=row["frequency_Hz"];i=int(np.searchsorted(f,hz))
        matched=i<len(f) and f[i]==hz
        reference_z=complex(*ri[i]) if matched else None
        measured=row["anchored_step_impedance_ohm_ri"]
        delta=abs(complex(*measured)-reference_z) if row["valid"] and measured is not None and matched else None
        rows.append(dict(original_index=row["original_index"],frequency_Hz=hz,
            reference_ohm_ri=complex_json(reference_z) if matched else None,
            difference_ohm=float(delta) if delta is not None else None,
            status="missing-reference" if not matched else "calibration-refused" if delta is None else "pass" if delta<=limit else "difference-exceeds-limit"))
    differences=[r["difference_ohm"] for r in rows if r["difference_ohm"] is not None]
    return dict(source_class=reference["source_class"],evidence=reference["evidence"],maximum_difference_ohm=limit,
        exact_overlap=sum(r["reference_ohm_ri"] is not None for r in rows),
        compared_points=len(differences),passed_points=sum(r["status"]=="pass" for r in rows),
        maximum_observed_difference_ohm=max(differences) if differences else None,
        rms_difference_ohm=float(np.sqrt(np.mean(np.square(differences)))) if differences else None,
        full_pass=all(r["status"]=="pass" for r in rows),rows=rows,physical_qualification=False,
        scope="Separate absolute step comparison; no interpolation or model selection, no uncertainty qualification")

def solve(config,base=None):
    required={"stepped_impedance_method","reference","step","switch_state","acquisition_evidence",
        "transition_model_evidence","maximum_side_disagreement","minimum_rcond","minimum_denominator"}
    require(isinstance(config,dict) and required<=set(config)<=required|{"independent_reference_anchor","minimum_line_phase_margin_deg","evaluation_band_hz","step_reference_comparison"} and
        config["stepped_impedance_method"] in MODELS,"Explicit stepped impedance manifest required")
    require(config["switch_state"]=="resolved-before-import","Original switch effects must already be resolved")
    for k in ("acquisition_evidence","transition_model_evidence"):evidence(config[k],k)
    tol=positive(config["maximum_side_disagreement"],"maximum side disagreement")
    rcond=positive(config["minimum_rcond"],"minimum reciprocal condition")
    den=positive(config["minimum_denominator"],"minimum normalized denominator")
    require(2*np.finfo(float).eps<=rcond<1,"Reciprocal condition must be at least the numerical rank floor and below one")
    phase_limit=config.get("minimum_line_phase_margin_deg")
    if phase_limit is not None:
        phase_limit=positive(phase_limit,"minimum line phase margin (degrees)")
        require(phase_limit<=90,"Phase margin cannot exceed 90 degrees")
    hashes={};used=set();grid=None;z=None;calibrations={};offsets={};phase_margins={}
    for role in ("reference","step"):
        q=config[role]
        require(isinstance(q,dict) and set(q)=={"lines","lengths_m","reflect","reflect_sign","er_est","reflect_offset_m","transition_offset_m","reference_plane_evidence"},"Explicit line set and physical offsets required")
        evidence(q["reference_plane_evidence"],"line reference plane evidence")
        require(isinstance(q["lines"],list) and isinstance(q["lengths_m"],list) and 3<=len(q["lines"])<=16 and len(q["lines"])==len(q["lengths_m"]),"At least three lines required")
        require(all(type(v) in (float,int) and np.isfinite(v) for v in q["lengths_m"]),"Finite physical lengths required")
        lengths=np.asarray(q["lengths_m"],float)
        require(lengths[0]>=0 and np.all(np.diff(lengths)>0),"Strictly increasing nonnegative lengths required")
        require(type(q["reflect_sign"]) is int and q["reflect_sign"] in (-1,1),"Explicit symmetric reflect sign required")
        er=positive(q["er_est"],"effective permittivity estimate")
        off=q["reflect_offset_m"];transition=q["transition_offset_m"]
        require(type(off) in (int,float) and np.isfinite(off) and type(transition) in (int,float) and np.isfinite(transition) and transition>=0,"Explicit finite physical offsets required")
        offsets[role]=transition
        def load(source,key):
            nonlocal grid,z
            n,h=read_network(source,2,base)
            if grid is None:grid=n.f;z=n.z0[0,0]
            require(np.array_equal(n.f,grid) and np.all(n.z0==z) and np.all(grid>0),"Exact original common grid and input wave metadata required")
            hashes[key]=h
            return n,h
        lines=[]
        for i,source in enumerate(q["lines"]):
            n,h=load(source,f"{role}-line-{i}")
            require(h not in used,"Distinct original line observations required")
            used.add(h);lines.append(n)
        refl,rh=load(q["reflect"],role+"-reflect")
        require(rh not in used,"Reflect must differ from line observations")
        cal=TUGMultilineTRL(line_meas=lines,line_lengths=lengths.tolist(),reflect_meas=refl,
            reflect_est=q["reflect_sign"],reflect_offset=off,er_est=er,ref_plane=0.)
        cal.run();calibrations[role]=cal
        phase_margins[role]=phase_diversity(cal.gamma,lengths)
    require(not used.intersection({hashes["reference-reflect"],hashes["step-reflect"]}),"Reflect cannot reuse a line acquisition")
    a,b=calibrations["reference"],calibrations["step"]
    values=transition_ratio(a.coefs_8term,b.coefs_8term,a.gamma,b.gamma,offsets["reference"],offsets["step"],tol,rcond,den,config["stepped_impedance_method"])
    anchor=None;anchor_mode=None;anchor_source_class=None
    if "independent_reference_anchor" in config:
        q=config["independent_reference_anchor"]
        require(isinstance(q,dict),"Explicit impedance anchor required")
        if set(q)=={"real_ohm","imag_ohm","evidence"}:
            re=positive(q["real_ohm"],"anchor real impedance");im=q["imag_ohm"]
            require(type(im) in (int,float) and np.isfinite(im),"Finite anchor imaginary impedance required")
            evidence(q["evidence"],"independent impedance anchor evidence")
            anchor=np.full(len(grid),complex(re,im),complex)
            anchor_mode="constant";anchor_source_class="external-assumption"
        else:
            require(set(q)=={"frequency_Hz","impedance_ohm_ri","evidence","source_class"} and
                q["source_class"] in ("independent-characterization","simulation-reference"),
                "Frequency-dependent anchor requires explicit source class")
            evidence(q["evidence"],"frequency-dependent impedance anchor evidence")
            f=q["frequency_Hz"];ri=q["impedance_ohm_ri"]
            require(isinstance(f,list) and isinstance(ri,list) and 2<=len(f)==len(ri)<=50000 and
                all(type(x) in (float,int) and np.isfinite(x) and x>0 for x in f) and
                all(isinstance(row,list) and len(row)==2 and all(type(x) in (float,int) and np.isfinite(x) for x in row) and row[0]>0 for row in ri),
                "Finite positive-real impedance anchor table required")
            f=np.asarray(f,float);ri=np.asarray(ri,float)
            require(np.all(np.diff(f)>0),"Anchor frequency must be strictly increasing")
            anchor=np.full(len(grid),np.nan+1j*np.nan,complex)
            common,grid_ix,anchor_ix=np.intersect1d(grid,f,assume_unique=True,return_indices=True)
            require(len(common)>=2,"At least two exactly matching original anchor frequencies required")
            anchor[grid_ix]=ri[anchor_ix,0]+1j*ri[anchor_ix,1]
            anchor_mode="exact-frequency-table";anchor_source_class=q["source_class"]
    # The complete measured grid is always solved. An explicit evaluation
    # band only limits the published acceptance scope, never selects a model.
    band=config.get("evaluation_band_hz")
    selected=np.arange(len(grid))
    if "evaluation_band_hz" in config:
        require(isinstance(band,list) and len(band)==2 and
            all(type(x) in (float,int) and np.isfinite(x) for x in band)
            and grid[0]<=band[0]<band[1]<=grid[-1],"Evaluation band must lie within original measured coverage")
        selected=np.flatnonzero((grid>=band[0])&(grid<=band[1]))
        require(len(selected)>=2,"At least two original frequency points required")
    rows=[]
    for i in selected:
        f=grid[i]
        finite=bool(values["finite"][i]);valid=bool(values["valid"][i])
        phase_valid=phase_limit is None or all(m[i]>=phase_limit for m in phase_margins.values())
        reasons=[]
        if not np.isfinite(values["rcond"][i]) or values["rcond"][i]<rcond:
            reasons.append("error-box-conditioning")
        if not finite:
            reasons.append("transition-normalization-or-nonpositive-ratio")
        elif not values["valid"][i]:
            reasons.append("left-right-disagreement")
        if not phase_valid:
            reasons.append("line-phase-diversity")
        valid=valid and phase_valid
        ratio=values["ratio"][i]
        relative_valid=valid
        anchor_value=anchor[i] if anchor is not None and np.isfinite(anchor[i]) else None
        absolute=anchor_value*ratio if anchor_value is not None and valid else None
        if anchor is not None and anchor_value is None:
            valid=False;reasons.append("missing-exact-anchor-frequency")
        if absolute is not None and (not np.isfinite(absolute) or absolute.real<=0):
            valid=False;absolute=None;reasons.append("invalid-anchored-impedance")
        rows.append(dict(original_index=int(i),frequency_Hz=float(f),valid=valid,relative_valid=relative_valid,invalid_reasons=reasons,
            reference_anchor_ohm_ri=complex_json(anchor_value) if anchor_value is not None else None,
            reference_best_line_phase_margin_deg=float(phase_margins["reference"][i]),
            step_best_line_phase_margin_deg=float(phase_margins["step"][i]),
            phase_gate_passed=bool(phase_valid) if phase_limit is not None else None,
            gamma_left_ri=complex_json(values["left"][i]) if np.isfinite(values["left"][i]) else None,
            gamma_right_ri=complex_json(values["right"][i]) if np.isfinite(values["right"][i]) else None,
            side_disagreement=float(values["disagreement"][i]) if np.isfinite(values["disagreement"][i]) else None,
            reciprocal_condition=float(values["rcond"][i]) if np.isfinite(values["rcond"][i]) else None,
            candidate_impedance_ratio_ri=complex_json(ratio) if finite else None,
            accepted_impedance_ratio_ri=complex_json(ratio) if valid else None,
            relative_only_impedance_ratio_ri=complex_json(ratio) if relative_valid else None,
            anchored_step_impedance_ohm_ri=complex_json(absolute) if absolute is not None else None))
    report=dict(method=config["stepped_impedance_method"],source_sha256=hashes,points=len(rows),
        valid_points=sum(r["valid"] for r in rows),accepted=all(r["valid"] for r in rows),
        original_points=len(grid),original_indices=selected.tolist(),evaluation_band_hz=band,
        evaluated_frequency_Hz=[float(grid[selected[0]]),float(grid[selected[-1]])],
        full_original_grid_evaluated=len(selected)==len(grid),
        full_original_grid_accepted=len(selected)==len(grid) and all(r["valid"] for r in rows),
        phase_gate=dict(minimum_deg=phase_limit,enabled=phase_limit is not None,
            passed_points=int(np.sum((phase_margins["reference"][selected]>=phase_limit)&(phase_margins["step"][selected]>=phase_limit))) if phase_limit is not None else None),
        rows=rows,settings={k:v for k,v in config.items() if k not in ("reference","step")},
        reference=REFERENCE,author_code=AUTHOR,absolute_anchor_provided=anchor is not None,
        anchor_mode=anchor_mode,anchor_source_class=anchor_source_class,
        anchor_covered_points=sum(row["reference_anchor_ohm_ri"] is not None for row in rows) if anchor is not None else None,
        relative_valid_points=sum(row["relative_valid"] for row in rows),
        physical_qualification=False,scope="Relative impedance under explicitly selected transition model. External constant or exact-frequency anchor is not inferred absolute truth. Simulation anchors are not measured evidence. No uncertainty propagation.")
    if "step_reference_comparison" in config:
        report["step_reference_comparison"]=compare_step_reference(report,config["step_reference_comparison"])
        report["relative_and_anchor_accepted"]=report["accepted"]
        report["accepted"]=report["accepted"] and report["step_reference_comparison"]["full_pass"]
        report["full_original_grid_accepted"]=report["full_original_grid_accepted"] and report["accepted"]
    return report

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("manifest",type=Path);parser.add_argument("output_directory",type=Path)
    args=parser.parse_args();require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    report=solve(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"stepped-impedance.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    # Retain row-level failure evidence for every frequency, even if the full
    # grid is refused. Never export the accepted-only table on a failed job.
    with (args.output_directory/"stepped-impedance-diagnostics.csv").open("w",newline="",encoding="utf-8") as file:
        w=csv.writer(file)
        w.writerow(["original_index","frequency_Hz","valid","invalid_reasons","phase_gate_passed","reference_phase_margin_deg",
            "step_phase_margin_deg","reciprocal_condition","side_disagreement","left_real","left_imag",
            "right_real","right_imag","candidate_ratio_real","candidate_ratio_imag","relative_valid","anchor_real_ohm","anchor_imag_ohm","anchored_real_ohm","anchored_imag_ohm"])
        for row in report["rows"]:
            w.writerow([row["original_index"],row["frequency_Hz"],row["valid"],json.dumps(row["invalid_reasons"]),row["phase_gate_passed"],
                row["reference_best_line_phase_margin_deg"],row["step_best_line_phase_margin_deg"],
                row["reciprocal_condition"],row["side_disagreement"],
                *(row["gamma_left_ri"] or ["",""]),*(row["gamma_right_ri"] or ["",""]),
                *(row["candidate_impedance_ratio_ri"] or ["",""]),row["relative_valid"],
                *(row["reference_anchor_ohm_ri"] or ["",""]),*(row["anchored_step_impedance_ohm_ri"] or ["",""])])
    if "step_reference_comparison" in report:
        (args.output_directory/"step-reference-comparison.json").write_text(json.dumps(report["step_reference_comparison"],indent=2,allow_nan=False),encoding="utf-8")
    if not report["accepted"]:raise SystemExit("Requested original-grid impedance or reference comparison gates refused; see diagnostic report.")
    with (args.output_directory/"stepped-impedance.csv").open("w",newline="",encoding="utf-8") as file:
        w=csv.writer(file);w.writerow(["frequency_Hz","ratio_real","ratio_imag","anchored_Zc_real_ohm","anchored_Zc_imag_ohm"])
        for row in report["rows"]:
            w.writerow([row["frequency_Hz"],*row["accepted_impedance_ratio_ri"],*(row["anchored_step_impedance_ohm_ri"] or ["",""])])

if __name__=="__main__":main()
