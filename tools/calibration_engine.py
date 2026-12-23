"""Local engineering backend using published scikit-rf calibration classes.

No network services, no proprietary models, no hidden interpolation.
See scikit-rf 2.0.0 calibration API, Engen/Hoer, Marks, Hatab et al.
Outputs are engineering results, not traceable calibration certificates.
"""
import argparse
import csv
import hashlib
import json
import warnings
import tempfile
from pathlib import Path
import numpy as np
import scipy
import skrf as rf
from skrf.calibration import OnePort, SOLT, UnknownThru, TRL, NISTMultilineTRL, TUGMultilineTRL


def require(condition, message):
    if not condition:
        raise ValueError(message)


def evidence(value, name):
    require(isinstance(value, str) and 0 < len(value.strip()) <= 500
            and not any(ord(c) < 32 for c in value), f"Explicit {name} required")
    return value.strip()


def positive(value, name):
    require(isinstance(value, (int, float)) and not isinstance(value, bool)
            and np.isfinite(value) and value > 0, f"Positive finite {name} required")
    return float(value)


def read_network(path, ports, base_dir=None):
    expected = None
    if isinstance(path, dict):
        require(set(path)=={'path','sha256'} and isinstance(path['path'],str) and isinstance(path['sha256'],str) and len(path['sha256'])==64 and all(c in '0123456789abcdef' for c in path['sha256']), 'Invalid hashed source descriptor')
        expected = path['sha256']; path = path['path']
    require(isinstance(path,(str,Path)), 'Source path required')
    path = Path(path)
    if base_dir is not None and not path.is_absolute():
        path = Path(base_dir)/path
    require(path.suffix.lower() == f".s{ports}p" and path.is_file()
            and path.stat().st_size <= 32*1024*1024, "Expected bounded Touchstone file")
    raw = path.read_bytes()
    require(len(raw)<=32*1024*1024, 'Source exceeds size budget')
    digest = hashlib.sha256(raw).hexdigest()
    require(expected is None or digest==expected, 'Source SHA-256 mismatch; use the exact original file')
    # Parse the exact hashed bytes instead of reopening a mutable source path.
    import io
    try:
        decoded=raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded=raw.decode("iso8859-1")
    stream = io.StringIO(decoded)
    stream.name = f"source.s{ports}p"
    n = rf.Network(stream)
    f = n.f
    require(n.nports == ports and 0 < len(f) <= 50000
            and np.isfinite(f).all() and np.all(f >= 0)
            and np.all(np.diff(f) > 0) and np.isfinite(n.s).all()
            and np.isfinite(n.z0).all() and np.all(n.z0 == n.z0[0, 0])
            and n.z0[0, 0].imag == 0 and n.z0[0, 0].real > 0,
            "Finite increasing grid and common positive real reference required")
    return n, digest


def complex_json(values):
    a = np.asarray(values)
    require(np.isfinite(a).all(), "Nonfinite numerical result")
    return np.stack((a.real, a.imag), axis=-1).tolist()


def reflection_identifiability(measured, ideals, ports, n_thrus=0, minimum=None):
    """Diagnostics for the actual OnePort linear system, not another solver.

    m = d + t*g/(1-s*g) gives [g, 1, g*m] [a,d,s]^T = m.
    A finite least-squares answer is not evidence that all three unknowns are
    identifiable. SVD uses the same unscaled, dimensionless system as scikit-rf.
    The mandatory floor is numerical rank, not a physical accuracy tolerance.
    """
    count=len(measured)-n_thrus
    floor=max(count,3)*np.finfo(float).eps
    threshold=floor if minimum is None else positive(minimum,"minimum reflection reciprocal condition")
    require(floor<=threshold<1,"Reflection reciprocal condition must be at least the numerical rank floor and below one")
    valid=np.ones(len(measured[0]),dtype=bool)
    rows=[]
    for port in range(ports):
        g=np.stack([n.s[:,port,port] for n in ideals[:count]],axis=1)
        m=np.stack([n.s[:,port,port] for n in measured[:count]],axis=1)
        design=np.stack((g,np.ones_like(g),g*m),axis=-1)
        singular=np.linalg.svd(design,compute_uv=False)
        ratio=singular[:,-1]/singular[:,0]
        ranks=np.sum(singular>singular[:,0,None]*floor,axis=1)
        accepted=(ranks==3)&np.isfinite(ratio)&(ratio>=threshold)
        valid &= accepted
        rows.append(dict(port=port+1,rank=ranks.tolist(),rcond=ratio.tolist(),
                         singular_values=singular.tolist(),valid=accepted.tolist()))
    return valid,dict(standard_count=count,numerical_rank_floor=floor,
                      minimum_rcond=threshold,ports=rows,
                      scope="Numerical identifiability only; not measurement uncertainty or physical accuracy")


def standard_reconstruction(cal, measured, ideals, ports, n_thrus=0, maximum=None, reflect_only=False):
    """Forward reconstruction in the measured domain. These are fitted
    standards, never held-out validation. SOLT reflect cross channels are not
    fitted observations and are excluded; actual Thru uses all four elements."""
    limit=None if maximum is None else positive(maximum,"standard reconstruction complex S tolerance")
    valid=np.ones(len(measured[0]),dtype=bool)
    rows=[]
    for index,(actual,known) in enumerate(zip(measured,ideals)):
        predicted=cal.embed(known).s
        delta=np.abs(predicted-actual.s)
        full_matrix=ports==1 or (not reflect_only and index>=len(measured)-n_thrus)
        channels=delta if full_matrix else np.diagonal(delta,axis1=1,axis2=2)
        finite=np.isfinite(channels).reshape(len(actual),-1).all(axis=1)
        peak=np.max(channels.reshape(len(actual),-1),axis=1)
        accepted=finite if limit is None else finite&(peak<=limit)
        valid &= accepted
        rows.append(dict(standard_index=index,channels="full-matrix" if full_matrix else "driven-reflections-only",
                         max_abs_delta=[float(v) if ok else None for v,ok in zip(peak,finite)],valid=accepted.tolist()))
    return valid,dict(max_abs_s_error=limit,standards=rows,
                      scope="In-sample forward reconstruction; not independent DUT verification")


def compare_independent_dut(result, valid, original_indices, source, settings, target, base_dir):
    """Compare only original exact frequencies and an independently supplied
    reference at the same physical plane. A numeric threshold is not a
    measurement uncertainty budget. Uncompared points never count as a pass."""
    proof=evidence(settings["characterization_evidence"],"independent DUT characterization evidence")
    plane=evidence(settings["reference_plane_evidence"],"matching DUT reference plane evidence")
    limit=positive(settings["max_abs_s_error"],"DUT complex S tolerance")
    policy=settings["grid_policy"]
    require(policy in ("exact","exact-overlap"),"Explicit verification grid policy required")
    ref,digest=read_network(settings["reference"],result.nports,base_dir)
    require(digest not in source.values(),"Verification reference must be distinct from all calibration sources and DUT")
    require(np.all(ref.z0==target),"Verification reference must use the exact target reference impedance")
    if policy=="exact":
        require(np.array_equal(ref.f,result.f),"Verification exact grid mismatch")
    lookup=np.searchsorted(ref.f,result.f)
    rows=[];compared=accepted=valid_compared=0;maximum=None
    element_maximum=np.zeros((result.nports,result.nports),dtype=float)
    element_failures=np.zeros((result.nports,result.nports),dtype=int)
    for i,(idx,j,f) in enumerate(zip(original_indices,lookup,result.f)):
        row=dict(original_index=int(idx),frequency_Hz=float(f),reference_index=None,
                 status="uncompared",max_abs_delta=None,rms_abs_delta=None,element_abs_delta=None,
                 corrected_ri=complex_json(result.s[i]) if valid[i] and np.isfinite(result.s[i]).all() else None,
                 reference_ri=None)
        if j<len(ref) and ref.f[j]==f:
            compared+=1
            row["reference_index"]=int(j)
            row["reference_ri"]=complex_json(ref.s[j])
            if not valid[i]:
                row["status"]="invalid"
            else:
                delta=np.abs(result.s[i]-ref.s[j])
                if np.isfinite(delta).all():
                    valid_compared+=1
                    element_maximum=np.maximum(element_maximum,delta)
                    element_failures+=(delta>limit)
                    peak=float(delta.max())
                    row.update(status="pass" if peak<=limit else "fail",max_abs_delta=peak,
                               rms_abs_delta=float(np.sqrt(np.mean(delta**2))),element_abs_delta=delta.tolist())
                    accepted+=int(peak<=limit)
                    maximum=peak if maximum is None else max(maximum,peak)
                else:
                    row["status"]="invalid"
        rows.append(row)
    require(compared>0,"No exact independent DUT reference frequency overlap")
    return dict(reference_sha256=digest,grid_policy=policy,target_ohms=target,
                characterization_evidence=proof,reference_plane_evidence=plane,
                max_abs_s_error=limit,selected_points=len(result),compared=compared,
                valid_compared=valid_compared,passed=accepted,max_abs_delta=maximum,
                element_max_abs_delta=element_maximum.tolist() if valid_compared else None,
                element_failed_points=element_failures.tolist(),
                element_order="S[row=receiving port, column=driving port]",
                full_pass=accepted==len(result),overlap_pass=accepted==compared,rows=rows,
                scope="Explicit numerical comparison; no independent physical qualification or uncertainty certification")


def load_candidate_kit(config,base_dir=None):
    """Import portable standards without extending the validated frequency scope.
    A pinned manifest proves byte identity, not trusted metrology provenance."""
    import copy
    config=copy.deepcopy(config)
    descriptor=config.pop("candidate_kit")
    require(isinstance(descriptor,dict) and set(descriptor)=={"path","sha256"},
            "Explicit pinned candidate kit manifest required")
    require(isinstance(descriptor["path"],str) and isinstance(descriptor["sha256"],str)
            and len(descriptor["sha256"])==64,"Invalid candidate kit descriptor")
    path=Path(descriptor["path"])
    if base_dir is not None and not path.is_absolute():path=Path(base_dir)/path
    require(path.is_file() and path.stat().st_size<=4*1024*1024,"Expected bounded candidate kit manifest")
    raw=path.read_bytes()
    require(len(raw)<=4*1024*1024 and hashlib.sha256(raw).hexdigest()==descriptor["sha256"],
            "Candidate kit manifest SHA-256 mismatch")
    kit=json.loads(raw)
    require(kit["schema"]==1 and kit["physical_qualification"] is False
            and kit["method"]==config["method"] and kit["known_grid"]=="exact-subset",
            "Incompatible candidate kit")
    require(kit["reference_plane_evidence"]==config["reference_plane_evidence"],
            "Candidate kit reference plane evidence mismatch")
    require(not any(k in config for k in ("known","known_reflect_pairs","known_thrus")),
            "Candidate kit cannot be mixed with explicit known standard roles")
    method=config["method"]
    if method=="sol":
        count=len(config["measured"])
        require(3<=count<=16,"Invalid SOL standard count")
        expected=[(f"known_{i}",1) for i in range(count)]
    else:
        require(method=="solt" and config.get("reflect_input")=="separate-s1p",
                "Candidate kit requires SOL or separate-S1P SOLT")
        count=len(config["measured_reflect_pairs"])
        through=len(config["measured_thrus"])
        require(3<=count<=15 and 1<=through<=16 and through==config["n_thrus"],
                "Invalid SOLT standard count")
        expected=[(f"known_reflect_pairs_{i}_p{j+1}",1) for i in range(count) for j in range(2)]
        expected.extend((f"known_thru_{i}",2) for i in range(through))
    rows=kit["standards"]
    require(isinstance(rows,list) and len(rows)==len(expected),"Candidate kit role count mismatch")
    sources=[]
    for i,(row,(role,ports)) in enumerate(zip(rows,expected,strict=True)):
        require(row["role"]==role and row["model"] in ("data-based","coefficient-based"),
                "Candidate kit role or model mismatch")
        src=row["source"]
        require(isinstance(src,dict) and set(src)=={"path","sha256"}
                and src["path"]==f"standard-{i:02d}.s{ports}p","Unsafe candidate kit source name")
        file=path.parent/src["path"]
        require(not file.is_symlink() and file.resolve().parent==path.parent.resolve(),
                "Candidate kit source must be local regular file")
        n,digest=read_network(dict(path=str(file.resolve()),sha256=src["sha256"]),ports)
        require(np.all(n.z0==kit["reference_ohms"]),"Candidate kit standard impedance mismatch")
        if row["model"]=="data-based":
            require(digest==row["characterized_source_sha256"],"Retained standard source mismatch")
        sources.append(dict(path=str(file.resolve()),sha256=digest))
    if method=="sol":config["known"]=sources
    else:
        config["known_reflect_pairs"]=[sources[2*i:2*i+2] for i in range(count)]
        config["known_thrus"]=sources[2*count:]
    config["known_grid"]="exact-subset"
    f=np.asarray(kit["frequency_Hz"],dtype=float)
    require(f.ndim==1 and 0<len(f)<=50000 and np.isfinite(f).all()
            and np.all(f>=0) and np.all(np.diff(f)>0),"Invalid kit validated frequency grid")
    return config,dict(manifest_sha256=descriptor["sha256"],frequency_Hz=f.tolist(),
        reference_ohms=positive(kit["reference_ohms"],"kit reference impedance"),
        standard_roles={r["role"]:r["model"] for r in rows},
        independent_reference_sha256=kit["independent_reference_sha256"],
        physical_qualification=False,
        scope="Candidate standard reuse only; not validation of a new DUT or calibration acquisition")


def solve(config, base_dir=None):
    kit_provenance=None
    if "candidate_kit" in config:
        config,kit_provenance=load_candidate_kit(config,base_dir)
    method = config["method"]
    require(method in ("sol", "solt", "solr", "trl", "lrl", "nist-mtrl", "tug-mtrl"),
            "Unsupported method")
    require(method=="solt" or "maximum_12term_consistency_error" not in config,
            "12-term consistency threshold applies only to SOLT")
    plane = evidence(config["reference_plane_evidence"], "reference plane evidence")
    ports = 1 if method == "sol" else 2
    source = {}
    original, source["dut"] = read_network(config["dut"], ports, base_dir)
    band = config.get("band_hz")
    if band is not None:
        require(isinstance(band,list) and len(band)==2 and all(isinstance(v,(int,float)) and not isinstance(v,bool) and np.isfinite(v) for v in band), "Explicit finite band bounds required")
        lo,hi=band
        require(original.f[0]<=lo<=hi<=original.f[-1],"Requested band outside original measurement bounds")
        indices=np.flatnonzero((original.f>=lo)&(original.f<=hi))
        require(len(indices)>0,"Requested band has no original samples")
    else:
        indices=np.arange(len(original))
    # SOL/SOLT solve each frequency independently. A caller may explicitly
    # predeclare sparse ORIGINAL sample indices for a characterized-reference
    # comparison. Never infer this selection from DUT errors; never apply to
    # TRL/mTRL where dropping samples may alter propagation branch tracking.
    selection=config.get("original_sample_indices")
    if "original_sample_indices" in config:
        require(method in ("sol","solt"),"Sparse sample selection is supported only for SOL/SOLT")
        require(isinstance(selection,list) and 0<len(selection)<=len(original)
                and all(type(i) is int and 0<=i<len(original) for i in selection),
                "Explicit nonempty original integer sample indices required")
        selected=np.asarray(selection,dtype=int)
        require(np.all(np.diff(selected)>0),"Original sample indices must be unique and increasing")
        require(np.isin(selected,indices).all(),"Original sample selection falls outside requested band")
        evidence(config.get("sample_selection_evidence"),"original sample selection evidence")
        indices=selected
    else:
        require("sample_selection_evidence" not in config,"Selection evidence requires explicit sample indices")
    dut=original[indices]
    z = float(dut.z0[0, 0].real)
    if kit_provenance is not None:
        require(z==kit_provenance["reference_ohms"],"Candidate kit DUT impedance mismatch")
        require(np.isin(dut.f,kit_provenance["frequency_Hz"]).all(),
                "Requested DUT frequencies outside candidate kit validated scope")

    def load(path, count, role, known=False):
        n, h = read_network(path, count, base_dir)
        require(np.all(n.z0 == z), f"{role}: reference mismatch")
        if known and config.get("known_grid","exact")=="exact-subset":
            ix=np.searchsorted(n.f,dut.f)
            require(np.all(ix<len(n.f)) and np.array_equal(n.f[ix],dut.f), f"{role}: missing exact known frequency")
            n=rf.Network(frequency=dut.frequency,s=n.s[ix],z0=z)
        else:
            require(np.array_equal(n.f, original.f), f"{role}: exact original grid mismatch")
            n=n[indices]
        require(np.array_equal(n.f, dut.f),f"{role}: selected grid mismatch")
        source[role] = h
        return n

    def load_group(paths, count, prefix, minimum, maximum=16, known=False):
        require(isinstance(paths, list) and minimum <= len(paths) <= maximum,
                f"Invalid {prefix} count")
        return [load(p, count, f"{prefix}{i}",known) for i,p in enumerate(paths)]

    kwargs = {}
    indirect_switch_quality=None
    reflection_quality=None
    reflection_valid=np.ones(len(dut),dtype=bool)
    reference_mode='characterized-constant-real'
    c0=None
    if ports == 2:
        iso = config["isolation"]
        require(iso["state"] in ("explicit-zero", "measured", "resolved-before-import"),
                "Explicit isolation state required")
        if iso["state"] == "measured":
            kwargs["isolation"] = load(iso["path"], 2, "isolation")
        if method not in ("solt",):
            sw = config["switch_terms"]
            allowed_switch_states=("measured","indirect-reciprocal","resolved-before-import","explicit-zero") if method=="solr" else ("measured","indirect-reciprocal","resolved-before-import")
            require(sw["state"] in allowed_switch_states,
                    "Explicit switch-term state required")
            if sw["state"]=="explicit-zero":
                require(iso["state"]=="explicit-zero" and set(sw)=={"state"},
                        "SOLR zero-switch assumption requires explicit zero isolation and no supplied switch files")
            if sw["state"] == "measured":
                kwargs["switch_terms"] = (load(sw["forward"], 1, "switch_forward"),
                                          load(sw["reverse"], 1, "switch_reverse"))
            if sw["state"]=="indirect-reciprocal":
                require(set(sw)=={"state","estimation"} and iso["state"]=="explicit-zero",
                        "Indirect switch terms require explicit zero isolation and a reciprocal-device estimation job")
                from estimate_switch_terms import estimate
                estimation=sw["estimation"]
                # The estimates must be derived from original reciprocal
                # measurements, never from a DUT or corrected data chosen by residual.
                require(isinstance(estimation,dict),"Explicit switch estimation settings required")
                terms,indirect_switch_quality=estimate(estimation,base_dir)
                require(terms is not None,"Indirect switch-term estimation refused on original grid")
                require(all(np.array_equal(t.f,original.f) and np.all(t.z0==z) for t in terms),
                        "Indirect switch estimate original grid/reference mismatch")
                for i,h in enumerate(indirect_switch_quality["source_sha256"]):
                    require(h!=source["dut"],"DUT bytes must not be used to estimate switch terms")
                    source[f"switch_reciprocal_{i}"]=h
                if "direct_verification" in indirect_switch_quality:
                    for direction,h in indirect_switch_quality["direct_verification"]["source_sha256"].items():
                        source[f"switch_direct_reference_{direction}"]=h
                kwargs["switch_terms"]=tuple(t[indices] for t in terms)
            require(not (iso["state"] == "measured" and sw["state"] != "measured"),
                    "Measured raw isolation requires directly measured switch-term state")
        else:
            require(iso["state"] != "resolved-before-import",
                    "12-term SOLT requires raw directional data or explicit zero isolation")
            evidence(config["directional_measurement_evidence"], "raw directional measurement evidence")

    solr_quality=None
    if method in ("sol", "solt", "solr"):
        require(config.get("known_grid","exact") in ("exact","exact-subset"),"Explicit known grid policy required")
        separate=method in ("solt","solr") and config.get("reflect_input","paired-s2p")=="separate-s1p"
        if method=="solr":
            require(separate and iso["state"]!="measured",
                    "SOLR requires separate S1P reflects and explicit-zero or previously resolved isolation")
            evidence(config["reciprocal_thru_evidence"],"reciprocal Thru evidence")
            evidence(config["thru_phase_estimate_evidence"],"independent Thru phase estimate evidence")
            evidence(config["switch_term_evidence"],"switch-term acquisition or prior resolution evidence")
            require("known_thrus" not in config and "max_standard_residual" not in config,
                    "SOLR takes a branch estimate, not characterized Thru or known-standard full reconstruction gate")
        if separate:
            def pairs(key,known=False):
                values=config[key]
                require(isinstance(values,list) and 3<=len(values)<=15,"Three or more reflect pairs required")
                result=[]
                for i,pair in enumerate(values):
                    require(isinstance(pair,list) and len(pair)==2,"Two explicit S1P observations required")
                    a,b=[load(p,1,f"{key}_{i}_p{j+1}",known) for j,p in enumerate(pair)]
                    # scikit-rf's documented disconnected reflect representation;
                    # structural zeros are not measured transmission data.
                    result.append(rf.network.two_port_reflect(a,b))
                return result
            measured=pairs("measured_reflect_pairs")
            ideals=pairs("known_reflect_pairs",True)
            require(len(measured)==len(ideals),"Measured/known reflect role mismatch")
            mth=load_group(config["measured_thrus"],2,"measured_thru_",1)
            if method=="solr":
                require(len(mth)==1,"SOLR requires exactly one reciprocal Thru")
                kth=[load(config["thru_phase_estimate"],2,"thru_phase_estimate",True)]
                require(np.array_equal(kth[0].s[:,0,1],kth[0].s[:,1,0]) and
                        np.all(np.abs(kth[0].s[:,1,0])>0),
                        "Reciprocal nonzero Thru transmission branch estimate required")
            else:
                kth=load_group(config["known_thrus"],2,"known_thru_",len(mth),len(mth),True)
            require(config["n_thrus"]==len(mth),"Thru count mismatch")
            measured+=mth;ideals+=kth
        else:
            require(method=="sol" or config.get("reflect_input","paired-s2p")=="paired-s2p","Invalid reflect input")
            measured = load_group(config["measured"], ports, "measured_", 3 if ports == 1 else 4)
            ideals = load_group(config["known"], ports, "known_", len(measured),len(measured),True)
        if ports == 1:
            cal = OnePort(measured=measured, ideals=ideals)
        else:
            n_thrus = config["n_thrus"]
            require(isinstance(n_thrus,int) and not isinstance(n_thrus,bool)
                    and 1 <= n_thrus <= len(measured)-3, "Explicit thru count required")
            require(all(np.all(n.s[:,0,1] == 0) and np.all(n.s[:,1,0] == 0)
                        for n in ideals[:-n_thrus]), "Known reflect standards must be isolated")
            if method=="solr":
                require(n_thrus==1,"SOLR requires one unknown Thru")
                cal=UnknownThru(measured=measured,ideals=ideals,**kwargs)
            else:
                cal = SOLT(measured=measured, ideals=ideals, n_thrus=n_thrus, **kwargs)
        reflection_valid,reflection_quality=reflection_identifiability(
            measured,ideals,ports,0 if ports==1 else n_thrus,config.get("minimum_reflection_rcond"))
        natural = target = z
        ref_evidence = evidence(config["known_standard_evidence"], "characterized standard evidence")
    else:
        require("minimum_reflection_rcond" not in config and "max_standard_residual" not in config,
                "SOL/SOLT standard acceptance settings do not apply to TRL methods")
        require(np.all(dut.f > 0), "TRL requires positive frequencies")
        lines = load_group(config["lines"], 2, "line_", 2)
        lengths = np.asarray(config["lengths_m"], dtype=float)
        require(lengths.shape == (len(lines),) and np.isfinite(lengths).all()
                and lengths[0] >= 0 and np.all(np.diff(lengths)>0), "Distinct increasing physical line lengths required")
        reflect_input=config.get("reflect_input","paired-s2p")
        require(reflect_input in ("paired-s2p","separate-s1p"),"Explicit reflect format required")
        if reflect_input=="separate-s1p":
            require(iso["state"]!="measured","Measured leakage requires paired raw reflect S2P; structural cross channels are not observations")
            pair=config["reflect"]
            require(isinstance(pair,list) and len(pair)==2,"Two separate S1P reflects required")
            a,b=[load(p,1,f"reflect_{j+1}") for j,p in enumerate(pair)]
            reflect=rf.network.two_port_reflect(a,b)
        else:
            reflect = load(config["reflect"], 2, "reflect")
        sign = config["reflect_sign"]
        require(sign in (-1,1) and not isinstance(sign,bool), "Reflect sign must be +1 or -1")
        er = positive(config["er_est"], "independent effective permittivity estimate")
        off = float(config["reflect_offset_m"])
        require(np.isfinite(off), "Finite reflect offset required")
        ref = config["natural_reference"]
        target = positive(ref["target_ohms"], "target reference")
        ref_evidence = evidence(ref["evidence"], "independent line reference evidence")
        reference_mode=ref.get("kind","characterized-constant-real")
        require(reference_mode in ("characterized-constant-real","tem-capacitance-per-length"),"Explicit supported line reference model required")
        if reference_mode=="tem-capacitance-per-length":
            require(method in ("lrl","nist-mtrl","tug-mtrl") and "ohms" not in ref and ref.get("assumption")=="TEM-G-per-length-zero",
                    "Multiline TEM capacitance reference requires independently known C0, G=0 assumption and no constant Zc override")
            c0=positive(ref["capacitance_F_per_m"],"independent capacitance per length")
            natural=None
        else:
            require("capacitance_F_per_m" not in ref,"Do not combine independent capacitance and constant line reference")
            natural=positive(ref["ohms"],"characterized constant real line reference")
        if method == "trl":
            require(len(lines) == 2 and lengths[0] == 0 and off == 0,
                    "TRL path uses zero-length Thru and midpoint reflect; use LRL for finite Thru")
            media = rf.media.DefinedGammaZ0(frequency=dut.frequency,
                        z0=z, gamma=1j*2*np.pi*dut.f*np.sqrt(er)/299792458)
            approx = media.line(float(lengths[1]), unit="m")
            cal = TRL(measured=[lines[0],reflect,lines[1]],
                      ideals=[None,sign,approx], **kwargs)
        elif method in ("lrl", "nist-mtrl"):
            shift=config.get("reference_plane_shift_m",[0.,0.])
            require(isinstance(shift,list) and len(shift)==2 and all(isinstance(v,(int,float)) and not isinstance(v,bool) and np.isfinite(v) for v in shift),
                    "Reference plane shift must contain two finite signed distances in meters")
            if any(shift):
                evidence(config.get("reference_plane_shift_evidence"),"independent reference plane shift evidence")
            require((method=="lrl" and len(lines)==2 and lengths[0]>0)
                    or (method=="nist-mtrl" and len(lines)>=3),
                    "LRL uses two finite lines; mTRL uses at least three")
            cal = NISTMultilineTRL(measured=[lines[0],reflect,*lines[1:]],Grefls=[sign],
                    l=lengths.tolist(),er_est=er,refl_offset=[off],ref_plane=list(shift),
                    z0_line=natural,c0=c0,z0_ref=target,**kwargs)
        else:
            require(len(lines)>=3,"TUG mTRL requires at least three lines")
            cal = TUGMultilineTRL(line_meas=lines,line_lengths=lengths.tolist(),er_est=er,
                    reflect_meas=reflect,reflect_est=sign,reflect_offset=off,ref_plane=0,**kwargs)

    require(all(v != source["dut"] for k,v in source.items() if k != "dut"),
            "DUT bytes must not be used as a standard")
    measured_hashes=[v for k,v in source.items() if k.startswith(("measured_","line_")) or k.startswith("reflect")]
    require(len(set(measured_hashes))==len(measured_hashes),"Distinct original measured standard bytes required")
    if method=="solt" and "isolation" in source:
        # A matched-load pair may legitimately supply both reflection and
        # leakage observations, but only when explicitly identified as such.
        # Other calibration roles must not silently double as isolation.
        reused=[k for k,v in source.items() if k!="isolation" and v==source["isolation"]]
        if reused:
            role=config["isolation"].get("shared_matched_load_role")
            require(isinstance(role,str) and reused==[role] and role.startswith("measured_")
                    and not role.startswith(("measured_thru_","measured_reflect_pairs_")),
                    "Isolation source reuse requires an explicit paired matched-load observation")
            index=int(role.removeprefix("measured_"))
            require(index<len(measured)-n_thrus and np.all(ideals[index].s==0),
                    "Shared isolation must be a characterized ideal matched-load pair")
    # Keep warnings; no automatic retries or substitutions.
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        cal.run()
        if method=="tug-mtrl" and c0 is not None:
            # Same TEM, G'=0 reference model as NISTMultilineTRL.
            # TUG solves gamma but does not solve absolute Zc without an anchor.
            # Use the documented EightTerm renormalization for traveling waves.
            tug_gamma=np.asarray(cal.gamma)
            tug_zc=tug_gamma/(1j*2*np.pi*dut.f*c0)
            require(tug_zc.shape==(len(dut),) and np.isfinite(tug_zc).all()
                    and np.all(tug_zc.real>0),"Invalid anchored TUG characteristic impedance")
            cal.renormalize(tug_zc,target)
        elif method in ("trl","tug-mtrl") and natural != target:
            # Mature eight-term reference change, not custom rederivation.
            cal.renormalize(natural,target)
        result = cal.apply_cal(dut)
    require(np.array_equal(result.f,dut.f), "Solver changed original grid")
    valid = np.isfinite(result.s).all(axis=(1,2))
    standard_quality=None
    if reflection_quality is not None:
        if method=="solr":
            # The approximate Thru is not a characterized standard. Check
            # only the known disconnected reflect channels in reconstruction.
            standard_valid,standard_quality=standard_reconstruction(cal,measured[:-1],ideals[:-1],2,0,reflect_only=True)
            solved=cal.apply_cal(measured[-1]).s
            phase_est=ideals[-1].s[:,1,0]
            transmission=solved[:,1,0]
            reciprocal_delta=np.abs(transmission-solved[:,0,1])
            phase_delta=np.abs(np.angle(transmission/phase_est,deg=True))
            margin=positive(config["maximum_thru_phase_estimate_error_deg"],"SOLR branch phase gate")
            require(margin<90,"SOLR branch gate must be below 90 degrees")
            reciprocity_limit=positive(config["maximum_thru_reciprocity_error"],"SOLR reciprocity gate")
            solr_valid=np.isfinite(solved).all(axis=(1,2)) & np.isfinite(phase_delta) & (np.abs(transmission)>0) & (phase_delta<=margin) & (reciprocal_delta<=reciprocity_limit)
            valid &= solr_valid
            solr_quality=dict(phase_estimate_error_deg=[float(v) if np.isfinite(v) else None for v in phase_delta],
                reciprocity_delta=[float(v) if np.isfinite(v) else None for v in reciprocal_delta],
                accepted=solr_valid.tolist(),maximum_phase_error_deg=margin,maximum_reciprocity_error=reciprocity_limit,
                solved_thru_ri=[complex_json(v) if np.isfinite(v).all() else None for v in solved],
                reciprocal_thru_evidence=config["reciprocal_thru_evidence"],
                thru_phase_estimate_evidence=config["thru_phase_estimate_evidence"],
                switch_term_evidence=config["switch_term_evidence"],
                scope="UnknownThru branch and reciprocity consistency; not independent Thru characterization or accuracy")
        else:
            standard_valid,standard_quality=standard_reconstruction(
                cal,measured,ideals,ports,0 if ports==1 else n_thrus,config.get("max_standard_residual"))
        valid &= reflection_valid & standard_valid
    twelve_quality=None
    twelve_valid=np.ones(len(dut),dtype=bool)
    if method=="solt":
        # Marks consistency relation as implemented by scikit-rf.
        # This is a standard-only algebraic diagnostic, not independent
        # accuracy or uncertainty. Do not silently modify the coefficients.
        with np.errstate(divide="ignore",invalid="ignore",over="ignore"):
            residual=np.asarray(cal.verify_12term)
            magnitude=np.abs(residual)
        require(residual.shape==(len(dut),),"Unexpected 12-term consistency dimensions")
        finite=np.isfinite(residual)&np.isfinite(magnitude)
        limit=config.get("maximum_12term_consistency_error")
        if "maximum_12term_consistency_error" in config:
            limit=positive(limit,"maximum SOLT 12-term consistency error")
            twelve_valid=finite&(magnitude<=limit)
            valid &= twelve_valid
        twelve_quality=dict(residual_ri=[complex_json(v) if ok else None for v,ok in zip(residual,finite)],
            residual_magnitude=[float(v) if ok else None for v,ok in zip(magnitude,finite)],
            finite=finite.tolist(),maximum_allowed=limit,gate_enabled=limit is not None,
            accepted=twelve_valid.tolist() if limit is not None else None,
            max_finite_magnitude=float(magnitude[finite].max()) if finite.any() else None,
            reference="https://scikit-rf.readthedocs.io/en/latest/api/calibration/generated/skrf.calibration.calibration.SOLT.verify_12term.html",
            scope="Marks 12-term consistency relation; standard-derived internal error-model check only, not independent DUT accuracy")
    line_condition=None
    if method=="trl":
        # Engen-Hoer phase separation: a line and thru become degenerate
        # at integer multiples of 180 degrees. Report the solved line's
        # phase distance from those points, not a frequency cap or a
        # guarantee of accuracy. A caller may explicitly require a margin.
        transmission=cal.ideals[2].s[:,1,0]
        phase=np.abs(np.angle(transmission,deg=True))
        separation=np.minimum(phase,180-phase)
        finite_phase=np.isfinite(separation)&np.isfinite(transmission)&(np.abs(transmission)>0)
        margin=config.get("minimum_line_phase_margin_deg")
        if margin is not None:
            margin=positive(margin,"explicit TRL line phase margin")
            require(margin<90,"TRL phase margin must be less than 90 degrees")
            valid &= finite_phase & (separation>=margin)
        else:
            valid &= finite_phase
        line_condition=dict(solved_phase_distance_from_180_deg=[float(v) if ok else None for v,ok in zip(separation,finite_phase)],
                            solved_line_transmission_ri=[complex_json(v) if ok else None for v,ok in zip(transmission,finite_phase)],
                            recommended_20deg_margin=[bool(ok and v>=20) for v,ok in zip(separation,finite_phase)],
                            required_margin_deg=margin,
                            scope="Solved phase separation is a conditioning indicator, not independent evidence of correct branch or accuracy")
    elif method=="lrl":
        require("minimum_line_phase_margin_deg" not in config,"Use the explicit LRL phase margin for finite lines")
        # Use the mature NIST solver's propagation constant and actual
        # physical length difference. No fixed frequency ceiling, no DUT
        # error-based selection, and no new calibration algorithm.
        delta_length=float(lengths[1]-lengths[0])
        gamma=np.asarray(cal.gamma)
        require(gamma.shape==(len(dut),),"Unexpected LRL gamma dimensions")
        finite_phase=np.isfinite(gamma)
        phase=np.full(len(dut),np.nan)
        phase[finite_phase]=np.remainder(np.rad2deg(gamma[finite_phase].imag*delta_length),180.)
        separation=np.minimum(phase,180.-phase)
        finite_phase &= np.isfinite(separation)
        margin=config.get("minimum_lrl_phase_margin_deg")
        if margin is not None:
            margin=positive(margin,"explicit LRL line phase margin")
            require(margin<90,"LRL phase margin must be less than 90 degrees")
            valid &= separation>=margin
        valid &= finite_phase
        line_condition=dict(solved_phase_distance_from_180_deg=[float(v) if ok else None for v,ok in zip(separation,finite_phase)],
                            recommended_20deg_margin=[bool(ok and v>=20) for v,ok in zip(separation,finite_phase)],
                            required_margin_deg=margin,length_difference_m=delta_length,
                            scope="NIST solved gamma and finite line length difference; conditioning indicator only, not physical accuracy")
    else:
        require("minimum_line_phase_margin_deg" not in config,"Single-line TRL phase margin is not applicable to this method")
    require(method=="lrl" or "minimum_lrl_phase_margin_deg" not in config,"LRL phase margin is only applicable to finite two-line LRL")
    require(method in ("lrl","nist-mtrl") or "reference_plane_shift_m" not in config,
            "Explicit reference plane shift currently supported only for NIST LRL/mTRL")
    # Use the mature solver's own standard-only conditioning metric.
    # No DUT-based line selection or uncertainty claim. Optional explicit
    # thresholds affect validity, but do not alter the solved coefficients.
    multiline_quality=None
    multiline_valid=np.ones(len(dut),dtype=bool)
    nist_methods=("lrl","nist-mtrl")
    require(method in nist_methods or "maximum_normalized_std" not in config,
            "Normalized standard deviation threshold requires NIST LRL/mTRL")
    require(method=="tug-mtrl" or "minimum_effective_phase_deg" not in config,
            "Effective phase threshold requires TUG mTRL")
    if method in nist_methods or method=="tug-mtrl":
        gamma=np.asarray(cal.gamma)
        require(gamma.shape==(len(dut),),"Unexpected multiline propagation dimensions")
        # For each physical pair, distance to multiples of 180 degrees.
        # Accumulate only per-point extrema/counts, not an Nxpair matrix.
        finite=np.isfinite(gamma)
        best=np.zeros(len(dut));best_pair=np.full((len(dut),2),-1,dtype=int)
        count=np.zeros(len(dut),dtype=int)
        with np.errstate(invalid="ignore",over="ignore"):
            for i in range(len(lengths)):
                for j in range(i+1,len(lengths)):
                    phase=np.remainder(np.rad2deg(gamma.imag*(lengths[j]-lengths[i])),180.)
                    distance=np.minimum(phase,180.-phase)
                    ok=finite & np.isfinite(distance)
                    improve=ok & ((best_pair[:,0]<0)|(distance>best))
                    best[improve]=distance[improve];best_pair[improve]=[i,j]
                    count+=ok & (distance>=20.)
        multiline_valid &= finite & (best_pair[:,0]>=0)
        multiline_quality=dict(pair_count=len(lengths)*(len(lengths)-1)//2,
            best_pair_indices=[row.tolist() if row[0]>=0 else None for row in best_pair],
            best_pair_phase_margin_deg=[float(v) if pair[0]>=0 else None for v,pair in zip(best,best_pair)],
            pairs_at_least_20deg=count.tolist(),
            scope="Standard-only solved phase coverage and library conditioning; not measured uncertainty or DUT-based selection")
        if method in nist_methods:
            metric=np.asarray(cal.nstd,dtype=float)
            require(metric.shape==(len(dut),),"Unexpected NIST nstd dimensions")
            metric_valid=np.isfinite(metric)&(metric>0)
            threshold=config.get("maximum_normalized_std")
            if threshold is not None:
                threshold=positive(threshold,"maximum NIST normalized standard deviation")
                metric_valid &= metric<=threshold
            multiline_quality.update(metric_name="nist_normalized_standard_deviation",
                metric=[float(v) if np.isfinite(v) else None for v in metric],maximum_normalized_std=threshold)
        else:
            metric=np.asarray(cal.effective_phase_deg,dtype=float)
            require(metric.shape==(len(dut),),"Unexpected TUG effective phase dimensions")
            metric_valid=np.isfinite(metric)&(metric>=0)&(metric<=90)
            threshold=config.get("minimum_effective_phase_deg")
            if threshold is not None:
                threshold=positive(threshold,"minimum TUG effective phase")
                require(threshold<=90,"TUG effective phase cannot exceed 90 degrees")
                metric_valid &= metric>=threshold
            multiline_quality.update(metric_name="tug_effective_phase_deg",
                metric=[float(v) if np.isfinite(v) else None for v in metric],minimum_effective_phase_deg=threshold)
        multiline_valid &= metric_valid
        valid &= multiline_valid
        multiline_quality["accepted"]=multiline_valid.tolist()
    coefficients = {}
    for key,value in cal.coefs.items():
        a = np.asarray(value)
        require(a.shape == (len(dut),), f"Unexpected coefficient dimensions: {key}")
        coefficients[key] = [complex_json(v) if np.isfinite(v) else None for v in a]
        valid &= np.isfinite(a)
    report = dict(method=method, engine="scikit-rf", version=rf.__version__,
                  numpy=np.__version__, scipy=scipy.__version__, source_sha256=source,
                  reference_plane_evidence=plane, reference_evidence=ref_evidence,
                  settings={k:config[k] for k in ("known_grid","n_thrus","reflect_input","lengths_m","er_est","reflect_offset_m","reflect_sign","reference_plane_shift_m","reference_plane_shift_evidence") if k in config},
                  isolation_state=config.get("isolation",{}).get("state"),switch_state=config.get("switch_terms",{}).get("state"),
                  natural_ohms=natural, target_ohms=target, reference_mode=reference_mode, capacitance_F_per_m=c0,
                  reference_model_assumption='TEM-G-per-length-zero' if c0 is not None else None,
                  frequency_Hz=dut.f.tolist(), original_indices=indices.tolist(), original_points=len(original), requested_band_hz=band,
                  sample_selection_policy="explicit-original-indices" if selection is not None else "all-in-band",
                  sample_selection_evidence=config.get("sample_selection_evidence"),
                  excluded_original_points=len(original)-len(indices), warnings=[str(w.message) for w in caught],
                  coefficients=coefficients, valid=valid.tolist(),
                  corrected_ri=[complex_json(s) if ok else None for s,ok in zip(result.s,valid)],
                  raw_dut_ri=complex_json(dut.s),
                  scope="Engineering library execution only; no independent physical qualification")
    if kit_provenance is not None:
        report["candidate_kit_provenance"]=kit_provenance
    if indirect_switch_quality is not None:
        # Keep the original estimation grid and conditioning evidence even
        # when calibration selects a band. Never relabel as direct measurement.
        report["indirect_switch_estimation"]=indirect_switch_quality
    if method=="solt":
        # Retain declared acquisition conditions with the numerical result.
        # Structural zeros in S1P reflect pairs are not leakage observations.
        report["directional_measurement_evidence"]=config["directional_measurement_evidence"]
        report["isolation_observation"]=dict(
            state=iso["state"],
            source_sha256=source.get("isolation"),
            shared_matched_load_role=iso.get("shared_matched_load_role") if iso["state"]=="measured" else None,
            measured_ri=complex_json(kwargs["isolation"].s) if iso["state"]=="measured" else None,
            scope="Declared raw matched-load leakage observation; zero assumption is not measured isolation")
    if twelve_quality is not None:
        report["twelve_term_consistency"]=twelve_quality
    if solr_quality is not None:
        report["unknown_thru_diagnostics"]=solr_quality
    if multiline_quality is not None:
        report["multiline_conditioning"]=multiline_quality
    if reflection_quality is not None:
        report["reflection_identifiability"]=reflection_quality
        report["standard_reconstruction"]=standard_quality
    # Expose mature solver line quantities, not a bespoke impedance estimate.
    for attr,key in (("gamma","gamma_per_m_ri"),("er_eff","effective_permittivity_ri")):
        if hasattr(cal,attr):
            values=np.asarray(getattr(cal,attr))
            if values.shape==(len(dut),):
                report[key]=[complex_json(v) if np.isfinite(v) else None for v in values]
    if c0 is not None:
        zc=tug_zc if method=="tug-mtrl" else np.asarray(cal.z0)
        require(zc.shape==(len(dut),),"Unexpected anchored characteristic impedance dimensions")
        valid &= np.isfinite(zc)&(zc.real>0)
        report["characteristic_impedance_ri"]=[complex_json(v) if np.isfinite(v) else None for v in zc]
        report["valid"]=valid.tolist()
        report["corrected_ri"]=[complex_json(s) if ok else None for s,ok in zip(result.s,valid)]
    # Only an explicitly anchored complex characteristic impedance allows
    # a model-based RLGC extraction. Do not treat target/reference Z0 as Zc.
    # scikit-rf's documented conversion: Y'=gamma/Zc, Z'=gamma*Zc.
    if c0 is not None:
        from skrf.tlineFunctions import propagation_impedance_2_distributed_circuit
        gamma=np.asarray(cal.gamma)
        require(gamma.shape==zc.shape,"Unexpected propagation constant dimensions")
        usable=valid & np.isfinite(gamma) & (np.abs(zc)>0) & (dut.f>0)
        with np.errstate(divide="ignore",invalid="ignore",over="ignore"):
            y,zseries=propagation_impedance_2_distributed_circuit(gamma[usable],zc[usable])
            omega=2*np.pi*dut.f[usable]
            values=np.column_stack((zseries.real,zseries.imag/omega,y.real,y.imag/omega))
        finite=np.isfinite(values).all(axis=1)
        rows=[None]*len(dut)
        for i,v,ok in zip(np.flatnonzero(usable),values,finite):
            if ok:
                rows[int(i)]=dict(R_ohm_per_m=float(v[0]),L_H_per_m=float(v[1]),
                    G_S_per_m=float(v[2]),C_F_per_m=float(v[3]),
                    alpha_Np_per_m=float(gamma[i].real),beta_rad_per_m=float(gamma[i].imag))
        report["distributed_line_model"]=dict(rows=rows,available_points=sum(r is not None for r in rows),
            input_capacitance_F_per_m=c0,assumption="TEM-G-per-length-zero",
            scope="Derived from solver gamma and anchored Zc, not independently measured RLGC; C and G reflect assumed model. Negative values retained for diagnostics.",
            reference="https://scikit-rf-official.readthedocs.io/en/stable/skrf/generated/skrf.tlineFunctions.propagation_impedance_2_distributed_circuit.html")
    if line_condition is not None:
        # Give the operator exact, contiguous retry ranges rather than
        # requiring manual reconstruction from hundreds of valid flags.
        # Only standard-derived phase and numerical validity are used.
        # Re-solving any proposed sub-band still has to pass its own gates.
        retry_margin=margin if margin is not None else 20.0
        retry_mask=valid & finite_phase & (separation>=retry_margin)
        selected=np.flatnonzero(retry_mask)
        runs=np.split(selected,np.flatnonzero(np.diff(indices[selected])!=1)+1) if len(selected) else []
        line_condition["retry_band_margin_deg"]=retry_margin
        line_condition["retry_band_candidates"]=[
            dict(band_hz=[float(dut.f[r[0]]),float(dut.f[r[-1]])],
                 original_index_start=int(indices[r[0]]),
                 original_index_end=int(indices[r[-1]]),points=len(r))
            for r in runs
        ]
        line_condition["retry_band_scope"]="Contiguous original measured points only; re-run with band_hz and the applicable explicit phase margin. Candidate ranges are not a guarantee of valid re-solve or physical accuracy."
        report["line_condition"]=line_condition
    # Retain independent rejection causes; do not infer physical accuracy
    # from a valid numerical solution.
    reasons=[[] for _ in range(len(dut))]
    def mark(mask, reason):
        for i in np.flatnonzero(mask):
            reasons[i].append(reason)
    mark(~np.isfinite(result.s).all(axis=(1,2)), "nonfinite-corrected-s")
    if twelve_quality is not None and twelve_quality["gate_enabled"]:
        mark(~twelve_valid,"twelve-term-consistency")
    if solr_quality is not None:mark(~solr_valid,"unknown-thru-branch-or-reciprocity")
    if multiline_quality is not None:
        mark(~multiline_valid,"multiline-conditioning")
    if reflection_quality is not None:
        mark(~reflection_valid, "reflection-identifiability")
        mark(~standard_valid, "standard-reconstruction")
    if line_condition is not None:
        mark(~finite_phase, "nonfinite-line-phase")
        if margin is not None:
            mark(finite_phase & (separation<margin), "line-phase-margin")
    for key, values in coefficients.items():
        mark(np.array([v is None for v in values]), "nonfinite-coefficient:"+key)
    if c0 is not None:
        mark(~(np.isfinite(zc)&(zc.real>0)), "invalid-characteristic-impedance")
    for i, ok in enumerate(valid):
        if not ok and not reasons[i]:
            reasons[i].append("unspecified-numerical-rejection")
    report["invalid_reasons"]=reasons
    # The returned Network metadata can retain the instrument reference;
    # after explicit known natural-to-target reference conversion, label target.
    result.z0 = target
    if "verification" in config:
        report["verification"]=compare_independent_dut(result,valid,indices,source,config["verification"],target,base_dir)
    return result,report

def write_verified_touchstone(network, output_directory, stem):
    """Publish only after a byte-serialized RI file reproduces all samples.
    The temporary file is not a deliverable and is removed on failure."""
    output_directory=Path(output_directory)
    final=output_directory/f"{stem}.s{network.nports}p"
    require(not final.exists(),"Refuse to overwrite output")
    with tempfile.TemporaryDirectory(dir=output_directory) as td:
        path=Path(td)/final.name
        network.frequency.unit="hz"
        network.write_touchstone(str(path),form="ri",write_z0=False,write_noise=False,format_spec_freq="{:.17g}",format_spec_A="{:.17g}",format_spec_B="{:.17g}")
        reread=rf.Network(str(path))
        require(np.array_equal(reread.f,network.f) and np.array_equal(reread.s,network.s) and np.array_equal(reread.z0,network.z0), "Touchstone round-trip mismatch; no output published")
        path.rename(final)
    return final


def solve_retry_bands(config, destination, base_dir=None):
    """Re-solve standard-conditioned contiguous bands without stitching."""
    require(config.get("method") in ("trl","lrl"),"Retry bands require TRL or LRL")
    _, initial=solve(config,base_dir)
    condition=initial["line_condition"]
    destination=Path(destination)
    destination.mkdir(parents=True,exist_ok=False)
    (destination/"initial.json").write_text(json.dumps(initial,indent=2,allow_nan=False),encoding="utf-8")
    entries=[]
    margin_key="minimum_lrl_phase_margin_deg" if config["method"]=="lrl" else "minimum_line_phase_margin_deg"
    for i,band in enumerate(condition["retry_band_candidates"]):
        entry=dict(band,status="refused")
        entries.append(entry)
        if band["points"]<3:
            entry["reason"]="Insufficient contiguous samples"
            continue
        try:
            result,report=solve(dict(config,band_hz=band["band_hz"],**{margin_key:condition["retry_band_margin_deg"]}),base_dir)
            require(report["original_indices"]==list(range(band["original_index_start"],band["original_index_end"]+1)),
                    "Retry changed original sample coverage")
            folder=destination/f"band-{i+1}"
            folder.mkdir()
            (folder/"calibration.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
            require(all(report["valid"]),"Retry contains invalid frequencies")
            require("verification" not in report or report["verification"]["full_pass"],"Independent verification failed")
            write_verified_touchstone(result,folder,"corrected")
            entry.update(status="exported",directory=folder.name)
        except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
            entry["reason"]=str(exc)
    summary=dict(scope="Separate re-solved bands; no stitching or physical qualification",bands=entries)
    (destination/"retry-summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False),encoding="utf-8")
    return summary


def write_engineering_tables(report, destination):
    """Machine-readable SI tables, including refused points, no interpolation."""
    destination=Path(destination)
    indices=report["original_indices"]
    frequency=report["frequency_Hz"]
    valid=report["valid"]
    count=len(frequency)
    def vector(key):
        return report.get(key,[None]*count)
    def ri(value):
        return (None,None) if value is None else tuple(value)
    with (destination/"error-terms.csv").open("x",encoding="utf-8",newline="") as stream:
        writer=csv.writer(stream)
        writer.writerow(["original_index","frequency_Hz","valid","term","real","imag"])
        for i,(idx,hz,ok) in enumerate(zip(indices,frequency,valid,strict=True)):
            for name,values in sorted(report["coefficients"].items()):
                writer.writerow([idx,hz,ok,name,*ri(values[i])])
    if not any(k in report for k in ("gamma_per_m_ri","line_condition","multiline_conditioning")):
        return
    line=report.get("line_condition",{})
    mult=report.get("multiline_conditioning",{})
    model=report.get("distributed_line_model",{})
    rows=model.get("rows",[None]*count)
    gamma=vector("gamma_per_m_ri")
    er=vector("effective_permittivity_ri")
    zc=vector("characteristic_impedance_ri")
    empty=[None]*count
    phase_margin=line.get("solved_phase_distance_from_180_deg",empty)
    pairs=mult.get("best_pair_indices",empty)
    pair_margin=mult.get("best_pair_phase_margin_deg",empty)
    pair_count=mult.get("pairs_at_least_20deg",empty)
    metric=mult.get("metric",empty)
    fields=["original_index","frequency_Hz","valid","invalid_reasons",
        "target_reference_ohm","reference_mode","gamma_real_per_m","gamma_imag_per_m",
        "er_eff_real","er_eff_imag","zc_real_ohm","zc_imag_ohm",
        "R_ohm_per_m","L_H_per_m","G_S_per_m","C_F_per_m",
        "alpha_Np_per_m","beta_rad_per_m",
        "line_phase_margin_deg","best_pair_first_index","best_pair_second_index",
        "best_pair_phase_margin_deg","pairs_at_least_20deg","conditioning_metric_name","conditioning_metric"]
    with (destination/"line-parameters.csv").open("x",encoding="utf-8",newline="") as stream:
        writer=csv.DictWriter(stream,fieldnames=fields)
        writer.writeheader()
        for i,(idx,hz,ok) in enumerate(zip(indices,frequency,valid,strict=True)):
            pair=pairs[i]
            row=dict(original_index=idx,frequency_Hz=hz,valid=ok,
                invalid_reasons=json.dumps(report["invalid_reasons"][i],allow_nan=False),
                target_reference_ohm=report["target_ohms"],reference_mode=report["reference_mode"],
                gamma_real_per_m=ri(gamma[i])[0],gamma_imag_per_m=ri(gamma[i])[1],
                er_eff_real=ri(er[i])[0],er_eff_imag=ri(er[i])[1],
                zc_real_ohm=ri(zc[i])[0],zc_imag_ohm=ri(zc[i])[1],
                line_phase_margin_deg=phase_margin[i],
                best_pair_first_index=pair[0] if pair is not None else None,
                best_pair_second_index=pair[1] if pair is not None else None,
                best_pair_phase_margin_deg=pair_margin[i],
                pairs_at_least_20deg=pair_count[i],
                conditioning_metric_name=mult.get("metric_name"),
                conditioning_metric=metric[i])
            if rows[i] is not None:
                row.update(rows[i])
            writer.writerow(row)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path)
    parser.add_argument("--retry-bands",action="store_true",help="Re-solve and export separate valid TRL/LRL bands")
    args=parser.parse_args()
    require(args.manifest.stat().st_size <= 128*1024,"Manifest too large")
    config=json.loads(args.manifest.read_text(encoding="utf-8"))
    if args.retry_bands:
        summary=solve_retry_bands(config,args.output_directory,args.manifest.resolve().parent)
        if not any(b["status"]=="exported" for b in summary["bands"]):
            raise SystemExit("No retry bands passed; see retry-summary.json")
        return
    result, report=solve(config, args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"calibration.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    write_engineering_tables(report,args.output_directory)
    verification=report.get("verification")
    if verification is not None:
        with (args.output_directory/"verification.csv").open("w",encoding="utf-8",newline="") as stream:
            fields=["original_index","frequency_Hz","reference_index","status","max_abs_delta","rms_abs_delta","element_abs_delta","corrected_ri","reference_ri"]
            writer=csv.DictWriter(stream,fieldnames=fields)
            writer.writeheader()
            for row in verification["rows"]:
                writer.writerow(dict(row,**{key:json.dumps(row[key],allow_nan=False) for key in ("element_abs_delta","corrected_ri","reference_ri")}))
    # A portable per-frequency diagnostic is useful even when no independent
    # DUT reference is available or the corrected Touchstone is refused.
    with (args.output_directory/"calibration-points.csv").open("w",encoding="utf-8",newline="") as stream:
        fields=["original_index","frequency_Hz","valid","raw_dut_ri","corrected_ri","invalid_reasons"]
        writer=csv.DictWriter(stream,fieldnames=fields)
        writer.writeheader()
        for index,frequency,valid,raw,corrected,reasons in zip(
                report["original_indices"],report["frequency_Hz"],report["valid"],
                report["raw_dut_ri"],report["corrected_ri"],report["invalid_reasons"]):
            writer.writerow(dict(original_index=index,frequency_Hz=frequency,valid=valid,
                                 raw_dut_ri=json.dumps(raw,allow_nan=False),
                                 corrected_ri=json.dumps(corrected,allow_nan=False),
                                 invalid_reasons=json.dumps(reasons,allow_nan=False)))
    if not all(report["valid"]):
        raise SystemExit("Invalid frequencies; see calibration.json. No corrected Touchstone.")
    if verification is not None and not verification["full_pass"]:
        raise SystemExit("Requested DUT verification did not pass the entire selected grid; see calibration.json and verification.csv. No corrected Touchstone.")
    write_verified_touchstone(result,args.output_directory,"corrected")


if __name__=="__main__":
    main()
