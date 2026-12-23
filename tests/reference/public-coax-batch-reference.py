"""Real METAS-traceable coax corpus from Hatab et al. SRM (2024).
Raw directional measurements, no switch untermination before conventional
12-term correction. Separate port reflect measurements supply only S11/S22.
Thru repeat holdout is repeatability, not independent hardware.
All known standards use exact common frequencies, never implicit interpolation.
"""
import csv,hashlib,io,json,subprocess,tempfile,urllib.request,urllib.parse,zipfile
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
  with urllib.request.urlopen(url,timeout=60) as response:data=response.read(8*1024*1024+1)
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
 def write_source(role,values,oracle=False):
  values=np.asarray(values);p=values.shape[1];assert values.shape==(len(common),p,p)
  path=Path(tmp)/(role+'.s'+str(p)+'p')
  with path.open('w') as stream:
   stream.write(('! Independent wave numerical oracle derived from external raw acquisitions; NOT measured data\n' if oracle else '! Exact-grid subset of pinned external measured/characterized observations\n')+'# Hz S RI R 50\n')
   for f,m in zip(common,values):stream.write(' '.join([format(f,'.17g'),*[format(x,'.17g') for z in m.T.flat for x in [z.real,z.imag]]])+'\n')
  paths.append(str(path));ids[role]=hashlib.sha256(path.read_bytes()).hexdigest();np.testing.assert_array_equal(rf.Network(str(path)).s,values)
 for j,role in enumerate(['Short','Load','Open']):
  write_source('Known'+role,known[:,j,None,None])
  for port in range(2):write_source('Measured'+role+'P'+str(port+1),meas[:,j,port,None,None])
 write_source('KnownThru',kt);write_source('MeasuredThru',train);write_source('Dut',duts[0]);write_source('Dut2',duts[1]);assert len(set(ids.values()))==len(ids)
 # Numerical oracle from independent wave formulation, NOT a physical reference.
 for j,raw in enumerate(duts):write_source('Oracle'+str(j),np.array([wave_correct(raw[i],terms[i]) for i in range(len(common))]),oracle=True)
 # The measured low-band subsets remain original acquisitions on exact
 # frequencies, independently extracted from the pinned corpus.
 low=(common>=1e8)&(common<=6e9);freq=common[low];low_paths=[];low_ids={}
 assert len(freq)>=12
 def low_source(role,values):
  values=np.asarray(values)[low];p=values.shape[1];path=Path(tmp)/('low-'+role+'.s'+str(p)+'p')
  with path.open('w') as stream:
   stream.write('! Exact low-band subset of pinned external raw data\n# Hz S RI R 50\n')
   for f,m in zip(freq,values):stream.write(' '.join([format(f,'.17g'),*[format(x,'.17g') for z in m.T.flat for x in [z.real,z.imag]]])+'\n')
  low_paths.append(str(path));low_ids[role]=hashlib.sha256(path.read_bytes()).hexdigest()
 for j,role in enumerate(['Short','Load','Open']):
  for port in range(2):low_source('Measured'+role+'P'+str(port+1),meas[:,j,port,None,None])
 low_source('MeasuredThru',train);low_source('Dut',duts[0])
 with sync_playwright() as pw:
  browser=pw.chromium.launch(args=['--no-sandbox']);page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri());page.locator('#file').set_input_files(paths);page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
  page.get_by_role('link',name='RF 分析',exact=True).click()
  if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
  page.locator('.analysis-launch [data-tool="-1"]').click()
  page.locator('#soltReflectMode').select_option('separate');page.locator('#soltStandardMode').select_option('known');page.locator('#soltIsolationMode').select_option('explicit-zero')
  for role in ['Short','Load','Open']:
   for port in [1,2]:
    page.locator('#soltKnown'+role+'P'+str(port)).select_option(ids['Known'+role]);name='Measured'+role+'P'+str(port);page.locator('#solt'+name).select_option(ids[name])
  for role in ['KnownThru','MeasuredThru','Dut']:page.locator('#solt'+role).select_option(ids[role])
  page.locator('#soltBatchDuts').select_option(ids['Dut2']);page.locator('#soltBatchRun').click();page.wait_for_function("document.querySelector('#soltBatchResults tbody')?.rows.length===2")
  comparison=[];residuals=[];corrected_runs=[]
  for j,raw in enumerate(duts):
   with page.expect_download() as dl:page.locator('#soltBatchS2p'+str(j)).click()
   f=Path(tmp)/('calibrated-'+str(j)+'.s2p');dl.value.save_as(f);actual=rf.Network(str(f));np.testing.assert_array_equal(actual.f,common);expected=np.array([wave_correct(raw[i],terms[i]) for i in range(len(common))]);np.testing.assert_allclose(actual.s,expected,rtol=1e-8,atol=1e-10);corrected_runs.append(expected);residuals.append(abs(actual.s-expected));comparison.append(dict(dut_source=ids['Dut' if j==0 else 'Dut2'],points=len(common),max_delta=float(np.max(abs(actual.s-expected))),same_thru_deviation=float(np.max(abs(actual.s-kt)))))
  # Validate batch comparison against independent solver outputs from actual raw
  # observations. These oracle files are not independent hardware evidence.
  for j in range(2):
   field=page.locator('#soltBatchReference'+str(j))
   assert ids['KnownThru'] not in field.locator('option').evaluate_all('(items)=>items.map(o=>o.value)')
   field.select_option(ids['Oracle'+str(j)])
  page.locator('#soltBatchVerifyTolerance').fill('1e-8');page.locator('#soltBatchVerifyEvidence').fill('Independent wave numerical oracle on the published raw acquisitions; not physical qualification')
  page.locator('#soltBatchVerifyRun').click()
  assert 'PASS' in page.locator('#soltBatchVerifyStatus').inner_text(),page.locator('#soltBatchVerifyStatus').inner_text()
  with page.expect_download() as dl:page.locator('#soltBatchVerifySummary').click()
  verification=list(csv.DictReader(io.StringIO(Path(dl.value.path()).read_text(encoding='utf-8-sig'))))
  assert len(verification)==2 and all(r['verdict']=='PASS' and int(r['valid'])==len(common) and float(r['max_abs_delta'])<=1e-8 for r in verification)
  for j in range(2):assert abs(float(verification[j]['max_abs_delta'])-comparison[j]['max_delta'])<1e-12
  with page.expect_download() as dl:page.get_by_text('逐項誤差 CSV',exact=True).click()
  matrix=list(csv.reader(io.StringIO(Path(dl.value.path()).read_text(encoding='utf-8-sig'))))[1:]
  assert len(matrix)==8
  for dut,label,n,total,peak,hz,rms,failed,tol,verdict in matrix:
   d=residuals[int(dut)-1][:,int(label[1])-1,int(label[2])-1]
   assert int(n)==int(total)==len(common) and int(failed)==0 and verdict=='PASS'
   np.testing.assert_allclose([float(peak),float(rms),d[list(common).index(float(hz))]],[max(d),np.sqrt(np.mean(d*d)),max(d)],rtol=0,atol=1e-12)
  split=len(common)//2
  page.locator('#soltVerifyBands').fill(f'{common[0]},{common[split-1]}\n{common[split]},{common[-1]}')
  assert page.locator('#soltBandJson').is_disabled()
  def band_report():
   page.locator('#soltBatchVerifyRun').click()
   with page.expect_download() as dl:page.locator('#soltBandJson').click()
   return json.loads(Path(dl.value.path()).read_text())
  page.get_by_text('獨立實體 DUT 證據檢查',exact=True).click()
  for i in ['0','1']:
   page.locator('#soltAuditKind'+i).select_option('repeat')
   for key in ['Serial','Reference']:page.locator('#soltAudit'+key+i).fill('same-coax-thru')
  report_bands=band_report()
  audit=report_bands['physicalEvidence']
  assert audit['classification']=='INSUFFICIENT_EVIDENCE' and not audit['physicalQualification']
  assert all('相同實體重測' in v['issues'] and '缺少獨立實測參考' in v['issues'] for v in audit['devices'])
  assert '相同實體重測' in page.locator('#soltAuditFindings').inner_text()
  page.locator('#soltAuditReference1').fill('mismatch')
  assert page.locator('#soltBandJson').is_disabled()
  assert 'DUT 與參考件識別碼缺漏或不符' in band_report()['physicalEvidence']['devices'][1]['issues']
  assert len(report_bands['devices'])==2 and page.locator('#soltBandResults tbody tr').count()==4
  for device in report_bands['devices']:
   assert [b['valid'] for b in device['bands']]==[split,len(common)-split]
   assert all(b['coverage']==1 and not b['runs'] and b['verdict']=='PASS' for b in device['bands'])
  # Negative control: compare the first acquisition with the other repeat.
  page.locator('#soltBatchReference0').select_option(ids['Oracle1'])
  rejected=band_report()['devices'][0]
  peaks=np.max(abs(corrected_runs[0]-corrected_runs[1]),axis=(1,2))
  assert rejected['verdict']=='FAIL' and max(peaks)>1e-8
  for b,idx in zip(rejected['bands'],[np.arange(split),np.arange(split,len(common))]):
   bad=idx[peaks[idx]>1e-8]
   blocks=[g for g in np.split(bad,np.flatnonzero(np.diff(bad)>1)+1) if len(g)]
   assert b['failed']==len(bad)
   assert [(r['startHz'],r['endHz'],r['points']) for r in b['runs']]==[(common[g[0]],common[g[-1]],len(g)) for g in blocks]
  page.locator('#soltBatchReference0').select_option(ids['Oracle0'])
  print('BATCH_VERIFICATION '+json.dumps(verification),flush=True)
  page.locator('#soltBatchVerifyTolerance').fill('1e-7');assert page.locator('#soltBatchVerifySummary').is_disabled() and not page.locator('#soltResidualMatrix tr').count()
  page.locator('#soltBatchPlot1').click();assert page.locator('#soltPreview').is_visible();page.locator('#soltBatchDuts').select_option([]);assert page.locator('#soltBatchResults tbody').count()==0
  # One-click transfer of both the original data-based set and the fitted
  # coefficient set. Explicit shared standards confirmation is required.
  page.locator('#file').set_input_files(low_paths)
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
  for kind,role in [('open','Open'),('short','Short'),('load','Load'),('thru','Thru')]:
   page.locator('#kitBatch'+kind).select_option(ids['Known'+role])
  page.locator('#kitBatchKnown').check()
  page.locator('#kitReuseBothPorts').check();page.locator('#kitTransferPlane').fill('Shared characterized coax standard reference plane; raw acquisitions distinct')
  page.locator('#kitTransferRaw').click()
  assert page.locator('#soltKnownOpenP1').input_value()==ids['KnownOpen']
  assert page.locator('#soltKnownOpenP2').input_value()==ids['KnownOpen']
  assert page.locator('#soltDut').input_value()==ids['Dut']
  for role in ['Short','Load','Open']:
   for port in [1,2]:
    name='Measured'+role+'P'+str(port);page.locator('#solt'+name).select_option(low_ids[name])
  page.locator('#soltMeasuredThru').select_option(low_ids['MeasuredThru'])
  # Wider original raw DUT with partial coverage by all driven standards.
  page.locator('#soltCoverageCheck').click()
  assert f'共同 {len(freq)} / {len(common)} 個精確頻點' in page.locator('#soltCoverageStatus').inner_text()
  assert page.locator('#soltDut').input_value()==ids['Dut']
  page.locator('#soltCoverageCreate').click()
  page.wait_for_function("document.querySelector('#soltCoverageStatus').textContent.startsWith('已選取') && !document.querySelector('main > .bar').inert")
  derived_id=page.locator('#soltDut').input_value();assert derived_id!=ids['Dut']
  assert page.locator('#soltDut option[value="'+ids['Dut']+'"]').count()==1
  assert page.locator('#soltMeasuredGrid').input_value()=='exact-subset' and page.locator('#soltKnownGrid').input_value()=='exact-subset'
  page.get_by_role('link',name='資料與專案',exact=True).click()
  with page.expect_download() as dl:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
  derived_path=Path(tmp)/'exact-original-subset.s2p';dl.value.save_as(derived_path)
  derived=rf.Network(str(derived_path));np.testing.assert_array_equal(derived.f,freq);np.testing.assert_array_equal(derived.s,duts[0][low])
  assert hashlib.sha256(derived_path.read_bytes()).hexdigest()==derived_id and ids['Dut'] in derived_path.read_text()
  page.get_by_role('link',name='RF 分析',exact=True).click()
  if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
  page.locator('.analysis-launch [data-tool="-1"]').click()
  with page.expect_download() as dl:page.locator('#soltS2p').click()
  subset_path=Path(tmp)/'exact-subset-corrected.s2p';dl.value.save_as(subset_path);subset=rf.Network(str(subset_path))
  subset_ref=np.array([wave_correct(duts[0][i],terms[i]) for i in np.flatnonzero(low)])
  np.testing.assert_array_equal(subset.f,freq);np.testing.assert_allclose(subset.s,subset_ref,rtol=1e-8,atol=1e-10)
  print('EXACT_DUT_COVERAGE '+json.dumps(dict(original=len(common),retained=len(freq),omitted=len(common)-len(freq),raw_RI_identical=True,max_delta=float(np.max(abs(subset.s-subset_ref))))),flush=True)
  page.locator('#soltDut').select_option(low_ids['Dut'])
  page.locator('#kitBatchSelectedBand').check();page.locator('#kitBatchMin').fill('0.1');page.locator('#kitBatchMax').fill('6')
  page.locator('#kitBatchDirect').click();page.wait_for_function("!document.querySelector('#kitBatchExport').disabled",timeout=120000)
  with page.expect_download() as dl:page.locator('#kitBatchExport').click()
  fit=json.loads(Path(dl.value.path()).read_text());assert fit['accepted'],fit
  by_kind={v['kind']:v['summary'] for v in fit['results']}
  fitted=np.stack([model(by_kind[k],freq)[:,0,0] for k in ['short','load','open']],axis=1)
  fitted_thru=model(by_kind['thru'],freq)
  assert not page.locator('#kitTransferModel').is_disabled()
  page.locator('#kitTransferModel').click()
  page.wait_for_function("document.querySelector('#soltKitPlane').value.startsWith('候選係數模型') && !document.querySelector('main > .bar').inert",timeout=120000)
  assert page.locator('#soltKnownOpenP1').input_value()!=ids['KnownOpen']
  assert page.locator('#soltKnownOpenP1').input_value()==page.locator('#soltKnownOpenP2').input_value()
  assert page.locator('#soltDut').input_value()==low_ids['Dut'] and page.locator('#soltIsolationMode').input_value()=='explicit-zero'
  assert page.locator('#soltKitSave').is_disabled()
  with page.expect_download() as dl:page.locator('#soltS2p').click()
  dest=Path(tmp)/'model-assisted.s2p';dl.value.save_as(dest);actual=rf.Network(str(dest));np.testing.assert_array_equal(actual.f,freq)
  measured=meas[low];training=train[low];raw=duts[0][low]
  fit_terms=[wave_fit_thru(fitted_thru[i],training[i],dict(forward=mobius_solve(fitted[i],measured[i,:,0]),reverse=mobius_solve(fitted[i],measured[i,:,1])),dict(forward=0j,reverse=0j)) for i in range(len(freq))]
  expected=np.array([wave_correct(raw[i],fit_terms[i]) for i in range(len(freq))]);np.testing.assert_allclose(actual.s,expected,rtol=1e-8,atol=1e-10)
  model_comparison=dict(points=len(freq),max_delta=float(np.max(abs(actual.s-expected))),same_thru_deviation=float(np.max(abs(actual.s-kt[low]))),raw_characterized_same_thru_deviation=float(np.max(abs(np.array([wave_correct(raw[i],terms[k]) for i,k in enumerate(np.flatnonzero(low))])-kt[low]))),scope='candidate models derived from characterized standard; separate raw repeat holdout; not independent hardware')
  assert model_comparison['max_delta']<=1e-8
  print('MODEL_ASSISTED_SOLT '+json.dumps(model_comparison),flush=True)
  assert not errors,errors;browser.close()
 report=dict(revision=REV,files=meta,scope='Two distinct raw Thru acquisitions held out from fit on third acquisition; same physical Thru, zero isolation assumed; independent wave numerical reference, no physical qualification',duts=comparison,model_assisted=model_comparison,points=sum(x['points'] for x in comparison),max_delta=max(x['max_delta'] for x in comparison));assert report['max_delta']<=1e-8
 (ROOT/'public-coax-batch-report.json').write_text(json.dumps(report,indent=2,allow_nan=False));print(json.dumps({k:v for k,v in report.items() if k!='files'}),flush=True)

