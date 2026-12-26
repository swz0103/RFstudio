"""Measured NIST CalNet parts inside a matching circuit, against scikit-rf.
The series capacitor stands in the circuit as the two-port it was measured as; for a place to ground its far
end is shorted. Only the matrices are measured: which circuit they stand in is chosen here."""
import hashlib,io,json,os,subprocess,sys,tempfile,zipfile
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from pathlib import Path
import numpy as np
import skrf as rf
from public_data import urlopen
ROOT=Path(__file__).resolve().parents[2]
with urlopen('https://data.nist.gov/od/ds/mds2-3404/V2.zip',timeout=90) as r:data=r.read(64*1024*1024+1)
assert hashlib.sha256(data).hexdigest()=='7bd942ca23ff2910a17414dd291c6a3288473661f35f62e91a753140d4ac11b7','NIST archive changed'
LOAD=dict(re=18.,im=-22.);HZ=10e9;Z0=50.;STEP=60
with zipfile.ZipFile(io.BytesIO(data)) as archive,tempfile.TemporaryDirectory() as tmp:
 paths=[]
 for name in ('Ref_Cs_g25_HF_0.s2p','Ref_Rs_g25_HF_0.s2p'):
  entry,=[e for e in archive.namelist() if Path(e).name==name];p=Path(tmp)/name;p.write_bytes(archive.read(entry));paths.append(p)
 full=[rf.Network(str(p)) for p in paths];cs,rs=[n[::STEP] for n in full];f=cs.f
 between=(full[0].f[1000:12000:500]+.37*np.diff(full[0].f)[1000:12000:500])
 out=json.loads(subprocess.run(['node',str(ROOT/'tests/reference/measured_parts_cli.cjs')],input=json.dumps(dict(series=str(paths[0]),shunt=str(paths[1]),load=LOAD,hz=HZ,z0=Z0,mid=31.,at=f.tolist(),gain=between.tolist())),capture_output=True,text=True,check=True).stdout)
assert out['mounts']==['series','series'],out['mounts']
media=rf.media.DefinedGammaZ0(cs.frequency,z0_port=Z0,z0=Z0)
def ideal(e,shunt):
 if e['kind']=='none':return media.thru()
 return getattr(media,('shunt_' if shunt else '')+('inductor' if e['kind']=='L' else 'capacitor'))(e['value'])
def used(part,shunt):return media.shunt(part**media.short()) if shunt else part
gl=(LOAD['re']+1j*LOAD['im']-Z0)/(LOAD['re']+1j*LOAD['im']+Z0);worst=[0.,0.];count=0
for m in out['matches']:
 for parts,rows in zip([(cs,None,None,None),(None,rs,None,None),(None,None,cs,rs)],m['results']):
  net=media.thru();places=0
  for k,section in enumerate((m['q']['first'],m['q']['second'])):
   order=('series','shunt') if section['order']=='series-shunt' else ('shunt','series')
   for place in order:
    e=section[place];part=parts[2*k+(place=='shunt')]
    net=net**(used(part,place=='shunt') if part is not None and e['kind']!='none' else ideal(e,place=='shunt'))
  s=net.s;d=1-s[:,1,1]*gl;reflection=abs(s[:,0,0]+s[:,0,1]*s[:,1,0]*gl/d);to_load=abs(s[:,1,0])**2*(1-abs(gl)**2)/abs(d)**2
  assert all(rows),'a measured frequency without a result'
  worst=[max(worst[0],abs(np.array([r['reflection'] for r in rows])-reflection).max()),max(worst[1],abs(np.array([r['toLoad'] for r in rows])-to_load).max())];count+=len(rows)
db=20*np.log10(abs(full[0].s[:,1,0]));gain=max(abs(np.array(out['gains'])-np.interp(between,full[0].f,db)))
report=dict(points=count,circuits=3*len(out['matches']),reflection=worst[0],to_load=worst[1],gain_db=float(gain))
print(json.dumps(report));assert max(worst)<1e-9 and gain<1e-9,report
