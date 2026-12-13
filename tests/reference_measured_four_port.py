"""Original measured TE Connectivity backplane S4P, not generated accuracy data.
Numerical agreement on measured operands only; NOT independent assembled FIX-DUT-FIX.
The original file identifies 1,3 as side A and 2,4 as side B.
Both implementations use the explicit permutation [1,3,2,4]."""
import hashlib,json,subprocess,tempfile,urllib.request
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[1]
REV='1cf410350d1c57b4a785bbcade99bc0e51e074a6'
NAME='TEC_Whisper27in_THRU_G14G15_07202016.s4p'
BLOB='ee8327b857fae150a91c11d6045de20b6c8d7348'
URL=f'https://raw.githubusercontent.com/savob/statopt-python/{REV}/channels/{NAME}'
JS="""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{sampleScattering,scatteringToTransfer4,cascadeFourPort}=require('./build/packages/rf-core/network-matrix');
const path=process.argv[1],n=parseTouchstone(path,fs.readFileSync(path,'utf8')),p=[0,2,1,3],out=[];
for(let i=0;i<n.freqHz.length;i++){const raw=sampleScattering(n,i).value,s=p.map(j=>p.map(k=>raw[j][k])),r={frequencyHz:n.freqHz.at(i),s};try{r.transfer=scatteringToTransfer4(s).value;}catch(e){r.transferRefusal=String(e);}try{r.cascade=cascadeFourPort(s,s).value;}catch(e){r.cascadeRefusal=String(e);}out.push(r);}
process.stdout.write(JSON.stringify(out));"""
def matrix(a):
    return np.array([[complex(v['re'],v['im']) for v in row] for row in a])
with tempfile.TemporaryDirectory() as tmp:
    with urllib.request.urlopen(URL,timeout=60) as response:data=response.read(4*1024*1024+1)
    assert len(data)==2712475 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==BLOB
    assert b'MODEL STATUS: Measured' in data and b'Port   1  ----->  Side A' in data and b'Port   3  ----->  Side A' in data
    path=Path(tmp)/NAME;path.write_bytes(data);n=rf.Network(str(path))
    assert n.nports==4 and np.all(n.z0==50)
    p=[0,2,1,3];s=n.s[:,p][:,:,p]
    rows=json.loads(subprocess.check_output(['node','-e',JS,str(path)],cwd=ROOT))
    assert len(rows)==len(n)
    diagnostics=[];mismatches=[];counts={'transfer':0,'cascade':0}
    for i,r in enumerate(rows):
        assert r['frequencyHz']==n.f[i]
        np.testing.assert_allclose(matrix(r['s']),s[i],rtol=1e-8,atol=1e-10)
        d={'frequencyHz':r['frequencyHz']}
        for key in counts:
            if key not in r:
                d[key+'_refusal']=r[key+'Refusal'];continue
            expected=rf.s2t(s[i:i+1])[0] if key=='transfer' else rf.t2s(rf.s2t(s[i:i+1])@rf.s2t(s[i:i+1]))[0]
            actual=matrix(r[key]);err=float(np.max(abs(actual-expected)))
            d[key+'_max_error']=err;counts[key]+=1
            if not np.allclose(actual,expected,rtol=1e-8,atol=1e-10):mismatches.append(dict(index=i,operation=key,error=err))
        diagnostics.append(d)
    report=dict(scope='measured input numerical agreement; repeated measured operand cascade is a calculation, not measured assembled network; no physical deembedding claim',url=URL,git_blob=BLOB,sha256=hashlib.sha256(data).hexdigest(),port_order=[1,3,2,4],points=len(rows),accepted=counts,max_errors={k:max((r[k+'_max_error'] for r in diagnostics if k+'_max_error' in r),default=None) for k in counts},mismatches=mismatches,rows=diagnostics)
    out=ROOT/'release/public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'measured-four-port.json').write_text(json.dumps(report,indent=2,allow_nan=False))
    print(json.dumps({k:v for k,v in report.items() if k!='rows'}),flush=True)
    assert min(counts.values())>0 and not mismatches
