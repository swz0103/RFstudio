"""Generate independent scikit-rf OnePort output from unchanged public measurement bytes."""
import json
from pathlib import Path
import hashlib
import numpy as np
import skrf as rf
root = Path(__file__).resolve().parents[1] / "fixtures" / "public-skrf-tier1"
manifest = json.loads((root / "manifest.json").read_text())
for item in manifest["files"]:
    data = Path(item["path"]).read_bytes()
    sha = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
    if sha != item["upstream_blob_sha"]:
        raise ValueError(f"Original blob changed: {item['path']}")
names = ["short", "load", "ro"]
known = [rf.Network(root / "ideals" / (n+".s1p")) for n in names]
measured = [rf.Network(root / "measured" / (n+".s1p")) for n in names]
dut = rf.Network(root / "measured" / "ds.s1p")
reference = rf.Network(root / "ideals" / "ds.s1p")
cal = rf.OnePort(measured=measured, ideals=known)
corrected = cal.apply_cal(dut)
assert np.array_equal(dut.f, reference.f)
s = corrected.s[:,0,0]
assert np.all(np.isfinite(s))
result = {"engine":rf.__version__, "frequency_Hz":dut.f.tolist(), "corrected_ri":np.column_stack((s.real,s.imag)).tolist(), "heldout_max_abs_error":float(np.max(np.abs(s-reference.s[:,0,0])))}
Path("release/public-skrf-reference.json").write_text(json.dumps(result, allow_nan=False))
print("scikit-rf",rf.__version__,"held-out delay short max |delta S|",result["heldout_max_abs_error"])
