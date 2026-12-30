"""Actual PCB 100/200 mm corrected VNA observations, not synthetic.
Half model validation is restricted: 100mm and 200mm have different connector
counts relative to an actual cascade, so measured half mismatch is diagnostic,
not an IEEE 370 verification or independent assembled FIX-DUT-FIX qualification.
Higham Functions of Matrices (2008), DOI 10.1137/1.9780898717778.ch6."""
import hashlib,json,subprocess,tempfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','e2e'))
from product import PAGE, go
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.linalg import sqrtm
ROOT=Path(__file__).resolve().parents[2]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
BASE='doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/'
FILES={'P1-MSL_Thru_100-P2.s2p':'63bea38e84e1d11fe6f6318e5a7a60c490b0c299','P1-MSL_Thru_200-P2.s2p':'52f45af15728624b3d66819dc51a983f7fa83f9a'}
JS="""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{equalFixtureRows}=require('./build/packages/analysis/two-port-workspace');const p=process.argv[1],thru=parseTouchstone(p,fs.readFileSync(p,'utf8'));process.stdout.write(JSON.stringify([...equalFixtureRows({thru,model:'identical-oriented-halves',symmetryTolerance:.05,maxTotalDelayPs:3000})]));"""
with tempfile.TemporaryDirectory() as tmp:
    nets={};metadata={}
    for name,blob in FILES.items():
        url=f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/{BASE}{name}'
        with urlopen(url,timeout=60) as response:data=response.read(3*1024*1024+1)
        assert len(data)<=3*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
        path=Path(tmp)/name;path.write_bytes(data);nets[name]=rf.Network(str(path))
        metadata[name]=dict(url=url,git_blob=blob,sha256=hashlib.sha256(data).hexdigest(),classification='corrected VNA measurement 2018-02-19')
    half,full=nets.values();assert np.array_equal(half.f,full.f) and np.all(full.z0==50)
    rows=json.loads(subprocess.check_output(['node','-e',JS,str(Path(tmp)/list(FILES)[1])],cwd=ROOT));assert len(rows)==len(full)
    phase=np.unwrap(np.angle(full.s[:,1,0]))/2;errors=[];model=[];res=[];issues=[];halves=np.full((len(full),2,2),np.nan+0j)
    for i,q in enumerate(rows):
        assert q['index']==i and q['frequencyHz']==full.f[i]
        if q['status']!='ok':continue
        actual=np.array([[complex(v['re'],v['im']) for v in r] for r in q['fixture']])
        chain=full.a[i].copy();chain[0,1]/=50;chain[1,0]*=50
        root=np.asarray(sqrtm(chain),dtype=np.complex128)
        # sqrtm chooses principal scalar roots; on a branch cut the two
        # eigenvalues can lead to the other determinant sign. Select the
        # near-reciprocal branch by det alone, never by measured 100mm data.
        target_det=np.sqrt(np.linalg.det(chain))
        if abs(np.linalg.det(root)-target_det)>abs(np.linalg.det(root)+target_det):
            eig,V=np.linalg.eig(chain)
            roots=np.sqrt(eig);roots[1]*=-1
            root=np.linalg.solve(V.T,(V*roots).T).T
        assert np.allclose(root@root,chain,rtol=1e-8,atol=1e-10)
        assert np.isclose(np.linalg.det(root),target_det,rtol=1e-8,atol=1e-10)
        root[0,1]*=50;root[1,0]/=50
        independent=rf.network.a2s(root[None,:,:],50)[0]
        if np.cos(np.angle(independent[1,0])-phase[i])<0:independent=rf.network.a2s((-root)[None,:,:],50)[0]
        halves[i]=independent;e=float(np.max(abs(actual-independent)));m=float(np.max(abs(actual-half.s[i])));errors.append(e);model.append(m);res.append(q['splitResidual'])
        q.update(independent_max_error=e,measured_100mm_max_error=m)
        if not np.allclose(actual,independent,rtol=1e-8,atol=1e-10):issues.append(dict(index=i,error=e))
    # The same split through the page: the measured board stands between the two halves found
    # independently above, and has to come back. The assembled network is derived, not measured.
    import os
    from playwright.sync_api import sync_playwright
    ok=np.isfinite(halves[:,0,0]);left=rf.Network(f=full.f[ok],s=halves[ok],z0=50,f_unit='hz');right=left
    dut=rf.Network(f=half.f[ok],s=half.s[ok],z0=50,f_unit='hz');(left**dut**right).write_touchstone('assembled',dir=tmp,form='ri')
    rf.Network(f=full.f[ok],s=full.s[ok],z0=50,f_unit='hz').write_touchstone('thru',dir=tmp,form='ri')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(accept_downloads=True);page_errors=[];page.on('pageerror',lambda e:page_errors.append(str(e)))
        page.goto(PAGE)
        page.locator('#file').set_input_files([str(Path(tmp)/f) for f in ('assembled.s2p','thru.s2p')])
        page.wait_for_function("() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert")
        go(page,'校正');page.get_by_role('button',name='去嵌入',exact=True).click()
        page.get_by_role('button',name='只有直通板也可以',exact=True).click()
        for label,name in [('直通板','thru.s2p'),('待測件','assembled.s2p')]:
            page.locator('.b-embed .b-slot').filter(has_text=label).locator('.b-field').click()
            page.locator('.b-pick').filter(has=page.get_by_text(name,exact=True)).first.click()
        # This comparison is about the split into equal halves; the page starts with sides that may differ.
        page.get_by_role('button',name='標準件與選項',exact=True).click();page.get_by_label('左右治具',exact=True).select_option('equal')
        page.get_by_role('button',name='開始扣除',exact=True).click();page.locator('.b-cal-result h1').wait_for(timeout=120000)
        with page.expect_download(timeout=60000) as event:page.get_by_role('button',name='輸出 S2P',exact=True).click()
        exported=Path(tmp)/'extracted.s2p';exported.write_bytes(Path(event.value.path()).read_bytes());extracted=rf.Network(str(exported))
        at=np.searchsorted(dut.f,extracted.f);assert np.array_equal(dut.f[at],extracted.f) and len(extracted)>.9*len(dut)
        browser_max=float(np.max(abs(extracted.s-dut.s[at])));assert browser_max<1e-6,browser_max
        assert not page_errors,page_errors;browser.close()
    report=dict(browser=dict(points=len(extracted),max_recovered_difference=browser_max),scope='measured line half-model diagnostic; not identical physical fixture or IEEE 370 qualification',files=metadata,points=len(rows),estimated=len(errors),refused=len(rows)-len(errors),max_independent_error=max(errors,default=None),max_measured_half_error=max(model,default=None),median_measured_half_error=float(np.median(model)) if model else None,max_self_cascade_residual=max(res,default=None),issues=issues,rows=rows)
    out=ROOT/'release/public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'measured-equal-fixture.json').write_text(json.dumps(report,indent=2,allow_nan=False))
    print(json.dumps(dict(dataset='measured PCB equal fixture model',**{k:v for k,v in report.items() if k!='rows'})),flush=True)
    assert errors and not issues
