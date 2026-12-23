"""OSLT browser operation on pinned externally characterized coax standards.
The residual is independently reconstructed against the actual SnP, never a
synthetic response or a claim of instrument uncertainty."""
import hashlib,json,os,tempfile,urllib.request,urllib.parse,subprocess,sys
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
with tempfile.TemporaryDirectory() as tmp:
 files={};nets={}
 for kind,(name,sha) in FILES.items():
  url='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+REV+'/Coaxial_40ghz_measurements/'+urllib.parse.quote(name)
  with urllib.request.urlopen(url,timeout=60) as response: data=response.read(2*1024*1024+1)
  assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
  path=Path(tmp)/name;path.write_bytes(data);files[kind]=path;nets[kind]=rf.Network(str(path))
 offset_name='OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p'
 offset_url='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+REV+'/Coaxial_40ghz_measurements/'+offset_name
 with urllib.request.urlopen(offset_url,timeout=60) as response: offset_data=response.read(2*1024*1024+1)
 assert hashlib.sha1(b'blob '+str(len(offset_data)).encode()+b'\0'+offset_data).hexdigest()=='0620702ec0781114fd76e33ac77473a90b9b5970'
 offset_path=Path(tmp)/offset_name;offset_path.write_bytes(offset_data);offset=rf.Network(str(offset_path))
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM') or None)
  page=browser.new_page(accept_downloads=True);page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
  page.locator('#file').set_input_files([str(p) for p in files.values()]+[str(offset_path)])
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert",timeout=60000)
  page.get_by_role('link',name='RF 分析',exact=True).click()
  if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
  page.locator('.analysis-launch [data-tool="-1"]').click()
  for kind,path in files.items():
   field=page.locator('#kitBatch'+kind)
   ids=field.locator('option').evaluate_all('(items)=>items.map(o=>[o.value,o.textContent])')
   value=next(v for v,label in ids if path.name in label)
   field.select_option(value)
  page.locator('#kitBatchSelectedBand').check();page.locator('#kitBatchMin').fill('0.1');page.locator('#kitBatchMax').fill('6')
  page.locator('#kitBatchDirect').click(timeout=60000)
  page.wait_for_function("!document.querySelector('#kitBatchExport').disabled",timeout=120000)
  assert page.locator('#kitBatchResults tbody tr').count()==4
  with page.expect_download() as d: page.locator('#kitBatchExport').click()
  result=json.loads(Path(d.value.path()).read_text(encoding='utf-8'))
  assert not result['characterizedStandardConfirmed'] and not result['extrapolationAllowed']
  assert result['independentPhysicalValidation']=='NOT_ESTABLISHED'
  assert result['minHz']==1e8 and result['maxHz']==6e9 and result['tolerance']==.01
  common=set.intersection(*(set(n.f[(n.f>=1e8)&(n.f<=6e9)]) for n in nets.values()));assert result['commonPoints']==len(common)>=12
  cases=[]
  for row in result['results']:
   assert 'summary' in row,row
   q=row['summary'];n=nets[row['kind']];ix=(n.f>=1e8)&(n.f<=6e9);f=n.f[ix]
   actual=float(np.max(np.abs(model(q,f)-n.s[ix])))
   assert q['points']==len(f) and abs(actual-q['maxError'])<1e-8 and q['accepted']==(actual<=.01)
   h=row['holdout'];assert h is not None,row
   reserved=np.asarray(h['validationFrequenciesHz'])
   expected=f[np.arange(len(f))%3==1];expected=expected[expected!=f[-1]]
   np.testing.assert_array_equal(reserved,expected)
   training=h['trainingModel'];assert h['trainingPoints']+h['validationPoints']==len(f)
   validation=float(np.max(np.abs(model(training,reserved)-n.s[ix][np.isin(f,reserved)])))
   assert abs(validation-h['validationMaxError'])<1e-8
   assert h['accepted']==(training['accepted'] and validation<=.01)
   cases.append(dict(kind=row['kind'],points=len(f),independent_max_error=actual,reported=q['maxError'],accepted=q['accepted'],holdout_max_error=validation,holdout_accepted=h['accepted']))
  assert result['accepted']==all(c['accepted'] for c in cases)
  assert result['frequencyValidationAccepted']==all(c['holdout_accepted'] for c in cases)
  page.locator('#kitBatchResults tbody tr').first.get_by_role('button',name='檢視／調整').click()
  assert page.locator('#kitKind').input_value()=='open'
  assert not page.locator('#kitKnown').is_checked()
  assert page.locator('[data-kit-tune="Offset Delay"]').count()==1
  page.locator('#kitBatchKnown').check()
  assert not page.locator('#kitBatchExport').is_disabled()
  assert page.locator('#kitBatchResults tbody tr').count()==4
  assert page.locator('#kitTransferRaw').is_disabled()
  page.locator('#kitReuseBothPorts').check()
  page.locator('#kitTransferPlane').fill('characterized coax reference plane')
  assert not page.locator('#kitTransferRaw').is_disabled()
  assert page.locator('#kitTransferModel').is_enabled()==(result['accepted'] and result['frequencyValidationAccepted'])
  mixed=page.locator('#kitTransferMixed')
  assert mixed.is_enabled()==all(c['accepted'] and c['holdout_accepted'] for c in cases if c['kind']!='thru')
  if mixed.is_enabled():
   mixed.click()
   page.wait_for_function("document.querySelector('#kitBatchStatus').textContent.startsWith('已指派 OSL 候選模型')")
   assert page.locator('#soltKnownThru').input_value()==hashlib.sha256(files['thru'].read_bytes()).hexdigest()
   for role in ('Short','Load','Open'):
    for port in (1,2):
     assert 'CalKit-model-'+role.lower() in page.locator('#soltKnown'+role+'P'+str(port)+' option:checked').inner_text()
   assert page.locator('#soltMeasuredThru').input_value()==''
  page.locator('#kitBatchKnown').uncheck()
  assert page.locator('#kitTransferRaw').is_disabled()
  assert page.locator('#kitTransferModel').is_disabled()
  assert not page.locator('#kitBatchExport').is_disabled()
  page.locator('#kitBatchMax').fill('5')
  assert page.locator('#kitBatchExport').is_disabled()
  # Explicit port-specific OSL roles; P2 independently characterized offset short.
  page.locator('#kitBatchMax').fill('6')
  for kind in ('open','short','load'):
   field=page.locator('#kitBatchP2'+kind)
   name=offset_name if kind=='short' else files[kind].name
   ids=field.locator('option').evaluate_all('(items)=>items.map(o=>[o.value,o.textContent])')
   field.select_option(next(v for v,label in ids if name in label))
  page.locator('#kitDualFit').click(timeout=60000)
  page.wait_for_function("!document.querySelector('#kitDualExport').disabled",timeout=120000)
  assert page.locator('#kitDualResults tbody tr').count()==7
  with page.expect_download() as d: page.locator('#kitDualExport').click()
  dual=json.loads(Path(d.value.path()).read_text(encoding='utf-8'))
  assert dual['distinctSources']==5 and dual['physicalQualification']=='NOT_ESTABLISHED'
  assert dual['commonPoints']==len(common.intersection(offset.f))>=12
  dual_cases=[]
  for r in dual['results']:
   n=offset if r['slot']=='p2-short' else nets[r['kind']]
   withheld=np.asarray(r['holdout']['validationFrequenciesHz'])
   h=r['holdout'];observed=n.s[np.searchsorted(n.f,withheld)]
   actual=float(np.max(abs(model(h['trainingModel'],withheld)-observed)))
   assert abs(actual-h['validationMaxError'])<1e-8
   dual_cases.append(dict(slot=r['slot'],holdout_max_error=actual))
  assert dual['accepted'] and dual['frequencyValidationAccepted']
  assert dual['version']==1 and dual['format']=='rfstudio-dual-port-kit'
  bad=json.loads(json.dumps(dual));bad['results'][0]['holdout']['validationMaxError']+=.01
  page.locator('#kitDualRestore').set_input_files({'name':'tampered.json','mimeType':'application/json','buffer':json.dumps(bad).encode()})
  page.wait_for_function("document.querySelector('#kitDualStatus').textContent.includes('不一致')")
  assert page.locator('#kitDualExport').is_disabled() and page.locator('#kitDualModel').is_disabled()
  page.locator('#kitBatchP2short').select_option('')
  page.locator('#kitDualRestore').set_input_files({'name':'saved.json','mimeType':'application/json','buffer':json.dumps(dual).encode()})
  page.wait_for_function("document.querySelector('#kitDualStatus').textContent.startsWith('已重新計算')")
  assert page.locator('#kitDualResults tbody tr').count()==7
  assert page.locator('#kitBatchP2short').input_value()==dual['results'][1]['sourceId']
  assert not page.locator('#kitDualKnown').is_checked() and page.locator('#kitDualRaw').is_disabled()
  page.locator('#kitDualKnown').check();page.locator('#kitDualPlane').fill('P1 and P2 characterized coax planes')
  expected=[page.locator('#kitBatchshort').input_value(),page.locator('#kitBatchP2short').input_value()]
  page.locator('#kitDualRaw').click()
  assert page.locator('#soltKnownShortP1').input_value()==expected[0]
  assert page.locator('#soltKnownShortP2').input_value()==expected[1] and expected[0]!=expected[1]
  assert page.locator('#soltMeasuredShortP1').input_value()==page.locator('#soltMeasuredShortP2').input_value()==''
  page.locator('#kitDualModel').click()
  page.wait_for_function("document.querySelector('#soltKnownShortP1').selectedOptions[0]?.textContent.includes('CalKit-model-p1-short')",timeout=120000)
  page.wait_for_function("document.querySelector('#kitDualStatus').textContent.startsWith('已套用七個獨立角色')",timeout=120000)
  assert 'CalKit-model-p1-short' in page.locator('#soltKnownShortP1 option:checked').inner_text()
  assert 'CalKit-model-p2-short' in page.locator('#soltKnownShortP2 option:checked').inner_text()
  # Public measured high-band Thru is not representable by the uniform
  # reciprocal model. Preserve its exact source and other rejected roles,
  # while independently accepted coefficient candidates remain in their roles.
  assert page.locator('#kitDualHybrid').is_disabled()
  page.locator('#kitBatchMin').fill('18');page.locator('#kitBatchMax').fill('40')
  page.locator('#kitDualFit').click(timeout=60000)
  page.wait_for_function("!document.querySelector('#kitDualExport').disabled",timeout=120000)
  page.locator('#kitDualKnown').check();page.locator('#kitDualPlane').fill('P1 and P2 characterized coax planes high band')
  assert page.locator('#kitDualModel').is_disabled() and page.locator('#kitDualHybrid').is_enabled()
  with page.expect_download() as d:page.locator('#kitDualExport').click()
  high=json.loads(Path(d.value.path()).read_text(encoding='utf-8'))
  modes=[bool(r['fit'] and r['fit']['accepted'] and r['holdout'] and r['holdout']['accepted'] and not r['diagnostic']) for r in high['results']]
  assert modes==[True,False,False,False,True,True,False],modes
  page.locator('#kitDualHybrid').click()
  page.wait_for_function("document.querySelector('#kitDualStatus').textContent.includes('3 個候選、4 個原始表徵')",timeout=120000)
  slots=['soltKnownShortP1','soltKnownShortP2','soltKnownLoadP1','soltKnownLoadP2','soltKnownOpenP1','soltKnownOpenP2','soltKnownThru']
  for field,r,is_model in zip(slots,high['results'],modes):
   f=page.locator('#'+field)
   if is_model:assert 'CalKit-model-'+r['slot'] in f.locator('option:checked').inner_text()
   else:assert f.input_value()==r['sourceId'],(field,r)
  assert page.locator('#soltKnownThru').input_value()==high['results'][6]['sourceId']
  assert page.locator('#soltMeasuredShortP1').input_value()==page.locator('#soltMeasuredShortP2').input_value()==''
  assert page.locator('#soltKitSave').is_disabled()
  assert '混合' in page.locator('#soltKitPlane').input_value()
  print('High-band hybrid original measured Thru and rejected roles retained; 3 candidate roles, 4 raw roles',flush=True)
  # Real independently characterized high-band Load. Browser writes a
  # source-hashed research job; native comparison ranks training only.
  page.locator('#kitKind').select_option('load');page.locator('#kitSource').select_option(hashlib.sha256(files['load'].read_bytes()).hexdigest())
  page.locator('#kitKnown').check();page.locator('#kitAutomaticSelectedBand').check();page.locator('#kitMin').fill('18');page.locator('#kitMax').fill('40')
  with page.expect_download() as d:page.locator('#kitLoadModelComparison').click()
  job_path=Path(tmp)/'load-model-comparison-job.json';d.value.save_as(job_path)
  job=json.loads(job_path.read_text());assert job['load_model_comparison'] and job['source']['sha256']==hashlib.sha256(files['load'].read_bytes()).hexdigest()
  output=Path(tmp)/'load-model-research';subprocess.run([sys.executable,str(ROOT/'tools/run_rf_job.py'),str(job_path),str(output)],check=True,timeout=180)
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
  page.locator('#kitKind').select_option('thru');page.locator('#kitSource').select_option(hashlib.sha256(files['thru'].read_bytes()).hexdigest())
  page.locator('#kitKnown').check();page.locator('#kitAutomaticSelectedBand').check();page.locator('#kitMin').fill('18');page.locator('#kitMax').fill('40')
  with page.expect_download() as d:page.locator('#kitThruModelComparison').click()
  thru_job=Path(tmp)/'thru-model-comparison-job.json';d.value.save_as(thru_job)
  job=json.loads(thru_job.read_text());assert job['thru_model_comparison'] and job['source']['sha256']==hashlib.sha256(files['thru'].read_bytes()).hexdigest()
  thru_out=Path(tmp)/'thru-model-research';subprocess.run([sys.executable,str(ROOT/'tools/run_rf_job.py'),str(thru_job),str(thru_out)],check=True,timeout=180)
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
  page.locator('#kitKind').select_option('short');page.locator('#kitSource').select_option(hashlib.sha256(offset_data).hexdigest())
  page.locator('#kitKnown').check();page.locator('#kitAutomaticSelectedBand').check()
  for lo,hi,expected_count,accepted in [('0.1','6',25,True),('18','40',89,False)]:
   page.locator('#kitMin').fill(lo);page.locator('#kitMax').fill(hi)
   with page.expect_download() as d:page.locator('#kitShortModelComparison').click()
   job_path=Path(tmp)/('short-model-'+lo+'.json');d.value.save_as(job_path)
   job=json.loads(job_path.read_text());assert job['short_model_comparison'] and job['source']['sha256']==hashlib.sha256(offset_data).hexdigest()
   out=Path(tmp)/('offset-model-'+lo);subprocess.run([sys.executable,str(ROOT/'tools/run_rf_job.py'),str(job_path),str(out)],check=True,timeout=180)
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
  # Optional full-grid minimax on the original characterized R&S offset-short.
  page.locator('#kitKind').select_option('short')
  page.locator('#kitSource').select_option(expected[1])
  page.locator('#kitMin').fill('0.1');page.locator('#kitMax').fill('6');page.locator('#kitLimit').fill('0.01')
  page.locator('#kitAutomaticMinimax').uncheck();page.locator('#kitDirectFit').click()
  with page.expect_download() as d:page.locator('#kitExport').click()
  original=json.loads(Path(d.value.path()).read_text(encoding='utf-8'))
  page.locator('#kitAutomaticMinimax').check();page.locator('#kitDirectFit').click()
  with page.expect_download() as d:page.locator('#kitExport').click()
  refined=json.loads(Path(d.value.path()).read_text(encoding='utf-8'))
  active=(offset.f>=1e8)&(offset.f<=6e9)
  numerical=float(np.max(abs(model(refined,offset.f[active])-offset.s[active])))
  assert abs(numerical-refined['maxError'])<1e-8
  assert refined['maxError']<=original['maxError'] and refined['searchEvidence']['refinement']['attempted']>0
  # Single-standard direct extraction independently checks reserved original
  # frequencies with the separately fitted training model, not the all-point fit.
  holdout=refined['frequencyHoldout']['evidence']
  assert refined['frequencyHoldout']['diagnostic'] is None and holdout
  f=offset.f[active]; withheld=f[np.arange(len(f))%3==1];withheld=withheld[withheld!=f[-1]]
  np.testing.assert_array_equal(holdout['validationFrequenciesHz'],withheld)
  prediction=float(np.max(abs(model(holdout['trainingModel'],withheld)-offset.s[np.searchsorted(offset.f,withheld)])))
  assert abs(prediction-holdout['validationMaxError'])<1e-8
  assert holdout['accepted']==(holdout['trainingModel']['accepted'] and prediction<=.01)
  assert '留出頻點驗證' in page.locator('#kitAutomaticStatus').text_content()
  assert refined['bandValidation']['independentPhysicalValidation']=='NOT_ESTABLISHED'

  page.locator('#kitAutomaticMinimax').uncheck();page.locator('#kitAutomaticOrder').check();page.locator('#kitDirectFit').click()
  with page.expect_download() as d:page.locator('#kitExport').click()
  order_result=json.loads(Path(d.value.path()).read_text(encoding='utf-8'))
  o=order_result['orderSelection'];h=order_result['frequencyHoldout']['evidence']
  sets=[set(o[k]) for k in ('trainingFrequenciesHz','selectionFrequenciesHz','outerHoldoutFrequenciesHz')]
  assert len(set.union(*sets))==len(f) and sum(map(len,sets))==len(f)
  assert set(h['validationFrequenciesHz'])==sets[2]
  scores=[]
  for c in o['candidates']:
   if c['validation'] is None:continue
   v=c['validation'];freq=np.array(v['validationFrequenciesHz'])
   assert set(freq)==sets[1]
   independent=float(np.max(abs(model(v['trainingModel'],freq)-offset.s[np.searchsorted(offset.f,freq)])))
   assert abs(independent-v['validationMaxError'])<1e-8
   scores.append((v['validationMaxError'],c['order']))
  assert len(scores)>=1 and min(scores)[1]==o['selectedOrder']
  withheld=np.array(h['validationFrequenciesHz']);outer=float(np.max(abs(model(h['trainingModel'],withheld)-offset.s[np.searchsorted(offset.f,withheld)])))
  assert abs(outer-h['validationMaxError'])<1e-8 and page.locator('#kitOrderEvidence tbody tr').count()==4
  print(json.dumps(dict(offset_short_minimax_before=original['maxError'],offset_short_minimax_after=refined['maxError'],independent_abcd_residual=numerical)),flush=True)
  browser.close()
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
 evidence=dict(dataset='pinned characterized coax standards OSLT direct browser',common_points=len(common),cases=cases,dual_cases=dual_cases,dual_common_points=dual['commonPoints'],physical_qualification='NOT_ESTABLISHED')
 (out/'kit-batch-browser.json').write_text(json.dumps(evidence,indent=2))
 print(json.dumps(evidence),flush=True)


