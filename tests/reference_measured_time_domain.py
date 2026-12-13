"""Original measured networks, independent FFT and gate comparison.
Time gating is a mathematical transformation, not measured TDR or fixture qualification.
All raw bytes are pinned by Git blob and report SHA256."""
import hashlib,json,subprocess,tempfile,urllib.request
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.signal.windows import hann
ROOT=Path(__file__).resolve().parents[1]
FILES=[
 ('https://raw.githubusercontent.com/savob/statopt-python/1cf410350d1c57b4a785bbcade99bc0e51e074a6/channels/TEC_Whisper27in_THRU_G14G15_07202016.s4p','ee8327b857fae150a91c11d6045de20b6c8d7348','TE Connectivity measured backplane'),
 ('https://raw.githubusercontent.com/scikit-rf/scikit-rf/bae3832d6b31a3da8bb7320656670517dcc2edc6/doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/P1-MSL_Thru_100-P2.s2p','63bea38e84e1d11fe6f6318e5a7a60c490b0c299','2018 corrected PCB measurement')]
JS="""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{bandpassTime,timeAt,gateBandpass}=require('./build/packages/analysis/time-domain');
const path=process.argv[1],n=parseTouchstone(path,fs.readFileSync(path,'utf8')),results=[];
for(const [row,col] of [[0,0],[1,0]])for(const window of ['rectangular','hann']){
 const r=bandpassTime(n,row,col,window),time=Array.from({length:r.fftPoints},(_,i)=>timeAt(r,i)),gate=window==='rectangular'?gateBandpass(r,{startSeconds:.02*r.periodSeconds,stopSeconds:.1*r.periodSeconds,taperSeconds:.01*r.periodSeconds}):null;
 results.push({row,col,...r,time,gate});}
process.stdout.write(JSON.stringify(results));"""
def cx(rows):return np.array([complex(q['re'],q['im']) for q in rows])
reports=[];issues=[]
with tempfile.TemporaryDirectory() as tmp:
    for url,blob,classification in FILES:
        with urllib.request.urlopen(url,timeout=60) as response:data=response.read(5*1024*1024+1)
        assert len(data)<=5*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
        path=Path(tmp)/url.rsplit('/',1)[1];path.write_bytes(data);n=rf.Network(str(path))
        rows=json.loads(subprocess.check_output(['node','-e',JS,str(path)],cwd=ROOT));assert len(rows)==4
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
        reports.append(report)
out=ROOT/'release/public-solt';out.mkdir(parents=True,exist_ok=True)
report=dict(scope='measured frequency inputs, mathematical comparison only; not independent measured time response or IEEE 370 qualification',reports=reports,issues=issues)
(out/'measured-time-domain.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print(json.dumps(report),flush=True)
assert len(reports)==2 and not issues
