"""Original measured networks: the envelope, the gate and the low-pass response worked out again with NumPy, the impedance of the
layers sent through a lattice of waves, and real boards judged against themselves.
Time gating is a mathematical transformation, not measured TDR or fixture qualification.
All raw bytes are pinned by Git blob and report SHA256."""
import hashlib,json,os,subprocess,sys,tempfile
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.integrate import cumulative_trapezoid
from scipy.interpolate import interp1d
ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/'tests'),str(ROOT/'tests/e2e'),str(ROOT/'tests/reference')]
from public_data import urlopen
from product import ANALYSIS_PAGE, Analysis
from band import backwards,onwards,order
SK='https://raw.githubusercontent.com/scikit-rf/scikit-rf/bae3832d6b31a3da8bb7320656670517dcc2edc6/doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/'
TE,THRU,STEPS='TEC_Whisper27in_THRU_G14G15_07202016.s4p','P1-MSL_Thru_100-P2.s2p','P1-MSL_Stepped_140-P2.s2p'
FILES=[('https://raw.githubusercontent.com/savob/statopt-python/1cf410350d1c57b4a785bbcade99bc0e51e074a6/channels/'+TE,'ee8327b857fae150a91c11d6045de20b6c8d7348','TE Connectivity measured backplane'),
 (SK+THRU,'63bea38e84e1d11fe6f6318e5a7a60c490b0c299','2018 corrected PCB measurement'),
 (SK+STEPS,'0ab5276d480020058d6bf563fe57177cb5ad5b36','2018 corrected PCB measurement')]
BETA=dict(none=0,some=6,strong=13)
JS="""const fs=require('node:fs'),T=require('./build/packages/analysis/time-domain'),{parseTouchstone}=require('./build/packages/parsers/touchstone');
const all=parseTouchstone(process.argv[1],fs.readFileSync(process.argv[1],'utf8')),only=JSON.parse(process.argv[2]),p=all.ports;
// A part of the band: every `step`-th point from `from` up to, but not including, `to`.
const part=!only?all:(()=>{const keep=[];for(let k=only[0];k<only[1];k+=only[2])keep.push(k);return {...all,freqHz:Float64Array.from(keep,k=>all.freqHz[k]),mask:Uint8Array.from(keep.flatMap(k=>[...all.mask.slice(k*p*p,(k+1)*p*p)])),data:Float64Array.from(keep.flatMap(k=>[...all.data.slice(2*k*p*p,2*(k+1)*p*p)]))}})();
const gates=JSON.parse(process.argv[3]),out=[];
for(const [row,col] of JSON.parse(process.argv[4])){
 const t=T.evenTrace(part,row,col,false),low=T.evenTrace(part,row,col,true),far=gates.length?T.beyondBand(t):undefined;
 out.push({row,col,step:t.stepHz,moved:t.reachSeconds!==undefined||low.reachSeconds!==undefined,bands:only?[]:Object.keys(T.TIME_WINDOWS).map(w=>{const r=T.bandpassTime(t,w);return {...r,time:Array.from({length:r.fftPoints},(_,i)=>T.timeAt(r,i))}}),
  gates:gates.map(([a,b,w])=>T.gateBandpass(t,far,{startSeconds:a,stopSeconds:b,taperSeconds:w})),low:T.reachesZero(low)?Object.keys(T.TIME_WINDOWS).map(w=>T.lowpassTime(low,row===col,50,w)):[]});
}
process.stdout.write(JSON.stringify(out));"""
def cx(rows):return np.array([complex(q['re'],q['im']) for q in rows])
def ours(path,gates,terms,part=None):return json.loads(subprocess.check_output(['node','-e',JS,str(path),json.dumps(part),json.dumps(gates),json.dumps(terms)],cwd=ROOT,text=True))
def weight(t,a,b,w):
    edge=np.minimum(t-a,b-t);return np.where(edge>=0,.5*(1-np.cos(np.pi*np.clip(edge/w,0,1))) if w else 1.,0)
def gated(x,df,a,b,w,bare=False):
    """Three times the band, a path in the middle of the gate for reference, the middle third. `bare`: only the band itself."""
    m=len(x);y=x if bare else np.r_[backwards(x,m,order(m,4))[:m],onwards(x,m,order(m,4))]
    N=2**int(np.ceil(np.log2(8*m)));W=weight(np.fft.fftfreq(N,d=df),a,b,w);through=lambda v:np.fft.fft(np.fft.ifft(v,N)*W)[:len(v)]
    if bare:return through(y)
    path=np.exp(-2j*np.pi*np.arange(3*m)*df*(a+b)/2);return (through(y)*path/through(path))[m:2*m]
def lattice(r,count):
    """What comes back from interfaces half a step apart when an impulse arrives: waves moved on step by step, lossless."""
    t=np.sqrt(1-r**2);right,left=np.zeros(len(r)),np.zeros(len(r));right[0]=1;back=np.zeros(count)
    for half in range(2*count):
        up,down=t*right-r*left,r*right+t*left
        if half%2==0:back[half//2]=down[0]
        right,left=np.r_[0,up[:-1]],np.r_[down[1:],0]
    return back
def compare(path,n,report,issues):
    df=float(n.f[-1]-n.f[0])/(len(n)-1);gate=[.02/df,.1/df,.01/df]
    for r in ours(path,[gate],[[0,0],[1,0]]):
        s=n.s[:,r['row'],r['col']];assert not r['moved'];name=f"S{r['row']+1}{r['col']+1}"
        for q in r['bands']:
            N=q['fftPoints'];assert N>=8*len(n) and N&(N-1)==0
            np.testing.assert_allclose(q['time'],np.fft.fftfreq(N,d=df),rtol=1e-12,atol=1e-18)
            w=np.kaiser(len(n),BETA[q['window']]);error=float(np.max(abs(N*np.fft.ifft(s*w,n=N)/w.sum()-cx(q['impulse']))));report.append(dict(trace=name,window=q['window'],fft_points=N,max_envelope_error=error))
            if error>1e-9:issues.append((path.name,name,q['window'],'envelope'))
        error=float(np.max(abs(gated(s,df,*gate)-cx(r['gates'][0]['value']))));report.append(dict(trace=name,max_gate_error=error))
        if error>1e-8:issues.append((path.name,name,'gate'))
        first=round(n.f[0]/df);low=min(len(s),4000);y=s if not first else np.r_[backwards(s[:low],first,order(low,4))[:first],s]
        for q in r['low']:
            assert q['dcSource']==('predicted' if first else 'file') and q['measuredFromHz']==n.f[0]
            x=y*np.kaiser(2*len(y)-1,BETA[q['window']])[len(y)-1:];x[0]=x[0].real;N=q['fftPoints']
            h=np.fft.fftshift(np.fft.irfft(np.r_[x,0],n=N));step=cumulative_trapezoid(h,initial=0)
            np.testing.assert_allclose(q['timeSeconds'],np.fft.fftshift(np.fft.fftfreq(N,d=df)),rtol=1e-12,atol=1e-18)
            case=dict(trace=name,window=q['window'],lowpass_points=N,dc=q['dc'],filled=first,max_impulse_error=float(np.max(abs(h-q['impulse']))),max_step_error=float(np.max(abs(step-q['step']))))
            if max(case['max_impulse_error'],case['max_step_error'])>1e-8:issues.append((path.name,name,q['window'],'low-pass'))
            valid=(step>=-1)&(step<1)&(r['row']==r['col']);seen=np.array([v is not None for v in q['apparentOhms']]);assert np.array_equal(valid,seen)
            if valid.any():
                got=np.array([v for v in q['apparentOhms'] if v is not None]);case['max_apparent_relative_error']=float(np.max(abs(got*(1-step[valid])/(50*(1+step[valid]))-1)))
                if case['max_apparent_relative_error']>1e-6:issues.append((path.name,name,q['window'],'apparent impedance'))
                # The layers sent back into the lattice have to return the response that they were read from.
                z=np.array([50]+q['peeled']['ohms'],float);assert np.isfinite(z).all();r0=np.diff(z)/(z[1:]+z[:-1]);top=len(x)-1;u=np.roll(np.fft.irfft(x,n=2*top),16)[:len(r0)]
                case['max_lattice_error']=float(np.max(abs(lattice(r0,len(r0))-u)))
                if case['max_lattice_error']>1e-9:issues.append((path.name,name,q['window'],'layers'))
            report.append(case)
def edges(path,n):
    """Truth: the whole band, gated, read inside a part of it. Only the part is given to the product."""
    k=np.where((n.f>=2e9)&(n.f<=8e9))[0][::10];df=n.f[1]-n.f[0];part=[int(k[0]),int(k[-1])+1,10];out=[]
    for i,j,a,b in((0,0,.55e-9,1.45e-9),(1,0,.5e-9,1.6e-9)):
        for w in(.05e-9,.2e-9):
            truth=gated(n.s[:,i,j],df,a,b,w,True)[k];got=cx(ours(path,[[a,b,w]],[[i,j]],part)[0]['gates'][0]['value']);bare=gated(n.s[k,i,j],10*df,a,b,w,True);e=len(k)//20;at=np.r_[0:e,len(k)-e:len(k)]
            out.append(dict(trace=f'S{i+1}{j+1}',taper_ns=w*1e9,largest_error_at_the_ends=float(abs(got-truth)[at].max()),without_continuation=float(abs(bare-truth)[at].max())))
    return out
def mirrored(path,n):
    """A board read from both ends has to give the same impedances in the opposite order."""
    both=ours(path,[],[[0,0],[1,1]]);f,s=n.f,n.s[:,1,0];N=2**18;df=f[1]-f[0];first=round(f[0]/df);one_way=np.argmax(abs(np.fft.ifft(np.r_[np.zeros(first),s],N)))/(N*df);out={}
    for what in('peeled','apparent'):
        sides=[]
        for r in both:
            q=next(v for v in r['low'] if v['window']=='none');t,z=(q['peeled']['timeSeconds'],q['peeled']['ohms']) if what=='peeled' else (q['timeSeconds'],[np.nan if v is None else v for v in q['apparentOhms']])
            sides.append(interp1d(np.array(t)/2,np.array(z,float)))
        x=np.linspace(.08,.92,400)*one_way;out[what+'_rms_ohm']=float(np.sqrt(np.mean((sides[0](x)-sides[1](one_way-x))**2)))
    return dict(one_way_ps=one_way*1e12,**out)
def through_the_page(path,n):
    """Import of the original file, and every exported table."""
    from playwright.sync_api import sync_playwright
    df=float(n.f[-1]-n.f[0])/(len(n)-1);ask=[.02/df,.1/df,.01/df];own=ours(path,[ask],[[1,0],[0,0]]);num=lambda rows,k:np.array([float(r[k]) for r in rows]);cplx=lambda rows,k:num(rows,k)+1j*num(rows,k+1)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(ANALYSIS_PAGE);page.locator('#file').set_input_files(str(path))
        page.wait_for_function("() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert")
        tool=Analysis(page,'時域 TDR');tool.pick(path.name);tool.select('參數','1,0');tool.select('看什麼','envelope');tool.select('頻率窗','some')
        assert tool.own.locator('.b-canvas svg').count()==1
        q=next(v for v in own[0]['bands'] if v['window']=='some');_,rows=tool.table();ix=np.fft.fftshift(np.arange(q['fftPoints']));assert len(rows)==len(ix)
        np.testing.assert_allclose(num(rows,0),np.array(q['time'])[ix],rtol=1e-12,atol=1e-18);np.testing.assert_allclose(cplx(rows,1),cx(q['impulse'])[ix],rtol=1e-8,atol=1e-10)
        tool.select('看什麼','gate')
        for label,at in [('保留到',1),('保留從',0),('邊緣漸變',2)]:tool.fill(label,repr(ask[at]*1e9))
        _,rows=tool.table();assert len(rows)==len(n);np.testing.assert_array_equal(num(rows,0),n.f)
        np.testing.assert_allclose(cplx(rows,3),cx(own[0]['gates'][0]['value']),rtol=1e-7,atol=1e-9);np.testing.assert_allclose(cplx(rows,1),n.s[:,1,0],rtol=1e-8,atol=1e-10)
        tool.fill('邊緣漸變',repr(1e9/df));assert tool.title()=='時間閘設定不對'
        tool.select('參數','0,0');tool.select('看什麼','ohms');tool.select('頻率窗','none')
        # The file holds the value at DC, so none is asked for.
        assert tool.own.get_by_label('直流值 S11',exact=True).count()==0
        _,rows=tool.table();q=next(v for v in own[1]['low'] if v['window']=='none');assert len(rows)==q['fftPoints'] and tool.own.locator('.b-canvas svg').count()==1
        for k,field in enumerate(['timeSeconds','impulse','step']):np.testing.assert_allclose(num(rows,k),q[field],rtol=1e-8,atol=1e-10)
        for k,want in((3,q['apparentOhms']),(4,q['peeled']['timeSeconds']),(5,q['peeled']['ohms'])):
            for row,z in zip(rows,want):assert row[k]=='' if z is None else np.isclose(float(row[k]),z,rtol=1e-8,atol=1e-20),(k,row[k],z)
        assert not errors,errors;browser.close()
    return dict(time_points=len(ix),gated_frequency_points=len(n),lowpass_points=len(rows))
def main():
    reports=[];issues=[]
    with tempfile.TemporaryDirectory() as tmp:
        for url,blob,classification in FILES:
            with urlopen(url,timeout=60) as response:data=response.read(5*1024*1024+1)
            assert len(data)<=5*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
            path=Path(tmp)/url.rsplit('/',1)[1];path.write_bytes(data);n=rf.Network(str(path));cases=[]
            report=dict(url=url,git_blob=blob,sha256=hashlib.sha256(data).hexdigest(),classification=classification,input_points=len(n),cases=cases);compare(path,n,cases,issues)
            if path.name==STEPS:
                report['ends_of_the_band']=edges(path,n);report['from_both_ends']=m=mirrored(path,n)
                assert all(q['largest_error_at_the_ends']<.5*q['without_continuation'] for q in report['ends_of_the_band']),report['ends_of_the_band']
                assert m['peeled_rms_ohm']<.5*m['apparent_rms_ohm'],m
            if path.name==TE:report['browser']=through_the_page(path,n)
            reports.append(report)
    out=ROOT/'release/public-solt';out.mkdir(parents=True,exist_ok=True)
    report=dict(scope='measured frequency inputs, mathematical comparison only; not independent measured time response or IEEE 370 qualification',reports=reports,issues=issues)
    (out/'measured-time-domain.json').write_text(json.dumps(report,indent=2,allow_nan=False))
    print(json.dumps(report),flush=True)
    assert len(reports)==3 and not issues,issues
if __name__=='__main__':main()
