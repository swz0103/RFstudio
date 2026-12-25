"""Batch actual characterized SnP through the zero-setting kit entrypoint.

Usage: python tests/reference/engine/auto_kit_batch.py cases.json report.json
Cases: [{"kind":"open","source":"measured.s1p"}, ...]
Only type and file are supplied to the solver. No physical qualification
is inferred from fit residuals. Use independently characterized inputs.
"""
import argparse
import csv
import copy
import hashlib
import json
from time import perf_counter
from pathlib import Path
import numpy as np
from auto_characterize_cal_kit import automatic
from calibration_engine import require, read_network, write_verified_touchstone, solve
import skrf as rf


def batch(cases, base, *, band=None, _fit_cache=None, _reflection_minimax=False):
    require(isinstance(cases,list) and 0<len(cases)<=100, "Expected 1–100 cases")
    results=[]
    cache={} if _fit_cache is None else _fit_cache
    fit_calls=0; reused=0; fit_seconds=0.; started=perf_counter()
    for case in cases:
        require(isinstance(case,dict) and set(case)=={"kind","source"}, "Only kind and source allowed")
        kind=case["kind"]
        require(kind in ("open","short","load","thru"), "Invalid standard kind")
        entry=dict(kind=kind,source=case["source"])
        try:
            source=case["source"]
            n,digest=read_network(source,2 if kind=="thru" else 1,base)
            path=Path(base)/(source["path"] if isinstance(source,dict) else source)
            entry["source_sha256"]=digest
            # Reuse only within this job, with the same role, exact original
            # bytes, canonical source path and requested frequency band.
            # Never infer equivalence of different standards or port roles.
            key=(kind,str(path.resolve()),digest,None if band is None else tuple(band),bool(_reflection_minimax))
            if key in cache:
                r=copy.deepcopy(cache[key]);reused+=1
            else:
                start=perf_counter();fit_calls+=1
                try:r=automatic(kind,path,_band=band,_reflection_minimax=_reflection_minimax)
                finally:fit_seconds+=perf_counter()-start
            require(r["source_sha256"]==digest,"Source changed during batch")
            ix=np.flatnonzero(n.f > 0)
            if band is not None:
                ix=ix[(n.f[ix]>=band[0]) & (n.f[ix]<=band[1])]
            require(np.array_equal(ix,r["original_indices"])
                    and np.array_equal(n.f[ix],r["frequency_Hz"]), "Full original positive-frequency grid required")
            require(r["frequency_coverage"] == dict(
                original_points=len(n.f), modeled_positive_points=len(ix),
                excluded_dc_original_indices=np.flatnonzero(n.f == 0).tolist()),
                "Frequency coverage mismatch")
            ri=np.asarray(r["modeled_ri"])
            require(ri.shape==(len(ix), *n.s.shape[1:], 2), "Invalid reconstructed shape")
            err=np.abs(ri[...,0]+1j*ri[...,1]-n.s[ix])
            require(np.isfinite(err).all(),"Nonfinite model error")
            require(np.isclose(err.max(),r["maxError"],rtol=1e-12,atol=1e-15),"Residual mismatch")
            # Every reuse still passes original grid and residual checks.
            if key not in cache:cache[key]=copy.deepcopy(r)
            entry.update(status="candidate-pass" if r["candidate_fit_accepted"] else "candidate-rejected",
                         full_grid_max=float(err.max()),grid_scope="original_positive_frequencies" if band is None else "requested_calibration_band",report=r)
        except (ValueError,RuntimeError,OSError,np.linalg.LinAlgError,FloatingPointError) as exc:
            entry.update(status="refused",reason=str(exc))
        results.append(entry)
    return dict(scope="Exploratory fit regression; not physical accuracy or uncertainty",
                counts={s:sum(r["status"]==s for r in results) for s in ("candidate-pass","candidate-rejected","refused")},
                cases=results,fit_execution=dict(solver_calls=fit_calls,reused=reused,solver_seconds=fit_seconds,elapsed_seconds=perf_counter()-started))


def export_candidate_kit(result, destination):
    """Export a complete exploratory kit, never a qualified calibration."""
    cases=result["cases"]
    kinds={c["kind"] for c in cases}
    require(len(cases)==len(kinds) and kinds in ({"open","short","load"},{"open","short","load","thru"}),
            "Exactly one Open, Short, Load and optional Thru required")
    require(all(c["status"]=="candidate-pass" and c["report"]["candidate_fit_accepted"] for c in cases),"All candidates must pass")
    reports=[c["report"] for c in cases]
    f=np.asarray(reports[0]["frequency_Hz"])
    z=reports[0]["referenceZ0"]
    require(all(r["referenceZ0"]==z for r in reports),"Common reference impedance required")
    # Use only exactly shared measured frequencies, never interpolate.
    for r in reports[1:]:
        f=np.intersect1d(f,np.asarray(r["frequency_Hz"]),assume_unique=True)
    require(len(f)>=12,"At least twelve exact shared frequency points required")
    destination.mkdir(parents=True,exist_ok=False)
    standards=[]
    for c,r in zip(cases,reports):
        ix=np.searchsorted(np.asarray(r["frequency_Hz"]),f)
        require(np.array_equal(np.asarray(r["frequency_Hz"])[ix],f),"Exact shared grid mismatch")
        ri=np.asarray(r["modeled_ri"])[ix]
        model=rf.Network(frequency=rf.Frequency.from_f(f,unit="hz"),
                         s=ri[...,0]+1j*ri[...,1],z0=z)
        path=write_verified_touchstone(model,destination,c["kind"])
        standards.append(dict(kind=c["kind"],source_sha256=r["source_sha256"],
            model_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),model_file=path.name,
            offset=r["offset"],parametersSI=r["parametersSI"]))
    with (destination/"exploratory-kit.json").open("x",encoding="utf-8") as out:
        json.dump(dict(version=2,physical_qualification=False,frequency_Hz=f.tolist(),referenceZ0=z,
                       scope="Exploratory models only; not instrument qualification",standards=standards),
                  out,indent=2,allow_nan=False)


def verified_candidate_sources(directory, expected_roles, base_dir=None):
    """Check exact model bytes, grid, impedance and original role provenance.
    A matching digest is integrity evidence, not proof of fit quality or
    authentication of an untrusted external manifest.
    """
    directory=Path(directory).resolve()
    path=directory/"exploratory-kit.json"
    require(path.is_file() and path.stat().st_size<=8*1024*1024,"Missing or oversized candidate manifest")
    manifest=json.loads(path.read_text(encoding="utf-8"))
    require(manifest.get("version")==2 and manifest.get("physical_qualification") is False,
            "Regenerate candidate kit using current verified export")
    rows=manifest["standards"]
    require(isinstance(rows,list) and len(rows)==len({r["kind"] for r in rows})
            and {r["kind"] for r in rows} in ({"open","short","load"},{"open","short","load","thru"})
            and set(expected_roles)<= {r["kind"] for r in rows},"Candidate role set mismatch")
    f=np.asarray(manifest["frequency_Hz"],float);z=manifest["referenceZ0"]
    require(f.ndim==1 and 12<=len(f)<=50000 and np.isfinite(f).all() and np.all(f>0)
            and np.all(np.diff(f)>0) and type(z) in (float,int) and np.isfinite(z) and z>0,
            "Invalid candidate common grid or reference impedance")
    sources={}
    for row in rows:
        kind=row["kind"];ports=2 if kind=="thru" else 1
        filename=f"{kind}.s{ports}p"
        require(row.get("model_file")==filename,"Candidate model filename mismatch")
        model=dict(path=str(directory/filename),sha256=row.get("model_sha256"))
        n,_=read_network(model,ports)
        require(np.array_equal(n.f,f) and np.all(n.z0==z),"Candidate model grid or reference impedance mismatch")
        if kind in expected_roles:
            original,digest=read_network(expected_roles[kind],ports,base_dir)
            require(digest==row.get("source_sha256"),"Candidate original standard role SHA-256 mismatch")
            ix=np.searchsorted(original.f,f)
            require(np.all(ix<len(original.f)) and np.array_equal(original.f[ix],f) and np.all(original.z0==z),"Candidate outside original grid or reference impedance")
            # A manifest digest can be recomputed after changing the model.
            # Independently re-evaluate the serialized model on the original
            # characterized samples, using the existing automatic-fit limit.
            residual=np.abs(n.s-original.s[ix])
            require(np.isfinite(residual).all() and float(residual.max())<=0.01,
                    "Candidate model exceeds original standard residual limit 0.01")
            sources[kind]=model
    return sources


def model_impact(baseline, modeled, maximum=None):
    """Complex S model sensitivity, not physical accuracy or uncertainty."""
    require(np.array_equal(baseline.f,modeled.f) and np.array_equal(baseline.z0,modeled.z0)
            and baseline.s.shape==modeled.s.shape and len(baseline.f)>0,"Model impact grid mismatch")
    delta=np.abs(baseline.s-modeled.s)
    require(np.isfinite(delta).all(),"Nonfinite SOLT difference")
    if maximum is not None:
        require(type(maximum) in (float,int) and np.isfinite(maximum) and maximum>0,"Explicit positive model impact tolerance required")
    per_frequency=delta.max(axis=(1,2))
    return dict(maximum_allowed=maximum,gate_enabled=maximum is not None,
                full_pass=None if maximum is None else bool(np.all(per_frequency<=maximum)),
                valid=None if maximum is None else (per_frequency<=maximum).tolist(),
                per_frequency_maximum=per_frequency.tolist(),
                element_maximum=delta.max(axis=0).tolist(),
                element_rms=np.sqrt(np.mean(delta**2,axis=0)).tolist(),
                maximum=float(delta.max()))

def compare_solt_models(config, candidate_directory, output_directory, base_dir=None, *, baseline_result=None):
    """Compare two mature SOLT solves; candidate models are not qualified.

    Baseline manifest supplies actual measured and characterized standards,
    including explicit per-port assignments. Never infer port equivalence.
    """
    require(config.get("method")=="solt" and config.get("reflect_input")=="separate-s1p",
            "Explicit separate-S1P SOLT manifest required")
    require(len(config["known_reflect_pairs"])==3 and config["n_thrus"]==1,
            "Expected Open, Short, Load in that order and one Thru")
    require(config.get("candidate_reflect_order")==["open","short","load"],
            "Explicit candidate role order required")
    port2_directory=config.get("candidate_port2_directory")
    require(port2_directory or config.get("candidate_shared_port_evidence"),"Specify Port 2 kit or explicit shared-standard applicability evidence")
    candidate_directory=Path(candidate_directory).resolve()
    port2=(Path(base_dir or ".")/port2_directory).resolve() if port2_directory else candidate_directory
    roles=("open","short","load")
    first_expected={k:pair[0] for k,pair in zip(roles,config["known_reflect_pairs"],strict=True)}
    first_expected["thru"]=config["known_thrus"][0]
    second_expected={k:pair[1] for k,pair in zip(roles,config["known_reflect_pairs"],strict=True)}
    first=verified_candidate_sources(candidate_directory,first_expected,base_dir)
    second=verified_candidate_sources(port2,second_expected,base_dir)
    candidate=dict(config,known_grid="exact-subset",
        known_reflect_pairs=[[first[k],second[k]] for k in roles],
        known_thrus=[first["thru"]],
        known_standard_evidence="Exploratory fitted models; "+(config.get("candidate_shared_port_evidence") or "Explicit separate per-port kit assignments"))
    return compare_solt_configurations(config,candidate,output_directory,base_dir,baseline_result=baseline_result)


def individual_standard_impact(config,candidate,baseline,br,base_dir=None):
    """Fixed one-role-at-a-time sensitivity, not a model selection procedure."""
    roles=config["candidate_reflect_order"]
    require(roles==["open","short","load"],"Explicit role order required")
    substitutions=[]
    for i,kind in enumerate(roles):
        for port in range(2):
            if candidate["known_reflect_pairs"][i][port]!=config["known_reflect_pairs"][i][port]:
                pairs=[list(p) for p in config["known_reflect_pairs"]]
                pairs[i][port]=candidate["known_reflect_pairs"][i][port]
                substitutions.append((f"p{port+1}-{kind}",dict(known_reflect_pairs=pairs)))
    if candidate["known_thrus"][0]!=config["known_thrus"][0]:
        substitutions.append(("shared-thru",dict(known_thrus=candidate["known_thrus"])))
    rows=[]
    for role,patch in substitutions:
        try:
            n,details=solve(dict(config,known_grid="exact-subset",**patch),base_dir)
            require(np.array_equal(n.f,baseline.f) and np.array_equal(n.z0,baseline.z0)
                    and details["original_indices"]==br["original_indices"],"Sensitivity grid mismatch")
            require(all(details["valid"]),"Invalid one-role calibration frequencies")
            require(all(br["source_sha256"].get(k)==details["source_sha256"].get(k)
                        for k in br["source_sha256"] if not k.startswith("known")),"Measured input changed")
            rows.append(dict(role=role,status="computed",impact=model_impact(baseline,n),
                independent_verification=details.get("verification")))
        except (ValueError,RuntimeError,OSError,np.linalg.LinAlgError,FloatingPointError) as exc:
            rows.append(dict(role=role,status="refused",reason=str(exc)))
    return dict(scope="One fixed standard substitution per solve; nonadditive sensitivity, not independent accuracy or model selection",
                rows=rows)


def compare_solt_configurations(config,candidate,output_directory,base_dir=None,*,hybrid=False,baseline_result=None):
    """Compare explicit known-standard substitutions; never select using DUT errors."""
    baseline,br=solve(config,base_dir) if baseline_result is None else baseline_result
    modeled,mr=solve(candidate,base_dir)
    candidate_name="exploratory-hybrid-corrected" if hybrid else "exploratory-model-corrected"
    require(np.array_equal(baseline.f,modeled.f) and np.array_equal(baseline.z0,modeled.z0),
            "SOLT comparison grid mismatch")
    require(all(br["valid"]) and all(mr["valid"]),"Invalid SOLT frequencies")
    require(br["original_indices"]==mr["original_indices"],"SOLT original index mismatch")
    require(all(br["source_sha256"].get(k)==mr["source_sha256"].get(k) for k in br["source_sha256"] if not k.startswith("known")), "Measured inputs changed between SOLT solves")
    delta=np.abs(baseline.s-modeled.s)
    impact=model_impact(baseline,modeled,config.get("maximum_model_delta"))
    output_directory=Path(output_directory)
    output_directory.mkdir(parents=True,exist_ok=False)
    report=dict(physical_qualification=False,hybrid=hybrid,scope="Model sensitivity versus characterized data-based SOLT, not independent DUT accuracy",
                frequency_Hz=baseline.f.tolist(),max_abs_delta=float(delta.max()),
                element_abs_delta=delta.tolist(),model_impact=impact,baseline=br,candidate=mr)
    report["individual_standard_impact"]=individual_standard_impact(config,candidate,baseline,br,base_dir)
    with (output_directory/"individual-standard-impact.json").open("x",encoding="utf-8") as out:
        json.dump(report["individual_standard_impact"],out,indent=2,allow_nan=False)
    with (output_directory/"solt-model-comparison.json").open("x",encoding="utf-8") as out:
        json.dump(report,out,indent=2,allow_nan=False)
    with (output_directory/"model-impact.csv").open("x",encoding="utf-8",newline="") as out:
        w=csv.writer(out)
        w.writerow(["original_index","frequency_Hz","abs_delta_S11","abs_delta_S21","abs_delta_S12","abs_delta_S22","maximum","within_model_impact_limit"])
        for i,row in enumerate(delta):
            w.writerow([br["original_indices"][i],float(baseline.f[i]),row[0,0],row[1,0],row[0,1],row[1,1],
                        impact["per_frequency_maximum"][i],"" if impact["valid"] is None else impact["valid"][i]])
    exports={}
    for name,network,details in (("data-based-corrected",baseline,br),(candidate_name,modeled,mr)):
        if name==candidate_name and impact["full_pass"] is False:
            exports[name]=dict(status="refused",reason="Explicit model impact tolerance exceeded")
            continue
        verification=details.get("verification")
        if verification is not None and not verification["full_pass"]:
            exports[name]=dict(status="refused",reason="Independent DUT verification failed")
            continue
        path=write_verified_touchstone(network,output_directory,name)
        exports[name]=dict(status="exported",file=path.name,physical_qualification=False)
    report["exports"]=exports
    with (output_directory/"solt-export-summary.json").open("x",encoding="utf-8") as out:
        json.dump(exports,out,indent=2,allow_nan=False)
    return report


def automatic_solt(config, destination, base_dir=None):
    """Fit the explicitly assigned characterized standards, then compare SOLT."""
    require(config.get("method")=="solt" and config.get("reflect_input")=="separate-s1p",
            "Explicit separate-S1P SOLT manifest required")
    require(config.get("candidate_reflect_order")==["open","short","load"],
            "Explicit candidate role order required")
    pairs=config["known_reflect_pairs"]
    require(len(pairs)==3 and all(len(p)==2 for p in pairs) and len(config["known_thrus"])==1
            and config["n_thrus"]==1,"Expected six reflections and one Thru")
    base=Path(base_dir or ".").resolve()
    dut,dut_digest=read_network(config["dut"],2,base)
    def pinned(source,ports):
        _,digest=read_network(source,ports,base)
        return dict(path=str(source["path"] if isinstance(source,dict) else source),sha256=digest)
    pairs=[[pinned(source,1) for source in pair] for pair in pairs]
    config=dict(config,dut=dict(path=str(config["dut"]["path"] if isinstance(config["dut"],dict) else config["dut"]),sha256=dut_digest),
                known_reflect_pairs=pairs,known_thrus=[pinned(config["known_thrus"][0],2)])
    requested=config.get("band_hz")
    if requested is None:
        require(np.all(dut.f>0),"Automatic model calibration requires positive DUT frequencies; select a positive band")
        requested=[float(dut.f[0]),float(dut.f[-1])]
    require(isinstance(requested,(list,tuple)) and len(requested)==2 and np.isfinite(requested).all()
            and 0<requested[0]<requested[1],"Invalid positive calibration band")
    config=dict(config,band_hz=list(requested),known_grid="exact-subset")
    destination=Path(destination).resolve()
    destination.mkdir(parents=True,exist_ok=False)
    results=[];fit_cache={}
    for port in range(2):
        cases=[dict(kind=k,source=p[port]) for k,p in zip(("open","short","load"),pairs)]
        if port==0:
            cases.append(dict(kind="thru",source=config["known_thrus"][0]))
        result=batch(cases,base,band=config.get("band_hz"),_fit_cache=fit_cache)
        results.append(result)
        with (destination/f"port{port+1}-fit.json").open("x",encoding="utf-8") as out:
            json.dump(result,out,indent=2,allow_nan=False)
    if not all(c["status"]=="candidate-pass" for r in results for c in r["cases"]):
        # A failed parametric fit does not invalidate characterized SnP.
        # Preserve the usable data-based calibration independently.
        baseline,details=solve(config,base)
        verification=details.get("verification")
        eligible=all(details["valid"]) and (verification is None or verification["full_pass"])
        summary=dict(physical_qualification=False,status="model-rejected",
                     baseline=details,baseline_export=None,
                     rejected_standards=[dict(port=port,kind=c["kind"],status=c["status"])
                         for port,r in enumerate(results,1) for c in r["cases"] if c["status"]!="candidate-pass"])
        if eligible:
            summary["baseline_export"]=write_verified_touchstone(baseline,destination,"data-based-corrected").name
        with (destination/"solt-fallback.json").open("x",encoding="utf-8") as out:
            json.dump(summary,out,indent=2,allow_nan=False)
        return summary
    for port,result in enumerate(results,1):
        export_candidate_kit(result,destination/f"port{port}")
    return compare_solt_models(dict(config,candidate_port2_directory=str(destination/"port2")),
                               destination/"port1",destination/"comparison",base)


def main():
    import sys
    if len(sys.argv)>1 and sys.argv[1]=='auto-solt':
        p=argparse.ArgumentParser(description='Fit seven characterized standards and compare SOLT')
        p.add_argument('manifest',type=Path)
        p.add_argument('output_directory',type=Path)
        a=p.parse_args(sys.argv[2:])
        require(a.manifest.stat().st_size<=128*1024,'Manifest too large')
        automatic_solt(json.loads(a.manifest.read_text(encoding='utf-8')),a.output_directory,a.manifest.resolve().parent)
        return
    if len(sys.argv)>1 and sys.argv[1]=='compare-solt':
        p=argparse.ArgumentParser(description='Compare characterized and fitted SOLT kits')
        p.add_argument('manifest',type=Path)
        p.add_argument('candidate_directory',type=Path)
        p.add_argument('output_directory',type=Path)
        a=p.parse_args(sys.argv[2:])
        require(a.manifest.stat().st_size<=128*1024,'Manifest too large')
        compare_solt_models(json.loads(a.manifest.read_text(encoding='utf-8')),a.candidate_directory,
                            a.output_directory,a.manifest.resolve().parent)
        return
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("cases",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument('--candidate-kit-directory',type=Path,help='Export complete passing exploratory kit on exact common grid')
    a=p.parse_args()
    require(a.cases.stat().st_size<=128*1024,"Case manifest too large")
    result=batch(json.loads(a.cases.read_text(encoding="utf-8")),a.cases.resolve().parent)
    with a.output.open("x",encoding="utf-8") as out:
        json.dump(result,out,indent=2,allow_nan=False)
    if a.candidate_kit_directory is not None:
        export_candidate_kit(result,a.candidate_kit_directory)


if __name__=="__main__":
    main()
