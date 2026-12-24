"""Measured waveguide/CPW tier 2: all ten triplets, two held-out standards each.
No interpolation or claiming nominal model deviation is solver error."""
import hashlib,json,tempfile,urllib.parse,subprocess,itertools
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from calibration_wave_reference import mobius_solve,mobius_correct
ROOT=Path(__file__).resolve().parents[2]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
FILES={'ideals/ds1.s1p':'61ec4c83e12b19fc4f3e73705a688d02d88ae272','ideals/ds2.s1p':'e85248b508263ee97802de6c146f6f84cb1a59dd','ideals/ds3.s1p':'1828e5ce75a54992ed363206e114918dc833b6b4','ideals/ds4.s1p':'d18a7c835ffacc61b690129d1017a368599746a3','ideals/ds5.s1p':'c469f15b38382361749736b133cf108165745e6a','measured/ds1,0.s1p':'d1177507d53fba67403517e5727e2ca10c48f844','measured/ds2,0.s1p':'b1c083242bce943edeb1df8a1a0c862b4fc0affe','measured/ds3,0.s1p':'0242c9df61a52f0bc13be902d6f9361862ebc73b','measured/ds4,0.s1p':'85741ee8a252b1f506c8483fbe509ed5b4974225','measured/ds5,0.s1p':'8aec74e9ada8a30f8c0474d2b4b440c9d0cdea37'}
base='https://raw.githubusercontent.com/scikit-rf/scikit-rf/'+REV+'/doc/source/examples/metrology/oneport_tiered_calibration/tier2/'
with tempfile.TemporaryDirectory() as tmp:
 paths=[];nets=[];meta={}
 for i,(name,sha) in enumerate(FILES.items()):
  url=base+urllib.parse.quote(name)
  with urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
  assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
  p=Path(tmp)/f'{i}.s1p';p.write_bytes(data);paths.append(str(p));nets.append(rf.Network(str(p)));meta[name]=dict(url=url,git_blob=sha,sha256=hashlib.sha256(data).hexdigest())
 assert all(np.array_equal(n.f,nets[0].f) and np.all(n.z0==nets[0].z0[0,0]) for n in nets)
 results=[]
 for chosen in itertools.combinations(range(5),3):
  ideal=[nets[i] for i in chosen];measured=[nets[i+5] for i in chosen]
  cal=rf.OnePort(ideals=ideal,measured=measured);cal.run()
  for j in sorted(set(range(5))-set(chosen)):
   rows=json.loads(subprocess.check_output(['node',str(ROOT/'tests/reference/reference_one_port_cli.cjs'),*[paths[i] for i in chosen],*[paths[i+5] for i in chosen],paths[j+5]],cwd=ROOT))
   expected=cal.apply_cal(nets[j+5]).s[:,0,0]
   accepted=[];nominal=[];wave=[];refused=[]
   for k,q in enumerate(rows):
    if q['status']!='ok':refused.append(dict(frequency_Hz=float(nets[0].f[k]),reason=q['diagnostic']));continue
    a=complex(q['corrected']['re'],q['corrected']['im']);t=mobius_solve(np.array([n.s[k,0,0] for n in ideal]),np.array([n.s[k,0,0] for n in measured]));w=mobius_correct(nets[j+5].s[k,0,0],t)
    np.testing.assert_allclose(a,expected[k],rtol=1e-8,atol=1e-10);np.testing.assert_allclose(a,w,rtol=1e-8,atol=1e-10)
    accepted.append(float(abs(a-expected[k])));wave.append(float(abs(a-w)));nominal.append(float(abs(a-nets[j].s[k,0,0])))
   results.append(dict(chosen=[i+1 for i in chosen],holdout=j+1,points=len(rows),accepted=len(accepted),refused=refused,max_reference_error=max(accepted,default=None),max_wave_error=max(wave,default=None),max_nominal_deviation=max(nominal,default=None)))
 report=dict(source='scikit-rf tier2 waveguide-to-CPW measured delay shorts',revision=REV,files=meta,results=results,points_total=sum(q['points'] for q in results),points_accepted=sum(q['accepted'] for q in results),scope='triplet solver comparison; physical holdout deviation reported separately')
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'tier2-triplet-holdouts.json').write_text(json.dumps(report,indent=2,allow_nan=False))
 print(json.dumps({k:v for k,v in report.items() if k not in ['files','results']}))
