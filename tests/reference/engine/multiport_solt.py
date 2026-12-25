"""Four-port SOLT via scikit-rf MultiportCal; exploratory engineering only."""
import argparse
import json
import warnings
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import MultiportCal, SOLT, UnknownThru
from calibration_engine import read_network, require, write_verified_touchstone, reflection_identifiability, compare_independent_dut, evidence, positive, complex_json

def common_port_consistency(pair_coefficients,limit=None):
    """Compare common-port terms before the library overwrites the port.
    Forward reflection terms and reverse switch ratio refer to port one
    when it is first in each pair. The pair-specific k is NOT comparable.
    """
    require(len(pair_coefficients)>=2,"At least two common-port observations required")
    names=("forward directivity","forward source match","forward reflection tracking","reverse switch term")
    result={}
    passed=True
    for name in names:
        values=np.stack([np.asarray(c[name]) for c in pair_coefficients.values()])
        require(values.ndim==2 and np.isfinite(values).all(),"Nonfinite common-port error coefficient")
        delta=np.max(np.abs(values[:,None,:]-values[None,:,:]),axis=(0,1))
        require(np.isfinite(delta).all(),"Nonfinite common-port consistency residual")
        result[name]=dict(maximum_pairwise_delta=float(delta.max()),rms_pairwise_delta=float(np.sqrt(np.mean(delta**2))),
            per_frequency_max=delta.tolist(),pair_values_ri={k:complex_json(v) for k,v in zip(pair_coefficients,values,strict=True)})
        if limit is not None:passed &= bool(np.all(delta<=limit))
    return dict(pairs=list(pair_coefficients),terms=result,maximum_allowed_delta=limit,
        gate_enabled=limit is not None,full_pass=passed if limit is not None else None,
        scope="Common-port 8-term coefficient consistency only; not independent DUT accuracy. No averaging or reordering by residual.")

def pair_closure(port_coefficients, pair, observed, limit):
    """Compare an independently solved non-star pair against star errors.
    T matrices are normalized by the first pair port's k; this leaves
    the relative transmission coefficient k_j/k_i. No refit or averaging.
    """
    i,j=pair
    a,b=port_coefficients[i],port_coefficients[j]
    expected={f"{direction} {term}":c[term]
        for direction,c in (("forward",a),("reverse",b))
        for term in ("directivity","source match","reflection tracking")}
    expected.update({"forward switch term":b["switch term"],"reverse switch term":a["switch term"]})
    require(np.all(np.isfinite(a["k"])) and np.all(np.abs(a["k"])>0),"Nonfinite or zero closure reference k")
    expected["k"]=np.asarray(b["k"])/np.asarray(a["k"])
    terms={}
    for name,value in expected.items():
        value=np.asarray(value);actual=np.asarray(observed[name])
        require(value.shape==actual.shape and value.ndim==1 and np.isfinite(value).all() and np.isfinite(actual).all(),
                "Invalid closure coefficient grid")
        residual=np.abs(value-actual)
        require(np.isfinite(residual).all(),"Nonfinite closure residual")
        terms[name]=dict(maximum_delta=float(residual.max()),rms_delta=float(np.sqrt(np.mean(residual**2))),
            per_frequency_delta=residual.tolist(),predicted_ri=complex_json(value),observed_ri=complex_json(actual),
            full_pass=bool(np.all(residual<=limit)))
    return dict(pair=f"{i+1}-{j+1}",terms=terms,maximum_allowed_delta=limit,
        full_pass=all(t["full_pass"] for t in terms.values()),
        scope="Independent pair coefficient closure against fixed star solution; not physical DUT qualification")

def solr_branch_check(key,calibration,phase_limit,reciprocal_limit):
    hypothesis=calibration.ideals[-1]
    corrected=calibration.apply_cal(calibration.measured[-1])
    phase=np.abs(np.angle(corrected.s[:,1,0]/hypothesis.s[:,1,0],deg=True))
    reciprocal=np.abs(corrected.s[:,1,0]-corrected.s[:,0,1])
    require(np.isfinite(phase).all() and np.isfinite(reciprocal).all(),"Nonfinite SOLR Thru branch residual")
    valid=(phase<=phase_limit)&(reciprocal<=reciprocal_limit)&(abs(corrected.s[:,1,0])>0)
    return dict(pair=key,phase_error_deg=phase.tolist(),reciprocity_residual=reciprocal.tolist(),
        full_pass=bool(valid.all()),valid_points=int(valid.sum()),points=len(valid),
        maximum_phase_error_deg=phase_limit,maximum_reciprocity_residual=reciprocal_limit)

def solve(config,base=None):
    require({"dut","pairs","isolation"} <= set(config) <= {"dut","pairs","isolation","minimum_reflection_rcond","verification","reference_plane_evidence","maximum_common_port_delta","measured_standard_ports","pair_closure_verification","pair_method","solr_evidence","switch_terms_by_port","maximum_thru_phase_error_deg","maximum_thru_reciprocity_residual"},"Expected DUT, pairs and isolation")
    dut,dh=read_network(config["dut"],4,base)
    hashes={"dut":dh}
    def load(role,source,ports):
        n,h=read_network(source,ports,base)
        require(h!=dh and np.array_equal(n.f,dut.f) and np.all(n.z0==dut.z0[0,0]),
                "Distinct standard and exact common frequency/reference required")
        hashes[role]=h
        return n
    raw_ports=config.get("measured_standard_ports",2)
    require(type(raw_ports) is int and raw_ports in (2,4),"Measured standards must be uniformly S2P or S4P")
    limit=positive(config["maximum_common_port_delta"],"maximum common-port coefficient delta") if "maximum_common_port_delta" in config else None
    method=config.get("pair_method","solt")
    require(method in ("solt","solr"),"Unsupported four-port pair method")
    solr_fields={"solr_evidence","switch_terms_by_port","maximum_thru_phase_error_deg","maximum_thru_reciprocity_residual"}
    switches={}
    if method=="solr":
        require(solr_fields<=set(config),"Explicit SOLR switch, branch and reciprocity conditions required")
        proof=config["solr_evidence"]
        require(isinstance(proof,dict) and set(proof)=={"reciprocity","phase_estimate","acquisition"},"Explicit SOLR acquisition evidence required")
        for key in proof:evidence(proof[key],key)
        phase_limit=positive(config["maximum_thru_phase_error_deg"],"maximum Thru phase error")
        require(phase_limit<90,"Thru branch margin must be below 90 degrees")
        reciprocal_limit=positive(config["maximum_thru_reciprocity_residual"],"maximum Thru reciprocity residual")
        sw=config["switch_terms_by_port"]
        require(isinstance(sw,dict) and set(sw)=={"1","2","3","4"},"Four explicit measured receiver switch terms required")
        for p in range(4):switches[p]=load(f"port-{p+1}-switch",sw[str(p+1)],1)
        require(len({hashes[f"port-{p+1}-switch"] for p in range(4)})==4,"Distinct original switch acquisitions required")
    else:
        require(not solr_fields.intersection(config),"SOLR-only settings cannot be used with SOLT")
    pairs=config["pairs"]
    require(isinstance(pairs,dict) and set(pairs)=={"1-2","1-3","1-4"},
            "Explicit common port 1 star calibration required")
    cal_dict={}
    reflection_quality={}
    def pair_inputs(key,pair,ports):
        i,j=(int(p)-1 for p in key.split("-"))
        require(set(pair)=={"measured","known"},"Expected measured and known standards")
        require(set(pair["measured"])==set(pair["known"])=={"open","short","load","thru"},
                "Explicit OSLT standards required for each pair")
        raw_measured=[load(key+"-measured-"+k,pair["measured"][k],ports) for k in ("open","short","load","thru")]
        # S4P raw acquisition is extracted using physical port ordering.
        measured=[rf.subnetwork(n,[i,j]) for n in raw_measured] if ports==4 else raw_measured
        known=[load(key+"-known-"+k,pair["known"][k],2) for k in ("open","short","load","thru")]
        require(len({hashes[key+"-measured-"+k] for k in ("open","short","load","thru")})==4,
                "Distinct measured standards required")
        require(all(np.all(n.s[:,0,1]==0) and np.all(n.s[:,1,0]==0) for n in known[:-1]),
                f"{key}: known reflect standards must be isolated")
        valid,quality=reflection_identifiability(measured,known,2,1,config.get("minimum_reflection_rcond"))
        require(np.all(valid),f"{key}: unidentifiable reflection standards at {np.count_nonzero(~valid)} frequency points")
        reflection_quality[key]=quality
        if method=="solr":
            require(hashes[key+"-known-thru"]!=hashes[key+"-measured-thru"],"Phase estimate cannot be the raw Thru")
            require(np.array_equal(known[-1].s[:,0,1],known[-1].s[:,1,0]) and np.all(abs(known[-1].s[:,1,0])>0),
                    "SOLR requires a reciprocal nonzero phase hypothesis, not a characterized Thru")
        return measured,known
    def arguments(key,measured,known):
        i,j=(int(p)-1 for p in key.split("-"))
        if method=="solr":return dict(method=UnknownThru,measured=measured,ideals=known,switch_terms=(switches[j],switches[i]))
        return dict(method=SOLT,measured=measured,ideals=known,n_thrus=1)
    for i in (2,3,4):
        key=f"1-{i}"
        measured,known=pair_inputs(key,pairs[key],raw_ports)
        cal_dict[(0,i-1)]=arguments(key,measured,known)
    iso=config["isolation"]
    require(isinstance(iso,dict),"Explicit isolation policy required")
    if iso=={"state":"explicit-zero"}:
        isolation=None
    else:
        require(set(iso)=={"state","source"} and iso["state"]=="measured","Invalid isolation policy")
        isolation=load("isolation",iso["source"],4)
    cal=MultiportCal(cal_dict,isolation=isolation)
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        cal.run()
        consistency=common_port_consistency({f"1-{i}":cal.cals[(0,i-1)].coefs_8term for i in (2,3,4)},limit)
        branches=[solr_branch_check(f"1-{i}",cal.cals[(0,i-1)],phase_limit,reciprocal_limit) for i in (2,3,4)] if method=="solr" else None
        closure=None
        if "pair_closure_verification" in config:
            request=config["pair_closure_verification"]
            require(isinstance(request,dict) and set(request)=={"pairs","maximum_coefficient_delta","acquisition_evidence"},"Explicit pair closure verification required")
            proof=evidence(request["acquisition_evidence"],"independent non-star pair acquisition evidence")
            threshold=positive(request["maximum_coefficient_delta"],"maximum closure coefficient delta")
            extra=request["pairs"]
            require(isinstance(extra,dict) and set(extra)=={"2-3","2-4","3-4"},"All three independent non-star pairs required")
            observations=[]
            # A common raw S4P reflect acquisition can legitimately be shared;
            # a non-star Thru must not be a star Thru or another pair Thru.
            used_thrus={hashes[f"1-{i}-measured-thru"] for i in (2,3,4)}
            for key in ("2-3","2-4","3-4"):
                i,j=(int(p)-1 for p in key.split("-"))
                measured,known=pair_inputs(key,extra[key],raw_ports)
                h=hashes[key+"-measured-thru"]
                require(h not in used_thrus,"Distinct non-star Thru acquisition required")
                used_thrus.add(h)
                iso_pair=rf.subnetwork(cal.isolation,[i,j])
                args=arguments(key,[m-iso_pair for m in measured],known)
                klass=args.pop("method");check=klass(**args)
                check.run()
                if branches is not None:branches.append(solr_branch_check(key,check,phase_limit,reciprocal_limit))
                observations.append(pair_closure(cal.coefs,(i,j),check.coefs_8term,threshold))
            closure=dict(pairs=observations,acquisition_evidence=proof,maximum_coefficient_delta=threshold,
                full_pass=all(p["full_pass"] for p in observations),scope="Non-star pair verification only; the fixed star solution is unchanged")
        corrected=cal.apply_cal(dut.copy())
    solver_warnings=[dict(category=w.category.__name__,message=str(w.message)) for w in caught]
    require(corrected.nports==4 and np.array_equal(corrected.f,dut.f)
            and np.array_equal(corrected.z0,dut.z0) and np.isfinite(corrected.s).all(),
            "Invalid corrected four-port network")
    verification=None
    if "verification" in config:
        evidence(config.get("reference_plane_evidence"),"calibration reference plane evidence")
        verification=compare_independent_dut(
            corrected,np.ones(len(corrected),dtype=bool),np.arange(len(corrected)),
            hashes,config["verification"],float(dut.z0[0,0].real),base)
    return corrected,dict(method="MultiportCal-"+method.upper(),solr_branch_verification=None if branches is None else dict(pairs=branches,full_pass=all(p["full_pass"] for p in branches),evidence=proof),engine="scikit-rf",version=rf.__version__,
        source_sha256=hashes,frequency_Hz=dut.f.tolist(),isolation_state=iso["state"],
        common_port=1,measured_standard_ports=raw_ports,common_port_consistency=consistency,pair_closure_verification=closure,physical_qualification=False,reflection_quality=reflection_quality,
        solver_warnings=solver_warnings,independent_dut_verification=verification,reference_plane_evidence=config.get("reference_plane_evidence"),
        scope="Common-port multiport error model; independent physical DUT validation required")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    corrected,report=solve(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    publish_result(corrected,report,args.output_directory)


def publish_result(corrected,report,destination):
    """Preserve diagnostics and refuse corrected S4P on failed requested DUT verification."""
    destination=Path(destination)
    (destination/"multiport-solt.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    branch=report.get("solr_branch_verification")
    if branch is not None and not branch["full_pass"]:
        raise SystemExit("SOLR Thru branch verification failed; see multiport-solt.json. No corrected S4P.")
    consistency=report.get("common_port_consistency")
    if consistency is not None and consistency["gate_enabled"] and not consistency["full_pass"]:
        raise SystemExit("Common-port coefficient consistency failed; see multiport-solt.json. No corrected S4P.")
    closure=report.get("pair_closure_verification")
    if closure is not None and not closure["full_pass"]:
        raise SystemExit("Non-star pair closure verification failed; see multiport-solt.json. No corrected S4P.")
    verification=report["independent_dut_verification"]
    if verification is not None and not verification["full_pass"]:
        raise SystemExit("Requested DUT verification did not pass the entire selected grid; see multiport-solt.json. No corrected S4P.")
    return write_verified_touchstone(corrected,destination,"exploratory-corrected")

if __name__=="__main__":
    main()
