"""TU Graz second-tier Cascade measurements: first-tier already calibrated.
Held-out line: NIST reference, the program of the authors of the method, and the product."""
import hashlib,json,subprocess,tempfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import NISTMultilineTRL
from line_sets import GRAZ
from reference_multiline_joint import compare_joint
ROOT=Path(__file__).resolve().parents[2]
REV='fb73c1c563bec2c82749ad005df73cfd7c5ff29e'
FILES=GRAZ['Cascade']['files']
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
 report=dict(source='TU Graz example_1.py, second-tier Cascade',revision=REV,files=meta,reference_points=len(dut),held_out='Cascade_line_5250u.s2p',qualification='REFERENCE_ONLY',reference_s=[[[c(z) for z in row] for row in m] for m in dut.s])
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'tug-cascade-reference.json').write_text(json.dumps(report,indent=2,allow_nan=False))
 print(json.dumps({k:v for k,v in report.items() if k not in ['reference_s','files']}))
 joint=compare_joint(lines[:5],short,lines[-1],[200e-6,450e-6,900e-6,1800e-6,3500e-6],0)
 (out/'tug-cascade-multiline.json').write_text(json.dumps(joint,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz Cascade multiline',**{k:v for k,v in joint.items() if k not in ('rows','first_line_transmission')})),flush=True)

 # Author example offset is from the midpoint; translate to the product end convention.
 author_plane=compare_joint(lines[:5],short,lines[-1],[200e-6,450e-6,900e-6,1800e-6,3500e-6],100e-6,None)
 (out/'tug-cascade-multiline-author-plane.json').write_text(json.dumps(author_plane,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz cascade multiline author plane',**{k:v for k,v in author_plane.items() if k not in ('rows','first_line_transmission')})),flush=True)
