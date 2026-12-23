"""Four-port TRL/LRL/NIST/TUG mTRL using mature pair calibrations and MultiportCal.

Restricted to a common independently characterized constant real line reference
equal to the raw S4P reference. No unverified impedance conversion between
pair calibrations; no physical qualification claim.
"""
import argparse,json,warnings
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import MultiportCal, TRL, NISTMultilineTRL, TUGMultilineTRL
from calibration_engine import read_network,require,evidence,positive,complex_json,compare_independent_dut,write_verified_touchstone
from multiport_solt import common_port_consistency

STAR=("1-2","1-3","1-4")
EXTRA=("2-3","2-4","3-4")

class TUGPair(TUGMultilineTRL):
    """Adapt MultiportCal's isolation-corrected measured list to TUG's API.

    Never pass a second raw line list around the library's isolation path.
    Order: all transmission lines, then the required symmetric reflect.
    """
    def __init__(self,measured,line_lengths,reflect_est,er_est,switch_terms):
        require(len(measured)==len(line_lengths)+1,"TUG pair requires one reflect after all lines")
        super().__init__(line_meas=measured[:-1],line_lengths=line_lengths,
            reflect_meas=measured[-1],reflect_est=reflect_est,er_est=er_est,
            reflect_offset=0.,ref_plane=0.,switch_terms=switch_terms)

def line_arguments(method,lines,reflect,lengths,sign,er,switches,z):
    require(len(lines)==len(lengths) and len(lengths)>=2 and np.isfinite(lengths).all()
        and np.all(np.diff(lengths)>0) and lengths[0]>=0,"Increasing physical line lengths required")
    require(type(sign) is int and sign in (-1,1),"Explicit reflect sign required")
    if method=="trl":
        require(len(lines)==2 and lengths[0]==0,"TRL requires zero-length Thru and one finite line")
        media=rf.media.DefinedGammaZ0(frequency=lines[0].frequency,z0=z,
            gamma=1j*2*np.pi*lines[0].f*np.sqrt(er)/299792458)
        # MultiportCal requires actual Network ideals even though standalone
        # TRL accepts None and scalar reflect shortcuts. Same initial values.
        thru=media.thru()
        ideal_reflect=reflect.copy()
        ideal_reflect.s[:]=0
        ideal_reflect.s[:,0,0]=ideal_reflect.s[:,1,1]=sign
        return dict(method=TRL,measured=[lines[0],reflect,lines[1]],
            ideals=[thru,ideal_reflect,media.line(float(lengths[1]),unit="m")],switch_terms=switches)
    if method=="tug-mtrl":
        require(len(lines)>=3,"TUG mTRL requires at least three lines")
        return dict(method=TUGPair,measured=[*lines,reflect],line_lengths=lengths.tolist(),reflect_est=sign,er_est=er,switch_terms=switches)
    require((method=="lrl" and len(lines)==2 and lengths[0]>0) or (method=="nist-mtrl" and len(lines)>=3),
        "LRL requires two finite lines; NIST mTRL requires at least three")
    return dict(method=NISTMultilineTRL,measured=[lines[0],reflect,*lines[1:]],Grefls=[sign],
        l=lengths.tolist(),er_est=er,refl_offset=[0.],ref_plane=[0.,0.],
        z0_line=z,z0_ref=z,switch_terms=switches)

def line_quality(method,cal,lengths,margin):
    if method=="trl":
        t=cal.ideals[2].s[:,1,0]
        phase=np.abs(np.angle(t,deg=True))
        separation=np.minimum(phase,180-phase)
        valid=np.isfinite(t)&(abs(t)>0)&np.isfinite(separation)
    else:
        gamma=np.asarray(cal.gamma)
        ds=np.asarray([lengths[j]-lengths[i] for i in range(len(lengths)) for j in range(i+1,len(lengths))])
        phase=np.remainder(np.rad2deg(gamma.imag[:,None]*ds[None,:]),180.)
        separation=np.max(np.minimum(phase,180.-phase),axis=1)
        valid=np.isfinite(gamma)&np.isfinite(separation)
    passed=valid&(separation>=margin)
    return dict(points=len(passed),passed_points=int(passed.sum()),full_pass=bool(passed.all()),
        required_phase_margin_deg=margin,phase_margin_deg=[float(v) if ok else None for v,ok in zip(separation,valid)],
        scope="Solved line phase conditioning only; not independent line impedance or DUT accuracy")

def solve(config,base=None):
    required={"line_pair_method","dut","line_pairs","switch_terms_by_port","isolation","natural_reference",
        "reference_plane_evidence","acquisition_evidence","minimum_line_phase_margin_deg","maximum_common_port_delta"}
    require(isinstance(config,dict) and required<=set(config)<=required|{"verification","measured_standard_ports","target_ohms"},"Explicit four-port line calibration manifest required")
    method=config["line_pair_method"]
    require(method in ("trl","lrl","nist-mtrl","tug-mtrl"),"Unsupported four-port line calibration method")
    dut,dh=read_network(config["dut"],4,base);hashes={"dut":dh};z=float(dut.z0[0,0].real)
    ref=config["natural_reference"]
    require(isinstance(ref,dict) and set(ref)=={"ohms","evidence"} and positive(ref["ohms"],"natural line reference")==z,
        "Independently characterized constant line reference must equal raw S4P reference")
    evidence(ref["evidence"],"natural reference evidence")
    target=positive(config.get("target_ohms",z),"output reference impedance")
    require(method!="tug-mtrl" or np.all(dut.f>0),"TUG mTRL requires positive frequencies")
    evidence(config["reference_plane_evidence"],"common calibration reference plane")
    evidence(config["acquisition_evidence"],"raw multiport measurement and unused-port termination evidence")
    margin=positive(config["minimum_line_phase_margin_deg"],"line phase margin")
    require(margin<90,"Line phase margin must be below 90 degrees")
    common_limit=positive(config["maximum_common_port_delta"],"common port coefficient tolerance")
    raw_ports=config.get("measured_standard_ports",2)
    require(type(raw_ports) is int and raw_ports in (2,4),"Measured standards must be S2P or S4P")
    def load(role,source,ports):
        n,h=read_network(source,ports,base)
        require(h!=dh and np.array_equal(n.f,dut.f) and np.all(n.z0==z),"Original grid/reference mismatch or DUT reused")
        hashes[role]=h
        return n
    sw=config["switch_terms_by_port"]
    require(isinstance(sw,dict) and set(sw)=={"1","2","3","4"},"Explicit four measured switch terms required")
    switches=[load(f"port-{i}-switch",sw[str(i)],1) for i in range(1,5)]
    require(len({hashes[f"port-{i}-switch"] for i in range(1,5)})==4,"Distinct receiver acquisitions required")
    iso=config["isolation"]
    if iso=={"state":"explicit-zero"}:isolation=None
    else:
        require(isinstance(iso,dict) and set(iso)=={"state","source"} and iso["state"]=="measured","Explicit isolation state required")
        isolation=load("isolation",iso["source"],4)
    pairs=config["line_pairs"]
    require(isinstance(pairs,dict) and set(pairs)==set(STAR),"Three explicit common port one line calibrations required")
    cal_dict={};length_map={};used_lines=set()
    for key in STAR:
        i,j=(int(p)-1 for p in key.split("-"));p=pairs[key]
        require(isinstance(p,dict) and set(p)=={"lines","lengths_m","reflect","reflect_sign","er_est"},"Explicit line/reflect standards required")
        require(isinstance(p["lines"],list) and isinstance(p["lengths_m"],list) and 2<=len(p["lines"])<=16
            and all(type(v) in (float,int) for v in p["lengths_m"]),"Invalid line group")
        lengths=np.asarray(p["lengths_m"],float);length_map[key]=lengths
        nets=[load(f"{key}-line-{k}",v,raw_ports) for k,v in enumerate(p["lines"])]
        reflect=load(key+"-reflect",p["reflect"],raw_ports)
        hs=[hashes[f"{key}-line-{k}"] for k in range(len(nets))]
        require(len(set([*hs,hashes[key+"-reflect"]]))==len(hs)+1 and not used_lines.intersection(hs),"Distinct line acquisitions per physical pair required")
        used_lines.update(hs)
        if raw_ports==4:
            nets=[rf.subnetwork(n,[i,j]) for n in nets];reflect=rf.subnetwork(reflect,[i,j])
        cal_dict[(i,j)]=line_arguments(method,nets,reflect,lengths,p["reflect_sign"],positive(p["er_est"],"effective permittivity estimate"),(switches[j],switches[i]),z)
    cal=MultiportCal(cal_dict,isolation=isolation)
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        cal.run()
        quality={key:line_quality(method,cal.cals[(0,int(key[-1])-1)],length_map[key],margin) for key in STAR}
        consistency=common_port_consistency({key:cal.cals[(0,int(key[-1])-1)].coefs_8term for key in STAR},common_limit)
        corrected=cal.apply_cal(dut.copy())
    require(corrected.nports==4 and np.array_equal(corrected.f,dut.f) and np.array_equal(corrected.z0,dut.z0)
        and np.isfinite(corrected.s).all(),"Invalid corrected S4P")
    # Renormalize the complete solved S4P once, not separate pair slices.
    # The independently characterized common natural reference remains z.
    if target!=z:
        corrected.renormalize(target)
        require(np.all(corrected.z0==target) and np.isfinite(corrected.s).all(),"Invalid final S4P reference conversion")
    verification=None
    if "verification" in config:
        verification=compare_independent_dut(corrected,np.ones(len(dut),bool),np.arange(len(dut)),hashes,config["verification"],target,base)
    accepted=all(q["full_pass"] for q in quality.values()) and consistency["full_pass"] and (verification is None or verification["full_pass"])
    return corrected,dict(method="MultiportCal-"+method,source_sha256=hashes,frequency_Hz=dut.f.tolist(),
        line_quality=quality,propagation_constant_per_m_ri={key:complex_json(cal.cals[(0,int(key[-1])-1)].gamma) for key in STAR} if method!="trl" else None,common_port_consistency=consistency,independent_dut_verification=verification,
        natural_reference=ref,output_reference_ohms=target,reference_plane_evidence=config["reference_plane_evidence"],isolation_state=iso["state"],
        acquisition_evidence=config["acquisition_evidence"],solver_warnings=[dict(category=w.category.__name__,message=str(w.message)) for w in caught],
        accepted=bool(accepted),physical_qualification=False,scope="Common constant natural line reference only; independent four-port DUT and uncertainty validation required")

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("manifest",type=Path);parser.add_argument("output_directory",type=Path)
    args=parser.parse_args();require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    corrected,report=solve(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"multiport-line.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if not report["accepted"]:raise SystemExit("Four-port line calibration gates refused; see multiport-line.json. No corrected S4P.")
    write_verified_touchstone(corrected,args.output_directory,"exploratory-corrected")

if __name__=="__main__":main()
