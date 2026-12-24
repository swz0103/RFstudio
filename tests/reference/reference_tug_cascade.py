"""TU Graz second-tier Cascade measurements: first-tier already calibrated.
Held-out line NIST reference and RF Studio research propagation comparison.
Neither reference creation nor pair consensus qualifies full mTRL."""
import hashlib,json,subprocess,tempfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import NISTMultilineTRL
from reference_multiline_joint import compare_joint
ROOT=Path(__file__).resolve().parents[2]
REV='fb73c1c563bec2c82749ad005df73cfd7c5ff29e'
FILES={'Cascade_line_0200u.s2p':'292ff074996e650e7742042d5890590f189e935c','Cascade_line_0450u.s2p':'170e45433300761e9616368b41313cde5d0ca980','Cascade_line_0900u.s2p':'091ec508363c18504e7189fccec3cbd4ec800d73','Cascade_line_1800u.s2p':'bf3571ba8eca7e7a34a63940f9018e064224e9cb','Cascade_line_3500u.s2p':'d508d32a5a920bd757e9ce05b69de18520202717','Cascade_line_5250u.s2p':'c9eab79710a021e2e8a1b8a427910852d78cafe6','Cascade_short.s2p':'3bd7a6a4b6e227b45583033ba55a63006f7df87d'}
base='https://raw.githubusercontent.com/ZiadHatab/multiline-trl-calibration/'+REV+'/s2p_example_1/'
def c(z):return dict(re=float(z.real),im=float(z.imag))
with tempfile.TemporaryDirectory() as tmp:
 nets={};meta={}
 for name,blob in FILES.items():
  with urlopen(base+name,timeout=60) as response:data=response.read(2*1024*1024+1)
  assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
  path=Path(tmp)/name;path.write_bytes(data);n=rf.Network(str(path));nets[name]=n;meta[name]=dict(url=base+name,git_blob=blob,sha256=hashlib.sha256(data).hexdigest(),points=len(n))
 lines=[nets[n] for n in FILES if n.startswith('Cascade_line')];short=nets['Cascade_short.s2p']
 for n in nets.values():assert np.array_equal(n.f,lines[0].f) and np.all(n.z0==lines[0].z0[0,0])
 lengths=[0,250e-6,700e-6,1600e-6,3300e-6]
 cal=NISTMultilineTRL(measured=[lines[0],short,*lines[1:5]],Grefls=[-1],l=lengths,refl_offset=[0],er_est=5+0j)
 cal.run();dut=cal.apply_cal(lines[-1]);assert np.isfinite(dut.s).all()
 # Independent physical velocity bounds, deliberately not oracle-derived.
 cases=[dict(lines=[dict(lengthM=l,measured=[[c(z) for z in row] for row in n.s[i]]) for l,n in zip(lengths,lines[:5])],frequencyHz=float(f),referenceOhms=float(lines[0].z0[i,0].real),phaseVelocityMin=1e8,phaseVelocityMax=2e8,measurementState='common-error-boxes-switch-terms-resolved') for i,f in enumerate(dut.f)]
 js="const fs=require('node:fs'),{estimateMultilinePropagation}=require('./build/packages/calibration/trl-multiline-propagation');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>{try{return estimateMultilinePropagation(q)}catch(e){return {status:'refused',diagnostic:e.message}}})));"
 actual=json.loads(subprocess.run(['node','-e',js],cwd=ROOT,input=json.dumps(cases),text=True,capture_output=True,check=True).stdout)
 errors=[];rows=[]
 for f,q,g in zip(dut.f,actual,cal.gamma,strict=True):
  row=dict(frequency_Hz=float(f),result=q)
  if q['status']=='estimated':
   x=q['gammaPerM'];error=float(abs(complex(x['re'],x['im'])-g));errors.append(error);row['gamma_abs_error_per_m']=error
  rows.append(row)
 report=dict(source='TU Graz example_1.py, second-tier Cascade',revision=REV,files=meta,reference_points=len(dut),held_out='Cascade_line_5250u.s2p',estimated=len(errors),refused=len(dut)-len(errors),gamma_max_abs_error_per_m=max(errors,default=None),gamma_median_abs_error_per_m=float(np.median(errors)) if errors else None,qualification='RESEARCH_PROPAGATION_ONLY',rows=rows,reference_s=[[[c(z) for z in row] for row in m] for m in dut.s])
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'tug-cascade-reference.json').write_text(json.dumps(report,indent=2,allow_nan=False))
 print(json.dumps({k:v for k,v in report.items() if k not in ['rows','reference_s','files']}))
 joint=compare_joint(lines[:5],short,lines[-1],[200e-6,450e-6,900e-6,1800e-6,3500e-6],0)
 (out/'tug-cascade-joint-research.json').write_text(json.dumps(joint,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz Cascade joint research',**{k:v for k,v in joint.items() if k!='rows'})),flush=True)

 alternative=compare_joint(lines[:5],short,lines[-1],[200e-6,450e-6,900e-6,1800e-6,3500e-6],0,None,method='all-pair-trace')
 (out/'tug-cascade-all-pair-trace.json').write_text(json.dumps(alternative,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz cascade all-pair trace research',**{k:v for k,v in alternative.items() if k!='rows'})),flush=True)

 # Author example offset is from the midpoint; translate to the product end convention.
 author_plane=compare_joint(lines[:5],short,lines[-1],[200e-6,450e-6,900e-6,1800e-6,3500e-6],100e-6,None)
 (out/'tug-cascade-author-plane.json').write_text(json.dumps(author_plane,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz cascade author plane research',**{k:v for k,v in author_plane.items() if k!='rows'})),flush=True)
