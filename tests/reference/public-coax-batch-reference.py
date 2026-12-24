"""Real METAS-traceable coax corpus from Hatab et al. SRM (2024).
Raw directional measurements, no switch untermination before conventional
12-term correction. Separate port reflect measurements supply only S11/S22.
Thru repeat holdout is repeatability, not independent hardware.
All known standards use exact common frequencies, never implicit interpolation.
"""
import hashlib,io,json,subprocess,tempfile,urllib.parse,zipfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','e2e'))
from product import PAGE, Calibration, bring
from kit_page import use
from pathlib import Path
import numpy as np
import skrf as rf
from kit_abcd_reference import model
from calibration_wave_reference import mobius_solve,mobius_correct,wave_fit_thru,wave_correct
ROOT=Path(__file__).resolve().parents[2]
REV='0141813e80e4376f3129e9cd9efb169f536cc944'
FILES={"open_p1.zip":"dfc5aea9e9052a22549d46c41cd3d92c38826e2f","open_p2.zip":"1d5a2a8b27306bcc80af300ef08f8c37f7892645","short_p1.zip":"981755b9d8fe1541c2645bb0658e4d4aef9f6b90","short_p2.zip":"11ccc1a2c14177d87531a70713a2b064658d1a1d","match_p1.zip":"e618063eb83745025613df23e21b1eddb0ec2b2d","match_p2.zip":"ae05b1d7a93664b841f178bcde009b37ee94b074","thru.zip":"b7691347f1df68fd1fc3f5237aadba4b9c2e1e78","open(f)_101165.s1p":"df0b62dd407c24cf167f39791b75c488bcdc56dd","short(f)_101180.s1p":"a94ed915f2fe98e5546f951f63b71252b28ee3de","match(f)_101170.s1p":"27dd4b4bec611629c2fcf46490fef436565ec41b","Thru(ff)_101504.s2p":"643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6"}
base='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+REV+'/Coaxial_40ghz_measurements/'
def c(z):return dict(re=float(z.real),im=float(z.imag))
def mat(a):return [[c(z) for z in row] for row in a]
def arr(a):return np.array([[complex(z['re'],z['im']) for z in row] for row in a])
def zc(a):return complex(a['re'],a['im'])
with tempfile.TemporaryDirectory() as tmp:
 nets={};repeats={};meta={}
 for name,sha in FILES.items():
  url=base+urllib.parse.quote(name)
  with urlopen(url,timeout=60) as response:data=response.read(8*1024*1024+1)
  assert len(data)<=8*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha,name
  meta[name]=dict(url=url,git_blob=sha,sha256=hashlib.sha256(data).hexdigest())
  if name.endswith('.zip'):
   with zipfile.ZipFile(io.BytesIO(data)) as archive:
    assert sum(x.file_size for x in archive.infolist())<=64*1024*1024
    raw=rf.read_zipped_touchstones(archive)
   selected=[v for k,v in sorted(raw.items()) if name[:-4]+'_S_param' in k]
   assert len(selected)>=2,name
   assert all(np.array_equal(n.f,selected[0].f) and np.all(n.z0==50) for n in selected),name
   repeats[name]=selected;meta[name]['measurement_repeats']=len(selected);meta[name]['points_per_repeat']=len(selected[0])
   # Keep one physically remeasured thru out of the calibration mean.
   used=selected[:-1] if name=='thru.zip' else selected
   nets[name]=rf.Network(frequency=selected[0].frequency,s=np.mean([n.s for n in used],axis=0),z0=50)
  else:
   p=Path(tmp)/name;p.write_bytes(data);nets[name]=rf.Network(str(p))
 # Use intersection of the actual known and measured calibration grids only.
 keys=['short(f)_101180.s1p','match(f)_101170.s1p','open(f)_101165.s1p']
 roles=['short','match','open']
 common=nets['thru.zip'].f
 for name in [*keys,'Thru(ff)_101504.s2p',*[k for k in FILES if k.endswith('.zip')]]:
  common=np.intersect1d(common,nets[name].f)
 common=common[(common>=1e8)&(common<=40e9)]
 assert len(common)>=3,'Insufficient exact overlap'
 def take(n):
  idx=np.searchsorted(n.f,common);assert np.array_equal(n.f[idx],common) and np.all(n.z0[idx]==50)
  return n.s[idx]
 known=np.stack([take(nets[k])[:,0,0] for k in keys],axis=1)
 meas=np.stack([np.stack([take(nets[r+'_p1.zip'])[:,0,0],take(nets[r+'_p2.zip'])[:,1,1]],axis=1) for r in roles],axis=1)
 kt=take(nets['Thru(ff)_101504.s2p']);mt=take(nets['thru.zip']);hold=take(repeats['thru.zip'][-1])
 # Use three different original Thru acquisitions; fit only the first one.
 train=take(repeats['thru.zip'][0]);duts=[take(repeats['thru.zip'][1]),take(repeats['thru.zip'][-1])]
 terms=[wave_fit_thru(kt[i],train[i],dict(forward=mobius_solve(known[i],meas[i,:,0]),reverse=mobius_solve(known[i],meas[i,:,1])),dict(forward=0j,reverse=0j)) for i in range(len(common))]
 from playwright.sync_api import sync_playwright
 paths=[];ids={}
 def write_source(role,values):
  values=np.asarray(values);p=values.shape[1];assert values.shape==(len(common),p,p)
  path=Path(tmp)/(role+'.s'+str(p)+'p')
  with path.open('w') as stream:
   stream.write('! Exact-grid subset of pinned external measured/characterized observations\n'+'# Hz S RI R 50\n')
   for f,m in zip(common,values):stream.write(' '.join([format(f,'.17g'),*[format(x,'.17g') for z in m.T.flat for x in [z.real,z.imag]]])+'\n')
  paths.append(str(path));ids[role]=hashlib.sha256(path.read_bytes()).hexdigest();np.testing.assert_array_equal(rf.Network(str(path)).s,values)
 for j,role in enumerate(['Short','Load','Open']):
  write_source('Known'+role,known[:,j,None,None])
  for port in range(2):write_source('Measured'+role+'P'+str(port+1),meas[:,j,port,None,None])
 write_source('KnownThru',kt);write_source('MeasuredThru',train);write_source('Dut',duts[0]);write_source('Dut2',duts[1]);assert len(set(ids.values()))==len(ids)
 # The measured low-band subsets remain original acquisitions on exact
 # frequencies, independently extracted from the pinned corpus.
 low=(common>=1e8)&(common<=6e9);freq=common[low];low_paths=[]
 assert len(freq)>=12
 def low_source(role,values):
  values=np.asarray(values)[low];p=values.shape[1];path=Path(tmp)/('low-'+role+'.s'+str(p)+'p')
  with path.open('w') as stream:
   stream.write('! Exact low-band subset of pinned external raw data\n# Hz S RI R 50\n')
   for f,m in zip(freq,values):stream.write(' '.join([format(f,'.17g'),*[format(x,'.17g') for z in m.T.flat for x in [z.real,z.imag]]])+'\n')
  low_paths.append(str(path))
 for j,role in enumerate(['Short','Load','Open']):
  for port in range(2):low_source('Measured'+role+'P'+str(port+1),meas[:,j,port,None,None])
 low_source('MeasuredThru',train);low_source('Dut',duts[0])
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM') or None,args=['--no-sandbox']);page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(PAGE);bring(page,paths+low_paths)
  # Both devices with one set of standards: only the device file changes between the runs.
  comparison=[];corrected_runs=[]
  roles3=(('short','Short'),('load','Load'),('open','Open'))
  cal=Calibration(page,'SOLT')
  for kind,role in roles3:
   cal.known(kind,f'Known{role}.s1p');cal.files(**{kind:[f'Measured{role}P{port}.s1p' for port in (1,2)]})
  cal.known('thru','KnownThru.s2p');cal.files(thru='MeasuredThru.s2p')
  def corrected(name,common_points=0):
   cal.run(common_points);path=Path(tmp)/name;path.write_bytes(cal.export());return rf.Network(str(path))
  for j,raw in enumerate(duts):
   cal=Calibration(page,'SOLT');cal.files(dut=['Dut.s2p','Dut2.s2p'][j])
   actual=corrected('calibrated-'+str(j)+'.s2p');np.testing.assert_array_equal(actual.f,common)
   expected=np.array([wave_correct(raw[i],terms[i]) for i in range(len(common))]);np.testing.assert_allclose(actual.s,expected,rtol=1e-8,atol=1e-10)
   corrected_runs.append(expected);comparison.append(dict(dut_source=ids['Dut' if j==0 else 'Dut2'],points=len(common),max_delta=float(np.max(abs(actual.s-expected))),same_thru_deviation=float(np.max(abs(actual.s-kt)))))
  # Negative control: the two acquisitions must stay apart after correction.
  assert np.max(abs(corrected_runs[0]-corrected_runs[1]))>1e-8
  # Standards read on fewer frequencies than the device: only the shared points, no interpolation.
  cal=Calibration(page,'SOLT')
  for kind,role in roles3:cal.files(**{kind:[f'low-Measured{role}P{port}.s1p' for port in (1,2)]})
  cal.files(thru='low-MeasuredThru.s2p',dut='Dut.s2p')
  subset=corrected('exact-subset-corrected.s2p',len(freq))
  subset_ref=np.array([wave_correct(duts[0][i],terms[i]) for i in np.flatnonzero(low)])
  np.testing.assert_array_equal(subset.f,freq);np.testing.assert_allclose(subset.s,subset_ref,rtol=1e-8,atol=1e-10)
  print('EXACT_DUT_COVERAGE '+json.dumps(dict(original=len(common),retained=len(freq),omitted=len(common)-len(freq),max_delta=float(np.max(abs(subset.s-subset_ref))))),flush=True)
  # Coefficients extracted from the characterized standards replace their files.
  fitted=np.stack([model(use(page,Path(tmp)/f'Known{role}.s1p',kind,.1,6),freq)[:,0,0] for kind,role in roles3],axis=1)
  fitted_thru=model(use(page,Path(tmp)/'KnownThru.s2p','thru',.1,6),freq)
  cal=Calibration(page,'SOLT');cal.files(dut='low-Dut.s2p')
  actual=corrected('model-assisted.s2p');np.testing.assert_array_equal(actual.f,freq)
  measured=meas[low];training=train[low];raw=duts[0][low]
  fit_terms=[wave_fit_thru(fitted_thru[i],training[i],dict(forward=mobius_solve(fitted[i],measured[i,:,0]),reverse=mobius_solve(fitted[i],measured[i,:,1])),dict(forward=0j,reverse=0j)) for i in range(len(freq))]
  expected=np.array([wave_correct(raw[i],fit_terms[i]) for i in range(len(freq))]);np.testing.assert_allclose(actual.s,expected,rtol=1e-8,atol=1e-10)
  model_comparison=dict(points=len(freq),max_delta=float(np.max(abs(actual.s-expected))),same_thru_deviation=float(np.max(abs(actual.s-kt[low]))),raw_characterized_same_thru_deviation=float(np.max(abs(np.array([wave_correct(raw[i],terms[k]) for i,k in enumerate(np.flatnonzero(low))])-kt[low]))),scope='candidate models derived from characterized standard; separate raw repeat holdout; not independent hardware')
  assert model_comparison['max_delta']<=1e-8
  print('MODEL_ASSISTED_SOLT '+json.dumps(model_comparison),flush=True)
  assert not errors,errors;browser.close()
 report=dict(revision=REV,files=meta,scope='Two distinct raw Thru acquisitions held out from fit on third acquisition; same physical Thru, zero isolation assumed; independent wave numerical reference, no physical qualification',duts=comparison,model_assisted=model_comparison,points=sum(x['points'] for x in comparison),max_delta=max(x['max_delta'] for x in comparison));assert report['max_delta']<=1e-8
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'public-coax-batch-report.json').write_text(json.dumps(report,indent=2,allow_nan=False));print(json.dumps({k:v for k,v in report.items() if k!='files'}),flush=True)

