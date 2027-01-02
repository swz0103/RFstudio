"""Public measurement validation through the built RF Studio browser UI.
Download exact upstream bytes; compare independently with pinned scikit-rf.
Do not redistribute public fixture bytes in the application or deployment."""
import hashlib, json, os, tempfile, urllib.request, urllib.parse
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from playwright.sync_api import sync_playwright
from product import ANALYSIS_PAGE, Analysis, bring, saved, sheet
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
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("RF_CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
    for upstream,blob in CASES:
        url="https://raw.githubusercontent.com/scikit-rf/scikit-rf/"+REV+"/"+urllib.parse.quote(upstream)
        with urlopen(url,timeout=40) as response:
            data=response.read(2*1024*1024)
        assert hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==blob
        file=Path(tmp)/Path(upstream).name.lower()
        file.write_bytes(data)
        n=rf.Network(str(file))
        p=browser.new_page(accept_downloads=True)
        errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(ANALYSIS_PAGE)
        bring(p,file)
        names,s=sheet(p)
        assert names==["頻率 (GHz)",*(f"S{i}{j} {part}" for i in (1,2) for j in (1,2) for part in ("實部","虛部"))],names
        s=np.array(s,dtype=float)
        np.testing.assert_allclose(s[:,0]*1e9,n.f,rtol=1e-14)
        np.testing.assert_allclose((s[:,1::2]+1j*s[:,2::2]).reshape(n.s.shape),n.s,rtol=1e-10,atol=1e-12)
        tool=Analysis(p,"穩定度");tool.pick(file.name);_,st=tool.table()
        tool=Analysis(p,"最大增益");tool.pick(file.name);_,g=tool.table()
        assert len(st)==len(g)==len(n) and all(all(v for v in r[1:5]) for r in st)
        assert np.array_equal([float(r[0]) for r in g],n.f) and np.array_equal([float(r[0]) for r in st],n.f)
        ratio=lambda v:10**(float(v)/10)
        delta=np.linalg.det(n.s)
        kerr=compare([r[1] for r in st],n.stability)
        derr=compare([r[2] for r in st],np.abs(delta))
        s11,s22=n.s[:,0,0],n.s[:,1,1]
        cross=np.abs(n.s[:,0,1]*n.s[:,1,0])
        mu=(1-np.abs(s11)**2)/(np.abs(s22-delta*np.conj(s11))+cross)
        mup=(1-np.abs(s22)**2)/(np.abs(s11-delta*np.conj(s22))+cross)
        muerr=max(compare([r[3] for r in st],mu),compare([r[4] for r in st],mup))
        gerr=compare([ratio(r[1]) for r in g],np.abs(n.s[:,1,0])**2)
        msgerr=compare([ratio(r[3]) for r in g],n.max_stable_gain)
        stable=(n.stability>1+1e-12)&(np.abs(delta)<1-1e-12)&(mu>1+1e-12)&(mup>1+1e-12)
        assert np.array_equal([bool(r[2]) for r in g],stable)
        magerr=compare([ratio(r[2]) for r in g if r[2]],n.max_gain[stable])
        p.get_by_role('button',name='畫成曲線圖',exact=True).click()
        assert p.locator(".w-win .b-canvas > svg").count()==1
        archive=saved(p)[1]
        archive["plots"]=archive["plots"][-1:]
        assert [t["mode"] for t in archive["plots"][0]["traces"]]==["gain-matched","gain-mag","gain-msg"]
        assert all(t["sourceId"]==hashlib.sha256(data).hexdigest() for t in archive["plots"][0]["traces"])
        assert not errors,errors
        print(json.dumps({"public_fixture":upstream,"upstream_commit":REV,"sha256":hashlib.sha256(data).hexdigest(),"points":len(n),"start_Hz":n.f[0],"end_Hz":n.f[-1],"mag_points":int(stable.sum()),"max_scaled_error":{"K":kerr,"delta":derr,"mu":muerr,"GT":gerr,"MSG":msgerr,"MAG":magerr},"reference":rf.__version__}))
        p.close()
    browser.close()
