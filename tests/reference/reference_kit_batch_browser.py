"""OSLT browser operation on pinned externally characterized coax standards.
The residual is independently reconstructed against the actual SnP, never a
synthetic response or a claim of instrument uncertainty."""
import hashlib,json,os,tempfile,urllib.parse,subprocess,sys
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','e2e'))
from kit_page import check
from product import PAGE, bring
from pathlib import Path
import numpy as np
import skrf as rf
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
REV='0141813e80e4376f3129e9cd9efb169f536cc944'
FILES={'open':('open(f)_101165.s1p','df0b62dd407c24cf167f39791b75c488bcdc56dd'),
 'short':('short(f)_101180.s1p','a94ed915f2fe98e5546f951f63b71252b28ee3de'),
 'load':('match(f)_101170.s1p','27dd4b4bec611629c2fcf46490fef436565ec41b'),
 'thru':('Thru(ff)_101504.s2p','643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6')}
from kit_abcd_reference import model
MISMATCH=('MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p','52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0')
with tempfile.TemporaryDirectory() as tmp:
 files={};nets={}
 for kind,(name,sha) in [*FILES.items(),('mismatch',MISMATCH)]:
  url='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+REV+'/Coaxial_40ghz_measurements/'+urllib.parse.quote(name)
  with urlopen(url,timeout=60) as response: data=response.read(2*1024*1024+1)
  assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
  path=Path(tmp)/name;path.write_bytes(data);files[kind]=path;nets[kind]=rf.Network(str(path))
 offset_name='OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p'
 offset_url='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+REV+'/Coaxial_40ghz_measurements/'+offset_name
 with urlopen(offset_url,timeout=60) as response: offset_data=response.read(2*1024*1024+1)
 assert hashlib.sha1(b'blob '+str(len(offset_data)).encode()+b'\0'+offset_data).hexdigest()=='0620702ec0781114fd76e33ac77473a90b9b5970'
 offset_path=Path(tmp)/offset_name;offset_path.write_bytes(offset_data);offset=rf.Network(str(offset_path))
 # The extraction view, on both bands: a model that does not hold for a standard is exported with a warning in the file.
 cases=[]
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM') or None)
  page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(PAGE)
  mismatch=files.pop('mismatch');bring(page,[*files.values(),offset_path,mismatch])
  for low,high in [(.1,6),(18,40)]:
   for kind,path in [*files.items(),('short',offset_path),('load',mismatch)]:
    fit=check(page,path,kind,low,high,limit=.01 if high==6 else None)
    if high==6:assert fit['accepted'],(path.name,fit['maxError'])
    cases.append(dict(file=path.name,kind=kind,band_ghz=[low,high],accepted=fit['accepted'],max_error=fit['maxError']))
  assert not errors,errors
  browser.close()
 def research_job(kind,path,low=18,high=40):
  """Research job as a plain file, with the exact source it was made for."""
  return {kind+'_model_comparison':True,'kind':kind,'source':dict(path=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest()),'band_hz':[low*1e9,high*1e9]}
 # Real independently characterized high-band Load. Browser writes a
 # source-hashed research job; native comparison ranks training only.
 job_path=Path(tmp)/'load-model-comparison-job.json';job_path.write_text(json.dumps(research_job('load',files['load'])))
 output=Path(tmp)/'load-model-research';subprocess.run([sys.executable,str(ROOT/'tests/reference/engine/run_rf_job.py'),str(job_path),str(output)],check=True,timeout=180)
 study=json.loads((output/'load-model-comparison.json').read_text());assert list(output.iterdir())==[output/'load-model-comparison.json']
 assert study['numerical_status']=='MODEL_REJECTED_RETAIN_ORIGINAL' and study['physical_qualification']=='NOT_ESTABLISHED'
 candidates={r['model']:r for r in study['candidates']};assert set(candidates)=={'constant','series-rl','parallel-rc'}
 assert study['selected_model']==min(candidates,key=lambda k:candidates[k]['training_max'])
 assert candidates['series-rl']['maxError']<candidates['constant']['maxError']-.0005 and candidates['series-rl']['maxError']<.0135
 indices=np.asarray(study['original_indices']);train=np.isin(indices,study['training_indices']);assert not np.any(np.isin(study['training_indices'],study['holdout_indices'])) and train[0] and train[-1]
 original=nets['load'].s[indices,0,0];np.testing.assert_array_equal(study['frequency_Hz'],nets['load'].f[indices]);assert len(indices)==221
 for r in candidates.values():
  response=np.asarray(r['modeled_ri']);delta=np.abs(response[:,0]+1j*response[:,1]-original)
  assert abs(delta[train].max()-r['training_max'])<1e-12 and abs(delta[~train].max()-r['holdout_max'])<1e-12
  assert r['independent_solver_max_delta']<=1e-10 and not r['numerical_gate']
 print('LOAD_MODEL_COMPARISON '+json.dumps({k:{v:r[v] for v in ['training_max','holdout_max','maxError','independent_solver_max_delta']} for k,r in candidates.items()}),flush=True)
 # Thru alternative model and symmetry floor using the same public raw grid.
 thru_job=Path(tmp)/'thru-model-comparison-job.json';thru_job.write_text(json.dumps(research_job('thru',files['thru'])))
 thru_out=Path(tmp)/'thru-model-research';subprocess.run([sys.executable,str(ROOT/'tests/reference/engine/run_rf_job.py'),str(thru_job),str(thru_out)],check=True,timeout=180)
 report=json.loads((thru_out/'thru-model-comparison.json').read_text());assert list(thru_out.iterdir())==[thru_out/'thru-model-comparison.json']
 indices=np.asarray(report['original_indices']);train=np.isin(indices,report['training_indices']);obs=nets['thru'].s[indices]
 assert len(indices)==221 and train[0] and train[-1] and not np.any(np.isin(report['training_indices'],report['holdout_indices']))
 np.testing.assert_array_equal(report['frequency_Hz'],nets['thru'].f[indices])
 np.testing.assert_allclose(report['symmetry_floor_by_frequency'],abs(obs[:,0,0]-obs[:,1,1])/2,atol=1e-14)
 np.testing.assert_allclose(report['reciprocity_floor_by_frequency'],abs(obs[:,1,0]-obs[:,0,1])/2,atol=1e-14)
 c={r['model']:r for r in report['candidates']};assert set(c)=={'matched-lossless','uniform-lossy','two-section'}
 assert report['selected_model']==min(c,key=lambda k:c[k]['training_max']) and report['physical_qualification']=='NOT_ESTABLISHED'
 for k,r in c.items():
  response=np.asarray(r['modeled_ri']);err=abs(response[...,0]+1j*response[...,1]-obs)
  assert abs(err[train].max()-r['training_max'])<1e-12 and abs(err[~train].max()-r['holdout_max'])<1e-12
  assert r['independent_solver_max_delta']<=1e-10 and r['numerical_gate']==(r['maxError']<=.01)
  assert r['maxError']+1e-12>=max(r['unavoidable_training_floor'],r['unavoidable_holdout_floor'])
 assert c['uniform-lossy']['training_max']<c['matched-lossless']['training_max']
 print('THRU_MODEL_COMPARISON '+json.dumps({k:{v:r[v] for v in ['training_max','holdout_max','maxError','unavoidable_holdout_floor','independent_solver_max_delta']} for k,r in c.items()}),flush=True)
 # Same original Rohde & Schwarz offset-short at two predeclared bands.
 for lo,hi,expected_count,accepted in [('0.1','6',25,True),('18','40',89,False)]:
  job_path=Path(tmp)/('short-model-'+lo+'.json');job_path.write_text(json.dumps(research_job('short',offset_path,float(lo),float(hi))))
  out=Path(tmp)/('offset-model-'+lo);subprocess.run([sys.executable,str(ROOT/'tests/reference/engine/run_rf_job.py'),str(job_path),str(out)],check=True,timeout=180)
  study=json.loads((out/'short-model-comparison.json').read_text());assert list(out.iterdir())==[out/'short-model-comparison.json']
  indices=np.asarray(study['original_indices']);train=np.isin(indices,study['training_indices']);obs=offset.s[indices,0,0]
  assert len(indices)==expected_count and train[0] and train[-1] and not np.any(np.isin(study['training_indices'],study['holdout_indices']))
  np.testing.assert_array_equal(study['frequency_Hz'],offset.f[indices])
  candidates={r['model']:r for r in study['candidates']};assert set(candidates)=={'ideal-short','inductive','series-rl','linear-inductance','two-section-rl'}
  assert study['selected_model']==min(candidates,key=lambda k:candidates[k]['training_max']) and study['physical_qualification']=='NOT_ESTABLISHED'
  assert (study['numerical_status']=='NUMERICAL_CANDIDATE_ONLY')==accepted
  for r in candidates.values():
   response=np.asarray(r['modeled_ri']);err=abs(response[:,0]+1j*response[:,1]-obs)
   assert abs(err[train].max()-r['training_max'])<1e-12 and abs(err[~train].max()-r['holdout_max'])<1e-12
   assert r['independent_solver_max_delta']<=1e-10 and r['numerical_gate']==(r['maxError']<=.01)
  assert candidates['two-section-rl']['holdout_max']<candidates['ideal-short']['holdout_max']-(.0002 if accepted else .001)
  print('OFFSET_SHORT_COMPARISON '+lo+'–'+hi+' GHz '+json.dumps({k:{v:r[v] for v in ['training_max','holdout_max','maxError','independent_solver_max_delta']} for k,r in candidates.items()}),flush=True)
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
 evidence=dict(dataset='pinned characterized coax standards in the extraction view',cases=cases,physical_qualification='NOT_ESTABLISHED')
 (out/'kit-batch-browser.json').write_text(json.dumps(evidence,indent=2))
 print(json.dumps(evidence),flush=True)
