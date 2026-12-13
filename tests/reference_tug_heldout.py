"""Pinned TU Graz first-tier measured corpus; held-out longest line.
Independent NIST mTRL reference and RF Studio switch-term validation;
not RF Studio mTRL qualification."""
import hashlib,json,subprocess,tempfile,urllib.request
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import NISTMultilineTRL,unterminate
from reference_multiline_joint import compare_joint
ROOT=Path(__file__).resolve().parents[1]
REV='fb73c1c563bec2c82749ad005df73cfd7c5ff29e'
FILES={'MPI_line_0200u.s2p':'a5e423560269e1fcdfb8f399164330d6ae18077a','MPI_line_0450u.s2p':'0a7741b89c23f055f0309765b90a70abde7084d3','MPI_line_0900u.s2p':'d88a44140772b97dfb0566d09dbdb7f138e7475b','MPI_line_1800u.s2p':'22a9cb246aaa854b910a2511c8d3d3fa7368113e','MPI_line_3500u.s2p':'7d2998a6a4a8aadd64329eb7d20d0d267eed82e6','MPI_line_5250u.s2p':'567fdacdf91762be13270e9d73d545eb4021934a','MPI_short.s2p':'2ae603204d1e92cd24cb3c7f9c893e20ddaee029','VNA_switch_term.s2p':'bb3a8bf0f56610c1bb41f2cf3f82b3c42987a979'}
base='https://raw.githubusercontent.com/ZiadHatab/multiline-trl-calibration/'+REV+'/s2p_example_2/'
with tempfile.TemporaryDirectory() as tmp:
 nets={};meta={}
 for name,blob in FILES.items():
  with urllib.request.urlopen(base+name,timeout=60) as response:data=response.read(2*1024*1024+1)
  assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
  path=Path(tmp)/name;path.write_bytes(data);n=rf.Network(str(path));nets[name]=n;meta[name]=dict(url=base+name,git_blob=blob,sha256=hashlib.sha256(data).hexdigest(),points=len(n),start_Hz=float(n.f[0]),stop_Hz=float(n.f[-1]))
 lines=[nets[n] for n in FILES if n.startswith('MPI_line')];short=nets['MPI_short.s2p'];sw=nets['VNA_switch_term.s2p'];st=(sw.s21,sw.s12)
 for n in nets.values():assert np.array_equal(n.f,lines[0].f)
 def c(z):return dict(re=float(z.real),im=float(z.imag))
 cases=[dict(m=[[c(z) for z in row] for row in n.s[i]],terms=dict(forward=c(st[0].s[i,0,0]),reverse=c(st[1].s[i,0,0]))) for n in [*lines,short] for i in range(len(n))]
 js="const fs=require('node:fs'),{unterminateSwitchTerms}=require('./build/packages/calibration/switch-terms');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>unterminateSwitchTerms(q.m,q.terms))));"
 result=json.loads(subprocess.run(['node','-e',js],cwd=ROOT,input=json.dumps(cases),text=True,capture_output=True,check=True).stdout)
 actual=np.array([[[complex(z['re'],z['im']) for z in row] for row in m] for m in result])
 expected=np.concatenate([unterminate(n,*st).s for n in [*lines,short]])
 np.testing.assert_allclose(actual,expected,rtol=1e-10,atol=1e-12)
 # Exclude 5250 um line from calibration (unlike original example).
 cal=NISTMultilineTRL(measured=[lines[0],short,*lines[1:5]],Grefls=[-1],l=[0,250e-6,700e-6,1600e-6,3300e-6],refl_offset=[-100e-6],er_est=5+0j,switch_terms=st)
 cal.run();dut=cal.apply_cal(lines[-1])
 assert np.isfinite(dut.s).all()
 lengths=[0,250e-6,700e-6,1600e-6,3300e-6]
 corrected=[unterminate(n,*st) for n in lines[:5]]
 inputs=[dict(lines=[dict(lengthM=l,measured=[[c(z) for z in row] for row in n.s[i]]) for l,n in zip(lengths,corrected)],frequencyHz=float(f),referenceOhms=float(lines[0].z0[i,0].real),phaseVelocityMin=1e8,phaseVelocityMax=2e8,measurementState='common-error-boxes-switch-terms-resolved') for i,f in enumerate(dut.f)]
 js2="const fs=require('node:fs'),{estimateMultilinePropagation}=require('./build/packages/calibration/trl-multiline-propagation');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>{try{return estimateMultilinePropagation(q)}catch(e){return {status:'refused',diagnostic:e.message}}})));"
 estimates=json.loads(subprocess.run(['node','-e',js2],cwd=ROOT,input=json.dumps(inputs),text=True,capture_output=True,check=True).stdout)
 errors=[];estimate_rows=[]
 for hz,q,g in zip(dut.f,estimates,cal.gamma,strict=True):
  row=dict(frequency_Hz=float(hz),result=q)
  if q['status']=='estimated':
   x=q['gammaPerM'];err=float(abs(complex(x['re'],x['im'])-g));errors.append(err);row['gamma_abs_error_per_m']=err
  estimate_rows.append(row)
 report=dict(source='TU Graz example_2.py, raw first-tier MPI measurements',revision=REV,files=meta,switch_compared=len(cases),switch_max_abs_error=float(np.max(np.abs(actual-expected))),held_out='MPI_line_5250u.s2p',reference='scikit-rf NISTMultilineTRL',reference_points=len(dut),estimated=len(errors),refused=len(dut)-len(errors),gamma_max_abs_error_per_m=max(errors,default=None),gamma_median_abs_error_per_m=float(np.median(errors)) if errors else None,estimate_rows=estimate_rows,qualification='REFERENCE_ONLY_RF_STUDIO_MULTILINE_NOT_IMPLEMENTED',reference_s=[[[c(z) for z in row] for row in m] for m in dut.s],frequency_Hz=dut.f.tolist())
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'tug-heldout-reference.json').write_text(json.dumps(report,indent=2,allow_nan=False))
 print(json.dumps({k:v for k,v in report.items() if k not in ['reference_s','frequency_Hz','files','estimate_rows']}))
 joint=compare_joint(lines[:5],short,lines[-1],[200e-6,450e-6,900e-6,1800e-6,3500e-6],-100e-6,st)
 (out/'tug-mpi-joint-research.json').write_text(json.dumps(joint,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz MPI joint research',**{k:v for k,v in joint.items() if k!='rows'})),flush=True)

 alternative=compare_joint(lines[:5],short,lines[-1],[200e-6,450e-6,900e-6,1800e-6,3500e-6],-100e-6,st,method='all-pair-trace')
 (out/'tug-mpi-all-pair-trace.json').write_text(json.dumps(alternative,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz mpi all-pair trace research',**{k:v for k,v in alternative.items() if k!='rows'})),flush=True)

 # Author example offset is from the midpoint; translate to the product end convention.
 author_plane=compare_joint(lines[:5],short,lines[-1],[200e-6,450e-6,900e-6,1800e-6,3500e-6],0,st,browser_check=True)
 (out/'tug-mpi-author-plane.json').write_text(json.dumps(author_plane,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz mpi author plane research',**{k:v for k,v in author_plane.items() if k!='rows'})),flush=True)
