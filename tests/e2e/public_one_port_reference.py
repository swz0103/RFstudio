"""Independent scikit-rf one-port holdout validation, public tiered calibration."""
import hashlib,json,os,subprocess,tempfile,sys
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from playwright.sync_api import sync_playwright
from product import PAGE, Calibration, bring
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
        with urlopen("https://raw.githubusercontent.com/scikit-rf/scikit-rf/"+REV+"/"+BASE+name,timeout=40) as response:
            data=response.read(2*1024*1024)
        assert hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==sha
        path=Path(tmp)/f"{i}.s1p";path.write_bytes(data);paths.append(str(path));hashes[name]=hashlib.sha256(data).hexdigest()
    n=[rf.Network(p) for p in paths]
    cal=rf.OnePort(ideals=n[:3],measured=n[3:6]);cal.run()
    expected=cal.apply_cal(n[6]).s[:,0,0]
    rows=json.loads(subprocess.check_output(["node",str(ROOT/"tests/reference/reference_one_port_cli.cjs"),*paths[:7]],cwd=ROOT))
    assert len(rows)==len(expected) and all(r["status"]=="ok" for r in rows),[r for r in rows if r["status"]!="ok"][:3]
    assert np.array_equal([r["frequencyHz"] for r in rows],n[6].f)
    actual=np.array([c(r["corrected"]) for r in rows])
    np.testing.assert_allclose(actual,expected,rtol=1e-8,atol=1e-10)
    terms={}
    for key,ref in [("directivity","directivity"),("sourceMatch","source match"),("reflectionTracking","reflection tracking")]:
        values=np.array([c(r["solution"]["terms"][key]) for r in rows]);target=cal.coefs[ref]
        np.testing.assert_allclose(values,target,rtol=1e-8,atol=1e-10)
        terms[key]=float(np.max(np.abs(values-target)))
    sys.path.insert(0,str(ROOT/'tests/reference'))
    from calibration_wave_reference import mobius_solve,mobius_correct
    from calibration_libvna_reference import solve_one
    wave_terms=[mobius_solve(np.array([v.s[i,0,0] for v in n[:3]]),np.array([v.s[i,0,0] for v in n[3:6]])) for i in range(len(rows))]
    wave=np.array([mobius_correct(n[6].s[i,0,0],t) for i,t in enumerate(wave_terms)])
    np.testing.assert_allclose(actual,wave,rtol=1e-8,atol=1e-10)
    wave_term_error={key:float(np.max(np.abs(np.array([c(q['solution']['terms'][key]) for q in rows])-np.array([t[key] for t in wave_terms])))) for key in ('directivity','sourceMatch','reflectionTracking')}
    for key in wave_term_error: np.testing.assert_allclose([c(q['solution']['terms'][key]) for q in rows],[t[key] for t in wave_terms],rtol=1e-8,atol=1e-10)
    # The independent nominal delay-short standard is not used in the solve.
    # Deviation from nominal is reported, not conflated with algorithm error.
    result={"public_one_port_holdout":"tier1/measured/ds.s1p","points":len(rows),"start_Hz":n[6].f[0],"end_Hz":n[6].f[-1],"max_corrected_reference_error":float(np.max(np.abs(actual-expected))),"max_nominal_holdout_deviation":float(np.max(np.abs(actual-n[7].s[:,0,0]))),"max_term_error":terms,"sha256":hashes,"reference":rf.__version__}
    z0=float(n[6].z0[0,0].real)
    assert all(np.all(v.z0==z0) for v in n[:7])
    lib=solve_one(n[6].f,[v.s[:,0,0] for v in n[:3]],[v.s[:,0,0] for v in n[3:6]],n[6].s[:,0,0],z0)
    np.testing.assert_allclose(actual,lib,rtol=1e-8,atol=1e-10)
    result['libvna_version']='0.2.5'
    result['libvna_max_corrected_error']=float(np.max(np.abs(actual-lib)))
    result['independent_svd_max_corrected_error']=float(np.max(np.abs(actual-wave)))
    result['independent_svd_max_term_error']=wave_term_error
    # Actual browser import and explicit role selection, independent withheld DUT.
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("RF_CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
        page=browser.new_page(accept_downloads=True);errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(PAGE)
        bring(page,paths[:7])
        sol=Calibration(page,"SOL")
        # Short, match and offset short in the place of the open, each with its own known file.
        roles=["short","load","open"]
        for i,role in enumerate(roles):sol.pick(role,f"{i+3}.s1p")
        sol.pick("dut","6.s1p")
        for i,role in enumerate(roles):sol.known(role,f"{i}.s1p")
        assert sol.run()==f"校正完成，{len(rows)} / {len(rows)} 點可用"
        data=sol.export();assert sol.export()==data
        out=Path(tmp)/"corrected.s1p";out.write_bytes(data)
        corrected=rf.Network(str(out))
        np.testing.assert_array_equal(corrected.f,n[6].f)
        np.testing.assert_array_equal(corrected.s[:,0,0],actual)
        # Another choice of the standards gives another answer; the first choice gives the first one back.
        sol=Calibration(page,"SOL");sol.known("short","1.s1p");sol.known("load","0.s1p");sol.run();assert sol.export()!=data
        sol=Calibration(page,"SOL");sol.known("short","0.s1p");sol.known("load","1.s1p");sol.run();assert sol.export()==data
        assert not errors,errors
        browser.close()
        result["browser_corrected_reference_error"]=float(np.max(np.abs(corrected.s[:,0,0]-expected)))
        result["browser_repeat_byte_exact"]=True
    print(json.dumps(result),flush=True)
