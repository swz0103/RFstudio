"""Independent browser plot geometry and numerical exports on public RF corpus."""
import csv, hashlib, io, json, os, re, tempfile, urllib.request, urllib.parse
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from PIL import Image
from playwright.sync_api import sync_playwright
from product import PAGE, go, saved, sheet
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
    page.wait_for_function("() => !document.querySelector('#bench').inert")
    return data
def rows(data):
    return list(csv.reader(io.StringIO(data.decode("utf-8-sig"))))
def number(s):
    return float(s) if s else np.nan
def numeric(actual,expected,atol=1e-10,rtol=1e-8):
    np.testing.assert_allclose(actual,expected,atol=atol,rtol=rtol,equal_nan=True)
def scale(svg):
    """The frame of the chart and what its printed axis numbers say about it."""
    rect=svg.locator("clipPath[id^='plot-clip-'] rect")
    l,t,w,h=[float(rect.get_attribute(a)) for a in ("x","y","width","height")]
    texts=svg.locator("text").evaluate_all("els=>els.filter(e=>!e.closest('[data-legend]')).map(e=>[e.textContent.replace('\u2212','-').replace('−','-'),Number(e.getAttribute('x')),Number(e.getAttribute('y')),e.getAttribute('text-anchor')])")
    def axis(rows,at,size):
        found=[]
        for text,x,y,_ in rows:
            try: found.append((float(text),(x,y)[at]-size[at]))
            except ValueError: pass
        return np.array(found)
    ys=axis([r for r in texts if r[3]=="end" and r[1]<l],1,(0,0));xs=axis([r for r in texts if r[3]=="middle" and r[2]>t+h],0,(0,0))
    return l,t,w,h,xs,ys
def straight(value,position):
    """Best line through value -> position, with its largest deviation."""
    if np.ptp(value)==0: return 0.,float(np.mean(position)),float(np.ptp(position))
    middle=np.mean(value);k,c=np.polyfit(value-middle,position,1)
    return k,c-k*middle,float(np.max(np.abs(k*(value-middle)+c-position)))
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
        # Every point must sit on one straight scale per axis, that scale must agree with the
        # printed numbers, and the whole curve must be inside the frame.
        l,t,w,h,xs,ys=scale(svg)
        kx,cx,ex=straight(x[good],points[:,0])
        if np.ptp(y[good])>0 and np.ptp(points[:,1])<=1e-4:
            # Drawn as a level line: the printed numbers must say that the change is below the last digit of a coordinate.
            assert len(ys)>=2 and np.ptp(ys[:,0])>0
            step=abs(np.polyfit(ys[:,0]-np.mean(ys[:,0]),ys[:,1],1)[0]);assert step*np.ptp(y[good])<=2e-4,(step,np.ptp(y[good]))
            ky,cy,ey=0.,float(np.mean(points[:,1])),float(np.ptp(points[:,1]))
        else: ky,cy,ey=straight(y[good],points[:,1])
        assert kx>0 and ky<=0,(kx,ky)
        assert len(xs)>=2 and np.max(np.abs(kx*xs[:,0]+cx-xs[:,1]))<.02,(kx,cx,xs)
        assert points[:,0].min()>=l-1e-3 and points[:,0].max()<=l+w+1e-3 and points[:,1].min()>=t-1e-3 and points[:,1].max()<=t+h+1e-3
        if mode=="xy" and np.ptp(y[good])>1e-9 and len(ys)>=2:
            lift=ky*ys[:,0]+cy-ys[:,1] # numbers sit below their tick by one constant
            assert np.ptp(lift)<.02,(ky,cy,ys)
        error=max(ex,ey)
    else:
        # One radius for both directions, from the centre of the drawn grid.
        centre=svg.locator("circle").evaluate_all("els=>els.filter(e=>!e.closest('[data-plot-curve]')).map(e=>[Number(e.getAttribute('cx')),Number(e.getAttribute('cy')),Number(e.getAttribute('r'))])")
        cx,cy,r=max(centre,key=lambda c:c[2])
        value=np.concatenate([x[good],-y[good]]);offset=np.concatenate([points[:,0]-cx,points[:,1]-cy])
        k=float(value@offset/(value@value)) if value.any() else r;assert k>0,(mode,k,cx,cy,r,points[:3],value[:3])
        if mode=="smith" and np.max(np.hypot(x[good],y[good]))<=1: assert abs(k-r)<.01,(k,r)
        error=float(np.max(np.abs(k*value-offset)))
    # Independent RF algorithms can differ by ULPs magnified by near-flat axes.
    # Keep the existing end-to-end ceiling; impose a separate, much tighter
    # geometry/serialization gate on the exact exported values.
    # The scale is fitted to coordinates rounded to four digits: twice the rounding at most.
    limit=.0051 if independent_rf else .0001+1e-10
    assert error<=limit,(mode,error,limit)
    return error
def style(page,tab):
    page.locator('.w-stat .b-tab[data-k^="p:"]').last.click()
    if not page.locator('.b-chart .b-props').is_visible():page.get_by_role('button',name='曲線圖細節',exact=True).click()
    panel=page.locator('.b-chart .b-props');panel.locator('.b-props-head').get_by_text(tab,exact=True).click()
    return panel
def drawn(page):
    return page.locator('.w-win .b-canvas > svg')
def csv_curve(page):
    return rows(download(page,style(page,'檔案').get_by_role('button',name='CSV 數據',exact=True)))
def csv_marker(page):
    return rows(download(page,style(page,'標記').get_by_role('button',name='CSV 數據',exact=True)))[1]
def chart(page):
    """The chart as the project keeps it."""
    return saved(page)[1]["plots"][-1]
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
        with urlopen("https://raw.githubusercontent.com/scikit-rf/scikit-rf/"+REV+"/"+urllib.parse.quote(upstream),timeout=40) as response:
            data=response.read(2*1024*1024)
        assert hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==blob
        file=Path(tmp)/Path(upstream).name.lower();file.write_bytes(data)
        n=rf.Network(str(file));ports=n.nports
        p=browser.new_page(accept_downloads=True);errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(PAGE)
        p.locator("#file").set_input_files(str(file))
        p.wait_for_function("() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert")
        _,s=sheet(p);s=np.array(s,dtype=float);assert s.shape==(len(n),1+2*ports**2)
        numeric(s[:,0]*1e9,n.f,atol=1e-3,rtol=1e-15)
        numeric((s[:,1::2]+1j*s[:,2::2]).reshape(n.s.shape),n.s,atol=1e-12,rtol=1e-10)
        # A new product draws the first curves by itself; one is kept and pointed at every quantity.
        go(p,'曲線圖');panel=style(p,'曲線')
        while p.locator(".w-win .b-canvas [data-plot-curve] path:not([data-legend] *)").count()>1:panel.get_by_role('button',name='移除這條',exact=True).click()
        # Reflection for Smith; transmission for XY except one-port.
        i,j=(1,0) if ports>1 else (0,0)
        v=n.s[:,i,j];f=n.f/1e9
        unwrapped,delay=phase_runs(v,n.f)
        with np.errstate(divide="ignore"):
            db=20*np.log10(np.abs(v))
        db[~np.isfinite(db)]=np.nan
        phase=np.where(np.abs(v)>0,np.angle(v,deg=True),np.nan)
        modes=[("db",db),("mag",np.abs(v)),("re",v.real),("im",v.imag),("phase",phase),("phase-unwrapped",unwrapped),("group-delay",delay*1e9)]
        count=0;worst=0.;worst_geometry=0.
        for mode,expected in modes:
            panel=style(p,'曲線')
            panel.get_by_label('資料',exact=True).select_option(str(i)+","+str(j));panel.get_by_label('格式',exact=True).select_option(mode)
            trace=chart(p)["traces"];assert len(trace)==1;trace=trace[0]
            assert trace["mode"]==mode and trace["param"]==str(i)+","+str(j) and trace["projectionVersion"]==2
            table=csv_curve(p)
            x=np.array([number(r[0]) for r in table[1:]]);y=np.array([number(r[1]) for r in table[1:]])
            numeric(x,f,atol=1e-10,rtol=1e-14)
            if mode=="phase":
                numeric((y-expected+180)%360-180,np.where(np.isfinite(expected),0,np.nan))
                # Both signed principal endpoints represent the same phase.
                expected=np.where(np.abs(expected)==180,y,expected)
            else:
                numeric(y,expected,atol=1e-6 if mode=="group-delay" else 1e-10)
            # Delay-specific padded domains have a separate tested contract; verify
            # every CSV point here, rather than reuse production geometry.
            if mode!="group-delay":
                try:
                    worst=max(worst,verify_path(drawn(p),trace["color"],f,expected))
                    # Independent value comparison above, plus exact committed CSV
                    # geometry: verify every rendered coordinate from actual values.
                    worst_geometry=max(worst_geometry,verify_path(drawn(p),trace["color"],x,y,independent_rf=False))
                except AssertionError as error:
                    raise AssertionError((upstream,mode,float(np.nanmin(y)),float(np.nanmax(y)),str(error))) from error
            else:
                worst_geometry=max(worst_geometry,verify_path(drawn(p),trace["color"],x,y,"group-delay",independent_rf=False))
            count+=len(n)
            if mode=="mag":
                k=len(n)//2
                panel=style(p,'標記');panel.get_by_label('加標記的位置',exact=True).fill(repr(float(f[k])));panel.get_by_label('加標記的位置',exact=True).press('Enter')
                assert chart(p)["markers"][0]["index"]==k
                marker=csv_marker(p)
                style(p,'標記').get_by_role('button',name='全部移除',exact=True).click()
                numeric([number(marker[2]),number(marker[3])],[f[k],expected[k]])
        panel=style(p,'曲線');panel.get_by_label('資料',exact=True).select_option("0,0");panel.get_by_label('格式',exact=True).select_option("mag")
        trace=chart(p)["traces"][0]
        reflection=n.s[:,0,0]
        for kind in ("smith","polar"):
            style(p,'外觀').get_by_label("曲線圖類型",exact=True).locator(f'[data-v="{kind}"]').click()
            table=csv_curve(p)
            numeric([number(r[0]) for r in table[1:]],reflection.real)
            numeric([number(r[1]) for r in table[1:]],reflection.imag)
            worst=max(worst,verify_path(drawn(p),trace["color"],reflection.real,reflection.imag,kind))
            worst_geometry=max(worst_geometry,verify_path(drawn(p),trace["color"],np.array([number(r[0]) for r in table[1:]]),np.array([number(r[1]) for r in table[1:]]),kind,independent_rf=False))
            count+=len(n)
        k=len(n)//2
        panel=style(p,'標記');panel.get_by_label('加標記的位置',exact=True).fill(repr(float(f[k])));panel.get_by_label('加標記的位置',exact=True).press('Enter')
        assert chart(p)["markers"][0]["index"]==k
        marker=csv_marker(p)
        numeric([number(marker[2]),number(marker[3]),number(marker[4])],[n.f[k],reflection[k].real,reflection[k].imag])
        # The figure that is written carries the same curve: one scale from the screen to the paper.
        panel=style(p,'檔案');panel.get_by_label('檔案格式',exact=True).select_option('svg')
        svg=download(p,panel.get_by_role('button',name='輸出',exact=True))
        assert b"<svg" in svg and b"NaN" not in svg
        import xml.etree.ElementTree as ET
        NS='{http://www.w3.org/2000/svg}'
        numbers=lambda d:np.array([[float(x),float(y)] for x,y in re.findall(r"[ML](-?[\d.]+) (-?[\d.]+)",d)])
        paper=numbers(max((e.get('d') for e in ET.fromstring(svg).iter(NS+'path') if e.get('stroke')==trace['color']),key=len))
        screen,_=path_coords(drawn(p),trace["color"])
        assert paper.shape==screen.shape
        for axis in (0,1):assert straight(screen[:,axis],paper[:,axis])[2]<2e-4,'the written figure differs from the chart'
        panel.get_by_label('檔案格式',exact=True).select_option('png');panel.get_by_label('解析度',exact=True).select_option('300')
        png=download(p,panel.get_by_role('button',name='輸出',exact=True))
        with Image.open(io.BytesIO(png)) as image:
            assert image.size[0]==round(85/25.4*300) and abs(image.info['dpi'][0]-300)<.03,(image.size,image.info)
            image.verify()
        binary,before=saved(p)
        p.goto('about:blank');p.goto(PAGE);p.locator("#project").set_input_files({"name":"roundtrip.rfproject","mimeType":"application/octet-stream","buffer":binary})
        p.wait_for_function("() => document.querySelector('#status').textContent.includes('檔案沒有損壞') && !document.querySelector('#bench').inert")
        go(p,'曲線圖');again,after=saved(p);assert after==before and again==binary,'binary roundtrip not byte-exact'
        panel=style(p,'檔案');panel.get_by_label('檔案格式',exact=True).select_option('svg')
        assert download(p,panel.get_by_role('button',name='輸出',exact=True))==svg,'SVG roundtrip not byte-exact'
        assert not errors,errors
        item={"fixture":upstream,"sha256":hashlib.sha256(data).hexdigest(),"ports":ports,"points":len(n),"curve_sample_checks":count,"max_svg_coordinate_error":worst,"max_committed_geometry_error":worst_geometry,"reference":rf.__version__}
        print(json.dumps(item),flush=True);report.append(item);p.close()
    browser.close()
out=ROOT/"release/public-plot-reference";out.mkdir(parents=True,exist_ok=True)
(out/"results.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
print("PASS: public plot fixtures",len(report),"curve sample checks",sum(x["curve_sample_checks"] for x in report))
