"""Public measurement validation through the built RF Studio browser UI.
Download exact upstream bytes; compare independently with pinned scikit-rf.
Do not redistribute public fixture bytes in the application or deployment."""
import csv, hashlib, io, json, os, tempfile, urllib.request, urllib.parse
from pathlib import Path
import numpy as np
import skrf as rf
from playwright.sync_api import sync_playwright
from panes import open_storage
ROOT=Path(__file__).resolve().parents[2]
REV="bae3832d6b31a3da8bb7320656670517dcc2edc6"
CASES=[
 ("doc/source/examples/vectorfitting/190ghz_tx_measured.S2P","28ab2d554bb5163b6f8f875910e1081ac87187e9"),
 ("skrf/data/ring slot.s2p","9e707c93b39b7ad6e84bd1088880d8d3f38a3c9d"),
]
def compare(actual,expected):
    a=np.asarray(actual,dtype=float); b=np.asarray(expected,dtype=float)
    np.testing.assert_allclose(a,b,rtol=1e-8,atol=1e-10)
    return float(np.max(np.abs(a-b)/np.maximum(1,np.abs(b)))) if a.size else 0.
def read_csv(page,selector):
    with page.expect_download() as info:
        page.locator(selector).click()
    rows=list(csv.DictReader(io.StringIO(Path(info.value.path()).read_text(encoding="utf-8-sig"))))
    page.wait_for_function("!document.querySelector('main > .bar').inert")
    return rows
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("RF_CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
    for upstream,blob in CASES:
        url="https://raw.githubusercontent.com/scikit-rf/scikit-rf/"+REV+"/"+urllib.parse.quote(upstream)
        with urllib.request.urlopen(url,timeout=40) as response:
            data=response.read(2*1024*1024)
        assert hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==blob
        file=Path(tmp)/Path(upstream).name.lower()
        file.write_bytes(data)
        n=rf.Network(str(file))
        p=browser.new_page(accept_downloads=True)
        errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto((ROOT/"release/RF_Studio_R2_M1_preview.html").as_uri())
        p.locator("#file").set_input_files(str(file))
        p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        p.get_by_role("link",name="RF 分析",exact=True).click()
        p.locator("#analysisKind").select_option("s")
        s=read_csv(p,"#analysisSweep")
        assert len(s)==len(n)*4 and all(r["status"]=="ok" for r in s)
        assert all(r["source_sha256"]==hashlib.sha256(data).hexdigest() for r in s)
        assert all(int(r["row"])==i//2%2+1 and int(r["column"])==i%2+1 for i,r in enumerate(s))
        assert np.array_equal([float(r["frequency_Hz"]) for r in s],np.repeat(n.f,4))
        np.testing.assert_allclose(np.array([complex(float(r["real"]),float(r["imag"])) for r in s]).reshape(n.s.shape),n.s,rtol=1e-10,atol=1e-12)
        st=read_csv(p,"#analysisStabilitySweep")
        g=read_csv(p,"#analysisGainSweep")
        assert len(st)==len(g)==len(n) and all(r["status"]=="ok" for r in st+g)
        assert np.array_equal([float(r["frequency_Hz"]) for r in g],n.f)
        assert np.array_equal([float(r["frequency_Hz"]) for r in st],n.f)
        delta=np.linalg.det(n.s)
        kerr=compare([r["K"] for r in st],n.stability)
        derr=compare([r["abs_delta"] for r in st],np.abs(delta))
        s11,s22=n.s[:,0,0],n.s[:,1,1]
        cross=np.abs(n.s[:,0,1]*n.s[:,1,0])
        mu=(1-np.abs(s11)**2)/(np.abs(s22-delta*np.conj(s11))+cross)
        mup=(1-np.abs(s22)**2)/(np.abs(s11-delta*np.conj(s22))+cross)
        muerr=max(compare([r["mu"] for r in st],mu),compare([r["mu_prime"] for r in st],mup))
        gerr=compare([r["matched_GT_ratio"] for r in g],np.abs(n.s[:,1,0])**2)
        msgerr=compare([r["MSG_ratio"] for r in g],n.max_stable_gain)
        stable=(n.stability>1+1e-12)&(np.abs(delta)<1-1e-12)&(mu>1+1e-12)&(mup>1+1e-12)
        assert np.array_equal([bool(r["MAG_ratio"]) for r in g],stable)
        magerr=compare([r["MAG_ratio"] for r in g if r["MAG_ratio"]],n.max_gain[stable])
        p.locator("#analysisPlotGain").click()
        assert p.locator(".plot-card svg").count()==1
        open_storage(p)
        project=p.locator("#saveProject")
        with p.expect_download() as info:
            project.click()
        archive=json.loads(Path(info.value.path()).read_text(encoding="utf-8-sig"))
        assert [t["mode"] for t in archive["plots"][0]["traces"]]==["gain-matched","gain-mag","gain-msg"]
        assert all(t["sourceId"]==hashlib.sha256(data).hexdigest() for t in archive["plots"][0]["traces"])
        assert not errors,errors
        print(json.dumps({"public_fixture":upstream,"upstream_commit":REV,"sha256":hashlib.sha256(data).hexdigest(),"points":len(n),"start_Hz":n.f[0],"end_Hz":n.f[-1],"mag_points":int(stable.sum()),"max_scaled_error":{"K":kerr,"delta":derr,"mu":muerr,"GT":gerr,"MSG":msgerr,"MAG":magerr},"reference":rf.__version__}))
        p.close()
    browser.close()
