"""NIST CalNet v1.0.0, DOI 10.18434/mds2-3404, measured reference S2P.
Read only original published bytes; no simulated S matrices or derived DUTs.
Archive SHA pinned to first successful publisher acquisition in CI49070158760.
Reference characteristics only; not a raw calibration or accuracy qualification."""
import hashlib,io,json,subprocess,tempfile,zipfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[2]
URL='https://data.nist.gov/od/ds/mds2-3404/V2.zip'
NAMES=['Ref_'+s+'_g25_HF_0.s2p' for s in ['Cs','Rs','L1','S1','Rg','Og',*[f'L{i}' for i in range(2,10)]]]
JS=r"""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{networkSweep}=require('./build/packages/analysis/network-sweep');const path=process.argv[1];const n=parseTouchstone(path,fs.readFileSync(path,'utf8'));process.stdout.write(JSON.stringify({freq:Array.from(n.freqHz),z0:n.z0,s:Array.from(n.data),z:[...networkSweep(n,'z')],y:[...networkSweep(n,'y')]}));"""
with urlopen(URL,timeout=90) as r:
 data=r.read(64*1024*1024+1)
 assert len(data)<=64*1024*1024
assert hashlib.sha256(data).hexdigest()=='7bd942ca23ff2910a17414dd291c6a3288473661f35f62e91a753140d4ac11b7','NIST archive changed; review publisher version before updating pin'
report=dict(doi='10.18434/mds2-3404',version='1.0.0',url=URL,archive_sha256=hashlib.sha256(data).hexdigest(),provenance='publisher archive pinned from CI49070158760; not publisher-signed',classification='measured reference characteristics; not raw calibration',files={})
with zipfile.ZipFile(io.BytesIO(data)) as archive,tempfile.TemporaryDirectory() as tmp:
 entries=archive.infolist();assert sum(e.file_size for e in entries)<=256*1024*1024
 for name in NAMES:
  matches=[e for e in entries if Path(e.filename).name==name]
  assert len(matches)==1,name
  content=archive.read(matches[0]);path=Path(tmp)/name;path.write_bytes(content)
  n=rf.Network(str(path));assert n.nports==2 and np.all(n.z0==50) and np.isfinite(n.s).all()
  q=json.loads(subprocess.check_output(['node','-e',JS,str(path)],cwd=ROOT))
  np.testing.assert_array_equal(q['freq'],n.f)
  s=np.asarray(q['s']).reshape(-1,2,2,2);np.testing.assert_array_equal(s[...,0]+1j*s[...,1],n.s)
  counts={}
  for k in ('z','y'):
   accepted=[];refused=[];mismatches=[]
   for i,row in enumerate(q[k]):
    eye=np.eye(2);a=eye-n.s[i] if k=='z' else eye+n.s[i];b=eye+n.s[i] if k=='z' else eye-n.s[i]
    rc=1/float(abs(np.linalg.cond(a,np.inf)))
    if row['status']!='ok':
     refused.append(dict(frequency_Hz=float(n.f[i]),rcond=rc,diagnostic=row['diagnostic']));continue
    expected=np.linalg.solve(a,b)*(50 if k=='z' else 1/50)
    actual=np.array([[complex(v['re'],v['im']) for v in r] for r in row['matrix']])
    err=float(np.max(np.abs(actual-expected))/max(1.,np.max(np.abs(expected))))
    accepted.append(err)
    if not np.allclose(actual,expected,rtol=1e-8,atol=1e-10):mismatches.append(dict(frequency_Hz=float(n.f[i]),scaled_error=err))
   counts[k]=dict(accepted=len(accepted),refused=refused,mismatches=mismatches,max_scaled_error=max(accepted,default=None))
  report['files'][name]=dict(sha256=hashlib.sha256(content).hexdigest(),points=len(n),start_Hz=float(n.f[0]),stop_Hz=float(n.f[-1]),s_exact=True,conversions=counts)
out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
(out/'nist-calnet-reference.json').write_text(json.dumps(report,indent=2,allow_nan=False))
summary=dict(dataset='NIST CalNet measured references',files=len(report['files']),points=sum(q['points'] for q in report['files'].values()),archive_sha256=report['archive_sha256'],mismatches=sum(len(v['mismatches']) for q in report['files'].values() for v in q['conversions'].values()),refused=sum(len(v['refused']) for q in report['files'].values() for v in q['conversions'].values()))
print(json.dumps(summary),flush=True)
assert summary['mismatches']==0
