"""Independent scikit-rf one-port holdout validation, public tiered calibration."""
import hashlib,json,subprocess,tempfile,urllib.request
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[2]
REV="bae3832d6b31a3da8bb7320656670517dcc2edc6"
BASE="doc/source/examples/metrology/oneport_tiered_calibration/tier1/"
FILES=[
 ("ideals/short.s1p","0b230cac38454466bbffc5ee63bc87ec1c3ce8b1"),
 ("ideals/load.s1p","2eb8639360baf8c3522cdd061b3d64ec2479a26d"),
 ("ideals/ro.s1p","ca65170a44e30eb0d721a1d659221a7c0fad5697"),
 ("measured/short.s1p","144df594e0acb15ee3e4974e9d14aa404a651eb1"),
 ("measured/load.s1p","8fe24e44c60a789296647b72593e781fc815593f"),
 ("measured/ro.s1p","0725c2db6d780b3966612ba94500a46f83ab7a53"),
 ("measured/ds.s1p","e34017fbefa2f57def59e33068448def04fa1d9a"),
 ("ideals/ds.s1p","935797ea0d120a2b2567efc23d891955dbde657e"),
]
def c(v):return complex(v["re"],v["im"])
with tempfile.TemporaryDirectory() as tmp:
    paths=[];hashes={}
    for i,(name,sha) in enumerate(FILES):
        with urllib.request.urlopen("https://raw.githubusercontent.com/scikit-rf/scikit-rf/"+REV+"/"+BASE+name,timeout=40) as response:
            data=response.read(2*1024*1024)
        assert hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==sha
        path=Path(tmp)/f"{i}.s1p";path.write_bytes(data);paths.append(str(path));hashes[name]=hashlib.sha256(data).hexdigest()
    n=[rf.Network(p) for p in paths]
    cal=rf.OnePort(ideals=n[:3],measured=n[3:6]);cal.run()
    expected=cal.apply_cal(n[6]).s[:,0,0]
    rows=json.loads(subprocess.check_output(["node",str(ROOT/"tests/reference_one_port_cli.cjs"),*paths[:7]],cwd=ROOT))
    assert len(rows)==len(expected) and all(r["status"]=="ok" for r in rows),[r for r in rows if r["status"]!="ok"][:3]
    assert np.array_equal([r["frequencyHz"] for r in rows],n[6].f)
    actual=np.array([c(r["corrected"]) for r in rows])
    np.testing.assert_allclose(actual,expected,rtol=1e-8,atol=1e-10)
    terms={}
    for key,ref in [("directivity","directivity"),("sourceMatch","source match"),("reflectionTracking","reflection tracking")]:
        values=np.array([c(r["solution"]["terms"][key]) for r in rows]);target=cal.coefs[ref]
        np.testing.assert_allclose(values,target,rtol=1e-8,atol=1e-10)
        terms[key]=float(np.max(np.abs(values-target)))
    # The independent nominal delay-short standard is not used in the solve.
    # Deviation from nominal is reported, not conflated with algorithm error.
    result={"public_one_port_holdout":"tier1/measured/ds.s1p","points":len(rows),"start_Hz":n[6].f[0],"end_Hz":n[6].f[-1],"max_corrected_reference_error":float(np.max(np.abs(actual-expected))),"max_nominal_holdout_deviation":float(np.max(np.abs(actual-n[7].s[:,0,0]))),"max_term_error":terms,"sha256":hashes,"reference":rf.__version__}
    print(json.dumps(result),flush=True)
