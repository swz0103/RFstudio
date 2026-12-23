"""Independent browser plot geometry and numerical exports on public RF corpus."""
import csv, hashlib, io, json, os, re, tempfile, urllib.request, urllib.parse
from pathlib import Path
import numpy as np
import skrf as rf
from PIL import Image
from playwright.sync_api import sync_playwright
from panes import open_storage
ROOT=Path(__file__).resolve().parents[2]
REV="bae3832d6b31a3da8bb7320656670517dcc2edc6"
CASES=[
 ("doc/source/examples/vectorfitting/190ghz_tx_measured.S2P","28ab2d554bb5163b6f8f875910e1081ac87187e9"),
 ("skrf/data/ring slot.s2p","9e707c93b39b7ad6e84bd1088880d8d3f38a3c9d"),
 ("skrf/data/delay_short.s1p","1df41a4d992560f98cc379cd6cb6fe8d9703dc73"),
 ("skrf/data/ring slot measured.s1p","094aee842edea2e16af6003e5186406b0bccc9f1"),
 ("skrf/data/short.s1p","833e037fefd3965cfc06c43054841ea68fb11b70"),
 ("skrf/data/line.s2p","4df6000ce222bf23de87b5cfbf77ac94e8d8e124"),
 ("skrf/data/wr2p2,line.s2p","b3606224ae249fa1f7ca92fd40e7b0532d75cace"),
 ("skrf/data/tee.s3p","30e316cd2f3d32031fc59b9940cf1ccd8d12e77c"),
 ("skrf/tests/Agilent_E5071B.s4p","b2f91f62749a6df2153309e0770bf815eec1f78e"),
 ("doc/source/examples/mixedmodeanalysis/mixedmodeSandZtransform_files/EP2C+_Plus25DegC_Unit1.S3P","a3d0c952334503a7690435b68c2c01cf1c0c36ac"),
]
def download(page,button):
    with page.expect_download() as info:
        button.click()
    data=Path(info.value.path()).read_bytes()
    page.wait_for_function("!document.querySelector('main > .bar').inert")
    return data
def rows(data):
    return list(csv.reader(io.StringIO(data.decode("utf-8-sig"))))
def number(s):
    return float(s) if s else np.nan
def numeric(actual,expected,atol=1e-10,rtol=1e-8):
    np.testing.assert_allclose(actual,expected,atol=atol,rtol=rtol,equal_nan=True)
def bounds(a,engineering=False,delay=False):
    lo,hi=np.min(a),np.max(a)
    if delay:
        magnitude=max(abs(lo),abs(hi));half=5e-13 if magnitude==0 else max(np.nextafter(0.,1.),magnitude*.025)
        if hi-lo<2*half:
            middle=lo+(hi-lo)/2;lo,hi=middle-half,middle+half
    if lo==hi: lo,hi=lo-.5,hi+.5
    elif engineering and not delay:
        half=5e-9*max(1,abs(lo),abs(hi))
        if hi-lo<2*half:
            middle=lo+(hi-lo)/2;lo,hi=middle-half,middle+half
    pad=(hi-lo)*.05
    return lo-pad,hi+pad
def path_coords(svg,color):
    # XY curves can share the axis colour, so take the curve group itself there.
    paths=svg.locator("path[stroke='"+color+"']").evaluate_all("(els)=>{const own=els.filter(e=>e.closest('[data-plot-curve]'));return (own.length?own:els).filter(e=>!e.closest('[data-legend]')).map(e=>e.getAttribute('d'))}")
    assert len(paths)==1,paths
    s=paths[0]
    matches=re.findall(r"([ML])(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)",s)
    assert "".join("".join([k,x," ",y]) for k,x,y in matches)==s,s[:200]
    assert all(re.fullmatch(r"-?\d+\.\d{4}",v) for _,x,y in matches for v in (x,y)), "curve coordinate precision"
    return np.array([[float(x),float(y)] for _,x,y in matches]).reshape(-1,2),[k for k,_,_ in matches]
def verify_path(svg,color,x,y,mode="xy",*,independent_rf=True):
    points,commands=path_coords(svg,color)
    good=np.isfinite(x)&np.isfinite(y)
    assert len(x)<=3200,"fixture exceeds exact line renderer limit"
    assert len(points)==int(good.sum()),(len(points),int(good.sum()))
    assert commands==["M" if i==0 or not good[i-1] else "L" for i in np.flatnonzero(good)]
    if not good.any(): return 0.
    if mode in ("xy","group-delay"):
        rect=svg.locator("clipPath[id^='plot-clip-'] rect")
        l,t,w,h=[float(rect.get_attribute(a)) for a in ("x","y","width","height")]
        assert (l,t,w,h)==(76,45,802,410),(l,t,w,h)
        a,b=bounds(x[good]);c,d=bounds(y[good],engineering=True,delay=mode=='group-delay')
        expected=np.column_stack([l+(x[good]-a)/(b-a)*w,t+h-(y[good]-c)/(d-c)*h])
    else:
        radius=202/max(1,np.ceil(np.max(np.hypot(x[good],y[good]))*10)/10)
        expected=np.column_stack([450+x[good]*radius,255-y[good]*radius])
    error=float(np.max(np.abs(points-expected)))
    # Independent RF algorithms can differ by ULPs magnified by near-flat axes.
    # Keep the existing end-to-end ceiling; impose a separate, much tighter
    # geometry/serialization gate on the exact exported values.
    limit=.0051 if independent_rf else .00005+1e-10
    assert error<=limit,(mode,error,limit)
    return error
def get_plot(page):
    return page.locator(".plot-card").last
def csv_curve(page,plot):
    panel=plot.locator("details").filter(has_text="數據操作與匯出")
    if panel.locator("summary").get_attribute("aria-expanded")!="true" and not panel.evaluate("(e)=>e.open"):
        panel.locator("summary").click()
    return rows(download(page,panel.get_by_role("button",name="匯出曲線 CSV")))
def archive(page):
    open_storage(page)
    return json.loads(download(page,page.locator("#saveProject")))
def delete_plot(page):
    get_plot(page).get_by_role("button",name="刪除",exact=True).click()
def phase_runs(v,f):
    good=np.abs(v)>0
    phase=np.full(len(v),np.nan);delay=phase.copy()
    for run in np.split(np.flatnonzero(good),np.flatnonzero(np.diff(np.flatnonzero(good))!=1)+1):
        if not len(run): continue
        p=np.unwrap(np.angle(v[run]))
        phase[run]=np.degrees(p)
        # Match documented half-open first sample, not the original atan2 sign.
        if phase[run[0]]>=180: phase[run]-=360
        if len(run)>1: delay[run]=-np.gradient(p,f[run])/(2*np.pi)
    return phase,delay
report=[]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("RF_CHROMIUM","/usr/bin/chromium"),args=["--no-sandbox"])
    for upstream,blob in CASES:
        with urllib.request.urlopen("https://raw.githubusercontent.com/scikit-rf/scikit-rf/"+REV+"/"+urllib.parse.quote(upstream),timeout=40) as response:
            data=response.read(2*1024*1024)
        assert hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==blob
        file=Path(tmp)/Path(upstream).name.lower();file.write_bytes(data)
        n=rf.Network(str(file));ports=n.nports
        p=browser.new_page(accept_downloads=True);errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto((ROOT/"release/RF_Studio_R2_M1_preview.html").as_uri())
        p.locator("#file").set_input_files(str(file))
        p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        p.get_by_role("link",name="RF 分析",exact=True).click()
        s=list(csv.DictReader(io.StringIO(download(p,p.locator("#analysisSweep")).decode("utf-8-sig"))))
        assert len(s)==len(n)*ports**2 and all(r["status"]=="ok" for r in s)
        assert all(r["source_sha256"]==hashlib.sha256(data).hexdigest() for r in s)
        numeric([float(r["frequency_Hz"]) for r in s],np.repeat(n.f,ports**2),atol=1e-3,rtol=1e-15)
        assert all(int(r["row"])==(i//ports)%ports+1 and int(r["column"])==i%ports+1 for i,r in enumerate(s))
        numeric(np.array([complex(float(r["real"]),float(r["imag"])) for r in s]).reshape(n.s.shape),n.s,atol=1e-12,rtol=1e-10)
        numeric([float(r["z0_ohm"]) for r in s],np.repeat(n.z0[:,0].real,ports**2))
        p.get_by_role("link",name="圖表工作區",exact=True).click()
        # Reflection for Smith; transmission for XY except one-port.
        i,j=(1,0) if ports>1 else (0,0)
        v=n.s[:,i,j];f=n.f/1e9
        unwrapped,delay=phase_runs(v,n.f)
        with np.errstate(divide="ignore"):
            db=20*np.log10(np.abs(v))
        db[~np.isfinite(db)]=np.nan
        phase=np.where(np.abs(v)>0,np.angle(v,deg=True),np.nan)
        modes=[("db",db),("mag",np.abs(v)),("re",v.real),("im",v.imag),("phase",phase),("phase-unwrapped",unwrapped),("group-delay",delay)]
        count=0;worst=0.;worst_geometry=0.
        for mode,expected in modes:
            p.locator("#param").select_option(str(i)+","+str(j))
            p.locator("#mode").select_option(mode)
            p.locator("#addPlot").click();plot=get_plot(p)
            plot.get_by_role("button",name="加入曲線").click()
            a=archive(p);trace=a["plots"][-1]["traces"][0]
            assert trace["mode"]==mode and trace["param"]==str(i)+","+str(j) and trace["projectionVersion"]==2
            table=csv_curve(p,plot)
            x=np.array([number(r[0]) for r in table[1:]]);y=np.array([number(r[1]) for r in table[1:]])
            numeric(x,f,atol=1e-10,rtol=1e-14)
            if mode=="phase":
                numeric((y-expected+180)%360-180,np.where(np.isfinite(expected),0,np.nan))
                # Both signed principal endpoints represent the same phase.
                expected=np.where(np.abs(expected)==180,y,expected)
            else:
                numeric(y,expected,atol=1e-15 if mode=="group-delay" else 1e-10)
            # Delay-specific padded domains have a separate tested contract; verify
            # every CSV point here, rather than reuse production geometry.
            if mode!="group-delay":
                try:
                    worst=max(worst,verify_path(plot.locator(".plot-canvas svg"),trace["color"],f,expected))
                    # Independent value comparison above, plus exact committed CSV
                    # geometry: verify every rendered coordinate from actual values.
                    worst_geometry=max(worst_geometry,verify_path(plot.locator(".plot-canvas svg"),trace["color"],x,y,independent_rf=False))
                except AssertionError as error:
                    raise AssertionError((upstream,mode,float(np.nanmin(y)),float(np.nanmax(y)),str(error))) from error
            else:
                worst_geometry=max(worst_geometry,verify_path(plot.locator(".plot-canvas svg"),trace["color"],x,y,"group-delay",independent_rf=False))
            count+=len(n)
            if mode=="mag":
                k=len(n)//2
                plot.get_by_placeholder("X 值",exact=True).fill(str(f[k]))
                plot.get_by_role("button",name="新增標記",exact=True).click()
                assert archive(p)["plots"][-1]["markers"][0]["index"]==k
                panel=plot.locator("details").filter(has_text="數據操作與匯出")
                if not panel.evaluate("(e)=>e.open"):panel.locator("summary").click()
                marker=rows(download(p,panel.get_by_role("button",name="匯出標記 CSV")))
                numeric([number(marker[1][2]),number(marker[1][3])],[f[k],expected[k]])
            delete_plot(p)
        p.locator("#param").select_option("0,0");p.locator("#mode").select_option("mag")
        p.locator("#addPlot").click();plot=get_plot(p);plot.get_by_role("button",name="加入曲線").click()
        trace=archive(p)["plots"][-1]["traces"][0]
        reflection=n.s[:,0,0]
        for kind in ("smith","polar"):
            plot.get_by_label("圖表類型").select_option(kind)
            table=csv_curve(p,plot)
            numeric([number(r[0]) for r in table[1:]],reflection.real)
            numeric([number(r[1]) for r in table[1:]],reflection.imag)
            worst=max(worst,verify_path(plot.locator(".plot-canvas svg"),trace["color"],reflection.real,reflection.imag,kind))
            worst_geometry=max(worst_geometry,verify_path(plot.locator(".plot-canvas svg"),trace["color"],np.array([number(r[0]) for r in table[1:]]),np.array([number(r[1]) for r in table[1:]]),kind,independent_rf=False))
            count+=len(n)
        k=len(n)//2
        plot.get_by_label("指定頻率 (GHz)").fill(str(f[k]))
        plot.get_by_role("button",name="新增最近頻率標記").click()
        assert archive(p)["plots"][-1]["markers"][0]["index"]==k
        panel=plot.locator("details").filter(has_text="數據操作與匯出")
        if not panel.evaluate("(e)=>e.open"):panel.locator("summary").click()
        marker=rows(download(p,panel.get_by_role("button",name="匯出標記 CSV")))
        numeric([number(marker[1][2]),number(marker[1][3]),number(marker[1][4])],[n.f[k],reflection[k].real,reflection[k].imag])
        # Exact rendered path must also be present in exported SVG, not only in DOM.
        inspector=plot.locator(".plot-inspector")
        svg=download(p,inspector.get_by_role("button",name="匯出 SVG",exact=True))
        assert b"<svg" in svg and b"NaN" not in svg
        import xml.etree.ElementTree as ET
        exported=ET.fromstring(svg)
        paths=[e.get('d') for e in exported.iter('{http://www.w3.org/2000/svg}path') if e.get('stroke')==trace['color']]
        actual=plot.locator('.plot-canvas svg path[stroke="'+trace['color']+'"]').evaluate_all("els=>els.map(e=>e.getAttribute('d'))")
        assert paths==actual,'SVG paths differ from live plot'
        png=download(p,inspector.get_by_role("button",name="匯出 PNG",exact=True))
        with Image.open(io.BytesIO(png)) as image:
            assert image.size==(1800,1040)
            image.verify()
        before=archive(p);binary=download(p,p.locator("#saveBinary"))
        p.reload();p.locator("#project").set_input_files({"name":"roundtrip.rfproject","mimeType":"application/octet-stream","buffer":binary})
        p.wait_for_function("document.querySelector('#status').textContent.includes('專案完整性驗證通過') && !document.querySelector('main > .bar').inert")
        assert archive(p)==before
        assert download(p,p.locator('#saveBinary'))==binary,'binary roundtrip not byte-exact'
        reopened=get_plot(p).locator('.plot-inspector')
        assert download(p,reopened.get_by_role('button',name='匯出 SVG',exact=True))==svg,'SVG roundtrip not byte-exact'
        assert not errors,errors
        item={"fixture":upstream,"sha256":hashlib.sha256(data).hexdigest(),"ports":ports,"points":len(n),"curve_sample_checks":count,"max_svg_coordinate_error":worst,"max_committed_geometry_error":worst_geometry,"reference":rf.__version__}
        print(json.dumps(item),flush=True);report.append(item);p.close()
    browser.close()
out=ROOT/"release/public-plot-reference";out.mkdir(parents=True,exist_ok=True)
(out/"results.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
print("PASS: public plot fixtures",len(report),"curve sample checks",sum(x["curve_sample_checks"] for x in report))
