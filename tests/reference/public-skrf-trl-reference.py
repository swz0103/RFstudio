import hashlib,json
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import TRL, unterminate
root=Path(__file__).resolve().parents[1] / "fixtures"/"public-skrf-trl"
for item in json.loads((root/"manifest.json").read_text())["files"]:
    data=Path(item["path"]).read_bytes()
    assert hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest()==item["upstream_blob_sha"]
read=lambda name:rf.Network(root/name)
t,r,l,d=[read(n) for n in ["thru.s2p","reflect.s2p","line.s2p","mismatched line.s2p"]]
f,b=[read(n) for n in ["forward switch term.s1p","reverse switch term.s1p"]]
cal=TRL(measured=[t,r,l],switch_terms=(f,b))
cal.run()
ri=lambda s:np.stack((s.real,s.imag),axis=-1).tolist()
result={"frequency_Hz":t.f.tolist(),"unterminated":[ri(unterminate(n,f,b).s) for n in [t,r,l,d]],"solved_ideals":[ri(n.s) for n in cal.ideals],"corrected":ri(cal.apply_cal(d).s)}
Path("release/public-skrf-trl-reference.json").write_text(json.dumps(result,allow_nan=False))
