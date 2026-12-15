"""Run a Web-exported RF Studio job locally using one explicit entry point.

Usage: python tools/run_rf_job.py path/to/job.json [output_directory]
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
        if "verification" in c:descriptor(c["verification"]["reference"],ports)
    def standard(c):
        require(isinstance(c,dict) and c.get("kind") in KINDS,"Invalid standard job")
        descriptor(c["source"],2 if c["kind"]=="thru" else 1)
    require(isinstance(config,dict),"Job must be a JSON object")
    if "calibration" in config:
        require("fits" in config and isinstance(config["fits"],dict) and "repeatability" not in config,
                "Only independent DUT Web comparison jobs supported")
        calibration(config["calibration"])
        for c in config["fits"].values():standard(c)
        script="compare_kit_calibration.py"
    elif "pairs" in config:
        descriptor(config["dut"],4)
        require(isinstance(config["pairs"],dict) and set(config["pairs"])=={"1-2","1-3","1-4"},"Explicit common-port pairs required")
        for pair in config["pairs"].values():
            require(set(pair)=={"measured","known"},"Expected known and measured pair standards")
            for family in pair.values():
                require(set(family)=={"open","short","load","thru"},"Expected complete OSLT pair")
                for source in family.values():descriptor(source,2)
        if config["isolation"]["state"]=="measured":descriptor(config["isolation"]["source"],4)
        if "verification" in config:descriptor(config["verification"]["reference"],4)
        script="multiport_solt.py"
    elif "method" in config:
        calibration(config);script="calibration_engine.py"
    elif "kind" in config:
        standard(config);script="verify_instrument_entries.py" if "entries" in config else "characterize_cal_kit.py"
    else:
        raise ValueError("Unsupported RF Studio job type")
    require(0<len(seen)<=100,"Invalid source count")
    return script


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest",type=Path)
    parser.add_argument("output_directory",type=Path,nargs="?")
    args=parser.parse_args()
    manifest=args.manifest.resolve(strict=True)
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
