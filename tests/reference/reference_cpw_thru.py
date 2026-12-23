"""2017 corrected CPWG measured lines, physical Port_13 saved as two-port.
Thru model identification is independently reconstructed, not a calibration
accuracy certificate. Model mismatch remains a valid FAIL."""
import json,hashlib,urllib.request,urllib.parse,subprocess,tempfile,os,csv,io,time
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.media import DistributedCircuit
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
FILES={'CPWG100.s2p':'7643f7cf9c3d7ee8e1da867be657d9e0a0733ebd','CPWG200.s2p':'e3f0ec6366509fdf07ff64f7f7230515f72f8f4d','MSL100.s2p':'e0c3d5405a5cc1dc02dcae4b0c150932b7a65328','MSL200.s2p':'5f88d560a85fa50f84c135b2789fc7e14601cfb1'}
report={}
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    tmp=Path(tmp);browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    for name,sha in FILES.items():
        url='https://raw.githubusercontent.com/scikit-rf/scikit-rf/'+REV+'/doc/source/examples/networktheory/'+urllib.parse.quote(name)
        with urllib.request.urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
        assert len(data)<=2*1024*1024 and b'CORRECTED.DATA' in data and b'Port_13' in data
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
        path=tmp/name;path.write_bytes(data);n=rf.Network(str(path));assert len(n)==10000 and n.nports==2 and np.all(n.z0==50)
        mask=(n.f>=1e8)&(n.f<=6e9);f=n.f[mask];phase=np.unwrap(np.angle(n.s[mask,1,0]));delay=max(1.,float(-np.polyfit(f,phase,1)[0]/(2*np.pi)*1e12))
        args={'path':str(path),'kind':'thru','offset':{'delayPs':delay,'lossGohmPerS':.5,'offsetZ0':50},'min':1e8,'max':6e9,'tolerance':.01,'order':0}
        q=json.loads(subprocess.check_output(['node',str(ROOT/'tests/reference/reference_kit_fit_cli.cjs')],cwd=ROOT,input=json.dumps(args).encode()))
        o=q['offset'];t=o['delayPs']*1e-12;z=o['offsetZ0'];assert t>0 and z>0
        R=o['lossGohmPerS']*1e9*t*np.sqrt(f/1e9);freq=rf.Frequency.from_f(f,unit='hz')
        independent=DistributedCircuit(frequency=freq,R=R,L=t*z+R/(2*np.pi*f),C=t/z,G=0,z0_port=50).line(1,'m')
        actual=np.array([[complex(v['re'],v['im']) for v in x['modeled']] for x in q['rows']]).reshape(-1,2,2)
        np.testing.assert_allclose(actual,independent.s,rtol=1e-8,atol=1e-10)
        residual=float(np.max(np.abs(independent.s-n.s[mask])));assert abs(residual-q['maxError'])<1e-8 and q['accepted']==(q['maxError']<=.01)
        page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri());page.locator('#file').set_input_files(str(path))
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        page.get_by_role('link',name='RF 分析',exact=True).click()
        if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
        page.locator('.analysis-launch [data-tool="-1"]').click();page.locator('#kitKind').select_option('thru');page.locator('#kitSource').select_option(hashlib.sha256(data).hexdigest())
        for key,val in [('kitDelay',delay),('kitLoss',.5),('kitZ0',50),('kitMin',.1),('kitMax',6),('kitLimit',.01)]:page.locator('#'+key).fill(str(val))
        page.locator('#kitKnown').check();start=time.perf_counter();page.locator('#kitFit').click()
        page.wait_for_function("!document.querySelector('#kitComparison').disabled && !document.querySelector('main > .bar').inert")
        elapsed=(time.perf_counter()-start)*1000
        with page.expect_download(timeout=60000) as info:page.locator('#kitComparison').click()
        rows=list(csv.DictReader(io.StringIO(Path(info.value.path()).read_text(encoding='utf-8-sig'))));assert len(rows)==len(f)*4
        observed=np.array([complex(float(x['observed_real']),float(x['observed_imag'])) for x in rows]).reshape(-1,2,2)
        modeled=np.array([complex(float(x['modeled_real']),float(x['modeled_imag'])) for x in rows]).reshape(-1,2,2)
        np.testing.assert_array_equal(observed,n.s[mask]);berr=float(np.max(np.abs(observed-modeled)))
        assert abs(berr-residual)<1e-6
        # The candidate is available for engineering judgment even above the tolerance.
        # Acceptance and independent reference checks above are unchanged.
        assert page.locator('#kitModelExport').is_enabled()
        with page.expect_download(timeout=60000) as info:page.locator('#kitModelExport').click()
        candidate=Path(info.value.path()).read_text()
        assert candidate.startswith('! Candidate Cal Kit model; not measured data: ')
        meta=json.loads(candidate.splitlines()[0].split('data: ',1)[1])
        assert meta['withinTolerance']==q['accepted'] and not meta['manual']
        assert abs(meta['maxError']-residual)<1e-6
        exported=tmp/('candidate-'+name);exported.write_text(candidate)
        np.testing.assert_allclose(rf.Network(str(exported)).s,independent.s,rtol=1e-8,atol=1e-10)
        report[name]={'sha256':hashlib.sha256(data).hexdigest(),'git_blob':sha,'original_points':len(n),'fit_points':len(f),'initial_delay_ps':delay,'reference_z0':50,'offset':o,'max_error':residual,'rms_error':q['rmsError'],'accepted':q['accepted'],'independent_model_max_error':float(np.max(np.abs(actual-independent.s))),'browser_max_error':berr,'browser_fit_ms':elapsed}
        assert not errors,errors;page.close()
    browser.close()
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'cpwg-thru-identification.json').write_text(json.dumps({'revision':REV,'classification':'corrected measured CPWG/MSL lines 2017, physical ports 1 and 3','files':report},indent=2))
    print('REAL_CPWG_THRU '+json.dumps(report),flush=True)
