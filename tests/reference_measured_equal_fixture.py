"""Actual PCB 100/200 mm corrected VNA observations, not synthetic.
Half model validation is restricted: 100mm and 200mm have different connector
counts relative to an actual cascade, so measured half mismatch is diagnostic,
not an IEEE 370 verification or independent assembled FIX-DUT-FIX qualification.
Higham Functions of Matrices (2008), DOI 10.1137/1.9780898718029."""
import hashlib,json,subprocess,tempfile,urllib.request
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.linalg import sqrtm
ROOT=Path(__file__).resolve().parents[1]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
BASE='doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/'
FILES={'P1-MSL_Thru_100-P2.s2p':'63bea38e84e1d11fe6f6318e5a7a60c490b0c299','P1-MSL_Thru_200-P2.s2p':'52f45af15728624b3d66819dc51a983f7fa83f9a'}
JS="""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{equalFixtureRows}=require('./build/packages/analysis/two-port-workspace');const p=process.argv[1],thru=parseTouchstone(p,fs.readFileSync(p,'utf8'));process.stdout.write(JSON.stringify([...equalFixtureRows({thru,model:'identical-oriented-halves',symmetryTolerance:.05,maxTotalDelayPs:3000})]));"""
with tempfile.TemporaryDirectory() as tmp:
    nets={};metadata={}
    for name,blob in FILES.items():
        url=f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/{BASE}{name}'
        with urllib.request.urlopen(url,timeout=60) as response:data=response.read(3*1024*1024+1)
        assert len(data)<=3*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
        path=Path(tmp)/name;path.write_bytes(data);nets[name]=rf.Network(str(path))
        metadata[name]=dict(url=url,git_blob=blob,sha256=hashlib.sha256(data).hexdigest(),classification='corrected VNA measurement 2018-02-19')
    half,full=nets.values();assert np.array_equal(half.f,full.f) and np.all(full.z0==50)
    rows=json.loads(subprocess.check_output(['node','-e',JS,str(Path(tmp)/list(FILES)[1])],cwd=ROOT));assert len(rows)==len(full)
    phase=np.unwrap(np.angle(full.s[:,1,0]))/2;errors=[];model=[];res=[];issues=[]
    for i,q in enumerate(rows):
        assert q['index']==i and q['frequencyHz']==full.f[i]
        if q['status']!='ok':continue
        actual=np.array([[complex(v['re'],v['im']) for v in r] for r in q['fixture']])
        chain=full.a[i].copy();chain[0,1]/=50;chain[1,0]*=50
        root=np.asarray(sqrtm(chain),dtype=np.complex128)
        root[0,1]*=50;root[1,0]/=50
        independent=rf.network.a2s(root[None,:,:],50)[0]
        if np.cos(np.angle(independent[1,0])-phase[i])<0:independent=rf.network.a2s((-root)[None,:,:],50)[0]
        e=float(np.max(abs(actual-independent)));m=float(np.max(abs(actual-half.s[i])));errors.append(e);model.append(m);res.append(q['splitResidual'])
        q.update(independent_max_error=e,measured_100mm_max_error=m)
        if not np.allclose(actual,independent,rtol=1e-8,atol=1e-10):issues.append(dict(index=i,error=e))
    report=dict(scope='measured line half-model diagnostic; not identical physical fixture or IEEE 370 qualification',files=metadata,points=len(rows),estimated=len(errors),refused=len(rows)-len(errors),max_independent_error=max(errors,default=None),max_measured_half_error=max(model,default=None),median_measured_half_error=float(np.median(model)) if model else None,max_self_cascade_residual=max(res,default=None),issues=issues,rows=rows)
    out=ROOT/'release/public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'measured-equal-fixture.json').write_text(json.dumps(report,indent=2,allow_nan=False))
    print(json.dumps(dict(dataset='measured PCB equal fixture model',**{k:v for k,v in report.items() if k!='rows'})),flush=True)
    assert errors and not issues
