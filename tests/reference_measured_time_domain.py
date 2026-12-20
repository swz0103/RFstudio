"""Original measured networks, independent FFT and gate comparison.
Time gating is a mathematical transformation, not measured TDR or fixture qualification.
All raw bytes are pinned by Git blob and report SHA256."""
import hashlib,json,subprocess,tempfile,urllib.request
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.signal.windows import hann
from scipy.integrate import cumulative_trapezoid
ROOT=Path(__file__).resolve().parents[1]
FILES=[
 ('https://raw.githubusercontent.com/savob/statopt-python/1cf410350d1c57b4a785bbcade99bc0e51e074a6/channels/TEC_Whisper27in_THRU_G14G15_07202016.s4p','ee8327b857fae150a91c11d6045de20b6c8d7348','TE Connectivity measured backplane'),
 ('https://raw.githubusercontent.com/scikit-rf/scikit-rf/bae3832d6b31a3da8bb7320656670517dcc2edc6/doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/P1-MSL_Thru_100-P2.s2p','63bea38e84e1d11fe6f6318e5a7a60c490b0c299','2018 corrected PCB measurement')]
JS="""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{bandpassTime,timeAt,gateBandpass,lowpassTime}=require('./build/packages/analysis/time-domain');
const path=process.argv[1],n=parseTouchstone(path,fs.readFileSync(path,'utf8')),results=[];
for(const [row,col] of [[0,0],[1,0]])for(const window of ['rectangular','hann']){
 const r=bandpassTime(n,row,col,window),time=Array.from({length:r.fftPoints},(_,i)=>timeAt(r,i)),gate=window==='rectangular'?gateBandpass(r,{startSeconds:.02*r.periodSeconds,stopSeconds:.1*r.periodSeconds,taperSeconds:.01*r.periodSeconds}):null;
 results.push({row,col,...r,time,gate});}
const low=[];if(n.freqHz.at(0)===0)for(const [row,col] of [[0,0],[1,0]])for(const window of ['rectangular','raised-cosine'])low.push({row,col,...lowpassTime(n,row,col,window)});process.stdout.write(JSON.stringify({results,low}));"""
def cx(rows):return np.array([complex(q['re'],q['im']) for q in rows])
reports=[];issues=[]
with tempfile.TemporaryDirectory() as tmp:
    for url,blob,classification in FILES:
        with urllib.request.urlopen(url,timeout=60) as response:data=response.read(5*1024*1024+1)
        assert len(data)<=5*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
        path=Path(tmp)/url.rsplit('/',1)[1];path.write_bytes(data);n=rf.Network(str(path))
        payload=json.loads(subprocess.check_output(['node','-e',JS,str(path)],cwd=ROOT));rows=payload['results'];assert len(rows)==4
        report=dict(url=url,git_blob=blob,sha256=hashlib.sha256(data).hexdigest(),classification=classification,input_points=len(n),cases=[])
        for r in rows:
            N=r['fftPoints'];df=(n.f[-1]-n.f[0])/(len(n)-1)
            assert r['inputPoints']==len(n) and N>=len(n) and N&(N-1)==0
            assert np.isclose(r['frequencyStartHz'],n.f[0],rtol=0,atol=0) and np.isclose(r['frequencyStepHz'],df,rtol=1e-14)
            t=np.fft.fftfreq(N,d=df);np.testing.assert_allclose(r['time'],t,rtol=1e-12,atol=1e-18)
            s=n.s[:,r['row'],r['col']];w=np.ones(len(n)) if r['window']=='rectangular' else hann(len(n),sym=True)
            expected=np.fft.ifft(s*w,n=N);actual=cx(r['impulse'])
            e=float(np.max(abs(expected-actual)));case=dict(row=r['row']+1,column=r['col']+1,window=r['window'],fft_points=N,max_impulse_error=e)
            if not np.allclose(expected,actual,rtol=1e-8,atol=1e-10):issues.append(dict(file=path.name,case=case,operation='impulse'))
            if r['gate'] is not None:
                a,b,taper=.02/df,.1/df,.01/df
                edge=np.minimum(t-a,b-t);weights=np.where(edge>=0,.5*(1-np.cos(np.pi*np.clip(edge/taper,0,1))),0)
                expected_gate=np.fft.fft(expected*weights)[:len(n)];actual_gate=cx(r['gate']['value'])
                case.update(max_gate_error=float(np.max(abs(actual_gate-expected_gate))),retained_time_samples=r['gate']['retainedTimeSamples'])
                assert r['gate']['retainedTimeSamples']==np.count_nonzero(weights>0)
                if not np.allclose(expected_gate,actual_gate,rtol=1e-8,atol=1e-10):issues.append(dict(file=path.name,case=case,operation='gate'))
            report['cases'].append(case)
        report['lowpass_cases']=[]
        for r in payload['low']:
            N=r['fftPoints'];s=n.s[:,r['row'],r['col']].copy()
            assert r['dcSource']=='file' and abs(s[0].imag)<=1e-14*max(1,abs(s[0].real))
            assert np.isclose(r['dcImaginaryResidual'],s[0].imag,rtol=1e-8,atol=1e-25)
            s[0]=s[0].real
            if r['window']=='raised-cosine':s*=.5*(1+np.cos(np.pi*np.arange(len(s))/(len(s)-1)))
            expected=np.fft.fftshift(np.fft.irfft(s,n=N))
            step=cumulative_trapezoid(expected,initial=0)
            t=np.fft.fftshift(np.fft.fftfreq(N,d=r['frequencyStepHz']))
            np.testing.assert_allclose(r['timeSeconds'],t,rtol=1e-12,atol=1e-18)
            case=dict(row=r['row']+1,column=r['col']+1,window=r['window'],fft_points=N,dc=r['dc'],dc_imaginary_residual=r['dcImaginaryResidual'],max_impulse_error=float(np.max(abs(expected-r['impulse']))),max_step_error=float(np.max(abs(step-r['step']))))
            if not np.allclose(expected,r['impulse'],rtol=1e-8,atol=1e-10) or not np.allclose(step,r['step'],rtol=1e-8,atol=1e-10):issues.append(dict(file=path.name,case=case,operation='lowpass'))
            valid=(step>=-1)&(step<1) if r['reflection'] else np.zeros(N,dtype=bool)
            observed=np.array([v is not None for v in r['apparentOhms']]);assert np.array_equal(valid,observed)
            if np.any(valid):
                impedance=50*(1+step[valid])/(1-step[valid]);actual=np.array([v for v in r['apparentOhms'] if v is not None])
                case['max_apparent_ohm_error']=float(np.max(abs(impedance-actual)))
                if not np.allclose(impedance,actual,rtol=1e-8,atol=1e-10):issues.append(dict(file=path.name,case=case,operation='apparent_impedance'))
            report['lowpass_cases'].append(case)
        if classification.startswith('TE Connectivity'):
            assert len(report['lowpass_cases'])==4
            # Actual original-file browser import and both export paths.
            import csv,io,os
            from playwright.sync_api import sync_playwright
            q=next(r for r in rows if r['row']==1 and r['col']==0 and r['window']=='rectangular')
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
                page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
                page.locator('#file').set_input_files(str(path))
                page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
                page.locator('.work-nav a[href="#rfAnalysisPanel"]').click()
                if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
                page.locator('.analysis-launch [data-tool="-1"]').click()
                page.locator('#analysisSource').select_option(report['sha256'])
                page.locator('#tdTrace').select_option('1:0')
                page.locator('#tdWindow').select_option('rectangular')
                assert page.locator('#tdCsv').is_disabled()
                page.locator('#tdRun').click()
                page.wait_for_function("document.querySelector('#tdStatus').textContent.includes('FFT points') && !document.querySelector('main > .bar').inert")
                assert page.locator('#tdPlot svg').count()==1
                def exported(selector):
                    with page.expect_download(timeout=60000) as ev:page.locator(selector).click()
                    return list(csv.DictReader(io.StringIO(Path(ev.value.path()).read_bytes().decode('utf-8-sig'))))
                actual=exported('#tdCsv');N=q['fftPoints'];assert len(actual)==N
                ix=np.fft.fftshift(np.arange(N))
                np.testing.assert_allclose([float(r['time_s']) for r in actual],np.array(q['time'])[ix],rtol=1e-12,atol=1e-18)
                np.testing.assert_allclose([complex(float(r['real']),float(r['imag'])) for r in actual],cx(q['impulse'])[ix],rtol=1e-8,atol=1e-10)
                assert all(r['source_sha256']==report['sha256'] and r['row']=='2' and r['column']=='1' for r in actual)
                period=q['periodSeconds'];page.locator('#tdStart').fill(str(.02*period*1e9));page.locator('#tdStop').fill(str(.1*period*1e9));page.locator('#tdTaper').fill(str(.01*period*1e9))
                gated=exported('#tdGate');assert len(gated)==len(n)
                np.testing.assert_array_equal([float(r['frequency_Hz']) for r in gated],n.f)
                np.testing.assert_allclose([complex(float(r['gated_real']),float(r['gated_imag'])) for r in gated],cx(q['gate']['value']),rtol=1e-8,atol=1e-10)
                np.testing.assert_allclose([complex(float(r['original_real']),float(r['original_imag'])) for r in gated],n.s[:,1,0],rtol=1e-8,atol=1e-10)
                page.locator('#tdWindow').select_option('hann');assert page.locator('#tdCsv').is_disabled() and page.locator('#tdGate').is_disabled()
                page.locator('#tdTrace').select_option('0:0');page.locator('#tdLowWindow').select_option('rectangular')
                assert page.locator('#tdLowCsv').is_disabled()
                page.locator('#tdLowRun').click()
                page.wait_for_function("document.querySelector('#tdStatus').textContent.includes('lowpass FFT points') && !document.querySelector('main > .bar').inert")
                low=exported('#tdLowCsv');qlo=next(r for r in payload['low'] if r['row']==0 and r['col']==0 and r['window']=='rectangular')
                assert len(low)==qlo['fftPoints'] and all(r['dc_source']=='file' and r['source_sha256']==report['sha256'] for r in low)
                for key,field in [('time_s','timeSeconds'),('impulse_discrete','impulse'),('step','step')]:
                    np.testing.assert_allclose([float(r[key]) for r in low],qlo[field],rtol=1e-8,atol=1e-10)
                for r,z in zip(low,qlo['apparentOhms']):
                    if z is None:assert r['apparent_ohm']==''
                    else:assert np.isclose(float(r['apparent_ohm']),z,rtol=1e-8,atol=1e-10)
                page.locator('#tdLowMetric').select_option('ohms');assert page.locator('#tdPlot svg').count()==1
                page.locator('#tdDc').fill('0');assert page.locator('#tdLowCsv').is_disabled()
                assert not errors,errors;browser.close()
                report['browser']=dict(time_points=N,gated_frequency_points=len(gated),stale_result_invalidated=True,lowpass_points=len(low))
        reports.append(report)
out=ROOT/'release/public-solt';out.mkdir(parents=True,exist_ok=True)
report=dict(scope='measured frequency inputs, mathematical comparison only; not independent measured time response or IEEE 370 qualification',reports=reports,issues=issues)
(out/'measured-time-domain.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print(json.dumps(report),flush=True)
assert len(reports)==2 and not issues
