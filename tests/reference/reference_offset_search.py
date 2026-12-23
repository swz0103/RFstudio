"""Independent reference for two newly acquired manufacturer-characterized
verification standards. No claim these are raw measured calibration data."""
import json,hashlib,urllib.request,urllib.parse,subprocess,tempfile,os
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.media import DistributedCircuit
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
REV='0141813e80e4376f3129e9cd9efb169f536cc944'
FILES={'load':('MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p','52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0'),'short':('OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p','0620702ec0781114fd76e33ac77473a90b9b5970')}
def reconstruct(q,freq):
    f=freq.f;o=q['offset'];t=o['delayPs']*1e-12;z=o['offsetZ0'];zr=q['referenceZ0']
    if t:
        R=o['lossGohmPerS']*1e9*t*np.sqrt(f/1e9)
        line=DistributedCircuit(frequency=freq,R=R,L=t*z+R/(2*np.pi*f),C=t/z,G=0,z0_port=zr).line(1,'m')
    else:
        s=np.zeros((len(f),2,2),complex);s[:,0,1]=s[:,1,0]=1;line=rf.Network(frequency=freq,s=s,z0=zr)
    p=q['parametersSI']
    zz=np.full(len(f),complex(p['loadRealOhm'],p['loadImagOhm'])) if q['kind']=='load' else 1j*2*np.pi*f*np.polynomial.polynomial.polyval(f,[p['L'+str(i)] for i in range(4)])
    g=(zz-zr)/(zz+zr)
    return (line**rf.Network(frequency=freq,s=g[:,None,None],z0=zr)).s
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    tmp=Path(tmp);report={};files={};nets={}
    for kind,(name,sha) in FILES.items():
        url='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+REV+'/Coaxial_40ghz_measurements/'+urllib.parse.quote(name)
        with urllib.request.urlopen(url,timeout=60) as response:data=response.read(1024*1024)
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
        path=tmp/name;path.write_bytes(data);files[kind]=path;n=rf.Network(str(path));nets[kind]=n;assert len(n)==163
        q=json.loads(subprocess.check_output(['node',str(ROOT/'tests/reference/reference_offset_search_cli.cjs')],cwd=ROOT,input=json.dumps({'path':str(path),'kind':kind}).encode()))
        best=q['best'];sel=(n.f>=best['minHz'])&(n.f<=best['maxHz']);freq=rf.Frequency.from_f(n.f[sel],unit='hz')
        independent=reconstruct(best,freq);actual=np.array([complex(x['modeled'][0]['re'],x['modeled'][0]['im']) for x in best['rows']]).reshape(-1,1,1)
        np.testing.assert_allclose(actual,independent,rtol=1e-8,atol=1e-10)
        residual=float(np.max(np.abs(independent-n.s[sel])))
        assert abs(residual-best['maxError'])<1e-9 and best['accepted']==(best['maxError']<=.01)
        assert best['maxError']<=q['fixedMax']+1e-12 and best['maxError']<=q['initialMax']+1e-12 and best['points']==26
        report[kind]={'file':name,'sha256':hashlib.sha256(data).hexdigest(),'git_blob':sha,'original_points':len(n),'initialMax':q['initialMax'],'fixedMax':q['fixedMax'],'fit':{k:v for k,v in best.items() if k!='rows'},'finalists':q['finalists'],'acceptedZ0Range':q['acceptedZ0Range'],'independentMaxError':float(np.max(np.abs(actual-independent)))}
    browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    for kind,n in nets.items():
        page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
        page.locator('#file').set_input_files(str(files[kind]))
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        page.get_by_role('link',name='RF 分析',exact=True).click()
        if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
        page.locator('.analysis-launch [data-tool="-1"]').click()
        page.locator('#kitKind').select_option(kind);page.locator('#kitSource').select_option(report[kind]['sha256'])
        for key,val in [('kitDelay',0),('kitLoss',0),('kitZ0',50),('kitDelayMin',0),('kitDelayMax',80),('kitLossMin',0),('kitLossMax',5),('kitZ0Min',35),('kitZ0Max',75),('kitOrder',0),('kitMin',.045),('kitMax',6),('kitLimit',.01)]:page.locator('#'+key).fill(str(val))
        page.locator('#kitZ0Auto').check();page.locator('#kitKnown').check();page.locator('#kitSearchOffset').click()
        page.wait_for_function("!document.querySelector('#kitComparison').disabled && !document.querySelector('main > .bar').inert")
        assert 'uniqueness not established' in page.locator('#kitSearchStatus').text_content()
        assert page.locator('#kitModelExport').is_enabled()==report[kind]['fit']['accepted']
        assert page.locator('#kitSearchExport').count()==0
        with page.expect_download(timeout=60000) as info:page.locator('#kitExport').click()
        diagnostic=json.loads(Path(info.value.path()).read_text())
        assert diagnostic['sourceSha256']==report[kind]['sha256'] and diagnostic['maxError']<=diagnostic['searchEvidence']['fixedBaseline']['maxError']+1e-12
        assert abs(diagnostic['maxError']-report[kind]['fit']['maxError'])<1e-9
        with page.expect_download(timeout=60000) as info:page.locator('#kitComparison').click()
        import csv,io
        rows=list(csv.DictReader(io.StringIO(Path(info.value.path()).read_text(encoding='utf-8-sig'))));assert len(rows)==26
        observed=np.array([complex(float(x['observed_real']),float(x['observed_imag'])) for x in rows]);modeled=np.array([complex(float(x['modeled_real']),float(x['modeled_imag'])) for x in rows])
        sel=(n.f>=45e6)&(n.f<=6e9)
        np.testing.assert_allclose(observed,n.s[sel,0,0],rtol=1e-12,atol=1e-14)
        err=float(np.max(np.abs(observed-modeled)));assert abs(err-report[kind]['fit']['maxError'])<1e-9
        report[kind]['browserMaxError']=err;assert not errors,errors;page.close()
    browser.close()
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'offset-search-verification.json').write_text(json.dumps({'revision':REV,'classification':'manufacturer-characterized verification standard files','standards':report},indent=2))
    print('REAL_OFFSET_SEARCH '+json.dumps(report),flush=True)
