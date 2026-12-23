"""Independent Keysight model and public characterized standards.
The public reference data are NOT raw uncalibrated measurements. Fit quality
is not an uncertainty certificate and unknown offset assumptions are explicit.
"""
import json,subprocess,tempfile,hashlib,urllib.request,urllib.parse,os,time,csv,io
from playwright.sync_api import sync_playwright
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.media import DistributedCircuit
ROOT=Path(__file__).resolve().parents[2]
def fit(path,kind,offset,tolerance,min_hz,max_hz):
    return json.loads(subprocess.check_output(['node',str(ROOT/'tests/reference/reference_kit_fit_cli.cjs')],cwd=ROOT,input=json.dumps(dict(path=str(path),kind=kind,offset=offset,min=min_hz,max=max_hz,tolerance=tolerance,order=3)).encode()))
def offset_line(freq,delay,loss,zoff,zref):
    f=freq.f;t=delay*1e-12
    R=loss*1e9*t*np.sqrt(f/1e9);L=t*zoff+R/(2*np.pi*f);C=t/zoff
    return DistributedCircuit(frequency=freq,R=R,L=L,C=C,G=0,z0_port=zref).line(1,'m')
def mat(q):
    return np.array([[complex(v['re'],v['im']) for v in x['modeled']] for x in q['rows']])
def summary(q):
    return {k:v for k,v in q.items() if k!='rows'}
with tempfile.TemporaryDirectory() as tmp:
    tmp=Path(tmp);freq=rf.Frequency(.1,6,121,'ghz');f=freq.f
    o=dict(delayPs=37.5,lossGohmPerS=.95,offsetZ0=52.)
    line=offset_line(freq,37.5,.95,52,50)
    # Independent cascaded-wave calculation using skrf's transmission line;
    # terminal polynomial definition evaluated directly in NumPy.
    C=np.array([35e-15,2e-24,-1e-34,2e-45]);L=np.array([42e-12,1e-21,2e-32,-1e-42])
    y=1j*2*np.pi*f*np.polynomial.polynomial.polyval(f,C)*50
    z=1j*2*np.pi*f*np.polynomial.polynomial.polyval(f,L)/50
    loads={'open':((1-y)/(1+y),C),'short':((z-1)/(z+1),L),'load':(np.full(len(f),(49.2+.65j-50)/(49.2+.65j+50)),None)}
    reports={}
    for kind,(g,truth) in loads.items():
        term=rf.Network(frequency=freq,s=g[:,None,None],z0=50)
        n=line**term;path=tmp/(kind+'.s1p');n.write_touchstone(str(path))
        q=fit(path,kind,o,1e-9,f[0],f[-1]);assert q['accepted'],summary(q)
        np.testing.assert_allclose(mat(q)[:,0],n.s[:,0,0],rtol=1e-9,atol=1e-10)
        if truth is not None:
            prefix='C' if kind=='open' else 'L'
            found=np.array([q['parametersSI'][prefix+str(i)] for i in range(4)])
            np.testing.assert_allclose(np.polynomial.polynomial.polyval(f,found),np.polynomial.polynomial.polyval(f,truth),rtol=1e-8,atol=1e-23)
        else:
            assert abs(q['parametersSI']['loadRealOhm']-49.2)<1e-8
            assert abs(q['parametersSI']['loadImagOhm']-.65)<1e-8
        reports[kind]=summary(q)
    path=tmp/'thru.s2p';line.write_touchstone(str(path))
    q=fit(path,'thru',dict(delayPs=36,lossGohmPerS=1.,offsetZ0=51.),1e-5,f[0],f[-1])
    assert q['accepted'],summary(q)
    np.testing.assert_allclose(mat(q).reshape(-1,2,2),line.s,rtol=1e-4,atol=1e-5)
    reports['thru']=summary(q)
    print(json.dumps({'synthetic_calkit_skrf':reports}),flush=True)
    # Known characterized standards from Hatab et al. (METAS data).
    rev='0141813e80e4376f3129e9cd9efb169f536cc944'
    names={'open':('open(f)_101165.s1p','df0b62dd407c24cf167f39791b75c488bcdc56dd'),'short':('short(f)_101180.s1p','a94ed915f2fe98e5546f951f63b71252b28ee3de'),'load':('match(f)_101170.s1p','27dd4b4bec611629c2fcf46490fef436565ec41b'),'thru':('Thru(ff)_101504.s2p','643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6')}
    public={}
    for kind,(name,sha) in names.items():
        url='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+rev+'/Coaxial_40ghz_measurements/'+urllib.parse.quote(name)
        with urllib.request.urlopen(url,timeout=60) as response:data=response.read(2*1024*1024)
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
        path=tmp/name;path.write_bytes(data)
        # 19 ps reflection offset is an explicit approximate phase-based
        # trial assumption, not the manufacturer's actual offset parameter.
        seed=dict(delayPs=78 if kind=='thru' else 19,lossGohmPerS=.5,offsetZ0=50)
        q=fit(path,kind,seed,.01,.05e9,6e9)
        public[kind]={**summary(q),'sha256':hashlib.sha256(data).hexdigest(),'offset_assumption':'local seed' if kind=='thru' else 'fixed trial 19 ps / 0.5 Gohm/s / 50 ohm'}
        # Independently reconstruct the returned coefficients on the exact grid.
        n=rf.Network(str(path));selected=(n.f>=q['minHz'])&(n.f<=q['maxHz']);fq=rf.Frequency.from_f(n.f[selected],unit='hz')
        off=q['offset'];ln=offset_line(fq,off['delayPs'],off['lossGohmPerS'],off['offsetZ0'],q['referenceZ0'])
        if kind=='thru':model=ln
        else:
            p=q['parametersSI'];ff=fq.f;zref=q['referenceZ0']
            if kind=='load':zz=complex(p['loadRealOhm'],p['loadImagOhm']);gg=np.full(len(ff),(zz-zref)/(zz+zref))
            else:
                prefix='C' if kind=='open' else 'L';v=np.polynomial.polynomial.polyval(ff,[p[prefix+str(i)] for i in range(4)])
                u=1j*2*np.pi*ff*v*(zref if kind=='open' else 1/zref)
                gg=(1-u)/(1+u) if kind=='open' else (u-1)/(u+1)
            model=ln**rf.Network(frequency=fq,s=gg[:,None,None],z0=zref)
        np.testing.assert_allclose(mat(q).reshape(model.s.shape),model.s,rtol=1e-8,atol=1e-10)
        public[kind]['independent_reconstruction_max_error']=float(np.max(np.abs(mat(q).reshape(model.s.shape)-model.s)))
        assert abs(float(np.max(np.abs(model.s-n.s[selected])))-q['maxError'])<1e-8
    # Fresh browser session: independently exercise all four known standards.
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        errors=[];partials=[]
        def setup(paths):
            page=browser.new_page(accept_downloads=True)
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
            page.locator('#file').set_input_files([str(x) for x in paths])
            page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
            page.get_by_role('link',name='RF 分析',exact=True).click()
            if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
            page.locator('.analysis-launch [data-tool="-1"]').click()
            return page
        for kind,(name,_) in names.items():
            # Independent page per standard; preserve same-page repeat downloads.
            page=setup([tmp/name])
            page.locator('#kitKind').select_option(kind)
            page.locator('#kitSource').select_option(public[kind]['sha256'])
            for key,val in [('kitDelay',78 if kind=='thru' else 19),('kitLoss',.5),('kitZ0',50),('kitMin',.05),('kitMax',6),('kitLimit',.01),('kitOrder',3)]:page.locator('#'+key).fill(str(val))
            page.locator('#kitKnown').check()
            start=time.perf_counter();page.locator('#kitFit').click()
            page.wait_for_function("!document.querySelector('#kitModelExport').disabled && !document.querySelector('main > .bar').inert")
            public[kind]['browser_fit_ms']=(time.perf_counter()-start)*1000
            for mode in ('db','smith','residual'):
                page.locator('#kitPlotMode').select_option(mode)
                assert page.locator('#kitPlot svg').count()==1
                assert 'NaN' not in page.locator('#kitPlot').inner_html()
            # Each explicit click must yield an actual file; not just status text.
            def download(button):
                try:
                    with page.expect_download(timeout=60000) as info:page.locator('#'+button).click()
                    return Path(info.value.path()).read_bytes()
                except Exception as e:
                    raise AssertionError((kind,button,page.locator('#kitStatus').text_content(),page.locator('#'+button).is_enabled(),errors)) from e
            params=json.loads(download('kitExport'))
            assert params['sourceSha256']==public[kind]['sha256']
            assert abs(params['maxError']-public[kind]['maxError'])<1e-12
            snp=download('kitModelExport');path=tmp/('browser-model-'+kind+('.s2p' if kind=='thru' else '.s1p'));path.write_bytes(snp)
            fitted=rf.Network(str(path))
            cli=fit(tmp/name,kind,dict(delayPs=78 if kind=='thru' else 19,lossGohmPerS=.5,offsetZ0=50),.01,.05e9,6e9)
            np.testing.assert_array_equal(fitted.f,[row['frequencyHz'] for row in cli['rows']])
            # Compare the exported browser parameters against an independently
            # reconstructed model, NOT the CLI's slightly different optimizer
            # solution. Thru finite-difference Jacobians amplify ULP differences.
            # Both optimizers must separately meet their original residual gates.
            target=mat(cli).reshape(fitted.s.shape)
            fq=rf.Frequency.from_f(fitted.f,unit='hz')
            off=params['offset'];ln=offset_line(fq,off['delayPs'],off['lossGohmPerS'],off['offsetZ0'],params['referenceZ0'])
            zref=params['referenceZ0'];pp=params['parametersSI']
            if kind=='thru':bm=ln
            else:
                if kind=='load':
                    zz=complex(pp['loadRealOhm'],pp['loadImagOhm']);gg=np.full(len(fitted),(zz-zref)/(zz+zref))
                else:
                    prefix='C' if kind=='open' else 'L'
                    v=np.polynomial.polynomial.polyval(fitted.f,[pp[prefix+str(i)] for i in range(4)])
                    u=1j*2*np.pi*fitted.f*v*(zref if kind=='open' else 1/zref)
                    gg=(1-u)/(1+u) if kind=='open' else (u-1)/(u+1)
                bm=ln**rf.Network(frequency=fq,s=gg[:,None,None],z0=zref)
            np.testing.assert_allclose(fitted.s,bm.s,rtol=1e-12,atol=1e-12) # absolute S scale; near-match cancellation in independent cascade
            orig=rf.Network(str(tmp/name));sel=(orig.f>=fitted.f[0])&(orig.f<=fitted.f[-1])
            err=float(np.max(np.abs(bm.s-orig.s[sel])))
            assert abs(err-params['maxError'])<1e-12 and err<=params['maxAllowedError']
            public[kind]['browser_independent_model_error']=float(np.max(np.abs(fitted.s-bm.s)))
            assert download('kitModelExport')==snp
            comparison=list(csv.DictReader(io.StringIO(download('kitComparison').decode('utf-8-sig'))))
            assert len(comparison)==fitted.s.size
            reconstructed=np.array([complex(float(row['modeled_real']),float(row['modeled_imag'])) for row in comparison]).reshape(fitted.s.shape)
            np.testing.assert_array_equal(fitted.s,reconstructed)
            public[kind]['browser_cli_max_error']=float(np.max(np.abs(fitted.s-target)))
            public[kind]['browser_model_repeat_byte_exact']=True
            public[kind]['browser_csv_snp_exact_values']=True
            # Reuse accepted physical standard at each explicit port/pair.
            for slot in (['p1-p2-thru'] if kind=='thru' else ['p1-'+kind,'p2-'+kind]):
                page.locator('#kitSlot').select_option(slot)
                page.locator('#kitAssign').click()
            partial=json.loads(download('kitWorkspaceExport'))
            assert partial['assignedSlots']==(1 if kind=='thru' else 2)
            partials.extend(partial['assignments'])
            page.close()
        # Restore test-combined actual exported assignments in a fresh context.
        page=setup([tmp/name for name,_ in names.values()])
        path=tmp/'restore-assignments.json'
        path.write_text(json.dumps({'format':'RF Studio Cal Kit Assignment','version':1,'ports':2,'assignments':partials}))
        page.locator('#kitWorkspaceRestoreFile').set_input_files(str(path))
        page.wait_for_function("document.querySelector('#kitWorkspaceStatus').textContent.includes('Restored and revalidated')")
        assignment=json.loads(download('kitWorkspaceExport'))
        assert assignment['assignedSlots']==7 and assignment['completeAssignment']
        assert assignment['commonBand']=={'minHz':50000000,'maxHz':6000000000}
        assert all(q['sourceSha256'] in {v['sha256'] for v in public.values()} for q in assignment['assignments'])
        # The dedicated instrument entry CSV was retired. Verify the same
        # complete field coverage and finite SI values in the retained JSON.
        assert page.locator('#kitWorkspaceCsv').count()==0
        fields=[(a['slot']['id'],v['field'],v['si']) for a in assignment['assignments'] for v in a['fields']]
        assert fields and len({(slot,field) for slot,field,_ in fields})==len(fields)
        assert all(np.isfinite(si) for _,_,si in fields)
        assert len({a['slot']['id'] for a in assignment['assignments']})==7
        page.locator('#kitPorts').select_option('4')
        assert page.locator('#kitWorkspaceTable tr').count()==18
        page.locator('#kitPorts').select_option('2')
        assert json.loads(download('kitWorkspaceExport'))==assignment
        assert not errors,errors
        browser.close()
    print(json.dumps({'public_metas_calkit_fit':public}),flush=True)
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'calkit-fit-report.json').write_text(json.dumps({'synthetic':reports,'public':public},indent=2))
