"""Keysight PXIe documented advanced Data-Based response CITI export.

Response only: no uncertainty/confidence factor, no fabricated .dat/.dsd,
no connector-class assignment, no claim of actual firmware compatibility.
https://helpfiles.keysight.com/csg/pxivna/S3_Cals/Standards_Tab.htm
https://helpfiles.keysight.com/csg/FieldFoxOnlineSupplementalHelp/Reference/Data-Based_Cal_Kit_Editor.htm
"""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from calibration_engine import read_network,require,evidence,positive,complex_json

PROFILE="keysight-pxie-data-based-cti-response"
REFERENCE="https://helpfiles.keysight.com/csg/pxivna/S3_Cals/Standards_Tab.htm"

def encode_response(network):
    """CITI RI response block; frequency-major values per named matrix entry."""
    n=network.nports;f=network.f
    require(n in (1,2) and len(f)>0 and np.isfinite(network.s).all()
        and np.isfinite(f).all() and np.all(f>=0) and np.all(np.diff(f)>0),
        "Finite ordered one/two-port response required")
    # CITI response example has no reference impedance declaration. Refuse
    # non-50-ohm data rather than silently normalize the standard.
    require(np.all(network.z0==50),"Response-only profile requires existing 50 ohm reference")
    fmt=lambda x:format(float(x),".17g")
    fields=[(i,j) for i in range(n) for j in range(n)]
    lines=["CITIFILE A.01.01","NAME DATA",f"VAR Freq MAG {len(f)}"]
    lines.extend(f"DATA S[{i+1},{j+1}] RI" for i,j in fields)
    lines+=["VAR_LIST_BEGIN",*(fmt(x) for x in f),"VAR_LIST_END"]
    for i,j in fields:
        lines+=["BEGIN",*(fmt(x.real)+","+fmt(x.imag) for x in network.s[:,i,j]),"END"]
    return ("\n".join(lines)+"\n").encode("ascii")

def decode_response(payload,ports):
    """Strict reader for this emitted response-only subset, not arbitrary CITI."""
    require(isinstance(payload,bytes) and len(payload)<=64*1024*1024 and ports in (1,2),"Invalid CITI response")
    lines=iter(payload.decode("ascii").splitlines())
    def expect(value):require(next(lines,None)==value,"Invalid CITI response block: "+value)
    expect("CITIFILE A.01.01");expect("NAME DATA")
    header=next(lines,"").split()
    require(len(header)==4 and header[:3]==["VAR","Freq","MAG"] and header[3].isdigit(),"Invalid frequency declaration")
    count=int(header[3]);require(0<count<=500000,"Invalid response point count")
    fields=[(i,j) for i in range(ports) for j in range(ports)]
    for i,j in fields:expect(f"DATA S[{i+1},{j+1}] RI")
    expect("VAR_LIST_BEGIN");f=np.array([float(next(lines,"")) for _ in range(count)])
    expect("VAR_LIST_END");s=np.empty((count,ports,ports),complex)
    for i,j in fields:
        expect("BEGIN")
        for k in range(count):
            values=next(lines,"").split(",");require(len(values)==2,"Invalid RI response")
            s[k,i,j]=complex(float(values[0]),float(values[1]))
        expect("END")
    require(next(lines,None) is None and np.isfinite(f).all() and np.all(f>=0)
        and np.all(np.diff(f)>0) and np.isfinite(s).all(),"Invalid or trailing response data")
    return f,s

def prepare(config,base_dir=None):
    required={"profile","kind","source","characterization_evidence","reference_plane_evidence","instrument_model","firmware"}
    require(isinstance(config,dict) and required<=set(config)<=required|{"readback_verification"} and config["profile"]==PROFILE,"Explicit response-only profile required")
    kind=config["kind"];require(kind in ("open","short","load","thru"),"Invalid standard kind")
    ports=2 if kind=="thru" else 1
    char=evidence(config["characterization_evidence"],"independent characterization evidence")
    plane=evidence(config["reference_plane_evidence"],"reference plane evidence")
    model=evidence(config["instrument_model"],"instrument model")
    firmware=evidence(config["firmware"],"firmware version")
    network,digest=read_network(config["source"],ports,base_dir)
    payload=encode_response(network)
    f,s=decode_response(payload,ports)
    require(np.array_equal(f,network.f) and np.array_equal(s,network.s),"Response roundtrip changed original data")
    report=dict(profile=PROFILE,kind=kind,ports=ports,source_sha256=digest,response_sha256=hashlib.sha256(payload).hexdigest(),
        points=len(f),frequency_Hz=f.tolist(),reference_ohms=50,exact_response_roundtrip=True,
        characterization_evidence=char,reference_plane_evidence=plane,instrument_model=model,firmware=firmware,
        firmware_compatibility="NOT_VERIFIED",confidence_factor="NOT_PROVIDED",physical_qualification=False,
        reference=REFERENCE,scope="Response-only CITI export for documented advanced import; no uncertainty, native cal kit, class assignment or hardware acceptance")
    if "readback_verification" in config:
        settings=config["readback_verification"]
        require(isinstance(settings,dict) and set(settings)=={"source","max_abs_error","acquisition_evidence"},
                "Explicit readback verification settings required")
        proof=evidence(settings["acquisition_evidence"],"instrument readback acquisition evidence")
        tol=positive(settings["max_abs_error"],"readback complex error tolerance")
        readback,readback_hash=read_network(settings["source"],ports,base_dir)
        require(np.all(readback.z0==50),"Readback reference must be 50 ohms; no automatic renormalization")
        # No interpolation: compare original frequencies exactly and report
        # missing AND additional points. Full acceptance requires exact grid.
        ix=np.searchsorted(readback.f,f)
        covered=ix<len(readback.f)
        covered[covered]=readback.f[ix[covered]]==f[covered]
        delta=np.full((len(f),ports,ports),np.nan)
        delta[covered]=np.abs(readback.s[ix[covered]]-s[covered])
        valid=covered & np.isfinite(delta).all(axis=(1,2))
        passed=valid & np.all(delta<=tol,axis=(1,2))
        exact_grid=np.array_equal(f,readback.f)
        rows=[dict(original_index=i,frequency_Hz=float(hz),
            status="pass" if passed[i] else "fail" if valid[i] else "invalid" if covered[i] else "uncompared",
            source_ri=complex_json(s[i]),readback_ri=complex_json(readback.s[ix[i]]) if covered[i] else None,
            element_abs_error=delta[i].tolist() if valid[i] else None)
            for i,hz in enumerate(f)]
        report["readback_verification"]=dict(source_sha256=readback_hash,
            acquisition_evidence=proof,max_allowed_error=tol,original_points=len(f),
            readback_points=len(readback.f),covered_points=int(covered.sum()),passed_points=int(passed.sum()),
            additional_readback_points=int(len(readback.f)-covered.sum()),exact_grid=bool(exact_grid),
            same_source_bytes=digest==readback_hash,full_pass=bool(exact_grid and passed.all()),
            element_max_abs_error=delta[valid].max(axis=0).tolist() if valid.any() else None,
            element_rms_abs_error=np.sqrt(np.mean(delta[valid]**2,axis=0)).tolist() if valid.any() else None,
            rows=rows,scope="Comparison of supplied readback and original characterized response; acquisition attestation is not authenticated hardware evidence")
        # Even exact numerical readback is not proof of actual calibration
        # application, connector assignment, uncertainty or firmware support.
        report["firmware_compatibility"]="NOT_VERIFIED"
    return payload,report

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path);parser.add_argument("output_directory",type=Path)
    args=parser.parse_args()
    require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    config=json.loads(args.manifest.read_text(encoding="utf-8"))
    payload,report=prepare(config,args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"data-based-response.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if "readback_verification" in report and not report["readback_verification"]["full_pass"]:
        raise SystemExit("Data-based response readback did not meet full original-grid tolerance")
    (args.output_directory/"standard-response.cti").write_bytes(payload)

if __name__=="__main__":
    main()
