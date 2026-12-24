"""Pinned real PCB measurements. Test product CLI, independent scikit-rf and
NumPy, then actual Chromium import/analysis/export. No fabricated acceptance."""
import hashlib,json,tempfile,urllib.parse,subprocess,os,csv,io,time
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','e2e'))
from product import PAGE, panels
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.media import DistributedCircuit
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
manifest=json.loads((ROOT/'tests/fixtures/public-pcb-msl.json').read_text())
OUT=ROOT/'release'/'public-solt';OUT.mkdir(parents=True,exist_ok=True)
def write_report(result):
    (OUT/'real-pcb-msl-report.json').write_text(json.dumps(result,indent=2))
def ref_model(q,freq):
    f=freq.f;o=q['offset'];t=o['delayPs']*1e-12;z=o['offsetZ0'];zr=q['referenceZ0']
    if t:
        R=o['lossGohmPerS']*1e9*t*np.sqrt(f/1e9)
        line=DistributedCircuit(frequency=freq,R=R,L=t*z+R/(2*np.pi*f),C=t/z,G=0,z0_port=zr).line(1,'m')
    else:
        s=np.zeros((len(f),2,2),complex);s[:,0,1]=s[:,1,0]=1
        line=rf.Network(frequency=freq,s=s,z0=zr)
    if q['kind']=='thru':return line
    p=q['parametersSI'];kind=q['kind']
    if kind=='load':
        z=complex(p['loadRealOhm'],p['loadImagOhm']);g=np.full(len(f),(z-zr)/(z+zr))
    else:
        prefix='C' if kind=='open' else 'L';v=np.polynomial.polynomial.polyval(f,[p[prefix+str(i)] for i in range(4)])
        u=1j*2*np.pi*f*v*(zr if kind=='open' else 1/zr)
        g=(1-u)/(1+u) if kind=='open' else (u-1)/(u+1)
    return line**rf.Network(frequency=freq,s=g[:,None,None],z0=zr)
with tempfile.TemporaryDirectory() as tmp:
    tmp=Path(tmp);files={};nets={};hashes={};offsets={}
    for entry in manifest['files']:
        role=entry['role'];url='https://raw.githubusercontent.com/'+manifest['repository']+'/'+manifest['revision']+'/'+urllib.parse.quote(manifest['basePath']+entry['name'])
        with urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
        assert len(data)<=2*1024*1024
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==entry['gitBlobSha1']
        assert b'CORRECTED.DATA' in data
        file=tmp/entry['name'];file.write_bytes(data);files[role]=str(file);hashes[role]=hashlib.sha256(data).hexdigest()
        n=rf.Network(str(file));nets[role]=n
        assert n.nports==entry['ports'] and len(n)==10000
        np.testing.assert_allclose(n.f,np.arange(1,10001)*1e6,rtol=1e-15,atol=1e-5)
        assert np.all(n.z0==50)
    # Trial physical delay estimate from a low-frequency phase slope, not a
    # manufacturer's known offset. Load phase is noisy near match: fixed zero.
    for role in ('open1','short','load','thru'):
        n=nets[role];v=n.s[:,1,0] if role=='thru' else n.s[:,0,0];sel=(n.f>=1e8)&(n.f<=5e8)
        slope=np.polyfit(n.f[sel],np.unwrap(np.angle(v[sel])),1)[0]
        delay=max(0.,-slope/(2*np.pi*(1 if role=='thru' else 2))*1e12) if role!='load' else 0.
        offsets[role]={'delayPs':float(delay),'lossGohmPerS':0.,'offsetZ0':50.}
    results=json.loads(subprocess.check_output(['node',str(ROOT/'tests/reference/reference_public_pcb_cli.cjs')],cwd=ROOT,input=json.dumps({'files':files,'out':str(tmp),'offsets':offsets}).encode()))
    report={'source':manifest,'reference':rf.__version__,'files':results,'sha256':hashes,'offsetTrialSeeds':offsets,'scope':'model fit residual, not instrument calibration accuracy'}
    for role,n in nets.items():
        back=rf.Network(str(tmp/(role+'-roundtrip.s'+str(n.nports)+'p')))
        np.testing.assert_array_equal(back.f,n.f);np.testing.assert_array_equal(back.s,n.s)
        v=n.s[:,1,0] if n.nports==2 else n.s[:,0,0]
        curve=json.loads((tmp/(role+'-curve.json')).read_text())
        y=np.array([p['y'] if p['y'] is not None else np.nan for p in curve])
        np.testing.assert_allclose([p['x'] for p in curve],n.f/1e9,rtol=1e-14,atol=1e-12)
        with np.errstate(divide='ignore'):expected=20*np.log10(np.abs(v))
        np.testing.assert_allclose(y,np.where(np.isfinite(expected),expected,np.nan),rtol=1e-10,atol=1e-12,equal_nan=True)
        results[role].update(roundtripExact=True,maxMagnitude=float(np.max(np.abs(v))),aboveUnity=int(np.sum(np.abs(v)>1)),maxCurveErrorDb=float(np.nanmax(np.abs(y-expected))))
    pair=rf.Network(str(tmp/'pair.s2p'))
    np.testing.assert_array_equal(pair.s[:,0,0],nets['open1'].s[:,0,0]);np.testing.assert_array_equal(pair.s[:,1,1],nets['open2'].s[:,0,0])
    assert np.all(pair.s[:,0,1]==0) and np.all(pair.s[:,1,0]==0)
    np.testing.assert_array_equal(pair.f,nets['open1'].f)
    report['pairExact']=True;report['pairAdditional']={}
    for role in ('short','load'):
        paired=rf.Network(str(tmp/('pair-'+role+'.s2p')))
        np.testing.assert_array_equal(paired.f,nets[role].f)
        np.testing.assert_array_equal(paired.s[:,0,0],nets[role].s[:,0,0]);np.testing.assert_array_equal(paired.s[:,1,1],nets[role+'2'].s[:,0,0])
        assert np.all(paired.s[:,0,1]==0) and np.all(paired.s[:,1,0]==0)
        report['pairAdditional'][role]=True
    report['termination']={}
    n=nets['thru'];g=.3-.2j
    load=rf.Network(frequency=n.frequency,s=np.full((len(n),1,1),g),z0=50)
    for p in (1,2):
        actual=rf.Network(str(tmp/('terminated-p'+str(p)+'.s1p')))
        expected=rf.connect(n,2-p,load,0)
        np.testing.assert_array_equal(actual.f,n.f)
        np.testing.assert_allclose(actual.s,expected.s,rtol=1e-10,atol=1e-12)
        report['termination'][str(p)]=float(np.max(np.abs(actual.s-expected.s)))
    for role in ('open1','short','load','thru'):
        q=json.loads((tmp/(role+'-fit.json')).read_text());n=nets[role]
        sel=(n.f>=q['minHz'])&(n.f<=q['maxHz']);freq=rf.Frequency.from_f(n.f[sel],unit='hz')
        independent=ref_model(q,freq)
        actual=np.array([[complex(v['re'],v['im']) for v in x['modeled']] for x in q['rows']]).reshape(independent.s.shape)
        np.testing.assert_allclose(actual,independent.s,rtol=1e-8,atol=1e-10)
        err=float(np.max(np.abs(independent.s-n.s[sel])))
        assert abs(err-q['maxError'])<1e-8 and q['accepted']==(q['maxError']<=q['maxAllowedError'])
        results[role]['fit']['independentMaxError']=float(np.max(np.abs(actual-independent.s)))
        results[role]['fit']['independentResidual']=err
    write_report(report);print('REAL_PCB_CORE '+json.dumps(report),flush=True)
    # Real browser import and export all 80k complex values, without relying
    # on the product parser or model as its own oracle.
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        for role,n in nets.items():
            page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(PAGE)
            start=time.perf_counter();page.locator('#file').set_input_files(files[role])
            page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('#bench').inert")
            results[role]['browserImportMs']=(time.perf_counter()-start)*1000
            panels(page)
            page.locator('#analysisKind').select_option('s')
            start=time.perf_counter()
            with page.expect_download(timeout=60000) as info:page.locator('#analysisSweep').click()
            rows=list(csv.DictReader(io.StringIO(Path(info.value.path()).read_text(encoding='utf-8-sig'))))
            results[role]['browserSweepExportMs']=(time.perf_counter()-start)*1000
            assert len(rows)==len(n)*n.nports**2 and all(r['status']=='ok' and r['source_sha256']==hashes[role] for r in rows)
            np.testing.assert_array_equal([float(r['frequency_Hz']) for r in rows],np.repeat(n.f,n.nports**2))
            assert all(int(r['row'])==i//n.nports%n.nports+1 and int(r['column'])==i%n.nports+1 for i,r in enumerate(rows))
            actual=np.array([complex(float(r['real']),float(r['imag'])) for r in rows]).reshape(n.s.shape)
            np.testing.assert_array_equal(actual,n.s)
            results[role]['browserComplexExact']=True;assert not errors,errors;page.close();write_report(report)
        browser.close()
    print('REAL_PCB_BROWSER '+json.dumps(report),flush=True)
