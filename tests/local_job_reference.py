"""Exercise actual Web-exported jobs in a separate process/CWD.
All accuracy inputs come from pinned external measured corpora.
Tampered hashes are software-boundary checks, not measurement evidence.
"""
import json,subprocess,sys
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[1]

def run_local_job(directory,name,job_bytes,kind="calibration",refuse_hash=False,refuse_verification=False):
    directory=Path(directory)
    path=directory/(name+".json")
    path.write_bytes(job_bytes)
    output=directory/(name+"-output")
    script="calibration_engine.py" if kind=="calibration" else "characterize_cal_kit.py"
    call=subprocess.run([sys.executable,str(ROOT/"tools"/script),str(path),str(output)],cwd=ROOT,text=True,capture_output=True)
    if refuse_hash:
        assert call.returncode!=0 and "Source SHA-256 mismatch" in call.stderr and not output.exists(),call.stderr
        return None,None
    if refuse_verification:
        assert call.returncode!=0 and "Requested DUT verification did not pass" in call.stderr,call.stderr
        assert not list(output.glob("corrected.s?p")) and (output/"verification.csv").is_file()
        report=json.loads((output/"calibration.json").read_text(encoding="utf-8"))
        assert not report["verification"]["full_pass"]
        return None,report
    assert call.returncode==0,(call.stdout,call.stderr)
    report=json.loads((output/("calibration.json" if kind=="calibration" else "kit-fit.json")).read_text(encoding="utf-8"))
    files=list(output.glob("corrected.s?p" if kind=="calibration" else "fitted-model.s?p"))
    assert len(files)==1,files
    n=rf.Network(str(files[0]))
    values=np.asarray(report["corrected_ri" if kind=="calibration" else "modeled_ri"])
    np.testing.assert_array_equal(n.s,values[...,0]+1j*values[...,1])
    np.testing.assert_array_equal(n.f,report["frequency_Hz"])
    assert np.all(n.z0==(report["target_ohms"] if kind=="calibration" else report["referenceZ0"]))
    return n,report
