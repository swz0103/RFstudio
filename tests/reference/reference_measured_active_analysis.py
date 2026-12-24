"""Measured active-device RF analysis, not synthetic calibration qualification.
Rollett 1962 DOI 10.1109/TCT.1962.1086854; Edwards/Sinsky 1992
DOI 10.1109/22.179894; Kurokawa 1965 DOI 10.1109/TMTT.1965.1125964;
Marks/Williams 1992 DOI 10.6028/jres.097.024. Group delay: Keysight
https://helpfiles.keysight.com/csg/m9485a/tutorials/group_delay6_5.htm
The BFU520 original includes unsupported noise records; only its unchanged
nine-field measured S records are extracted. No noise figure is calculated.
"""
import hashlib,json,subprocess,tempfile,urllib.request
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','e2e'))
from product import PAGE, panels
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[2]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
FILES={
 'doc/source/examples/networktheory/BFU520_05V0_010mA_NF_SP.s2p':('6953a82e2bdeb7c20055fbbe97f7edac0beb8847','deembedded transistor, 5 V, 9.99 mA; S-only subset'),
 'doc/source/examples/vectorfitting/190ghz_tx_measured.S2P':('28ab2d554bb5163b6f8f875910e1081ac87187e9','WinCal calibrated VNA active circuit, 2018-06-13')
}
JS=r"""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{networkSweep}=require('./build/packages/analysis/network-sweep'),{networkTrace}=require('./build/packages/analysis/network-projection'),{twoPortGain,transducerGain,stabilityBoundary}=require('./build/packages/rf-core/gain'),{sampleScattering,renormalizeRealScattering}=require('./build/packages/rf-core/network-matrix');
const path=process.argv[1],n=parseTouchstone(path,fs.readFileSync(path,'utf8'));
const c=(re,im)=>({re,im});
const rows=Array.from(n.freqHz,(f,i)=>{const s=sampleScattering(n,i).value;const attempt=fn=>{try{return {status:'ok',value:fn()}}catch(e){return {status:'refused',diagnostic:e.message}}};
return {frequencyHz:f,renorm:[25,50,75,100].map(z=>attempt(()=>renormalizeRealScattering(s,50,z).value)),gain:attempt(()=>twoPortGain(s)),gt:attempt(()=>transducerGain(s,c(.2,.1),c(-.15,.25))),source:attempt(()=>stabilityBoundary(s,'source')),load:attempt(()=>stabilityBoundary(s,'load'))};});
process.stdout.write(JSON.stringify({freq:Array.from(n.freqHz),s:Array.from(n.data),stability:[...networkSweep(n,'stability')],abcd:[...networkSweep(n,'abcd')],delay:networkTrace(n,1,0,'group-delay',1,'engineering-v2'),rows}));"""
def matrix(q):return np.array([[complex(v['re'],v['im']) for v in r] for r in q])
def cv(v):return complex(v['re'],v['im'])
def check(actual,expected,rtol=1e-8,atol=1e-10):
    return bool(np.allclose(actual,expected,rtol=rtol,atol=atol))
report={};issues=[]
def browser_renorm(path,n,tmp):
    import os
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(PAGE);page.locator('#file').set_input_files(str(path))
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('#bench').inert")
        panels(page)
        original=hashlib.sha256(path.read_bytes()).hexdigest()
        page.locator('#analysisSource').select_option(original)
        page.locator('#analysisRenormZ').fill('75')
        with page.expect_download(timeout=60000) as event:page.locator('#analysisRenormSnp').click()
        exported=Path(tmp)/'active-renormalized.s2p';exported.write_bytes(Path(event.value.path()).read_bytes());q=rf.Network(str(exported))
        expected=rf.network.renormalize_s(n.s,50,75)
        assert np.array_equal(q.f,n.f) and np.all(q.z0==75)
        np.testing.assert_allclose(q.s,expected,rtol=1e-8,atol=1e-10)
        assert original in exported.read_text() and hashlib.sha256(path.read_bytes()).hexdigest()==original
        page.locator('#analysisRenormZ').fill('0');assert page.locator('#analysisRenormSnp').is_disabled()
        assert not errors,errors;browser.close()
        return dict(points=len(n),max_complex_error=float(np.max(abs(q.s-expected))),source_sha256=original,target_ohms=75)

with tempfile.TemporaryDirectory() as tmp:
    for name,(blob,classification) in FILES.items():
        url=f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/{name}'
        with urllib.request.urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
        assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
        original=Path(tmp)/Path(name).name;original.write_bytes(data);n=rf.Network(str(original));assert n.nports==2 and np.all(n.z0==50)
        path=original
        if 'BFU520' in name:
            lines=data.decode('ascii').splitlines();header=[l for l in lines if l.strip().startswith('#')];assert len(header)==1
            records=[l for l in lines if l.strip() and l.lstrip()[0] not in '!#']
            srows=[l for l in records if len(l.split())==9];noise=[l for l in records if len(l.split())==5]
            assert len(srows)==len(n) and len(noise)>0 and len(srows)+len(noise)==len(records)
            path=Path(tmp)/'BFU520-measured-s-only.s2p';path.write_text(header[0]+'\n'+'\n'.join(srows)+'\n')
        q=json.loads(subprocess.check_output(['node','-e',JS,str(path)],cwd=ROOT))
        assert np.array_equal(q['freq'],n.f)
        ss=np.asarray(q['s']).reshape(-1,2,2,2);parsed=ss[...,0]+1j*ss[...,1]
        assert check(parsed,n.s,1e-12,1e-14)
        delta=np.linalg.det(n.s);a,b,c,e=n.s[:,0,0],n.s[:,0,1],n.s[:,1,0],n.s[:,1,1]
        cross=abs(b*c);mu=(1-abs(a)**2)/(abs(e-delta*np.conj(a))+cross)
        mup=(1-abs(e)**2)/(abs(a-delta*np.conj(e))+cross)
        k=n.stability;msg=n.max_stable_gain;mag=n.max_gain
        phase=np.unwrap(np.angle(c));delay=-np.gradient(phase,n.f)/(2*np.pi)
        # Numerical load/source exercise of measured S, not measured loaded gain.
        gs=.2+.1j;gl=-.15+.25j;gt=abs(c)**2*(1-abs(gs)**2)*(1-abs(gl)**2)/abs((1-a*gs)*(1-e*gl)-b*c*gs*gl)**2
        expected_abcd=n.a;renorm_targets=[25,50,75,100];renorm_expected=[rf.network.renormalize_s(n.s,50,z) for z in renorm_targets];rows=[];accepted={x:0 for x in ('stability','gain','gt','source','load','abcd','delay',*[f'renorm_{z}' for z in renorm_targets])};refused={x:0 for x in accepted};maxerr={x:0. for x in accepted}
        for i,r in enumerate(q['rows']):
            row={'frequency_Hz':float(n.f[i]),'results':{}}
            def metric(key,actual,expected,rtol=1e-8,atol=1e-10):
                av=np.asarray(actual);ev=np.asarray(expected);err=float(np.max(np.abs(av-ev)))
                passed=check(av,ev,rtol,atol);maxerr[key]=max(maxerr[key],err);accepted[key]+=int(passed)
                if not passed:issues.append(f'{name}:{i}:{key}:{err}')
                row['results'][key]=dict(status='ok' if passed else 'mismatch',max_abs_error=err)
            def refusal(key,detail):refused[key]+=1;row['results'][key]=dict(status='refused',diagnostic=detail)
            for j,z in enumerate(renorm_targets):
                v=r['renorm'][j];key=f'renorm_{z}'
                if v['status']=='ok':metric(key,matrix(v['value']),renorm_expected[j][i])
                else:refusal(key,v['diagnostic']);issues.append(f'{name}:{i}:{key}:unexpected refusal')
            st=q['stability'][i]
            if st['status']=='ok':
                v=st['stability'];metric('stability',[v['k'],v['absDelta'],v['mu'],v['muPrime']],[k[i],abs(delta[i]),mu[i],mup[i]])
                # Require agreement away from the implementation's explicit near-boundary guard.
                margins=np.array([k[i]-1,1-abs(delta[i]),mu[i]-1,mup[i]-1])
                if np.min(abs(margins))>1e-9:
                    expected='criteria-met' if np.all(margins>0) else 'criteria-not-met'
                    if v['verdict']!=expected:issues.append(f'{name}:{i}:verdict:{v["verdict"]} vs {expected}')
                row['verdict']=v['verdict']
            else:refusal('stability',st['diagnostic'])
            g=r['gain']
            if g['status']=='ok':
                v=g['value'];actual=[v['matched'],v['msg']];expected=[abs(c[i])**2,msg[i]]
                if v['mag'] is not None:actual.append(v['mag']);expected.append(mag[i])
                elif k[i]>1+1e-9 and abs(delta[i])<1-1e-9 and mu[i]>1+1e-9 and mup[i]>1+1e-9:issues.append(f'{name}:{i}:missing MAG')
                metric('gain',actual,expected)
            else:refusal('gain',g['diagnostic'])
            if r['gt']['status']=='ok':metric('gt',r['gt']['value'],gt[i])
            else:refusal('gt',r['gt']['diagnostic'])
            for plane,p,o in [('source',a[i],e[i]),('load',e[i],a[i])]:
                v=r[plane]
                if v['status']!='ok':refusal(plane,v['diagnostic']);continue
                v=v['value'];D=abs(p)**2-abs(delta[i])**2;E=1-abs(o)**2;C=p-delta[i]*np.conj(o)
                if v['kind']=='circle':
                    center=np.conj(C)/D;radius=cross[i]/abs(D)
                    metric(plane,[cv(v['center']),v['radius']],[center,radius])
                    if v['stableInside']!=(D<0):issues.append(f'{name}:{i}:{plane}:side')
                elif v['kind']=='line' and D==0 and abs(C)>0:metric(plane,[cv(v['normal']),v['offset']],[np.conj(C)/abs(C),E/(2*abs(C))])
                elif v['kind']=='degenerate' and cross[i]==0:refusal(plane,'true degenerate boundary')
                else:issues.append(f'{name}:{i}:{plane}:unexpected boundary');refusal(plane,'unexpected boundary')
            ac=q['abcd'][i]
            if ac['status']=='ok':metric('abcd',matrix(ac['matrix']),expected_abcd[i],1e-8,1e-10)
            else:refusal('abcd',ac['diagnostic'])
            gd=q['delay'][i]['y']
            if gd is None:refusal('delay','undefined phase derivative')
            else:metric('delay',gd,delay[i],1e-7,1e-18)
            rows.append(row)
        for key in accepted:
            if accepted[key]==0:issues.append(f'{name}:no accepted {key} samples')
        browser=browser_renorm(path,n,tmp) if '190ghz' in name else None
        if browser:print(json.dumps(dict(dataset='measured active Web renormalization',**browser)),flush=True)
        report[name]=dict(browser_renormalization=browser,classification=classification,url=url,revision=REV,git_blob=blob,sha256=hashlib.sha256(data).hexdigest(),analysis_source_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),points=len(n),start_Hz=float(n.f[0]),stop_Hz=float(n.f[-1]),accepted=accepted,refused=refused,max_abs_error=maxerr,rows=rows)
out=ROOT/'release/public-solt';out.mkdir(parents=True,exist_ok=True)
(out/'measured-active-analysis.json').write_text(json.dumps(dict(files=report,issues=issues,scope='numerical evaluation of measured S only, no physical loaded gain or out-of-band stability certification'),indent=2,allow_nan=False))
print(json.dumps(dict(dataset='measured active RF analysis',files={k:{x:y for x,y in v.items() if x!='rows'} for k,v in report.items()},issues=issues)),flush=True)
assert not issues
