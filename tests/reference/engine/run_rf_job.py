"""Run a Web-exported RF Studio job locally using one explicit entry point.

Usage: python tests/reference/engine/run_rf_job.py path/to/job.json [output_directory]
No network service, shell invocation, dependency installation or file overwrite.
Only browser-style hashed original SnP basenames beside the job are allowed.
The selected existing CLI remains responsible for all numerical acceptance gates.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

TOOLS=Path(__file__).resolve().parent
METHODS={"sol","solt","solr","trl","lrl","nist-mtrl","tug-mtrl"}
KINDS={"open","short","load","thru"}


def require(ok,message):
    if not ok:
        raise ValueError(message)


def validate_sources(config,folder):
    """Require pinned local originals for every recognized source role.
    This entry point intentionally excludes candidate-kit import and legacy
    unhashed / absolute-path research manifests. Those use their own CLI.
    """
    seen={}
    def descriptor(v,ports):
        require(isinstance(v,dict) and set(v)=={"path","sha256"},"Expected hashed original source descriptor")
        name=v["path"];digest=v["sha256"]
        require(isinstance(name,str) and 0<len(name)<=240 and name==name.strip()
            and re.fullmatch(r'[^<>:"/\\|?*\x00-\x1f]+',name)
            and not re.match(r"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])\.",name,re.I)
            and Path(name).suffix.lower()==f".s{ports}p","Use original local SnP basename only")
        require(isinstance(digest,str) and re.fullmatch(r"[a-f0-9]{64}",digest),"Invalid source SHA-256")
        path=folder/name
        require(not path.is_symlink() and path.is_file() and path.stat().st_size<=32*1024*1024,"Expected bounded non-symlink original SnP beside job")
        key=name.casefold()
        if key in seen:
            require(seen[key]==(name,digest),"Conflicting source filenames or hashes")
            return
        with path.open("rb") as stream:
            raw=stream.read(32*1024*1024+1)
        require(len(raw)<=32*1024*1024 and hashlib.sha256(raw).hexdigest()==digest,"Source SHA-256 mismatch; use the exact original file")
        seen[key]=(name,digest)
    def group(v,ports):
        require(isinstance(v,list) and 1<=len(v)<=16,"Invalid source group")
        for x in v:descriptor(x,ports)
    def pairs(v):
        require(isinstance(v,list) and 3<=len(v)<=15,"Invalid reflect pair group")
        for pair in v:
            require(isinstance(pair,list) and len(pair)==2,"Invalid reflect pair")
            group(pair,1)
    def switch_estimation(c):
        group(c["reciprocal_devices"],2)
        if "direct_verification" in c:
            for k in ("forward","reverse"):descriptor(c["direct_verification"][k],1)
    def calibration(c):
        require(isinstance(c,dict) and c.get("method") in METHODS and "candidate_kit" not in c,"Unsupported browser calibration job")
        method=c["method"];ports=1 if method=="sol" else 2
        descriptor(c["dut"],ports)
        if method=="sol" or method=="solt" and c.get("reflect_input","paired-s2p")=="paired-s2p":
            group(c["known"],ports);group(c["measured"],ports)
        elif method in ("solt","solr"):
            pairs(c["known_reflect_pairs"]);pairs(c["measured_reflect_pairs"]);group(c["measured_thrus"],2)
            if method=="solt":group(c["known_thrus"],2)
            else:descriptor(c["thru_phase_estimate"],2)
        else:
            group(c["lines"],2)
            if c.get("reflect_input","paired-s2p")=="paired-s2p":descriptor(c["reflect"],2)
            else:group(c["reflect"],1)
        if c.get("isolation",{}).get("state")=="measured":descriptor(c["isolation"]["path"],2)
        if c.get("switch_terms",{}).get("state")=="measured":
            for key in ("forward","reverse"):descriptor(c["switch_terms"][key],1)
        elif c.get("switch_terms",{}).get("state")=="indirect-reciprocal":
            switch_estimation(c["switch_terms"]["estimation"])
        if "verification" in c:descriptor(c["verification"]["reference"],ports)
    def standard(c):
        require(isinstance(c,dict) and c.get("kind") in KINDS,"Invalid standard job")
        descriptor(c["source"],2 if c["kind"]=="thru" else 1)
    require(isinstance(config,dict),"Job must be a JSON object")
    if "automatic_solt" in config:
        require(set(config)=={"automatic_solt","solt"} and config["automatic_solt"] is True,"Invalid automatic SOLT job")
        c=config["solt"]
        require(isinstance(c,dict) and c.get("method")=="solt" and c.get("reflect_input")=="separate-s1p" and c.get("candidate_reflect_order")==["open","short","load"],"Explicit OSL separate-S1P SOLT required")
        require(not any(k in c for k in ("candidate_kit","candidate_port2_directory","candidate_shared_port_evidence","known","measured")),"No external candidate override")
        require(type(c.get("allow_hybrid",False)) is bool,"Explicit boolean hybrid option required")
        require(type(c.get("reflection_minimax",False)) is bool,"Explicit boolean reflection minimax option required")
        if "maximum_model_delta" in c:
            import math
            limit=c["maximum_model_delta"]
            require(type(limit) in (int,float) and math.isfinite(limit) and limit>0,"Explicit positive model impact tolerance required")
        calibration(c)
        script="automatic_solt_job.py"
    elif "calibration" in config:
        require("fits" in config and isinstance(config["fits"],dict) and "repeatability" not in config,
                "Only independent DUT Web comparison jobs supported")
        calibration(config["calibration"])
        for c in config["fits"].values():standard(c)
        script="compare_kit_calibration.py"
    elif "reciprocal_devices" in config:
        switch_estimation(config)
        script="estimate_switch_terms.py"
    elif "two_x_thru" in config:
        method=config.get("method","nzc")
        require(method in ("nzc","zc","mm-nzc","mm-zc"),"Unsupported IEEE 370 job method")
        ports=4 if method.startswith("mm-") else 2
        descriptor(config["two_x_thru"],ports)
        descriptor(config["fixture_dut_fixture"],ports)
        if "verification" in config:descriptor(config["verification"]["reference"],ports)
        script="ieee370_deembedding.py"
    elif "stepped_impedance_method" in config:
        require(config["stepped_impedance_method"] in {"tug-symmetric-transition","tug-y-z-transition","tug-z-y-transition"},"Unsupported stepped impedance method")
        for role in ("reference","step"):
            family=config[role]
            require(isinstance(family,dict) and isinstance(family.get("lines"),list) and 3<=len(family["lines"])<=16,"Explicit multiline source family required")
            group(family["lines"],2)
            descriptor(family["reflect"],2)
        script="characterize_stepped_impedance.py"
    elif config.get("line_impedance_method")=="uniform-calibrated-abcd":
        descriptor(config["source"],2)
        script="characterize_line_impedance.py"
    elif "line_pair_method" in config:
        descriptor(config["dut"],4)
        ports=config.get("measured_standard_ports",2)
        require(type(ports) is int and ports in (2,4),"Invalid line observation port count")
        pairs=config["line_pairs"]
        require(isinstance(pairs,dict) and set(pairs)=={"1-2","1-3","1-4"},"Explicit common-port line pairs required")
        for p in pairs.values():
            group(p["lines"],ports)
            descriptor(p["reflect"],ports)
        sw=config["switch_terms_by_port"]
        require(isinstance(sw,dict) and set(sw)=={"1","2","3","4"},"Four explicit switch terms required")
        for source in sw.values():descriptor(source,1)
        if config["isolation"]["state"]=="measured":descriptor(config["isolation"]["source"],4)
        if "verification" in config:descriptor(config["verification"]["reference"],4)
        script="multiport_line.py"
    elif "wave_matrix_method" in config:
        require(config["wave_matrix_method"]=="paired-ba-inverse","Unsupported wave matrix method")
        entries=config.get("pairs")
        require(isinstance(entries,list) and 1<=len(entries)<=50,"One to fifty paired observations required")
        for entry in entries:
            require(isinstance(entry,dict) and set(entry)=={"incident","reflected"},"Explicit paired incident/reflected matrices required")
            descriptor(entry["incident"],2)
            descriptor(entry["reflected"],2)
        script="convert_wave_matrices.py"
    elif "pairs" in config:
        descriptor(config["dut"],4)
        require(isinstance(config["pairs"],dict) and set(config["pairs"])=={"1-2","1-3","1-4"},"Explicit common-port pairs required")
        if config.get("pair_method","solt")=="solr":
            switch=config["switch_terms_by_port"]
            require(isinstance(switch,dict) and set(switch)=={"1","2","3","4"},"Explicit four port switch terms required")
            for source in switch.values():descriptor(source,1)
        families=list(config["pairs"].values())
        if "pair_closure_verification" in config:
            extra=config["pair_closure_verification"]["pairs"]
            require(isinstance(extra,dict) and set(extra)=={"2-3","2-4","3-4"},"Explicit non-star closure pairs required")
            families.extend(extra.values())
        for pair in families:
            require(set(pair)=={"measured","known"},"Expected known and measured pair standards")
            measured_ports=config.get("measured_standard_ports",2)
            require(type(measured_ports) is int and measured_ports in (2,4),"Invalid measured standard port count")
            for name,family in pair.items():
                require(set(family)=={"open","short","load","thru"},"Expected complete OSLT pair")
                for source in family.values():descriptor(source,measured_ports if name=="measured" else 2)
        if config["isolation"]["state"]=="measured":descriptor(config["isolation"]["source"],4)
        if "verification" in config:descriptor(config["verification"]["reference"],4)
        script="multiport_solt.py"
    elif "method" in config:
        calibration(config);script="calibration_engine.py"
    elif config.get("profile")=="keysight-pxie-data-based-cti-response":
        standard(config)
        if "readback_verification" in config:
            descriptor(config["readback_verification"]["source"],2 if config["kind"]=="thru" else 1)
        script="export_data_based_response.py"
    elif "short_model_comparison" in config:
        require(config["short_model_comparison"] is True and config.get("kind")=="short"
                and {"short_model_comparison","kind","source"}<=set(config)<={"short_model_comparison","kind","source","band_hz"},
                "Invalid exploratory Offset Short comparison job")
        standard(config);script="characterize_short_models.py"
    elif "thru_model_comparison" in config:
        require(config["thru_model_comparison"] is True and config.get("kind")=="thru"
                and {"thru_model_comparison","kind","source"}<=set(config)<={"thru_model_comparison","kind","source","band_hz"},
                "Invalid exploratory Thru comparison job")
        standard(config);script="characterize_thru_models.py"
    elif "load_model_comparison" in config:
        require(config["load_model_comparison"] is True and config.get("kind")=="load"
                and {"load_model_comparison","kind","source"}<=set(config)<={"load_model_comparison","kind","source","band_hz"},
                "Invalid exploratory Load comparison job")
        standard(config);script="characterize_load_network.py"
    elif "automatic_kit_batch" in config:
        require(config["automatic_kit_batch"] is True and {"automatic_kit_batch","standards"}<=set(config)<={"automatic_kit_batch","standards","band_hz","reflection_minimax"},"Invalid automatic kit batch job")
        require(type(config.get("reflection_minimax",False)) is bool,"Explicit boolean reflection minimax option required")
        standards=config["standards"]
        require(isinstance(standards,dict) and set(standards) in ({"open","short","load"},{"open","short","load","thru"}),"Expected complete OSL or OSLT")
        for kind,source in standards.items():standard(dict(kind=kind,source=source))
        script="automatic_kit_batch_job.py"
    elif "automatic_kit" in config:
        require(config["automatic_kit"] is True and {"automatic_kit","kind","source"}<=set(config)<={"automatic_kit","kind","source","band_hz","reflection_minimax"},"Invalid automatic kit job")
        require(type(config.get("reflection_minimax",False)) is bool,"Explicit boolean reflection minimax option required")
        standard(config)
        script="automatic_kit_job.py"
    elif "kind" in config:
        standard(config);script="verify_instrument_entries.py" if "entries" in config else "characterize_cal_kit.py"
    else:
        raise ValueError("Unsupported RF Studio job type")
    require(0<len(seen)<=100,"Invalid source count")
    return script


def unpack_job_bundle(bundle, destination):
    """Unpack only a bounded, hashed manifest and original SnP basenames.
    Stage in a temporary directory, publish only after source preflight."""
    import struct
    import tempfile
    bundle=Path(bundle);destination=Path(destination)
    require(not destination.exists() and not destination.is_symlink(),"Bundle destination already exists")
    require(bundle.is_file() and bundle.stat().st_size<=76+256*1024+256*1024*1024,"Invalid bundle size")
    with bundle.open("rb") as stream:
        header=stream.read(76)
        require(len(header)==76 and header[:8]==b"RFSJOB01","Invalid RF Studio bundle header")
        size=struct.unpack("<I",header[8:12])[0]
        require(0<size<=256*1024,"Invalid bundle metadata length")
        raw=stream.read(size)
        require(len(raw)==size and hashlib.sha256(raw).hexdigest().encode("ascii")==header[12:],"Bundle metadata hash mismatch")
        meta=json.loads(raw.decode("utf-8"))
        require(isinstance(meta,dict) and set(meta)=={"version","job","sources"} and meta["version"]==1,"Invalid bundle metadata")
        entries=meta["sources"];job=meta["job"]
        require(isinstance(entries,list) and 1<=len(entries)<=100 and isinstance(job,dict),"Invalid bundle source list")
        job_bytes=json.dumps(job,ensure_ascii=False,allow_nan=False).encode("utf-8")
        require(len(job_bytes)<=128*1024,"Job manifest too large")
        expected=set()
        def visit(v,depth=0):
            require(depth<=32,"Invalid job nesting")
            if isinstance(v,list):
                for x in v:visit(x,depth+1)
            elif isinstance(v,dict):
                if "path" in v and "sha256" in v:
                    require(set(v)=={"path","sha256"} and isinstance(v["path"],str) and isinstance(v["sha256"],str),"Invalid source descriptor")
                    expected.add((v["path"],v["sha256"]))
                else:
                    for x in v.values():visit(x,depth+1)
        visit(job)
        seen=set();actual=set();total=0
        with tempfile.TemporaryDirectory(dir=destination.parent,prefix=".rf-job-") as stage:
            folder=Path(stage)/"sources";folder.mkdir()
            for item in entries:
                require(isinstance(item,dict) and set(item)=={"path","sha256","length"},"Invalid bundle entry")
                name=item["path"];digest=item["sha256"];length=item["length"]
                require(isinstance(name,str) and 0<len(name)<=240 and name==name.strip()
                    and re.fullmatch(r'[^<>:"/\\|?*\x00-\x1f]+',name)
                    and not re.match(r"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])\.",name,re.I)
                    and re.search(r"\.s[124]p$",name,re.I),"Invalid bundle source basename")
                require(isinstance(digest,str) and re.fullmatch(r"[a-f0-9]{64}",digest),"Invalid bundle source hash")
                require(type(length) is int and 0<length<=32*1024*1024,"Invalid bundle source length")
                total+=length
                require(total<=256*1024*1024 and name.casefold() not in seen,"Duplicate or oversized bundle sources")
                seen.add(name.casefold());actual.add((name,digest))
                require((name,digest) in expected,"Unexpected bundle source")
                data=stream.read(length)
                require(len(data)==length and hashlib.sha256(data).hexdigest()==digest,"Bundle source hash mismatch")
                (folder/name).write_bytes(data)
            require(actual==expected and not stream.read(1),"Missing sources or trailing bundle bytes")
            validate_sources(job,folder)
            (folder/"job.json").write_bytes(job_bytes)
            folder.rename(destination)
    return destination/"job.json"


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path,nargs="?")
    args=parser.parse_args()
    manifest=args.manifest.resolve(strict=True)
    if manifest.suffix.lower()==".rfjob":
        manifest=unpack_job_bundle(manifest,manifest.with_name(manifest.stem+"-sources"))
    require(manifest.is_file() and manifest.stat().st_size<=128*1024,"Manifest too large or invalid")
    config=json.loads(manifest.read_text(encoding="utf-8"))
    script=validate_sources(config,manifest.parent)
    output=args.output_directory.absolute() if args.output_directory else manifest.with_name(manifest.stem+"-output")
    require(not output.exists() and not output.is_symlink(),"Output directory already exists; choose a new directory")
    print(f"RF Studio local job: {script}; output: {output}",flush=True)
    result=subprocess.run([sys.executable,str(TOOLS/script),str(manifest),str(output)],cwd=manifest.parent,check=False)
    if result.returncode:
        print("Job refused or failed; inspect diagnostic report if present. No acceptance override.",file=sys.stderr)
    return result.returncode


if __name__=="__main__":
    try:
        raise SystemExit(main())
    except (ValueError,KeyError,TypeError,OSError) as exc:
        raise SystemExit(str(exc))


