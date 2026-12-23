"""Real METAS-traceable coax corpus from Hatab et al. SRM (2024).
Raw directional measurements, no switch untermination before conventional
12-term correction. Separate port reflect measurements supply only S11/S22.
Thru repeat holdout is repeatability, not independent hardware.
All known standards use exact common frequencies, never implicit interpolation.
"""
import hashlib,io,json,subprocess,tempfile,urllib.request,urllib.parse,zipfile
from pathlib import Path
import numpy as np
import skrf as rf
from calibration_wave_reference import mobius_solve,mobius_correct,wave_fit_thru,wave_correct
ROOT=Path(__file__).resolve().parents[2]
REV='0141813e80e4376f3129e9cd9efb169f536cc944'
FILES={"open_p1.zip":"dfc5aea9e9052a22549d46c41cd3d92c38826e2f","open_p2.zip":"1d5a2a8b27306bcc80af300ef08f8c37f7892645","short_p1.zip":"981755b9d8fe1541c2645bb0658e4d4aef9f6b90","short_p2.zip":"11ccc1a2c14177d87531a70713a2b064658d1a1d","match_p1.zip":"e618063eb83745025613df23e21b1eddb0ec2b2d","match_p2.zip":"ae05b1d7a93664b841f178bcde009b37ee94b074","mismatch_p1.zip":"3dee703f38966960385e354c9a9b8a61d6641d3a","mismatch_p2.zip":"d2775c4dc44c083ba61322df15bc6f011738aaa3","offsetshort_p1.zip":"5344a0166585ecd93e5983b0200c825384284b06","offsetshort_p2.zip":"46fd1d25e5de8d0ca99e5486aa9e6d42de4fb6c1","thru.zip":"b7691347f1df68fd1fc3f5237aadba4b9c2e1e78","open(f)_101165.s1p":"df0b62dd407c24cf167f39791b75c488bcdc56dd","short(f)_101180.s1p":"a94ed915f2fe98e5546f951f63b71252b28ee3de","match(f)_101170.s1p":"27dd4b4bec611629c2fcf46490fef436565ec41b","Thru(ff)_101504.s2p":"643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6","MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p":"52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0","OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p":"0620702ec0781114fd76e33ac77473a90b9b5970"}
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
 verification=np.stack([np.stack([take(nets[r+'_p1.zip'])[:,0,0],take(nets[r+'_p2.zip'])[:,1,1]],axis=1) for r in ['mismatch','offsetshort']],axis=1)
 cases=[dict(known=[c(x) for x in known[i]],measured=[[c(z) for z in row] for row in meas[i]],knownThru=mat(kt[i]),measuredThru=mat(mt[i]),hold=mat(hold[i]),verification=[[c(z) for z in row] for row in verification[i]]) for i in range(len(common))]
 js="""const fs=require('node:fs'),{solveOnePort,correctOnePort}=require('./build/packages/calibration/one-port'),{solveKnownThru,correctTwelveTerm}=require('./build/packages/calibration/twelve-term');const z={re:0,im:0};process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>{const out={};try{const f=solveOnePort(q.known,q.measured.map(r=>r[0])),r=solveOnePort(q.known,q.measured.map(r=>r[1]));out.sol=q.verification.map(v=>[correctOnePort(v[0],f.terms),correctOnePort(v[1],r.terms)]);try{const t=solveKnownThru(f.terms,r.terms,q.knownThru,q.measuredThru,{forward:z,reverse:z});out.solt=correctTwelveTerm(q.hold,t);}catch(e){out.solt_refused=e.message;}}catch(e){out.sol_refused=e.message;}return out;})));"""
 got=json.loads(subprocess.run(['node','-e',js],cwd=ROOT,input=json.dumps(cases),text=True,capture_output=True,check=True).stdout)
 # Exercise the actual separate-S1P sweep on the same external observations.
 # Extract driven channels, never synthesize missing transmission observations.
 js_sweep=r"""const fs=require('node:fs'),{calibrateSeparateSoltBatch}=require('./build/packages/calibration/solt-sweep');const x=JSON.parse(fs.readFileSync(0,'utf8')),f=Float64Array.from(x.frequencies),q=x.cases;const net=(id,p,values)=>({sourceId:id,ports:p,waveDef:'power',z0:Array.from({length:p},()=>({re:50,im:0})),freqHz:f,data:Float64Array.from(values.flatMap(v=>v.flatMap(z=>[z.re,z.im]))),mask:new Uint8Array(f.length*p*p).fill(1)});const known=[0,1,2].map(j=>{const n=net('known-'+j,1,q.map(v=>[v.known[j]]));return [n,n]});const measured=[0,1,2].map(j=>[0,1].map(p=>net('measured-'+j+'-'+p,1,q.map(v=>[v.measured[j][p]]))));const thru=key=>net(key,2,q.map(v=>v[key].flat()));const rows=[...calibrateSeparateSoltBatch({known,measured,knownThru:thru('knownThru'),measuredThru:thru('measuredThru'),duts:[thru('hold')],isolation:{kind:'explicit-zero'}})].map(v=>v.rows[0]);process.stdout.write(JSON.stringify(rows));"""
 sweep=json.loads(subprocess.run(['node','-e',js_sweep],cwd=ROOT,input=json.dumps(dict(frequencies=common.tolist(),cases=cases)),text=True,capture_output=True,check=True).stdout)
 assert len(sweep)==len(common)
 sol_error=[];solt_error=[];repeat_deviation=[];rows=[];sweep_error=[]
 freq=rf.Frequency.from_f(common,unit='hz')
 # Independent scikit-rf three-standard SOL calibration, each physical port.
 refs=[];sol_calibrations=[]
 for port in range(2):
  cal=rf.OnePort(ideals=[rf.Network(frequency=freq,s=known[:,j,None,None],z0=50) for j in range(3)],measured=[rf.Network(frequency=freq,s=meas[:,j,port,None,None],z0=50) for j in range(3)])
  cal.run();sol_calibrations.append(cal);refs.append(np.stack([cal.apply_cal(rf.Network(frequency=freq,s=verification[:,j,port,None,None],z0=50)).s[:,0,0] for j in range(2)],axis=1))
 refs=np.stack(refs,axis=2)
 for i,q in enumerate(got):
  row=dict(frequency_Hz=float(common[i]),result=q)
  if 'sol' in q:
   a=arr(q['sol']);np.testing.assert_allclose(a,refs[i],rtol=1e-8,atol=1e-10)
   f=mobius_solve(known[i],meas[i,:,0]);r=mobius_solve(known[i],meas[i,:,1])
   wave=np.array([[mobius_correct(x[0],f),mobius_correct(x[1],r)] for x in verification[i]])
   np.testing.assert_allclose(a,wave,rtol=1e-8,atol=1e-10);err=float(np.max(np.abs(a-refs[i])));sol_error.append(err);row['sol_max_error']=err
   if 'solt' in q:
    t=wave_fit_thru(kt[i],mt[i],dict(forward=f,reverse=r),dict(forward=0j,reverse=0j));expected=wave_correct(hold[i],t);actual=arr(q['solt']['value'])
    np.testing.assert_allclose(actual,expected,rtol=1e-8,atol=1e-10)
    sr=sweep[i];assert sr['status']=='ok' and sr['frequencyHz']==common[i] and sr['index']==i
    sv=arr(sr['corrected']);np.testing.assert_allclose(sv,expected,rtol=1e-8,atol=1e-10);sweep_error.append(float(np.max(np.abs(sv-expected))))
    err=float(np.max(np.abs(actual-expected)));solt_error.append(err);repeat_deviation.append(float(np.max(np.abs(actual-kt[i]))));row['solt_max_error']=err
  if 'solt' not in q:assert sweep[i]['status']=='invalid'
  row['separate_s1p_sweep']=sweep[i];rows.append(row)
 # Characterized verification standards may be on different grids; only
 # exact intersections are compared, and absence is explicitly reported.
 nominal={}
 for j,name in enumerate(['MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p','OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p']):
  n=nets[name];deviations=[]
  for i,q in enumerate(got):
   if 'sol' not in q:continue
   ix=np.searchsorted(n.f,common[i])
   if ix<len(n) and n.f[ix]==common[i] and n.z0[ix,0]==50:deviations.extend(abs(zc(z)-n.s[ix,0,0]) for z in q['sol'][j])
  nominal[name]=dict(compared=len(deviations),max_deviation=float(max(deviations)) if deviations else None)
 report=dict(source='Hatab et al. SRM 2024 coaxial raw corpus',revision=REV,files=meta,frequency_points=len(common),start_Hz=float(common[0]),stop_Hz=float(common[-1]),sol_accepted=len(sol_error),sol_max_reference_error=max(sol_error,default=None),solt_repeat_accepted=len(solt_error),separate_s1p_sweep_accepted=len(sweep_error),separate_s1p_sweep_max_wave_error=max(sweep_error,default=None),solt_repeat_max_wave_error=max(solt_error,default=None),solt_repeat_max_standard_deviation=max(repeat_deviation,default=None),nominal_holdout=nominal,isolation='explicit-zero assumption, no isolation measurement',scope='raw repeat means; separate driven reflect channels; SOLT independent repeat of same thru, no independent full two-port DUT qualification',rows=rows)
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'coax-raw-solt-reference.json').write_text(json.dumps(report,indent=2,allow_nan=False))
 print(json.dumps({k:v for k,v in report.items() if k not in ['files','rows']}),flush=True)

 # Exercise browser on the same real observations. Subset and serialize the
 # measured repeat means and driven channels; do not generate missing S terms.
 # These files are derived representations of the pinned raw observations.
 from playwright.sync_api import sync_playwright
 import os,csv,time
 paths=[];ids={}
 def write_source(role,values):
  values=np.asarray(values);p=values.shape[1];assert values.shape==(len(common),p,p)
  path=Path(tmp)/(role+'.s'+str(p)+'p')
  with path.open('w') as stream:
   stream.write('! Exact-grid subset of published measurements or characterized standard\n# Hz S RI R 50\n')
   for f,m in zip(common,values):
    stream.write(' '.join([format(f,'.17g'),*[format(x,'.17g') for z in m.T.flat for x in [z.real,z.imag]]])+'\n')
  paths.append(str(path));ids[role]=hashlib.sha256(path.read_bytes()).hexdigest()
  np.testing.assert_array_equal(rf.Network(str(path)).s,values)
 for j,role in enumerate(['Short','Load','Open']):
  write_source('Known'+role,known[:,j,None,None])
  for port in range(2):write_source('Measured'+role+'P'+str(port+1),meas[:,j,port,None,None])
 write_source('KnownThru',kt);write_source('MeasuredThru',mt);write_source('Dut',hold)
 batch_train=take(repeats['thru.zip'][0]);batch_hold=take(repeats['thru.zip'][1]);write_source('BatchTrain',batch_train);write_source('BatchHold',batch_hold)
 # Numerical-only oracle of the same original repeated Thru observation.
 # NOT an independently characterized physical DUT. This tests UI data flow.
 oracle=np.array([wave_correct(hold[i],wave_fit_thru(kt[i],mt[i],dict(forward=mobius_solve(known[i],meas[i,:,0]),reverse=mobius_solve(known[i],meas[i,:,1])),dict(forward=0j,reverse=0j))) for i in range(len(common))])
 write_source('IndependentNumericalOracle',oracle)
 # Independent Mobius SVD reference of the actual measured mismatch.
 # This numerical oracle is not independent physical characterization.
 sol_oracle=np.array([mobius_correct(verification[i,0,0],mobius_solve(known[i],meas[i,:,0])) for i in range(len(common))])
 write_source('IndependentSolNumericalOracle',sol_oracle[:,None,None])

 # Direct mature SOL/SOLT path uses the same pinned physical observations,
 # original characterized grids and mature two_port_reflect adapter.
 import sys
 sys.path.insert(0,str(ROOT/'tools'))
 from calibration_engine import solve as mature_solve
 from native_coefficient_reference import compare_coefficients,compare_wave_coefficients
 def sp(role):return str(Path(tmp)/(role+'.s1p'))
 for port in (1,2):write_source('IndependentMismatchP'+str(port),verification[:,0,port-1,None,None])
 native={}
 for port in (1,2):
  cfg=dict(method='sol',dut=sp('IndependentMismatchP'+str(port)),measured=[sp('Measured'+r+'P'+str(port)) for r in ['Short','Load','Open']],
           known=[str(Path(tmp)/k) for k in keys],known_grid='exact-subset',
           known_standard_evidence='Published characterized METAS SRM standards',
           reference_plane_evidence='Original measured connector reference')
  a,b=mature_solve(cfg);np.testing.assert_allclose(a.s[:,0,0],refs[:,0,port-1],rtol=1e-8,atol=1e-10)
  assert all(b['valid']);independent_terms=[mobius_solve(known[i],meas[i,:,port-1]) for i in range(len(common))]
  native['sol_p'+str(port)]=dict(points=len(a),max_reference_difference=float(np.max(abs(a.s[:,0,0]-refs[:,0,port-1]))),coefficient_max_delta=compare_coefficients(b,sol_calibrations[port-1]),independent_wave_coefficient_delta=compare_wave_coefficients(b,independent_terms,1))
 # Independent repeated acquisitions of the actual excluded mismatch and
 # offset-short, with the same SOL standard means. No generated noise.
 from repeatability_analysis import run as repeat_analysis
 repeat_study=[]
 for port in (1,2):
  for kind in ('mismatch','offsetshort'):
   raw_repeats=repeats[kind+'_p'+str(port)+'.zip']
   # Corpus may contain more than the CLI capacity; predeclare first 32.
   raw_repeats=raw_repeats[:32]
   repeat_paths=[];repeat_oracle=[];raw_matrix=[]
   for i,net in enumerate(raw_repeats):
    role='PhysicalRepeat'+kind+'P'+str(port)+'N'+str(i)
    s=take(net)[:,port-1,port-1,None,None]
    write_source(role,s)
    paths.pop();ids.pop(role)
    repeat_paths.append(sp(role));raw_matrix.append(s)
    repeat_oracle.append(sol_calibrations[port-1].apply_cal(rf.Network(frequency=freq,s=s,z0=50)).s)
   repeat_config=dict(method='sol',measured=[sp('Measured'+r+'P'+str(port)) for r in ['Short','Load','Open']],
       known=[str(Path(tmp)/k) for k in keys],known_grid='exact-subset',
       known_standard_evidence='Published characterized METAS SRM standards',
       reference_plane_evidence='Original measured connector reference')
   study_cfg=dict(calibration=repeat_config,dut_repeats=repeat_paths,
       acquisition_evidence='Published separate acquisitions of excluded reflect standard, same calibration standard means',
       max_pairwise_complex_delta=0.01)
   study=repeat_analysis(study_cfg)
   assert study['acquisitions']==len(raw_repeats) and study['jointly_valid']==len(common)
   independent=np.asarray(repeat_oracle)
   expected_peak=np.maximum.reduce([abs(independent[i]-independent[j]) for i in range(len(independent)) for j in range(i)])
   np.testing.assert_allclose(np.asarray([r['corrected_pairwise_max'] for r in study['rows']]),expected_peak,rtol=1e-8,atol=1e-12)
   expected_rms=np.sqrt(np.mean(abs(independent-independent.mean(axis=0))**2,axis=0))
   np.testing.assert_allclose(np.asarray([r['corrected_rms_about_mean'] for r in study['rows']]),expected_rms,rtol=1e-8,atol=1e-12)
   raw_matrix=np.asarray(raw_matrix)
   raw_peak=np.maximum.reduce([abs(raw_matrix[i]-raw_matrix[j]) for i in range(len(raw_matrix)) for j in range(i)])
   np.testing.assert_allclose(np.asarray([r['raw_pairwise_max'] for r in study['rows']]),raw_peak,rtol=1e-8,atol=1e-12)
   assert not study['physical_qualification']
   if port==1 and kind=='mismatch':
    try:
     repeat_analysis(dict(study_cfg,dut_repeats=[repeat_paths[0]]*2))
    except ValueError as exc:
     assert 'duplicates' in str(exc)
    else:
     raise AssertionError('Duplicate acquisition accepted')
   repeat_study.append(dict(port=port,kind=kind,result=study))
 (out/'coax-physical-dut-repeatability.json').write_text(json.dumps(dict(revision=REV,files=meta,cases=repeat_study),indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='coax physical excluded DUT repeatability',cases=[
     dict(port=c['port'],kind=c['kind'],**{k:v for k,v in c['result'].items() if k in
         ('acquisitions','points','passed','raw_max_pairwise_complex_delta','corrected_max_pairwise_complex_delta','full_pass')})
     for c in repeat_study])),flush=True)
 # Verify the comparison tool on real excluded characterized reflection
 # standards. Two ports x two separate physical holdouts, fixed settings
 # chosen before DUT comparison. The trial offset is NOT manufacturer data.
 from compare_kit_calibration import run as compare_kit
 subprocess.run([sys.executable,'-m','unittest','discover','-s',str(ROOT/'tools'),
                 '-p','test_compare_kit_calibration.py'],cwd=ROOT,check=True)
 kit_trials=[]
 selected_grid=common[(common>=1e8)&(common<=6e9)]
 assert len(selected_grid)>=8
 band=[float(selected_grid[0]),float(selected_grid[-1])]
 holdout_names=['MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p',
                'OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p']
 for h,holdout_name in enumerate(holdout_names):
  for port in (1,2):
   role='KitHoldout'+str(h)+'P'+str(port)
   write_source(role,verification[:,h,port-1,None,None])
   cfg_kit=dict(method='sol',dut=sp(role),
        measured=[sp('Measured'+r+'P'+str(port)) for r in ['Short','Load','Open']],
        known=[str(Path(tmp)/k) for k in keys],known_grid='exact-subset',
        band_hz=band,known_standard_evidence='Published characterized METAS SRM standards',
        reference_plane_evidence='Original measured connector reference',
        verification=dict(reference=str(Path(tmp)/holdout_name),grid_policy='exact-overlap',
            characterization_evidence='Published characterized excluded reflection standard',
            reference_plane_evidence='Original connector reference; physical plane equivalence not independently certified',
            max_abs_s_error=0.01))
   fits={}
   for j,kind in enumerate(('short','load','open')):
    fits['known_'+str(j)]=dict(kind=kind,source=str(Path(tmp)/keys[j]),
        characterization_evidence='Published METAS characterized standard',
        reference_plane_evidence='Published connector reference',
        band_hz=band,max_abs_s_error=0.01,
        offset_ps_loss_gohm_s_z0=[19.,0.5,50.],
        fixed_offset_evidence='Research trial from existing reference_kit_fit.py; NOT independently established physical offset')
    if kind!='load':fits['known_'+str(j)]['order']=3
   trial=compare_kit(dict(calibration=cfg_kit,fits=fits,max_calibration_delta=0.01,diagnose_standard_impact=True))
   trial['holdout_name']=holdout_name;trial['port']=port
   trial['scope']='Research trial offset only; distinct characterized reflection holdout; no manufacturer parameter or physical qualification claim'
   assert trial['status'] in ('pass','fit-refused','comparison-failed')
   assert trial['physical_qualification'] is False
   assert trial['data_based']['verification']['compared']>0
   if trial['coefficient_based'] is not None:
    assert trial['comparison']['points']==len(selected_grid)
    assert trial['coefficient_based']['verification']['reference_sha256']==trial['data_based']['verification']['reference_sha256']
   assert len(trial['standard_impact']['cases'])==3
   coverage=trial['verification_coverage']['data_based']
   assert coverage['points']==len(selected_grid)
   assert coverage['compared']==trial['data_based']['verification']['compared']
   # Predeclare the exact reference intersection from frequency metadata,
   # independently of DUT residuals. Retain the original full-band trial.
   exact_indices=np.flatnonzero((common>=band[0])&(common<=band[1])&
                                 np.isin(common,nets[holdout_name].f))
   assert len(exact_indices)>0
   exact_cfg=dict(cfg_kit,original_sample_indices=exact_indices.tolist(),
       sample_selection_evidence='Exact frequency intersection of original measured and published characterized holdout; no residual-based selection')
   exact_trial=compare_kit(dict(calibration=exact_cfg,fits=fits,max_calibration_delta=0.01))
   assert exact_trial['data_based']['original_indices']==exact_indices.tolist()
   assert exact_trial['verification_coverage']['data_based']['uncompared']==0
   assert exact_trial['data_based']['source_sha256']==trial['data_based']['source_sha256']
   baseline_lookup={idx:i for i,idx in enumerate(trial['data_based']['original_indices'])}
   baseline_rows=[baseline_lookup[i] for i in exact_indices]
   if all(exact_trial['data_based']['valid']) and all(trial['data_based']['valid'][i] for i in baseline_rows):
    np.testing.assert_allclose(np.asarray(exact_trial['data_based']['corrected_ri']),
       np.asarray(trial['data_based']['corrected_ri'])[baseline_rows],rtol=1e-10,atol=1e-12)
   if exact_trial['coefficient_based'] is not None:
    assert exact_trial['verification_coverage']['coefficient_based']['uncompared']==0
    assert exact_trial['comparison']['points']==len(exact_indices)
   trial['exact_reference_subset']=dict(selected_original_indices=exact_indices.tolist(),
       full_band_points=len(selected_grid),excluded_band_points=len(selected_grid)-len(exact_indices),
       status=exact_trial['status'],data_based=exact_trial['verification_coverage']['data_based'],
       coefficient_based=exact_trial['verification_coverage']['coefficient_based'],
       comparison=exact_trial['comparison'],
       scope='Only predeclared exact covered original points; does not qualify excluded frequencies')
   # Existing mature corpus uses a zero-delay Load trial. Compare it with
   # the previous 19 ps research assumption without choosing a winner using DUT.
   alternate_fits={k:dict(v) for k,v in fits.items()}
   alternate_fits['known_1']=dict(alternate_fits['known_1'],
       offset_ps_loss_gohm_s_z0=[0.,0.5,50.],
       fixed_offset_evidence='Predeclared zero-delay Load research trial from reference_mature_calibration.py; not manufacturer offset')
   alternate=compare_kit(dict(calibration=exact_cfg,fits=alternate_fits,max_calibration_delta=0.01))
   assert alternate['data_based']['source_sha256']==exact_trial['data_based']['source_sha256']
   trial['zero_delay_load_trial']=dict(status=alternate['status'],
       fit_reports=alternate['fit_reports'],verification_coverage=alternate['verification_coverage'],
       comparison=alternate['comparison'],
       scope='Fixed alternative model assumption; no DUT-based selection or independent offset evidence')
   if h==0 and port==1:
    for bad in ([True],[int(exact_indices[0])]*2,[-1],[len(common)],[]):
     try:
      mature_solve(dict(exact_cfg,original_sample_indices=bad))
     except ValueError:
      pass
     else:
      raise AssertionError('Invalid original sample selection accepted')
   # Development hypothesis from earlier independent substitution diagnostics.
   # Retain the actual characterized Load and only replace Open/Short.
   # Keep all results; never promote the hybrid to physical qualification.
   bundle=Path(tmp)/('hybrid-kit-'+str(h)+'-'+str(port))
   hybrid=compare_kit(dict(calibration=exact_cfg,
       fits={k:v for k,v in fits.items() if k!='known_1'},
       data_based_roles=['known_1'],max_calibration_delta=0.01),export_directory=bundle)
   if hybrid['status']=='pass':
    assert bundle.is_dir()
    packed=json.loads((bundle/'candidate-kit.json').read_text(encoding='utf-8'))
    assert packed['physical_qualification'] is False
    assert packed['frequency_Hz']==hybrid['data_based']['frequency_Hz']
    assert packed['original_indices']==exact_indices.tolist()
    assert len(packed['standards'])==3
    assert {r['role'] for r in packed['standards']}=={'known_0','known_1','known_2'}
    assert hashlib.sha256((bundle/'candidate-kit.json').read_bytes()).hexdigest()==hybrid['candidate_kit_export']['manifest_sha256']
    replay=dict(exact_cfg,known_grid='exact-subset')
    replay['known']=[]
    for rec in packed['standards']:
     role=rec['role'];p=bundle/rec['source']['path']
     digest=hashlib.sha256(p.read_bytes()).hexdigest()
     assert digest==rec['source']['sha256']==hybrid['coefficient_based']['source_sha256'][role]
     if role=='known_1':
      assert digest==hybrid['data_based']['source_sha256'][role]
      assert p.read_bytes()==(Path(tmp)/keys[1]).read_bytes()
     replay['known'].append(dict(path=str(p),sha256=digest))
    replay_net,replay_report=mature_solve(replay)
    assert replay_report['source_sha256']==hybrid['coefficient_based']['source_sha256']
    assert replay_report['verification']['full_pass']
    np.testing.assert_array_equal(replay_report['corrected_ri'],hybrid['coefficient_based']['corrected_ri'])
    # Exercise the supported import path, not a manually assembled kit.
    imported={k:v for k,v in exact_cfg.items() if k!='known'}
    imported['candidate_kit']=dict(path=str(bundle/'candidate-kit.json'),
        sha256=hybrid['candidate_kit_export']['manifest_sha256'])
    imported_net,imported_report=mature_solve(imported)
    np.testing.assert_array_equal(imported_net.s,replay_net.s)
    assert imported_report['source_sha256']==replay_report['source_sha256']
    provenance=imported_report['candidate_kit_provenance']
    assert provenance['physical_qualification'] is False
    assert provenance['standard_roles']==hybrid['standard_model_roles']
    # Refuse unverified frequencies and manifest tampering; these are
    # software-boundary checks on real measured files, not accuracy data.
    bad=dict(imported,candidate_kit=dict(imported['candidate_kit'],sha256='0'*64))
    try:
     mature_solve(bad)
    except ValueError as exc:
     assert 'manifest SHA-256 mismatch' in str(exc)
    else:
     raise AssertionError('Changed candidate manifest accepted')
    outside=np.setdiff1d(np.flatnonzero((common>=band[0])&(common<=band[1])),exact_indices)
    if len(outside):
     bad=dict(imported,original_sample_indices=[int(outside[0])])
     try:
      mature_solve(bad)
     except ValueError as exc:
      assert 'outside candidate kit validated scope' in str(exc)
     else:
      raise AssertionError('Out-of-scope candidate frequency accepted')
    retained_path=bundle/'standard-01.s1p'
    retained_bytes=retained_path.read_bytes()
    try:
     retained_path.write_bytes(retained_bytes+b'\n! changed\n')
     try:
      mature_solve(imported)
     except ValueError as exc:
      assert 'Source SHA-256 mismatch' in str(exc)
     else:
      raise AssertionError('Modified retained Load accepted')
    finally:
     retained_path.write_bytes(retained_bytes)

   else:
    assert not bundle.exists() and 'candidate_kit_export' not in hybrid
   assert hybrid['candidate_model_mode']=='hybrid'
   assert hybrid['standard_model_roles']['known_1']=='data-based'
   assert set(hybrid['fit_reports'])=={'known_0','known_2'}
   assert not hybrid['physical_qualification']
   if hybrid['coefficient_based'] is not None:
    assert hybrid['coefficient_based']['source_sha256']['known_1']==hybrid['data_based']['source_sha256']['known_1']
   trial['hybrid_load_retained']=dict(status=hybrid['status'],
       model_roles=hybrid['standard_model_roles'],candidate_kit_export=hybrid.get('candidate_kit_export'),
       verification_coverage=hybrid['verification_coverage'],comparison=hybrid['comparison'],
       scope='Development comparison based on prior diagnostic results; not a fresh independent hardware qualification')
   # The documented PXIe complex Arbitrary Impedance fields describe the
   # same constant complex termination, not a new fit. Verify on original
   # characterized data, without claiming a particular instrument was tested.
   if h==0 and port==1:
    from characterize_cal_kit import fit as fit_instrument_profile, PXIE_LOAD_PROFILE
    load_cfg=dict(fits['known_1'])
    original_load,original_entry=fit_instrument_profile(load_cfg)
    profile_cfg=dict(load_cfg,instrument_profile=PXIE_LOAD_PROFILE,
        instrument_profile_evidence='TEST ONLY documented PXIe fields; no instrument firmware or hardware verified')
    native_load,native_entry=fit_instrument_profile(profile_cfg)
    np.testing.assert_array_equal(original_load.s,native_load.s)
    assert original_entry['source_sha256']==native_entry['source_sha256']
    assert original_entry['accepted']==native_entry['accepted']
    assert native_entry['instrument_entry']['mapping_status']=='DOCUMENTED_COMPLEX_ARBITRARY_IMPEDANCE'
    assert native_entry['instrument_entry']['field_labels']=={'loadRealOhm':'Real','loadImagOhm':'Imaginary'}
    assert native_entry['instrument_entry']['firmware_compatibility']=='NOT_VERIFIED'
    assert native_entry['physical_parameter_status']=='NOT_INDEPENDENTLY_VALIDATED'
    assert original_entry['instrument_entry']['mapping_status']=='RESEARCH_LOAD_MODEL'
    entries={r['parameter']:r for r in native_entry['instrument_entry']['rows']}
    for field in ('loadRealOhm','loadImagOhm'):
     assert entries[field]['entry_value']==native_entry['parametersSI'][field]
     assert entries[field]['mapping']=='documented-complex-arbitrary-impedance'
    # Missing attestation or unsupported profile must fail closed.
    for bad in (dict(load_cfg,instrument_profile=PXIE_LOAD_PROFILE),
                dict(profile_cfg,instrument_profile='unspecified-vna')):
     try:
      fit_instrument_profile(bad)
     except ValueError:
      pass
     else:
      raise AssertionError('Unsupported or unattested instrument profile accepted')
    (out/'coax-load-instrument-profile.json').write_text(json.dumps(native_entry,indent=2,allow_nan=False))
    print(json.dumps(dict(dataset='coax measured PXIe Load field mapping',
        accepted=native_entry['accepted'],parameters=native_entry['parametersSI'],
        max_model_error=native_entry['maxError'],roundtrip=native_entry['instrument_entry']['roundtrip'],
        firmware_compatibility=native_entry['instrument_entry']['firmware_compatibility'])),flush=True)
   # Default ideal Fixed Load is an evaluated standard, not an arbitrary
   # impedance fit. The physical METAS Load is nonideal: retain both pass
   # and refusal results at predeclared tolerances.
   from characterize_cal_kit import fit as evaluate_load, PXIE_FIXED_LOAD_PROFILE
   fixed_cfg={k:fits['known_1'][k] for k in ('kind','source','band_hz','characterization_evidence','reference_plane_evidence')}
   fixed_cfg.update(max_abs_s_error=0.01,offset_ps_loss_gohm_s_z0=[0.,0.,50.],
       fixed_offset_evidence='TEST ONLY documented default ideal matched termination',
       instrument_profile=PXIE_FIXED_LOAD_PROFILE,
       instrument_profile_evidence='TEST ONLY documented default Fixed Load fields; no specific firmware verified')
   fixed_trial=compare_kit(dict(calibration=exact_cfg,
       fits=dict(fits,known_1=fixed_cfg),max_calibration_delta=0.01))
   fixed_report=fixed_trial['fit_reports']['known_1']
   assert fixed_report['accepted'] and fixed_report['nfev']==0
   assert fixed_report['parametersSI']=={}
   assert fixed_report['source_sha256']==trial['data_based']['source_sha256']['known_1']
   assert fixed_report['instrument_entry']['mapping_status']=='DOCUMENTED_IDEAL_FIXED_LOAD'
   assert [r['parameter'] for r in fixed_report['instrument_entry']['rows']]==['Offset Delay','Offset Loss','Offset Z0']
   np.testing.assert_array_equal(np.asarray(fixed_report['modeled_ri']),np.zeros((fixed_report['points'],1,1,2)))
   known_load=nets[keys[1]]
   band_mask=(known_load.f>=band[0])&(known_load.f<=band[1])
   np.testing.assert_allclose(fixed_report['maxError'],np.max(abs(known_load.s[band_mask])),rtol=1e-12)
   if h==0 and port==1:
    strict_cfg=dict(fixed_cfg,max_abs_s_error=0.001)
    _,strict=evaluate_load(strict_cfg)
    assert not strict['accepted'] and strict['rejection_reasons']==['ideal-fixed-load-error-exceeds-tolerance']
    assert strict['maxError']==fixed_report['maxError']
    for bad in (dict(fixed_cfg,offset_ps_loss_gohm_s_z0=[19.,0.,50.]),
                dict(fixed_cfg,fixed_termination_scaled_values={'loadRealOhm':1.})):
     try:
      evaluate_load(bad)
     except ValueError:
      pass
     else:
      raise AssertionError('Invalid default Fixed Load definition accepted')
    for name,fc in (('accepted',fixed_cfg),('refused',strict_cfg)):
     mf=Path(tmp)/('ideal-fixed-'+name+'.json');mf.write_text(json.dumps(fc),encoding='utf-8')
     dest=Path(tmp)/('ideal-fixed-'+name)
     proc=subprocess.run([sys.executable,str(ROOT/'tools'/'characterize_cal_kit.py'),str(mf),str(dest)],cwd=ROOT,text=True,capture_output=True)
     checked=json.loads((dest/'kit-fit.json').read_text(encoding='utf-8'))
     assert checked['accepted']==(name=='accepted')
     assert (proc.returncode==0)==checked['accepted'],proc.stderr
     assert (dest/'fitted-model.s1p').exists()==checked['accepted']
     assert (dest/'candidate-instrument-entry.csv').exists()==checked['accepted']
   trial['ideal_fixed_load_trial']=dict(status=fixed_trial['status'],
       fit=fixed_report,verification_coverage=fixed_trial['verification_coverage'],
       comparison=fixed_trial['comparison'])
   # Published passive circuit alternatives, fixed predeclared research
   # bounds and offsets, no choice using DUT residuals. Coax data are a
   # transferability study of the on-wafer RL model, not its validation.
   circuit_trials=[]
   for model,initial,limits in (
       ('series-rl',[50.,10.],[[40.,0.],[60.,1000.]]),
       ('parallel-rc',[50.,10.],[[40.,0.],[60.,1000.]])):
    fc={k:v for k,v in fits['known_1'].items() if k!='order'}
    fc.update(load_network_model=model,load_initial=initial,load_bounds=limits,
        load_bounds_evidence='Predeclared broad research bounds, ohms and pH or fF; not manufacturer physical dimensions')
    alternative=dict(fits,known_1=fc)
    cr=compare_kit(dict(calibration=exact_cfg,fits=alternative,max_calibration_delta=0.01))
    fit_report=cr['fit_reports']['known_1']
    assert fit_report['source_sha256']==trial['data_based']['source_sha256']['known_1']
    assert fit_report['instrument_entry_status']=='DATA_BASED_ONLY_NO_NATIVE_MAPPING'
    assert cr['data_based']['source_sha256']==exact_trial['data_based']['source_sha256']
    if h==0 and port==1:
     # Exercise the actual standalone CLI on the identical measured
     # characterization bytes, including deterministic refusal behavior.
     manifest=Path(tmp)/('load-'+model+'.json')
     manifest.write_text(json.dumps(fc,allow_nan=False),encoding='utf-8')
     dest=Path(tmp)/('load-'+model+'-out')
     proc=subprocess.run([sys.executable,str(ROOT/'tools'/'characterize_load_network.py'),str(manifest),str(dest)],
         cwd=ROOT,text=True,capture_output=True)
     cli_report=json.loads((dest/'load-model.json').read_text(encoding='utf-8'))
     assert cli_report['accepted']==fit_report['accepted']
     assert cli_report['source_sha256']==fit_report['source_sha256']
     np.testing.assert_array_equal(cli_report['frequency_Hz'],fit_report['frequency_Hz'])
     np.testing.assert_allclose(cli_report['modeled_ri'],fit_report['modeled_ri'],rtol=1e-12,atol=1e-14)
     assert not (dest/'candidate-instrument-entry.csv').exists()
     if fit_report['accepted']:
      assert proc.returncode==0,proc.stderr
      n=rf.Network(str(dest/'fitted-load-model.s1p'))
      ri=np.asarray(cli_report['modeled_ri'])
      np.testing.assert_array_equal(n.s,ri[...,0]+1j*ri[...,1])
     else:
      assert proc.returncode!=0 and not (dest/'fitted-load-model.s1p').exists()
    circuit_trials.append(dict(model=model,status=cr['status'],fit=fit_report,
        verification_coverage=cr['verification_coverage'],comparison=cr['comparison']))
   trial['passive_load_circuit_trials']=circuit_trials
   kit_trials.append(trial)
 kit_report=dict(revision=REV,files=meta,band_hz=band,trials=kit_trials,
                 scope='Actual published raw measurements; predeclared research model; all refusals retained')
 (out/'coax-kit-calibration-comparison.json').write_text(json.dumps(kit_report,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='coax measured Cal Kit calibration comparison',cases=[
     dict(port=t['port'],holdout=t['holdout_name'],status=t['status'],
          fits={k:v['accepted'] for k,v in t['fit_reports'].items()},
          coverage=t['verification_coverage'],coverage_only_refusal=t.get('coverage_only_refusal'),
          exact_subset={k:v for k,v in t['exact_reference_subset'].items() if k not in ('comparison','selected_original_indices')},
          passive_load_circuit_trials=[dict(model=c['model'],status=c['status'],
              fit_max=c['fit']['maxError'],fit_holdout_max=c['fit']['holdout_max'],
              reference=c['verification_coverage']['coefficient_based'],
              max_delta=c['comparison']['max_abs_delta'] if c['comparison'] else None)
              for c in t['passive_load_circuit_trials']],
          ideal_fixed_load=dict(status=t['ideal_fixed_load_trial']['status'],
              fit_max=t['ideal_fixed_load_trial']['fit']['maxError'],
              reference=t['ideal_fixed_load_trial']['verification_coverage']['coefficient_based'],
              max_delta=t['ideal_fixed_load_trial']['comparison']['max_abs_delta'] if t['ideal_fixed_load_trial']['comparison'] else None),
          hybrid_status=t['hybrid_load_retained']['status'],
          hybrid_reference=t['hybrid_load_retained']['verification_coverage']['coefficient_based'],
          hybrid_max_delta=t['hybrid_load_retained']['comparison']['max_abs_delta'] if t['hybrid_load_retained']['comparison'] else None,
          zero_delay_load_status=t['zero_delay_load_trial']['status'],
          zero_delay_load_reference=t['zero_delay_load_trial']['verification_coverage']['coefficient_based'],
          standard_impact=[dict(role=c['role'],kind=c['kind'],status=c['status'],
              max_delta=c.get('comparison',{}).get('max_abs_delta'),
              reference=c.get('reference_summary')) for c in t['standard_impact']['cases']],
          data_based_max=t['data_based']['verification']['max_abs_delta'],
          coefficient_based_max=t['coefficient_based']['verification']['max_abs_delta'] if t['coefficient_based'] else None,
          comparison_max=t['comparison']['max_abs_delta'] if t['comparison'] else None)
     for t in kit_trials])),flush=True)
 cfg=dict(method='solt',dut=str(Path(tmp)/'Dut.s2p'),reflect_input='separate-s1p',known_grid='exact-subset',
          measured_reflect_pairs=[[sp('Measured'+r+'P'+str(p)) for p in (1,2)] for r in ['Short','Load','Open']],
          known_reflect_pairs=[[str(Path(tmp)/k)]*2 for k in keys],
          measured_thrus=[str(Path(tmp)/'MeasuredThru.s2p')],known_thrus=[str(Path(tmp)/'Thru(ff)_101504.s2p')],n_thrus=1,
          isolation={'state':'explicit-zero'},directional_measurement_evidence='Published raw driven reflect and directional thru observations',
          known_standard_evidence='Published characterized METAS SRM standards',
          reference_plane_evidence='Original measured connector reference')
 # Actual characterized METAS Thru: an intentionally imperfect uniform
 # line candidate, never an independently known characteristic impedance.
 # Compare mature ABCD extraction against direct S-ratio algebra.
 from characterize_line_impedance import solve as solve_zc
 line_name="Thru(ff)_101504.s2p"
 zc_job=dict(line_impedance_method="uniform-calibrated-abcd",
    source=dict(path=line_name,sha256=meta[line_name]["sha256"]),
    calibration_evidence="Published METAS characterized Thru",
    uniform_line_evidence="TEST ONLY candidate uniform-line model, not proven physical uniformity",
    reference_plane_evidence="Published connector planes",
    maximum_reflection_asymmetry=.001,maximum_transmission_nonreciprocity=.001,
    minimum_transmission=.01,minimum_normalized_bc=.01)
 zc_result=solve_zc(zc_job,Path(tmp))
 sn=nets[line_name];s11,s21,s12,s22=sn.s[:,0,0],sn.s[:,1,0],sn.s[:,0,1],sn.s[:,1,1]
 b=(1+s11)*(1+s22)-s12*s21
 c=(1-s11)*(1-s22)-s12*s21
 expected=50*np.sqrt(b/c)
 observed=np.asarray([complex(*r["candidate_Zc_ohm_ri"]) for r in zc_result["rows"]])
 np.testing.assert_allclose(observed,expected,rtol=1e-10,atol=1e-10)
 mask=(abs(s11-s22)<=.001)&(abs(s21-s12)<=.001)&(np.minimum(abs(s21),abs(s12))>=.01)&(np.minimum(abs(b/(2*s21)),abs(c/(2*s21)))>=.01)&(expected.real>0)
 np.testing.assert_array_equal([r["valid"] for r in zc_result["rows"]],mask)
 assert zc_result["valid_points"]==30 and zc_result["points"]==436 and not zc_result["accepted"]
 manifest_zc=Path(tmp)/"zc-job.json";manifest_zc.write_text(json.dumps(zc_job),encoding="utf-8")
 dest_zc=Path(tmp)/"zc-result"
 proc_zc=subprocess.run([sys.executable,str(ROOT/"tools/run_rf_job.py"),str(manifest_zc),str(dest_zc)],cwd=ROOT,text=True,capture_output=True)
 assert proc_zc.returncode!=0 and (dest_zc/"line-impedance.json").exists() and not (dest_zc/"line-impedance.csv").exists()
 print(json.dumps(dict(dataset="METAS Thru uniform-line impedance diagnostic",points=len(sn),
    valid_points=int(mask.sum()),maximum_reflection_asymmetry=float(abs(s11-s22).max()),
    maximum_transmission_nonreciprocity=float(abs(s21-s12).max()),independent_algebra_max_delta=float(abs(observed-expected).max()),
    physical_qualification=False)),flush=True)
 # Official response-only CITI export from actual independently
 # characterized METAS standards; no synthetic uncertainty or fitted data.
 from export_data_based_response import prepare as prepare_cti,decode_response,PROFILE
 import hashlib
 citi_cases=[]
 for kind,name in zip(("short","load","open","thru"),[*keys,"Thru(ff)_101504.s2p"],strict=True):
  source_path=Path(tmp)/name
  source=dict(path=source_path.name,sha256=hashlib.sha256(source_path.read_bytes()).hexdigest())
  job=dict(profile=PROFILE,kind=kind,source=source,
      characterization_evidence="Published METAS characterized standard",
      reference_plane_evidence="Published connector reference",
      instrument_model="TEST ONLY Keysight PXIe documented profile",
      firmware="TEST ONLY hardware not checked")
  payload,cti_report=prepare_cti(job,Path(tmp))
  original=nets[name];f_citi,s_citi=decode_response(payload,original.nports)
  np.testing.assert_array_equal(f_citi,original.f)
  np.testing.assert_array_equal(s_citi,original.s)
  assert cti_report["source_sha256"]==source["sha256"]
  assert cti_report["confidence_factor"]=="NOT_PROVIDED" and cti_report["firmware_compatibility"]=="NOT_VERIFIED"
  assert b"DATA U[" not in payload and b"COVERAGEFACTOR" not in payload
  manifest_cti=Path(tmp)/("response-"+kind+".json")
  manifest_cti.write_text(json.dumps(job),encoding="utf-8")
  dest_cti=Path(tmp)/("response-"+kind+"-output")
  proc_cti=subprocess.run([sys.executable,str(ROOT/"tools/run_rf_job.py"),str(manifest_cti),str(dest_cti)],cwd=ROOT,text=True,capture_output=True)
  assert proc_cti.returncode==0,(proc_cti.stdout,proc_cti.stderr)
  assert (dest_cti/"standard-response.cti").read_bytes()==payload
  assert json.loads((dest_cti/"data-based-response.json").read_text(encoding="utf-8"))==cti_report
  try:decode_response(payload+b"END\\n",original.nports)
  except ValueError:pass
  else:raise AssertionError("Trailing CITI data accepted")
  citi_cases.append(dict(kind=kind,points=len(f_citi),ports=original.nports,bytes=len(payload),
      exact_response=True,source_sha256=source["sha256"],firmware_compatibility="NOT_VERIFIED"))
 (out/"coax-data-based-citi-response.json").write_text(json.dumps(dict(cases=citi_cases,physical_qualification=False),indent=2))
 print(json.dumps(dict(dataset="METAS characterized CITI response export",cases=citi_cases,physical_qualification=False)),flush=True)
 # Structural floor from original characterized bytes, independent of
 # optimizer and raw DUT. Full published span and three engineering bands.
 characterized_thru=nets['Thru(ff)_101504.s2p']
 thru_structure=[]
 for lower_hz,upper_hz in ((1e8,6e9),(6e9,18e9),(18e9,40e9),(1e8,40e9)):
  selected=(characterized_thru.f>=lower_hz)&(characterized_thru.f<=upper_hz)
  observed_thru=characterized_thru.s[selected]
  reflected=abs(observed_thru[:,0,0]-observed_thru[:,1,1])/2
  transmitted=abs(observed_thru[:,0,1]-observed_thru[:,1,0])/2
  floor=np.maximum(reflected,transmitted)
  thru_structure.append(dict(band_Hz=[lower_hz,upper_hz],points=int(selected.sum()),
      lower_bound_max=float(floor.max()),reflection_half_max=float(reflected.max()),
      nonreciprocity_half_max=float(transmitted.max()),points_above_0_001=int((floor>0.001).sum())))
 assert thru_structure[-1]['points']==400 and thru_structure[-1]['points_above_0_001']==321
 np.testing.assert_allclose(thru_structure[-1]['lower_bound_max'],0.014938513316752288,rtol=1e-12)
 (out/'coax-thru-structural-floor.json').write_text(json.dumps(dict(revision=REV,
     source=meta['Thru(ff)_101504.s2p'],cases=thru_structure,
     scope='Necessary symmetric reciprocal model error lower bound; no physical uncertainty claim'),indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='coax characterized Thru structural floor',cases=thru_structure)),flush=True)
 # Full S11/S12/S21/S22 comparison on an excluded physical Thru repeat.
 # Same device as the characterized calibration Thru: NOT independent DUT.
 trial_cfg=dict(cfg,band_hz=band)
 trial_fits={}
 for j,kind in enumerate(('short','load','open')):
  for port in (1,2):
   fc=dict(kind=kind,source=str(Path(tmp)/keys[j]),
       characterization_evidence='Published METAS characterized standard',
       reference_plane_evidence='Published connector reference',
       band_hz=band,max_abs_s_error=0.01,
       offset_ps_loss_gohm_s_z0=[19.,0.5,50.],
       fixed_offset_evidence='Research trial from existing reference_kit_fit.py; NOT independent physical offset')
   if kind!='load':fc['order']=3
   trial_fits[f'known_reflect_pairs_{j}_p{port}']=fc
 trial_fits['known_thru_0']=dict(kind='thru',source=str(Path(tmp)/'Thru(ff)_101504.s2p'),
      characterization_evidence='Published METAS characterized Thru',
      reference_plane_evidence='Published connector reference',
      band_hz=band,max_abs_s_error=0.01,
      offset_ps_loss_gohm_s_z0=[78.,0.5,50.],
      thru_bounds=[[48.,0.,35.],[108.,10.,75.]])
 repeat_trial=compare_kit(dict(calibration=trial_cfg,fits=trial_fits,max_calibration_delta=0.01,
      repeatability=dict(known_thru_index=0,max_abs_s_error=0.01,
                         acquisition_evidence='Last published Thru repeat excluded from calibration mean')))
 # Verify actual entered coefficient values on the original characterized
 # Open/Short/Load/Thru corpus. Full-precision and predeclared 3-significant-
 # digit studies are reported separately; neither is actual VNA readback.
 from verify_instrument_entries import evaluate as check_entered, COEFFICIENT_PROFILE
 from characterize_cal_kit import PXIE_LOAD_PROFILE, PXIE_FIXED_LOAD_PROFILE
 entered_cases=[]
 for role in ('known_reflect_pairs_0_p1','known_reflect_pairs_1_p1',
              'known_reflect_pairs_2_p1','known_thru_0'):
  fit_record=repeat_trial['fit_reports'][role]
  fit_config=trial_fits[role]
  entered_kind=fit_record['kind']
  entry_values={r['parameter']:r['entry_value'] for r in fit_record['instrument_entry']['rows']}
  entry_cfg=dict(kind=entered_kind,source=fit_config['source'],band_hz=band,
      max_abs_s_error=fit_config['max_abs_s_error'],
      characterization_evidence=fit_config['characterization_evidence'],
      reference_plane_evidence=fit_config['reference_plane_evidence'],
      instrument_profile=PXIE_LOAD_PROFILE if entered_kind=='load' else COEFFICIENT_PROFILE,
      instrument_profile_evidence='TEST ONLY documented PXIe display units; no instrument checked',
      entry_evidence='TEST ONLY exact candidate display values, not instrument readback',
      entries=entry_values)
  exact_net,exact_entries=check_entered(entry_cfg)
  fit_ri=np.asarray(fit_record['modeled_ri'])
  np.testing.assert_allclose(exact_net.s,fit_ri[...,0]+1j*fit_ri[...,1],rtol=1e-12,atol=1e-14)
  assert exact_entries['source_sha256']==fit_record['source_sha256']
  assert exact_entries['frequency_Hz']==fit_record['frequency_Hz']
  assert exact_entries['nfev']==0 and not exact_entries['physical_qualification']
  assert exact_entries['firmware_compatibility']=='NOT_VERIFIED'
  rounded={k:float(format(v,'.3g')) for k,v in entry_values.items()}
  rounded_cfg=dict(entry_cfg,entries=rounded,
      entry_evidence='TEST ONLY predeclared three significant digits, not actual instrument resolution')
  rounded_net,rounded_entries=check_entered(rounded_cfg)
  # Compare with original characterized observations rather than the
  # fitted model alone. Rounding can worsen or improve residuals.
  observed_ri=np.asarray(fit_record['observed_ri'])
  observed_net=observed_ri[...,0]+1j*observed_ri[...,1]
  np.testing.assert_allclose(rounded_entries['maxError'],np.max(abs(rounded_net.s-observed_net)),rtol=1e-12)
  entered_cases.append(dict(role=role,exact=exact_entries,rounded=rounded_entries,
      rounding_delta=float(np.max(abs(exact_net.s-rounded_net.s)))))
  if entered_kind=='open':
   for invalid_values in (dict(entry_values,C0=True),
                          {k:v for k,v in entry_values.items() if k!='C3'},
                          dict(entry_values,unexpected=1.)):
    try:
     check_entered(dict(entry_cfg,entries=invalid_values))
    except ValueError:
     pass
    else:
     raise AssertionError('Malformed instrument entries accepted')
 # Exercise independent CLI with measured Load, with predetermined
 # strict and loose limits, not synthetic standard data.
 entered_fixed=dict(kind='load',source=trial_fits['known_reflect_pairs_1_p1']['source'],
     band_hz=band,max_abs_s_error=0.01,
     characterization_evidence='Published characterized METAS Load',
     reference_plane_evidence='Published connector reference',
     instrument_profile=PXIE_FIXED_LOAD_PROFILE,
     instrument_profile_evidence='TEST ONLY documented default ideal matched termination',
     entry_evidence='TEST ONLY explicit default ideal Load values',
     entries={'Offset Delay':0.,'Offset Loss':0.,'Offset Z0':50.})
 for label,tolerance in (('pass',0.01),('fail',0.001)):
  manifest=Path(tmp)/('entered-fixed-'+label+'.json')
  manifest.write_text(json.dumps(dict(entered_fixed,max_abs_s_error=tolerance)),encoding='utf-8')
  dest=Path(tmp)/('entered-fixed-'+label)
  proc=subprocess.run([sys.executable,str(ROOT/'tools'/'verify_instrument_entries.py'),
      str(manifest),str(dest)],cwd=ROOT,text=True,capture_output=True)
  result_entry=json.loads((dest/'instrument-entry-verification.json').read_text(encoding='utf-8'))
  assert result_entry['accepted']==(label=='pass')
  assert (proc.returncode==0)==result_entry['accepted'],proc.stderr
  assert (dest/'instrument-entry-verification.csv').is_file()
  assert (dest/'verified-entered-model.s1p').exists()==result_entry['accepted']
 (out/'coax-instrument-entry-verification.json').write_text(json.dumps(dict(
     revision=REV,files=meta,cases=entered_cases,
     scope='Full precision and predeclared rounding study on original characterized data; no actual VNA readback'),indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='coax actual coefficient entry evaluation',cases=[
     dict(role=c['role'],exact_max=c['exact']['maxError'],rounded_max=c['rounded']['maxError'],
          rounded_accepted=c['rounded']['accepted'],rounding_delta=c['rounding_delta'])
     for c in entered_cases])),flush=True)
 thru_fit=repeat_trial['fit_reports']['known_thru_0']
 diag=thru_fit['thru_model_diagnostics']
 obs_ri=np.asarray(thru_fit['observed_ri']);obs_thru=obs_ri[...,0]+1j*obs_ri[...,1]
 independently_computed_floor=np.maximum(abs(obs_thru[:,0,0]-obs_thru[:,1,1]),
     abs(obs_thru[:,0,1]-obs_thru[:,1,0]))/2
 np.testing.assert_allclose([r['structural_minimax_lower_bound'] for r in diag['rows']],
     independently_computed_floor,rtol=1e-12,atol=1e-15)
 assert diag['all']['model_max_abs_error']+1e-12>=diag['all']['structural_minimax_lower_bound']
 print(json.dumps(dict(dataset='coax fitted Thru structural decomposition',metrics=diag['all'])),flush=True)
 assert repeat_trial['status'] in ('fit-refused','repeatability-pass','repeatability-failed')
 assert not repeat_trial['physical_qualification'] and 'verification' not in repeat_trial['data_based']
 assert repeat_trial['repeatability']['data_based']['points']==len(selected_grid)
 if repeat_trial['coefficient_based'] is not None:
  assert repeat_trial['comparison']['points']==len(selected_grid)
  assert np.asarray(repeat_trial['comparison']['element_max_abs_delta']).shape==(2,2)
  assert 'verification' not in repeat_trial['coefficient_based']
 (out/'coax-kit-solt-repeatability.json').write_text(json.dumps(dict(revision=REV,files=meta,trial=repeat_trial),indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='coax measured Cal Kit SOLT repeatability',
    status=repeat_trial['status'],points=len(selected_grid),
    fits={k:v['accepted'] for k,v in repeat_trial['fit_reports'].items()},
    data_based_max=repeat_trial['repeatability']['data_based']['max_abs_delta'],
    coefficient_based_max=repeat_trial['repeatability']['coefficient_based']['max_abs_delta'] if repeat_trial['repeatability']['coefficient_based'] else None,
    comparison_max=repeat_trial['comparison']['max_abs_delta'] if repeat_trial['comparison'] else None)),flush=True)
 # Same held-out physical Thru repeat, complete four-element matrix.
 # Prior SOL diagnosis identified Load as a dominant model-error source.
 # Declare retained Load for both ports, rather than choosing by DUT error.
 hybrid_roles=['known_reflect_pairs_1_p1','known_reflect_pairs_1_p2']
 repeat_settings=dict(known_thru_index=0,max_abs_s_error=0.01,
                      acquisition_evidence='Last published Thru repeat excluded from calibration mean')
 hybrid_repeat=compare_kit(dict(calibration=trial_cfg,
     fits={k:v for k,v in trial_fits.items() if k not in hybrid_roles},
     data_based_roles=hybrid_roles,max_calibration_delta=0.01,
     repeatability=repeat_settings))
 assert hybrid_repeat['candidate_model_mode']=='hybrid'
 assert set(hybrid_repeat['fit_reports'])==set(trial_fits)-set(hybrid_roles)
 assert not hybrid_repeat['physical_qualification']
 assert hybrid_repeat['data_based']['source_sha256']==repeat_trial['data_based']['source_sha256']
 assert hybrid_repeat['repeatability']['data_based']==repeat_trial['repeatability']['data_based']
 if hybrid_repeat['coefficient_based'] is not None:
  assert hybrid_repeat['comparison']['points']==len(selected_grid)
  assert np.asarray(hybrid_repeat['comparison']['element_max_abs_delta']).shape==(2,2)
  for role in hybrid_roles:
   assert hybrid_repeat['coefficient_based']['source_sha256'][role]==repeat_trial['data_based']['source_sha256'][role]
 study=dict(revision=REV,files=meta,band_hz=band,
     scope='Same physical Thru repeat only; hybrid hypothesis from prior SOL diagnostic; no independent two-port DUT qualification',
     all_coefficients=repeat_trial,hybrid_loads=hybrid_repeat)
 (out/'coax-kit-solt-hybrid-repeatability.json').write_text(json.dumps(study,indent=2,allow_nan=False))
 def summarize_repeat(rec):
  comp=rec['comparison']
  reference=rec['repeatability']['coefficient_based']
  return dict(status=rec['status'],points=rec['repeatability']['data_based']['points'],
      data_based_max=rec['repeatability']['data_based']['max_abs_delta'],
      candidate_reference_max=reference['max_abs_delta'] if reference else None,
      element_reference_max=reference['element_max_abs_delta'] if reference else None,
      candidate_baseline_max=comp['max_abs_delta'] if comp else None,
      element_baseline_max=comp['element_max_abs_delta'] if comp else None,
      elapsed_seconds=rec['elapsed_seconds'])
 print(json.dumps(dict(dataset='coax measured SOLT hybrid Load repeatability',
     all_coefficients=summarize_repeat(repeat_trial),hybrid_loads=summarize_repeat(hybrid_repeat))),flush=True)
 # Evaluate supplied displayed coefficients all the way through SOLT.
 # Same raw repeat and exact original grid; no fit or DUT-driven rounding.
 entered_solt_trials=[]
 for retained in ([],["known_reflect_pairs_1_p1","known_reflect_pairs_1_p2","known_thru_0"]):
  for digits in (None,3):
   entered_configs={}
   for role,fc in trial_fits.items():
    if role in retained:continue
    fr=repeat_trial['fit_reports'][role]
    values={r['parameter']:r['entry_value'] for r in fr['instrument_entry']['rows']}
    if digits is not None:values={k:float(format(v,f'.{digits}g')) for k,v in values.items()}
    entered_configs[role]=dict(kind=fr['kind'],source=fc['source'],band_hz=band,
        max_abs_s_error=fc['max_abs_s_error'],
        characterization_evidence=fc['characterization_evidence'],
        reference_plane_evidence=fc['reference_plane_evidence'],
        instrument_profile=PXIE_LOAD_PROFILE if fr['kind']=='load' else COEFFICIENT_PROFILE,
        instrument_profile_evidence='TEST ONLY documented PXIe display units; no instrument checked',
        entry_evidence='TEST ONLY predeclared rounding study; not actual readback',
        entries=values)
   entered_result=compare_kit(dict(calibration=trial_cfg,fits=entered_configs,
       data_based_roles=retained,max_calibration_delta=0.01,repeatability=repeat_settings))
   assert entered_result['data_based']['source_sha256']==repeat_trial['data_based']['source_sha256']
   assert entered_result['repeatability']['data_based']==repeat_trial['repeatability']['data_based']
   assert set(entered_result['fit_reports'])==set(entered_configs)
   assert all(r['nfev']==0 for r in entered_result['fit_reports'].values())
   assert not entered_result['physical_qualification']
   for role in entered_configs:
    assert entered_result['candidate_parameter_sources'][role]=='explicit-entered-values'
   for role in retained:
    assert entered_result['candidate_parameter_sources'][role]=='original-characterization'
    if entered_result['coefficient_based'] is not None:
     assert entered_result['coefficient_based']['source_sha256'][role]==entered_result['data_based']['source_sha256'][role]
   if digits is None and not retained:
    assert entered_result['status']==repeat_trial['status']
    if entered_result['coefficient_based'] is not None:
     np.testing.assert_allclose(np.asarray(entered_result['coefficient_based']['corrected_ri']),
         np.asarray(repeat_trial['coefficient_based']['corrected_ri']),rtol=1e-8,atol=1e-10)
   entered_solt_trials.append(dict(retained=retained,digits=digits,result=entered_result))
 (out/'coax-instrument-entry-solt-impact.json').write_text(json.dumps(dict(
     revision=REV,files=meta,band_hz=band,cases=entered_solt_trials,
     scope='Same physical Thru repeat; exact or predeclared three significant digits, not actual VNA readback or independent DUT qualification'),indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='coax entered coefficients SOLT impact',cases=[
     dict(retained=c['retained'],digits=c['digits'],**summarize_repeat(c['result']))
     for c in entered_solt_trials])),flush=True)
 # Predeclared per-role complex S engineering budgets, not physical
 # tolerances. The same measured baseline and fitted Thru are held fixed.
 # Check that a loose combined comparison cannot hide a local failure.
 impact_role="known_thru_0"
 impact_base=dict(calibration=trial_cfg,fits={impact_role:trial_fits[impact_role]},
     data_based_roles=[k for k in trial_fits if k!=impact_role],
     max_calibration_delta=.01,repeatability=repeat_settings,diagnose_standard_impact=True)
 loose_impact=compare_kit(dict(impact_base,standard_impact_limits={impact_role:.01}))
 strict_impact=compare_kit(dict(impact_base,standard_impact_limits={impact_role:.001}))
 assert loose_impact["status"]=="repeatability-pass"
 assert strict_impact["status"]=="standard-impact-failed"
 assert loose_impact["standard_impact_acceptance"]["full_pass"]
 assert not strict_impact["standard_impact_acceptance"]["full_pass"]
 assert strict_impact["comparison"]==loose_impact["comparison"]
 assert strict_impact["fit_reports"]==loose_impact["fit_reports"]
 np.testing.assert_array_equal(strict_impact["coefficient_based"]["corrected_ri"],loose_impact["coefficient_based"]["corrected_ri"])
 assert strict_impact["repeatability"]==loose_impact["repeatability"]
 for bad in (dict(impact_base,diagnose_standard_impact=False,standard_impact_limits={impact_role:.001}),
             dict(impact_base,standard_impact_limits={"known_reflect_pairs_1_p1":.001}),
             dict(impact_base,standard_impact_limits={impact_role:0})):
  try:compare_kit(bad)
  except ValueError:pass
  else:raise AssertionError("Invalid standard impact budget accepted")
 (out/"coax-kit-standard-impact-budget.json").write_text(json.dumps(dict(
     loose=loose_impact,strict=strict_impact,physical_qualification=False),indent=2,allow_nan=False))
 print(json.dumps(dict(dataset="coax measured Thru downstream impact budget",
     loose=loose_impact["standard_impact_acceptance"],strict=strict_impact["standard_impact_acceptance"],
     aggregate_comparison_unchanged=True,physical_qualification=False)),flush=True)
 # Two-port Thru repeat is nearly insensitive to Load retention in the
 # preceding experiment. Isolate whole standard types (both physical ports
 # together) to identify other error sources without selecting on DUT.
 type_trials=[]
 groups=[('short',['known_reflect_pairs_0_p1','known_reflect_pairs_0_p2']),
         ('load',['known_reflect_pairs_1_p1','known_reflect_pairs_1_p2']),
         ('open',['known_reflect_pairs_2_p1','known_reflect_pairs_2_p2']),
         ('thru',['known_thru_0'])]
 for kind,replaced in groups:
  retained=[k for k in trial_fits if k not in replaced]
  single=compare_kit(dict(calibration=trial_cfg,
      fits={k:v for k,v in trial_fits.items() if k in replaced},
      data_based_roles=retained,max_calibration_delta=0.01,
      repeatability=repeat_settings))
  assert single['data_based']['source_sha256']==repeat_trial['data_based']['source_sha256']
  assert single['repeatability']['data_based']==repeat_trial['repeatability']['data_based']
  assert set(single['fit_reports'])==set(replaced)
  if single['coefficient_based'] is not None:
   for role in retained:
    assert single['coefficient_based']['source_sha256'][role]==single['data_based']['source_sha256'][role]
  type_trials.append(dict(kind=kind,replaced_roles=replaced,result=single))
 (out/'coax-kit-solt-standard-type-impact.json').write_text(json.dumps(dict(
     revision=REV,files=meta,band_hz=band,cases=type_trials,
     scope='Predeclared substitutions by standard type on same physical Thru repeat; not independent DUT or additive errors'),indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='coax measured SOLT standard type impact',
     cases=[dict(kind=c['kind'],**summarize_repeat(c['result'])) for c in type_trials])),flush=True)
 # Prior completed standard-type experiment identified the Thru model as
 # dominant for this repeated-Thru observation. Retain the characterized
 # Thru, and separately retain both Load standards as a second hypothesis.
 # Both are engineering development comparisons, not independent DUT truth.
 thru_retention_trials=[]
 for label,retained in (
     ('retain-thru',['known_thru_0']),
     ('retain-thru-and-loads',['known_thru_0',*hybrid_roles])):
  candidate=compare_kit(dict(calibration=trial_cfg,
      fits={k:v for k,v in trial_fits.items() if k not in retained},
      data_based_roles=retained,max_calibration_delta=0.01,
      repeatability=repeat_settings))
  assert candidate['data_based']['source_sha256']==repeat_trial['data_based']['source_sha256']
  assert candidate['repeatability']['data_based']==repeat_trial['repeatability']['data_based']
  assert not candidate['physical_qualification']
  if candidate['coefficient_based'] is not None:
   for role in retained:
    assert candidate['coefficient_based']['source_sha256'][role]==candidate['data_based']['source_sha256'][role]
   assert candidate['comparison']['points']==len(selected_grid)
  thru_retention_trials.append(dict(label=label,retained=retained,result=candidate))
 (out/'coax-kit-solt-thru-retention.json').write_text(json.dumps(dict(
     revision=REV,files=meta,band_hz=band,cases=thru_retention_trials,
     scope='Development hypotheses based on prior same-Thru repeat diagnostics; not independent DUT qualification'),indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='coax measured SOLT Thru retention',
     cases=[dict(label=c['label'],**summarize_repeat(c['result'])) for c in thru_retention_trials])),flush=True)
 a,b=mature_solve(cfg);assert all(b['valid'])
 assert b['directional_measurement_evidence']==cfg['directional_measurement_evidence']
 obs=b['isolation_observation']
 assert obs['state']=='explicit-zero' and obs['source_sha256'] is None
 assert obs['measured_ri'] is None and obs['shared_matched_load_role'] is None

 # Software boundary regression on actual source bytes, not a measured isolation.
 np.testing.assert_array_equal(np.asarray(b['raw_dut_ri']),np.stack((hold.real,hold.imag),axis=-1))
 for reuse in [dict(state='measured',path=cfg['measured_thrus'][0]),
               dict(state='measured',path=cfg['measured_thrus'][0],shared_matched_load_role='measured_thru_0')]:
  try:
   mature_solve(dict(cfg,isolation=reuse))
  except ValueError as exc:
   assert 'Isolation source reuse' in str(exc),str(exc)
  else:
   raise AssertionError('Thru bytes accepted as isolation')

 direct=rf.SOLT(measured=[rf.network.two_port_reflect(rf.Network(frequency=freq,s=meas[:,j,0,None,None],z0=50),rf.Network(frequency=freq,s=meas[:,j,1,None,None],z0=50)) for j in range(3)]+[rf.Network(frequency=freq,s=mt,z0=50)],
                ideals=[rf.network.two_port_reflect(rf.Network(frequency=freq,s=known[:,j,None,None],z0=50)) for j in range(3)]+[rf.Network(frequency=freq,s=kt,z0=50)])
 direct.run();ref=direct.apply_cal(rf.Network(frequency=freq,s=hold,z0=50))
 np.testing.assert_allclose(a.s,ref.s,rtol=1e-8,atol=1e-10)
 wave_terms=[wave_fit_thru(kt[i],mt[i],dict(forward=mobius_solve(known[i],meas[i,:,0]),reverse=mobius_solve(known[i],meas[i,:,1])),dict(forward=0j,reverse=0j)) for i in range(len(common))]
 native['solt']=dict(independent_wave_coefficient_delta=compare_wave_coefficients(b,wave_terms,2),points=len(a),wrapper_parity_max=float(np.max(abs(a.s-ref.s))),independent_wave_difference=float(np.max(abs(a.s-oracle))),coefficient_max_delta=compare_coefficients(b,direct),scope='Thru repeat only; not independent physical DUT')
 # Redundant real standards: compare 3/4/5 reflect fits on the SAME exact
 # common grid with a fixed, excluded Thru acquisition. Neither extra
 # reflection is synthesized and no selection is based on DUT residual.
 extra_names=['MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p','OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p']
 grid=np.intersect1d(np.intersect1d(common,nets[extra_names[0]].f),nets[extra_names[1]].f)
 assert len(grid)>=3,'Insufficient characterized extra-standard exact overlap'
 ii=np.searchsorted(common,grid)
 rfgrid=rf.Frequency.from_f(grid,unit='hz')
 extra_known=np.stack([nets[name].s[np.searchsorted(nets[name].f,grid),0,0] for name in extra_names],axis=1)
 all_known=np.concatenate((known[ii],extra_known),axis=1)
 all_measured=np.concatenate((meas[ii],verification[ii]),axis=1)
 all_paths=[*keys,*extra_names]
 def redundant_source(role,s):
  p=Path(tmp)/('redundant-'+role+'.s'+str(s.shape[1])+'p')
  with p.open('w') as stream:
   stream.write('! Exact subset of original measured data\n# Hz S RI R 50\n')
   for hz,m in zip(grid,s):
    stream.write(' '.join([format(hz,'.17g'),*[format(x,'.17g') for z in m.T.flat for x in (z.real,z.imag)]])+'\n')
  np.testing.assert_array_equal(rf.Network(str(p)).s,s)
  return str(p)
 measured_pairs=[[redundant_source(str(j)+'-p'+str(p+1),all_measured[:,j,p,None,None]) for p in range(2)] for j in range(5)]
 train_path=redundant_source('thru',mt[ii]);hold_path=redundant_source('hold',hold[ii])
 redundant=[]
 for selected in ([0,1,2],[0,1,2,3],[0,1,2,4],[0,1,2,3,4]):
  trial=dict(cfg,dut=hold_path,measured_reflect_pairs=[measured_pairs[j] for j in selected],
     known_reflect_pairs=[[str(Path(tmp)/all_paths[j])]*2 for j in selected],measured_thrus=[train_path])
  result,record=mature_solve(trial)
  assert all(record['valid'])
  terms=[wave_fit_thru(kt[k],mt[k],dict(forward=mobius_solve(all_known[i,selected],all_measured[i,selected,0]),reverse=mobius_solve(all_known[i,selected],all_measured[i,selected,1])),dict(forward=0j,reverse=0j)) for i,k in enumerate(ii)]
  expected=np.array([wave_correct(hold[k],t) for k,t in zip(ii,terms)])
  np.testing.assert_allclose(result.s,expected,rtol=1e-8,atol=1e-10)
  delta=compare_wave_coefficients(record,terms,2)
  excluded={}
  for j in (3,4):
   if j not in selected:
    err=np.array([[abs(mobius_correct(all_measured[i,j,p],t[direction])-all_known[i,j]) for p,direction in enumerate(('forward','reverse'))] for i,t in enumerate(terms)])
    excluded[all_paths[j]]=dict(max_abs_error_by_port=err.max(axis=0).tolist(),per_frequency_abs_error_by_port=err.tolist())
  redundant.append(dict(standards=[all_paths[j] for j in selected],points=len(grid),original_indices=ii.tolist(),frequency_Hz=grid.tolist(),
      independent_wave_max_delta=float(np.max(abs(result.s-expected))),coefficient_max_delta=delta,
      thru_repeat_max_abs_error=float(np.max(abs(result.s-kt[ii]))),thru_repeat_per_frequency_abs_error=np.abs(result.s-kt[ii]).tolist(),
      excluded_physical_reflections=excluded,scope='Real redundant reflect standards and distinct reflection holdouts; same physical Thru repeat, zero isolation assumption; not full two-port physical qualification'))
 report['redundant_solt_measured']=redundant
 print(json.dumps(dict(dataset='SOLT redundant measured standards',cases=[dict(standards=len(q['standards']),points=q['points'],max_wave_delta=q['independent_wave_max_delta'],max_coefficient_delta=max(q['coefficient_max_delta'].values()),thru_repeat_max=q['thru_repeat_max_abs_error'],excluded={k:v['max_abs_error_by_port'] for k,v in q['excluded_physical_reflections'].items()}) for q in redundant])),flush=True)
 # Real repeat-level SOLT cross-validation: hold each acquired Thru out,
 # solve on a different single acquired Thru (no averaging, no synthetic
 # standards), and compare all twelve physical terms plus held-out S matrix.
 # Fixed cyclic pairing independent of DUT result. Keep every failure.
 repeat_reports=[]
 for j in range(len(repeats['thru.zip'])):
  train_index=(j+1)%len(repeats['thru.zip'])
  tr=take(repeats['thru.zip'][train_index]);held=take(repeats['thru.zip'][j])
  write_source('RepeatTrain'+str(j),tr);write_source('RepeatHold'+str(j),held)
  repeat_config=dict(cfg,dut=str(Path(tmp)/('RepeatHold'+str(j)+'.s2p')),measured_thrus=[str(Path(tmp)/('RepeatTrain'+str(j)+'.s2p'))])
  repeat_result,repeat_record=mature_solve(repeat_config)
  assert all(repeat_record['valid'])
  terms=[wave_fit_thru(kt[i],tr[i],dict(forward=mobius_solve(known[i],meas[i,:,0]),reverse=mobius_solve(known[i],meas[i,:,1])),dict(forward=0j,reverse=0j)) for i in range(len(common))]
  reference=np.array([wave_correct(held[i],terms[i]) for i in range(len(common))])
  np.testing.assert_allclose(repeat_result.s,reference,rtol=1e-8,atol=1e-10)
  coefficient_delta=compare_wave_coefficients(repeat_record,terms,2)
  residual=np.max(abs(repeat_result.s-kt),axis=(1,2))
  repeat_reports.append(dict(train_repeat=train_index,hold_repeat=j,points=len(common),train_sha256=ids['RepeatTrain'+str(j)],hold_sha256=ids['RepeatHold'+str(j)],
      max_numerical_delta=float(np.max(abs(repeat_result.s-reference))),coefficient_max_delta=coefficient_delta,
      max_same_device_deviation=float(residual.max()),median_same_device_deviation=float(np.median(residual)),
      original_frequency_hz=common.tolist(),per_frequency_same_device_deviation=residual.tolist(),
      scope='Independent acquisition of same physical Thru; repeatability, not independent DUT'))
 report['repeat_level_solt']=repeat_reports
 print(json.dumps(dict(dataset='SOLT measured repeat-level independent wave comparison',cases=len(repeat_reports),
     points=sum(r['points'] for r in repeat_reports),max_numerical_delta=max(r['max_numerical_delta'] for r in repeat_reports),
     max_coefficient_delta=max(max(r['coefficient_max_delta'].values()) for r in repeat_reports),
     max_same_device_deviation=max(r['max_same_device_deviation'] for r in repeat_reports))),flush=True)
 # Downstream effect of characterized data-based vs Keysight coefficient
 # models on REAL independent physical reflect devices. Fixed trial offset
 # and degree chosen before evaluating holdout. No model selection by DUT,
 # no synthetic measurements, no fitted-model fallback on rejection.
 from characterize_cal_kit import fit as mature_fit
 kit_mode=os.environ.get('RF_KIT_DOWNSTREAM_MODE','fixed')
 assert kit_mode in ('fixed','bounded-joint','seeded-joint'), 'Explicit downstream kit mode required'
 kit_models={};kit_reports={}
 band_mask=(common>=1e8)&(common<=6e9)
 bfreq=rf.Frequency.from_f(common[band_mask],unit='hz')
 assert len(bfreq)>=8
 for name,kind,delay in zip([*keys,'Thru(ff)_101504.s2p'],['short','load','open','thru'],[19,0,19,78]):
  settings=dict(kind=kind,source=str(Path(tmp)/name),band_hz=[1e8,6e9],max_abs_s_error=.01,order=3,
                characterization_evidence='Published characterized METAS SRM corpus',
                reference_plane_evidence='Published connector reference',
                fixed_offset_evidence='TEST ONLY fixed approximate trial offset, not independently identified physical parameter',
                offset_ps_loss_gohm_s_z0=[delay,.5,50],thru_bounds=[[max(0,delay-30),0,35],[delay+30,10,75]])
  if kit_mode!='fixed' and kind!='thru':
   seed=1 if kind=='load' else delay
   lower=[0 if kind=='load' else max(0,delay-10),0,50]
   upper=[30 if kind=='load' else delay+10,10,50]
   settings.update(offset_ps_loss_gohm_s_z0=[seed,.5,50],
     reflection_offset_fit={'bounds':[lower,upper],'bounds_evidence':'TEST ONLY predeclared trial bounds; no holdout tuning'},
     initialization='deembed-training' if kit_mode=='seeded-joint' else 'explicit-default')
  try:
   model,q=mature_fit(settings)
   ix=np.searchsorted(model.f,bfreq.f);assert np.all(ix<len(model.f)) and np.array_equal(model.f[ix],bfreq.f)
   kit_reports[kind]=q
   if q['accepted']:kit_models[kind]=model[ix]
  except (ValueError,np.linalg.LinAlgError) as e:
   kit_reports[kind]=dict(accepted=False,diagnostic=str(e))
 impact=dict(scope='Actual measured separate mismatch/offset-short physical holdouts and same-device Thru repeat; fixed trial coefficient model, no physical parameter truth or uncertainty claim',
             band_hz=[1e8,6e9],points=len(bfreq),model_reports=kit_reports,reflect_holdouts={},solt_repeat=None)
 for port in range(2):
  measured=[rf.Network(frequency=bfreq,s=meas[band_mask,j,port,None,None],z0=50) for j in range(3)]
  ideals=[rf.Network(frequency=bfreq,s=known[band_mask,j,None,None],z0=50) for j in range(3)]
  exact=rf.OnePort(measured=measured,ideals=ideals);exact.run()
  polynomial=None
  if all(k in kit_models for k in ('short','load','open')):
   polynomial=rf.OnePort(measured=measured,ideals=[kit_models[k] for k in ('short','load','open')]);polynomial.run()
  for j,name in enumerate(['MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p','OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p']):
   raw=rf.Network(frequency=bfreq,s=verification[band_mask,j,port,None,None],z0=50)
   corrected=exact.apply_cal(raw)
   alternative=polynomial.apply_cal(raw) if polynomial is not None else None
   truth=nets[name];ix=np.searchsorted(truth.f,bfreq.f);in_bounds=ix<len(truth.f)
   same=np.zeros(len(bfreq),bool);same[in_bounds]=truth.f[ix[in_bounds]]==bfreq.f[in_bounds]
   rows_impact=[]
   for i in range(len(bfreq)):
    record=dict(frequency_Hz=float(bfreq.f[i]),reference_available=bool(same[i]),raw_ri=[float(raw.s[i,0,0].real),float(raw.s[i,0,0].imag)],data_based_ri=[float(corrected.s[i,0,0].real),float(corrected.s[i,0,0].imag)])
    if alternative is not None:
     record['model_ri']=[float(alternative.s[i,0,0].real),float(alternative.s[i,0,0].imag)]
     record['model_vs_data_based_abs_delta']=float(abs(alternative.s[i,0,0]-corrected.s[i,0,0]))
    if same[i]:
     ref_value=truth.s[ix[i],0,0]
     record.update(reference_ri=[float(ref_value.real),float(ref_value.imag)],raw_abs_error=float(abs(raw.s[i,0,0]-ref_value)),data_based_abs_error=float(abs(corrected.s[i,0,0]-ref_value)))
     if alternative is not None:record['model_abs_error']=float(abs(alternative.s[i,0,0]-ref_value))
    rows_impact.append(record)
   def max_key(key):
    return max((r[key] for r in rows_impact if key in r),default=None)
   impact['reflect_holdouts'][name+':p'+str(port+1)]=dict(source_sha256=meta[name]['sha256'],compared=int(same.sum()),model_applied=alternative is not None,
        max_raw_abs_error=max_key('raw_abs_error'),max_data_based_abs_error=max_key('data_based_abs_error'),max_model_abs_error=max_key('model_abs_error'),
        max_model_vs_data_based_abs_delta=max_key('model_vs_data_based_abs_delta'),rows=rows_impact)
 if all(k in kit_models for k in ('short','load','open','thru')):
  raw_reflects=[rf.network.two_port_reflect(rf.Network(frequency=bfreq,s=meas[band_mask,j,0,None,None],z0=50),rf.Network(frequency=bfreq,s=meas[band_mask,j,1,None,None],z0=50)) for j in range(3)]
  raw_thru=rf.Network(frequency=bfreq,s=mt[band_mask],z0=50)
  dut_repeat=rf.Network(frequency=bfreq,s=hold[band_mask],z0=50)
  cal_model=rf.SOLT(measured=raw_reflects+[raw_thru],ideals=[rf.network.two_port_reflect(kit_models[k]) for k in ('short','load','open')]+[kit_models['thru']],n_thrus=1)
  cal_model.run();modeled_dut=cal_model.apply_cal(dut_repeat).s
  assert np.isfinite(modeled_dut).all()
  errors=np.max(abs(modeled_dut-a.s[band_mask]),axis=(1,2))
  impact['solt_repeat']=dict(points=len(bfreq),max_model_vs_data_based_abs_delta=float(errors.max()),per_frequency_delta=errors.tolist(),
       max_data_based_same_thru_deviation=float(np.max(abs(a.s[band_mask]-kt[band_mask]))),max_model_same_thru_deviation=float(np.max(abs(modeled_dut-kt[band_mask]))))
 impact['kit_mode']=kit_mode
 impact_name='kit-downstream-calibration-impact.json' if kit_mode=='fixed' else 'kit-downstream-'+kit_mode+'.json'
 (out/impact_name).write_text(json.dumps(impact,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='Cal Kit coefficient vs data-based downstream measured correction',
     models={k:dict(accepted=q['accepted'],maxError=q.get('maxError'),reasons=q.get('rejection_reasons',[])) for k,q in kit_reports.items()},
     reflect_holdouts={k:{p:v for p,v in q.items() if p!='rows'} for k,q in impact['reflect_holdouts'].items()},
     solt_repeat={k:v for k,v in impact['solt_repeat'].items() if k!='per_frequency_delta'} if impact['solt_repeat'] else None)),flush=True)
 # Do not burden the existing browser import with extra repeat-only files.
 paths=[p for p in paths if not Path(p).name.startswith(('RepeatTrain','RepeatHold'))]
 ids={k:v for k,v in ids.items() if not k.startswith(('RepeatTrain','RepeatHold'))}
 report['direct_mature_library']=native
 print(json.dumps(dict(dataset='native SOL SOLT measured comparison',**native)),flush=True)
 expected=np.array([arr(q['solt']['value']) for q in got if 'solt' in q])
 assert len(expected)==len(common)
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
  page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
  page.locator('#file').set_input_files(paths)
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
  page.get_by_role('link',name='RF 分析',exact=True).click()
  if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
  page.locator('.analysis-launch [data-tool="-1"]').click()
  page.locator('#soltReflectMode').select_option('separate')
  # Chromium's native option.disabled is authoritative; Playwright's
  # is_disabled() can return false for an actual disabled option.
  ideal=page.locator('#soltStandardMode option[value=ideal]')
  assert ideal.evaluate('(option)=>option.disabled && option.matches(":disabled")')
  assert page.locator('#soltMeasuredShortField').evaluate('(label)=>label.hidden')
  assert not page.locator('#soltMeasuredShortP1Field').evaluate('(label)=>label.hidden')
  assert page.locator('#soltS2p').is_disabled()
  page.locator('#soltReflectMode').select_option('paired')
  assert not ideal.evaluate('(option)=>option.disabled')
  assert page.locator('#soltMeasuredShortP1Field').evaluate('(label)=>label.hidden')
  page.locator('#soltReflectMode').select_option('separate')
  assert ideal.evaluate('(option)=>option.disabled && option.matches(":disabled")')
  page.locator('#soltStandardMode').select_option('known');page.locator('#soltIsolationMode').select_option('explicit-zero')
  for role in ['Short','Load','Open']:
   for port in [1,2]:
    page.locator('#soltKnown'+role+'P'+str(port)).select_option(ids['Known'+role])
    name='Measured'+role+'P'+str(port);page.locator('#solt'+name).select_option(ids[name])
  for role in ['KnownThru','MeasuredThru','Dut']:page.locator('#solt'+role).select_option(ids[role])
  def download(button):
   start=time.perf_counter()
   # Automatic browser downloads may be throttled; only use the current
   # explicit fallback after verifying its new blob URL, never a stale file.
   from playwright.sync_api import TimeoutError as PlaywrightTimeout
   link=page.locator('#downloadFallbackLink');before=link.get_attribute('href')
   try:
    with page.expect_download(timeout=10000) as info:page.locator('#'+button).click()
   except PlaywrightTimeout:
    page.wait_for_function("(old)=>{const a=document.querySelector('#downloadFallbackLink');return a.href.startsWith('blob:')&&a.getAttribute('href')!==old&&!document.querySelector('#downloadFallback').hidden}",arg=before)
    with page.expect_download(timeout=60000) as info:link.click()
   data=Path(info.value.path()).read_bytes()
   page.wait_for_function("!document.querySelector('main > .bar').inert")
   return data,(time.perf_counter()-start)*1000
  snp,first=download('soltS2p');assert 'Calculated' in page.locator('#soltStatus').text_content()
  repeated,repeat=download('soltS2p');assert repeated==snp and 'Result Cache hit' in page.locator('#soltStatus').text_content()
  output=Path(tmp)/'browser-separate.s2p';output.write_bytes(snp);network=rf.Network(str(output))
  np.testing.assert_array_equal(network.f,common);np.testing.assert_allclose(network.s,expected,rtol=1e-8,atol=1e-10)
  # Browser batch uses one raw acquisition as calibration and two other actual acquisitions as DUTs.
  # Both DUTs are independent acquisitions of the same physical Thru; numeric agreement only.
  page.locator('#soltMeasuredThru').select_option(ids['BatchTrain'])
  page.locator('#soltBatchDuts').select_option(ids['BatchHold']);page.locator('#soltBatchRun').click()
  page.wait_for_function("document.querySelector('#soltBatchResults tbody')?.rows.length===2")
  batch_terms=[wave_fit_thru(kt[i],batch_train[i],dict(forward=mobius_solve(known[i],meas[i,:,0]),reverse=mobius_solve(known[i],meas[i,:,1])),dict(forward=0j,reverse=0j)) for i in range(len(common))]
  batch_errors=[]
  for j,raw in enumerate([hold,batch_hold]):
   data,_=download('soltBatchS2p'+str(j));f=Path(tmp)/('batch-corrected-'+str(j)+'.s2p');f.write_bytes(data);actual=rf.Network(str(f));np.testing.assert_array_equal(actual.f,common)
   ref_batch=np.array([wave_correct(raw[i],batch_terms[i]) for i in range(len(common))]);np.testing.assert_allclose(actual.s,ref_batch,rtol=1e-8,atol=1e-10);batch_errors.append(float(np.max(abs(actual.s-ref_batch))))
  print(json.dumps(dict(dataset='browser batch SOLT measured repeat parity',duts=2,points=2*len(common),max_delta=max(batch_errors),scope='distinct acquisitions of same Thru, not independent physical devices')),flush=True)
  page.locator('#soltBatchDuts').select_option([]);assert page.locator('#soltBatchResults tbody').count()==0
  page.locator('#soltMeasuredThru').select_option(ids['MeasuredThru'])
  page.locator('#soltVerifyReference').select_option(ids['IndependentNumericalOracle']);page.locator('#soltVerifyTolerance').fill('0.000001')
  page.locator('#soltVerifyGrid').select_option('exact')
  verification,_=download('soltVerifyRun');vr=list(csv.DictReader(io.StringIO(verification.decode('utf-8-sig'))))
  assert len(vr)==len(common) and all(q['status']=='pass' and q['reference_source']==ids['IndependentNumericalOracle'] for q in vr)
  np.testing.assert_allclose([float(q['max_abs_delta']) for q in vr],np.max(abs(network.s-oracle),axis=(1,2)),rtol=1e-8,atol=1e-10)
  page.locator('#soltVerifyReference').select_option(ids['KnownThru']);page.locator('#soltVerifyRun').click()
  page.wait_for_function("document.querySelector('#soltStatus').textContent.includes('distinct from all calibration')")
  report['browser_verification_numerical_only']=dict(points=len(vr),max_abs_delta=max(float(q['max_abs_delta']) for q in vr),same_calibration_source_rejected=True,scope='independent wave solver on original Thru repeat, NOT physical holdout')
  diagnostic,_=download('soltCsv');records=list(csv.DictReader(io.StringIO(diagnostic.decode('utf-8-sig'))))
  assert len(records)==len(common) and all(q['status']=='ok' for q in records)
  provenance=json.loads(records[0]['provenance']);assert provenance['mode']=='separate-s1p' and provenance['measured']==[[ids['Measured'+role+'P'+str(port)] for port in [1,2]] for role in ['Short','Load','Open']]
  page.locator('#soltMeasuredShortP2').select_option(ids['MeasuredShortP1'])
  page.locator('#soltS2p').click();page.wait_for_function("document.querySelector('#soltStatus').textContent.includes('不同來源')")
  page.locator('#soltMeasuredShortP2').select_option(ids['MeasuredShortP2'])
  restored,_=download('soltS2p');assert restored==snp and 'Calculated' in page.locator('#soltStatus').text_content()
  # Use original characterized standard bytes, not derived grid subsets.
  original_ids={role:meta[name]['sha256'] for role,name in zip(['Short','Load','Open','Thru'],[*keys,'Thru(ff)_101504.s2p'])}
  original_paths=[str(Path(tmp)/name) for name in [*keys,'Thru(ff)_101504.s2p']]
  page.locator('#file').set_input_files(original_paths)
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
  for role in ['Short','Load','Open']:
   for port in [1,2]:page.locator('#soltKnown'+role+'P'+str(port)).select_option(original_ids[role])
  page.locator('#soltKnownThru').select_option(original_ids['Thru'])
  assert page.locator('#soltKnownGrid').input_value()=='exact'
  assert any(not np.array_equal(nets[name].f,common) for name in [*keys,'Thru(ff)_101504.s2p'])
  page.locator('#soltS2p').click();page.wait_for_function("document.querySelector('#soltStatus').textContent.includes('尺寸') || document.querySelector('#soltStatus').textContent.includes('頻率網格不一致')")
  page.locator('#soltKnownGrid').select_option('exact-subset')
  original_snp,original_ms=download('soltS2p');assert 'Calculated' in page.locator('#soltStatus').text_content()
  original_repeat,original_repeat_ms=download('soltS2p');assert original_repeat==original_snp and 'Result Cache hit' in page.locator('#soltStatus').text_content()
  original_out=Path(tmp)/'browser-original-known.s2p';original_out.write_bytes(original_snp);original_net=rf.Network(str(original_out))
  np.testing.assert_array_equal(original_net.f,common);np.testing.assert_array_equal(original_net.s,network.s)
  diag,_=download('soltCsv');record=next(csv.DictReader(io.StringIO(diag.decode('utf-8-sig'))));prov=json.loads(record['provenance'])
  assert prov['knownGrid']=='exact-subset' and prov['knownThru']==original_ids['Thru'] and prov['known']==[[original_ids[r]]*2 for r in ['Short','Load','Open']]
  page.locator('#soltKnownGrid').select_option('exact');page.locator('#soltS2p').click();page.wait_for_function("document.querySelector('#soltStatus').textContent.includes('尺寸') || document.querySelector('#soltStatus').textContent.includes('頻率網格不一致')")
  page.locator('#soltKnownGrid').select_option('exact-subset');again,_=download('soltS2p');assert again==original_snp and 'Calculated' in page.locator('#soltStatus').text_content()
  # Browser mixed-source transfer keeps the full original characterized Thru.
  # This DUT is a withheld acquisition of the same physical Thru, so this
  # compares numerical implementations, not independent device accuracy.
  for kind,role in zip(('short','load','open','thru'),('Short','Load','Open','Thru')):
   page.locator('#kitBatch'+kind).select_option(original_ids[role])
  page.locator('#kitBatchSelectedBand').check()
  page.locator('#kitBatchMin').fill('0.1');page.locator('#kitBatchMax').fill('6')
  page.locator('#kitBatchDirect').click(timeout=60000)
  page.wait_for_function("!document.querySelector('#kitBatchExport').disabled",timeout=120000)
  fit_bytes,_=download('kitBatchExport');fit_rows=json.loads(fit_bytes)['results']
  for row in fit_rows[:3]:assert row['summary']['accepted'] and row['holdout']['accepted'],row['kind']
  page.locator('#kitBatchKnown').check();page.locator('#kitReuseBothPorts').check()
  page.locator('#kitTransferPlane').fill('Published characterized coax planes')
  page.locator('#kitTransferMixed').click()
  page.wait_for_function("document.querySelector('#kitBatchStatus').textContent.startsWith('已指派 OSL 候選模型')")
  assert page.locator('#soltKnownThru').input_value()==original_ids['Thru']
  assert page.locator('#soltMeasuredThru').input_value()==ids['MeasuredThru']
  assert page.locator('#soltKitSave').is_disabled()
  page.locator('#soltDut').select_option(ids['Dut'])
  page.locator('#soltS2p').click()
  page.wait_for_function("document.querySelector('#soltStatus').textContent.includes('涵蓋') || document.querySelector('#soltStatus').textContent.includes('頻率網格') || document.querySelector('#soltStatus').textContent.includes('精確頻點') || document.querySelector('#soltStatus').textContent.includes('missing exact frequency')")
  band_ix=np.flatnonzero((common>=1e8)&(common<=6e9))
  assert len(band_ix)>=12
  bfreq=rf.Frequency.from_f(common[band_ix],unit='Hz')
  # The browser now creates a new immutable exact-subset DUT from the
  # original published raw repeat, rather than requiring an offline CSV/SnP edit.
  page.locator('#soltCoverageCheck').click()
  assert f'共同 {len(band_ix)} / {len(common)} 個精確頻點' in page.locator('#soltCoverageStatus').inner_text()
  assert page.locator('#soltDut').input_value()==ids['Dut']
  page.locator('#soltCoverageCreate').click()
  page.wait_for_function("document.querySelector('#soltCoverageStatus').textContent.startsWith('已選取') && !document.querySelector('main > .bar').inert")
  band_id=page.locator('#soltDut').input_value();assert band_id!=ids['Dut']
  assert page.locator('#soltMeasuredGrid').input_value()=='exact-subset'
  assert page.locator('#soltKnownGrid').input_value()=='exact-subset'
  assert page.locator('#soltDut option[value="'+ids['Dut']+'"]').count()==1
  # Download the uncorrected derived source and prove every copied raw RI.
  page.get_by_role('link',name='資料與專案',exact=True).click()
  with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
  raw_subset_path=Path(tmp)/'browser-original-exact-subset.s2p';raw_subset_path.write_bytes(Path(e.value.path()).read_bytes())
  raw_subset=rf.Network(str(raw_subset_path));np.testing.assert_array_equal(raw_subset.f,bfreq.f);np.testing.assert_array_equal(raw_subset.s,hold[band_ix])
  assert hashlib.sha256(raw_subset_path.read_bytes()).hexdigest()==band_id and ids['Dut'] in raw_subset_path.read_text()
  page.get_by_role('link',name='RF 分析',exact=True).click()
  if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
  page.locator('.analysis-launch [data-tool="-1"]').click()
  print('SOLT original DUT exact-grid subset browser import and raw RI identity PASS')
  mix_bytes,_=download('soltS2p');mix_path=Path(tmp)/'browser-mixed.s2p';mix_path.write_bytes(mix_bytes)
  mix=rf.Network(str(mix_path));np.testing.assert_array_equal(mix.f,bfreq.f)
  from kit_abcd_reference import model as kit_abcd_model
  wide=nets['Thru(ff)_101504.s2p']; ix=np.flatnonzero(wide.f==39.6e9); assert len(ix)==1
  point=wide.s[ix[0]]; assert point[0,1]==point[1,0] and abs(point[0,0]-point[1,1])/2>0.0149
  by_kind={r['kind']:r['summary'] for r in fit_rows[:3]}
  kfit=np.stack([kit_abcd_model(by_kind[k],bfreq.f)[:,0,0] for k in ('short','load','open')],axis=1)
  mixed_wave=np.array([wave_correct(hold[i],wave_fit_thru(kt[i],mt[i],dict(forward=mobius_solve(kfit[j],meas[i,:,0]),reverse=mobius_solve(kfit[j],meas[i,:,1])),dict(forward=0j,reverse=0j))) for j,i in enumerate(band_ix)])
  np.testing.assert_allclose(mix.s,mixed_wave,rtol=1e-8,atol=1e-10)
  n1=lambda z:rf.Network(frequency=bfreq,s=z[:,None,None],z0=50)
  n2=lambda z:rf.Network(frequency=bfreq,s=z,z0=50)
  mixed_skrf=rf.SOLT(measured=[rf.network.two_port_reflect(n1(meas[band_ix,j,0]),n1(meas[band_ix,j,1])) for j in range(3)]+[n2(mt[band_ix])],
   ideals=[rf.network.two_port_reflect(n1(kfit[:,j])) for j in range(3)]+[n2(kt[band_ix])],n_thrus=1)
  mixed_skrf.run();np.testing.assert_allclose(mix.s,mixed_skrf.apply_cal(n2(hold[band_ix])).s,rtol=1e-8,atol=1e-10)
  diagnostic,_=download('soltCsv')
  mixed_prov=json.loads(next(csv.DictReader(io.StringIO(diagnostic.decode('utf-8-sig'))))['provenance'])
  assert mixed_prov['knownThru']==original_ids['Thru'] and mixed_prov['knownSourceKind']==[['candidate-model']*2]*3
  assert mixed_prov['knownThruSourceKind']=='original-characterized-thru' and mixed_prov['knownSourceOrigin']==[[original_ids[r]]*2 for r in ('Short','Load','Open')]
  report['browser_mixed_source_solt']=dict(points=len(band_ix),original_thru_sha256=original_ids['Thru'],
    max_independent_wave_delta=float(np.max(abs(mix.s-mixed_wave))),
    max_all_original_delta=float(np.max(abs(mix.s-original_net.s[band_ix]))),
    physical_qualification='NOT_ESTABLISHED',scope='same-device withheld Thru repeat; no interpolation')
  for role in ['Short','Load','Open']:
   for port in [1,2]:page.locator('#soltKnown'+role+'P'+str(port)).select_option(original_ids[role])
  page.locator('#soltKitPlane').fill('')
  page.locator('#soltDut').select_option(ids['Dut'])
  page.locator('#soltMeasuredGrid').select_option('exact')
  # Direct use of the wider raw calibration acquisitions for a sparse DUT:
  # derive ONLY the selection of original observed rows; no interpolation.
  subset_ix=np.arange(0,len(common),3)
  short_path=Path(tmp)/'SparseOriginalDut.s2p'
  with short_path.open('w') as stream:
   stream.write('! Original measured DUT sparse row selection; never interpolated\n# Hz S RI R 50\n')
   for i in subset_ix:stream.write(' '.join([format(common[i],'.17g'),*[format(x,'.17g') for z in hold[i].T.flat for x in [z.real,z.imag]]])+'\n')
  sparse_hash=hashlib.sha256(short_path.read_bytes()).hexdigest()
  page.locator('#file').set_input_files(str(short_path))
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
  page.locator('#soltDut').select_option(sparse_hash)
  page.locator('#soltS2p').click();page.wait_for_function("document.querySelector('#soltStatus').textContent.includes('尺寸')")
  page.locator('#soltMeasuredGrid').select_option('exact-subset')
  sub_bytes,_=download('soltS2p');sub_path=Path(tmp)/'browser-sparse-corrected.s2p';sub_path.write_bytes(sub_bytes);sparse=rf.Network(str(sub_path))
  np.testing.assert_array_equal(sparse.f,common[subset_ix]);np.testing.assert_allclose(sparse.s,oracle[subset_ix],rtol=1e-8,atol=1e-10)
  sub_repeat,_=download('soltS2p');assert sub_repeat==sub_bytes and 'Result Cache hit' in page.locator('#soltStatus').text_content()
  diag,_=download('soltCsv');sub_prov=json.loads(next(csv.DictReader(io.StringIO(diag.decode('utf-8-sig'))))['provenance']);assert sub_prov['measuredGrid']=='exact-subset'
  page.locator('#soltMeasuredGrid').select_option('exact');page.locator('#soltS2p').click();page.wait_for_function("document.querySelector('#soltStatus').textContent.includes('尺寸')")
  page.locator('#soltDut').select_option(ids['Dut'])
  report['browser_measured_grid_subset']=dict(points=len(sparse),max_independent_wave_delta=float(np.max(np.abs(sparse.s-oracle[subset_ix]))),scope='actual raw same-thru repeat; sparse selection only, no interpolation',cache_policy_invalidated=True)
  # Full Web -> hashed local manifest -> subprocess -> original-grid SnP.
  from local_job_reference import run_local_job
  for key,value in dict(soltLocalKnownEvidence='METAS characterized standards',soltLocalPlaneEvidence='Published connector reference plane',soltLocalRawEvidence='Published raw driven reflect and directional thru observations').items():page.locator('#'+key).fill(value)
  job_bytes,_=download('soltLocalJob');job=json.loads(job_bytes)
  assert job['known_grid']=='exact-subset' and job['dut']['sha256']==ids['Dut']
  assert [x['sha256'] for pair in job['known_reflect_pairs'] for x in pair]==[original_ids[r] for r in ['Short','Short','Load','Load','Open','Open']]
  local,local_report=run_local_job(tmp,'solt-browser-local',job_bytes)
  np.testing.assert_allclose(local.s,ref.s,rtol=1e-8,atol=1e-10)
  assert local_report['source_sha256']['dut']==ids['Dut'] and all(local_report['valid'])
  bad_job=dict(job,dut=dict(job['dut'],sha256='0'*64))
  run_local_job(tmp,'solt-bad-hash',json.dumps(bad_job).encode(),refuse_hash=True)
  # Exercise requested numeric verification against the independent wave
  # solver on the very same held-out Thru observation, not physical accuracy.
  page.locator('#soltVerifyReference').select_option(ids['IndependentNumericalOracle'])
  page.locator('#soltVerifyTolerance').fill('0.000001')
  page.locator('#soltLocalVerify').check()
  page.locator('#soltLocalVerifyEvidence').fill('TEST ONLY independent numerical wave solver; not physical characterization')
  page.locator('#soltLocalVerifyPlane').fill('Same connector reference plane convention')
  verify_job_bytes,_=download('soltLocalJob');verify_job=json.loads(verify_job_bytes)
  assert verify_job['verification']['reference']['sha256']==ids['IndependentNumericalOracle']
  verified,verified_report=run_local_job(tmp,'solt-browser-local-verified',verify_job_bytes)
  assert verified_report['verification']['full_pass'];np.testing.assert_array_equal(verified.s,local.s)
  # Exact RI values must survive both JSON and CSV serialization.
  np.testing.assert_array_equal(np.asarray(verified_report['raw_dut_ri']),np.stack((hold.real,hold.imag),axis=-1))
  vrows=verified_report['verification']['rows']
  np.testing.assert_array_equal(np.asarray([r['corrected_ri'] for r in vrows]),np.stack((verified.s.real,verified.s.imag),axis=-1))
  np.testing.assert_array_equal(np.asarray([r['reference_ri'] for r in vrows]),np.stack((oracle.real,oracle.imag),axis=-1))
  with (Path(tmp)/'solt-browser-local-verified-output'/'verification.csv').open(newline='',encoding='utf-8') as stream:
   exported=list(csv.DictReader(stream))
  assert len(exported)==len(vrows)==len(common)
  for i,(row,q) in enumerate(zip(exported,vrows)):
   assert int(row['original_index'])==q['original_index']==i
   assert int(row['reference_index'])==q['reference_index']==i
   assert float(row['frequency_Hz'])==q['frequency_Hz']==common[i]
   assert row['status']==q['status']=='pass'
   for key in ('corrected_ri','reference_ri','element_abs_delta'):
    assert json.loads(row[key])==q[key]

  # Web SOLT mixed entered coefficients on the same measured data.
  # The numerical oracle is explicitly TEST ONLY, not an independent
  # physical DUT reference. Do not export a candidate kit from this test.
  page.locator('#soltLocalBandStartGHz').fill(str(band[0]/1e9))
  page.locator('#soltLocalBandStopGHz').fill(str(band[1]/1e9))
  page.locator('#soltVerifyGrid').select_option('exact-overlap')
  page.locator('#soltVerifyTolerance').fill('0.01')
  selected_job=json.loads(download('soltLocalJob')[0])
  entered_short=repeat_trial['fit_reports']['known_reflect_pairs_0_p1']
  short_entry_job=dict(kind='short',source=selected_job['known_reflect_pairs'][0][0],
      band_hz=band,max_abs_s_error=0.01,
      characterization_evidence='Published characterized METAS Short',
      reference_plane_evidence='Published connector reference',
      instrument_profile=COEFFICIENT_PROFILE,
      instrument_profile_evidence='TEST ONLY documented display units; no instrument checked',
      entry_evidence='TEST ONLY predeclared candidate display values; not actual readback',
      entries={r['parameter']:r['entry_value'] for r in entered_short['instrument_entry']['rows']})
  short_entry_path=Path(tmp)/'solt-web-entry-short.json'
  short_entry_path.write_text(json.dumps(short_entry_job),encoding='utf-8')
  page.locator('#soltEntryJob_known_reflect_pairs_0_p1').set_input_files(str(short_entry_path))
  page.wait_for_function("document.querySelector('#soltEntryJob_known_reflect_pairs_0_p1').closest('label').nextElementSibling.textContent.includes('已載入') && !document.querySelector('main > .bar').inert")
  page.locator('#soltEntryComparisonLimit').fill('0.01')
  page.locator('#soltImpact_known_reflect_pairs_0_p1').fill('0.01')
  entered_bytes,_=download('soltEntryComparisonJob')
  entered_job=json.loads(entered_bytes)
  assert entered_job['calibration']==selected_job
  assert entered_job['fits']=={'known_reflect_pairs_0_p1':short_entry_job}
  assert entered_job['diagnose_standard_impact'] is True
  assert entered_job['standard_impact_limits']=={'known_reflect_pairs_0_p1':.01}
  assert set(entered_job['data_based_roles'])==set(trial_fits)-{'known_reflect_pairs_0_p1'}
  manifest_entry=Path(tmp)/'solt-entry-browser-comparison.json';manifest_entry.write_bytes(entered_bytes)
  dest_entry=Path(tmp)/'solt-entry-browser-comparison-output'
  proc_entry=subprocess.run([sys.executable,str(ROOT/'tools'/'compare_kit_calibration.py'),str(manifest_entry),str(dest_entry)],cwd=ROOT,text=True,capture_output=True)
  result_entry=json.loads((dest_entry/'kit-calibration-comparison.json').read_text(encoding='utf-8'))
  assert proc_entry.returncode==0 and result_entry['status']=='pass',proc_entry.stderr
  assert result_entry['fit_reports']['known_reflect_pairs_0_p1']['nfev']==0
  assert not result_entry['physical_qualification']
  assert result_entry['comparison']['points']==len(selected_grid)
  for role in entered_job['data_based_roles']:
   assert result_entry['coefficient_based']['source_sha256'][role]==result_entry['data_based']['source_sha256'][role]
  assert result_entry['candidate_parameter_sources']['known_reflect_pairs_0_p1']=='explicit-entered-values'
  assert result_entry['standard_impact_acceptance']['full_pass']
  assert result_entry['standard_impact_acceptance']['roles']['known_reflect_pairs_0_p1']['limit']==.01
  wrong_short=Path(tmp)/'solt-entry-wrong-hash.json'
  wrong_short.write_text(json.dumps(dict(short_entry_job,source=dict(short_entry_job['source'],sha256='0'*64))),encoding='utf-8')
  page.locator('#soltEntryJob_known_reflect_pairs_0_p1').set_input_files(str(wrong_short))
  page.wait_for_function("document.querySelector('#soltEntryJob_known_reflect_pairs_0_p1').closest('label').nextElementSibling.textContent.includes('mismatch') && !document.querySelector('main > .bar').inert")
  assert page.locator('#soltImpact_known_reflect_pairs_0_p1').is_disabled()
  assert not page.locator('#soltImpact_known_reflect_pairs_0_p1').input_value()
  page.locator('#soltEntryComparisonJob').click()
  assert '至少選擇' in page.locator('#soltEntryComparisonStatus').text_content()
  page.locator('#soltLocalBandStartGHz').fill('')
  page.locator('#soltLocalBandStopGHz').fill('')
  page.locator('#soltVerifyGrid').select_option('exact')
  page.locator('#soltVerifyTolerance').fill('0.000001')
  report['browser_solt_entered_comparison']=dict(points=result_entry['comparison']['points'],
      max_delta=result_entry['comparison']['max_abs_delta'],status=result_entry['status'],
      source_hash_refused=True,retained_roles=entered_job['data_based_roles'],
      scope='Measured same-Thru numerical oracle only; no independent physical qualification')
  # Reuse the same measured-data oracle but specify a deliberately tighter
  # comparison than its nonzero floating-point difference. No corrected file.
  comparison=verified_report['verification']['max_abs_delta']
  assert comparison>0
  verify_job['verification']['max_abs_s_error']=comparison/2
  _,refused=run_local_job(tmp,'solt-browser-local-refused',json.dumps(verify_job).encode(),refuse_verification=True)
  # Independent vector reduction of the complete complex comparison, on the
  # same original measured Thru repeat. Matrix order is receiving, driving.
  errors_by_element=np.abs(verified.s-oracle)
  for verification_report,limit in ((verified_report,1e-6),(refused,comparison/2)):
   summary=verification_report['verification']
   np.testing.assert_array_equal(summary['element_max_abs_delta'],errors_by_element.max(axis=0))
   np.testing.assert_array_equal(summary['element_failed_points'],(errors_by_element>limit).sum(axis=0))
   assert summary['element_order']=="S[row=receiving port, column=driving port]"
   assert summary['passed']==int(np.count_nonzero(np.all(errors_by_element<=limit,axis=(1,2))))
  assert max(np.asarray(refused['verification']['element_failed_points']).flat)>0

  page.locator('#soltLocalVerify').uncheck()
  report['browser_local_solt']=dict(points=len(local),max_library_delta=float(np.max(abs(local.s-ref.s))),source_hash_refused=True,verification_points=verified_report['verification']['passed'],verification_max_error=comparison,failed_verification_withholds_snp=True,scope='same Thru physical repeat only')
  for role in ['Short','Load','Open']:
   page.locator('#solKnown'+role).select_option(original_ids[role])
   page.locator('#solMeasured'+role).select_option(ids['Measured'+role+'P1'])
  page.locator('#solDut').select_option(ids['IndependentMismatchP1'])
  page.locator('#solLocalGrid').select_option('exact-subset')
  page.locator('#solLocalKnownEvidence').fill('METAS characterized standards')
  page.locator('#solLocalPlaneEvidence').fill('Published connector reference')
  sol_bytes,_=download('solLocalJob')
  sol,sol_report=run_local_job(tmp,'sol-browser-local',sol_bytes)
  np.testing.assert_allclose(sol.s[:,0,0],refs[:,0,0],rtol=1e-8,atol=1e-10)
  # Direct Web SOL must use the same explicit known-grid contract as
  # the mature local job. Use original characterized files, not pre-cut ones.
  page.locator('#solLocalGrid').select_option('exact')
  page.locator('#solTouchstone').click()
  page.wait_for_function("document.querySelector('#solStatus').textContent.includes('尺寸') || document.querySelector('#solStatus').textContent.includes('頻率網格不一致')")
  page.locator('#solLocalGrid').select_option('exact-subset')
  direct_bytes,_=download('solTouchstone')
  direct_path=Path(tmp)/'sol-direct-original-known.s1p';direct_path.write_bytes(direct_bytes)
  direct=rf.Network(str(direct_path))
  np.testing.assert_array_equal(direct.f,common)
  np.testing.assert_allclose(direct.s,sol.s,rtol=1e-8,atol=1e-10)
  repeat_bytes,_=download('solTouchstone')
  assert repeat_bytes==direct_bytes and '重用校正係數' in page.locator('#solStatus').text_content()
  page.locator('#solLocalGrid').select_option('exact')
  page.locator('#solTouchstone').click()
  page.wait_for_function("document.querySelector('#solStatus').textContent.includes('尺寸') || document.querySelector('#solStatus').textContent.includes('頻率網格不一致')")
  page.locator('#solLocalGrid').select_option('exact-subset')
  report['browser_direct_sol_subset']=dict(points=len(direct),max_native_delta=float(np.max(abs(direct.s-sol.s))),repeat_byte_exact=True,exact_policy_refused=True,cache_policy_invalidated=True)

  # Full original characterized mismatch reference: exact intersection
  # only, with unmeasured reference points explicitly refused for output.
  physical_name='MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p'
  page.locator('#file').set_input_files(str(Path(tmp)/physical_name))
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
  page.locator('#solLocalVerify').check()
  page.locator('#solLocalVerifyReference').select_option(meta[physical_name]['sha256'])
  page.locator('#solLocalVerifyGrid').select_option('exact-overlap')
  page.locator('#solLocalVerifyTolerance').fill('0.01')
  page.locator('#solLocalVerifyEvidence').fill('Published independently characterized METAS mismatch standard')
  page.locator('#solLocalVerifyPlane').fill('Published connector reference')
  physical_job,_=download('solLocalJob')
  _,physical_report=run_local_job(tmp,'sol-physical-overlap',physical_job,refuse_verification=True)
  pv=physical_report['verification']
  ix=np.flatnonzero(np.isin(common,nets[physical_name].f))
  assert 0<len(ix)<len(common) and pv['compared']==len(ix)
  physical_ref=nets[physical_name].s[np.searchsorted(nets[physical_name].f,common[ix]),0,0]
  err=np.abs(sol.s[ix,0,0]-physical_ref)
  np.testing.assert_allclose(pv['max_abs_delta'],err.max(),rtol=1e-10,atol=1e-12)
  assert pv['passed']==int((err<=.01).sum())
  assert sum(q['status']=='uncompared' for q in pv['rows'])==len(common)-len(ix)
  # Web SOL entered-value comparison on original measured Mismatch.
  # Preserve incomplete reference coverage; no interpolation or false PASS.
  page.locator('#solLocalBandStartGHz').fill(str(band[0]/1e9))
  page.locator('#solLocalBandStopGHz').fill(str(band[1]/1e9))
  raw_sol_job=json.loads(download('solLocalJob')[0])
  entered_load=repeat_trial['fit_reports']['known_reflect_pairs_1_p1']
  load_entry_job=dict(kind='load',source=raw_sol_job['known'][1],
      band_hz=band,max_abs_s_error=0.01,
      characterization_evidence='Published characterized METAS Load',
      reference_plane_evidence='Published connector reference',
      instrument_profile=PXIE_LOAD_PROFILE,
      instrument_profile_evidence='TEST ONLY documented display units; no instrument checked',
      entry_evidence='TEST ONLY predeclared candidate display values; not actual readback',
      entries={r['parameter']:r['entry_value'] for r in entered_load['instrument_entry']['rows']})
  load_entry_path=Path(tmp)/'sol-web-entry-load.json'
  load_entry_path.write_text(json.dumps(load_entry_job),encoding='utf-8')
  page.locator('#solEntryJobload').set_input_files(str(load_entry_path))
  page.wait_for_function("document.querySelector('#solEntryJobload').closest('label').nextElementSibling.textContent.includes('已載入') && !document.querySelector('main > .bar').inert")
  page.locator('#solEntryComparisonLimit').fill('0.01')
  page.locator('#solImpact_known_1').fill('0.01')
  comparison_bytes,_=download('solEntryComparisonJob')
  comparison_job=json.loads(comparison_bytes)
  assert comparison_job['calibration']==raw_sol_job
  assert comparison_job['fits']=={'known_1':load_entry_job}
  assert comparison_job['diagnose_standard_impact'] is True
  assert comparison_job['standard_impact_limits']=={'known_1':.01}
  assert comparison_job['data_based_roles']==['known_0','known_2']
  manifest=Path(tmp)/'sol-entry-browser-comparison.json';manifest.write_bytes(comparison_bytes)
  destination=Path(tmp)/'sol-entry-browser-comparison-output'
  proc=subprocess.run([sys.executable,str(ROOT/'tools'/'compare_kit_calibration.py'),str(manifest),str(destination),
      '--export-candidate-kit'],cwd=ROOT,text=True,capture_output=True)
  result_entry=json.loads((destination/'kit-calibration-comparison.json').read_text(encoding='utf-8'))
  assert proc.returncode!=0 and result_entry['status']=='comparison-failed',proc.stderr
  assert result_entry['fit_reports']['known_1']['nfev']==0
  assert result_entry['candidate_parameter_sources']['known_1']=='explicit-entered-values'
  assert result_entry['standard_impact_acceptance']['full_pass']
  assert result_entry['standard_impact_acceptance']['roles']['known_1']['limit']==.01
  assert not result_entry['physical_qualification'] and not (destination/'candidate-kit').exists()
  assert result_entry['verification_coverage']['data_based']['compared']<result_entry['verification_coverage']['data_based']['points']
  # Wrong original hash must not leave the previous imported job active.
  wrong=Path(tmp)/'sol-entry-wrong-hash.json'
  wrong.write_text(json.dumps(dict(load_entry_job,source=dict(load_entry_job['source'],sha256='0'*64))),encoding='utf-8')
  page.locator('#solEntryJobload').set_input_files(str(wrong))
  page.wait_for_function("document.querySelector('#solEntryJobload').closest('label').nextElementSibling.textContent.includes('SHA mismatch') && !document.querySelector('main > .bar').inert")
  assert page.locator('#solImpact_known_1').is_disabled()
  assert not page.locator('#solImpact_known_1').input_value()
  page.locator('#solEntryComparisonJob').click()
  assert '至少選擇' in page.locator('#solEntryComparisonStatus').text_content()
  page.locator('#solLocalBandStartGHz').fill('')
  page.locator('#solLocalBandStopGHz').fill('')
  report['browser_sol_entered_comparison']=dict(status=result_entry['status'],
      coverage=result_entry['verification_coverage'],source_hash_refused=True,
      parameter_source=result_entry['candidate_parameter_sources']['known_1'],
      scope='Actual excluded reflection reference; incomplete frequency coverage refuses candidate export')
  # Numeric verification on the full original measured grid, then an
  # explicitly selected band with the same unchanged reference.
  page.locator('#solLocalVerifyReference').select_option(ids['IndependentSolNumericalOracle'])
  page.locator('#solLocalVerifyGrid').select_option('exact')
  page.locator('#solLocalVerifyTolerance').fill('0.000001')
  page.locator('#solLocalVerifyEvidence').fill('TEST ONLY independent Mobius numerical comparison; not physical characterization')
  page.locator('#solLocalMaxResidual').fill('0.000001')
  verified_bytes,_=download('solLocalJob')
  verified_sol,verified_sol_report=run_local_job(tmp,'sol-web-verified',verified_bytes)
  assert verified_sol_report['verification']['full_pass']
  np.testing.assert_array_equal(verified_sol.s,sol.s)
  page.locator('#solLocalBandStartGHz').fill(str(common[0]/1e9))
  page.locator('#solLocalBandStopGHz').fill(str(common[19]/1e9))
  page.locator('#solLocalVerifyGrid').select_option('exact-overlap')
  band_bytes,_=download('solLocalJob')
  band_sol,band_report=run_local_job(tmp,'sol-web-band',band_bytes)
  np.testing.assert_array_equal(band_sol.f,common[:20])
  np.testing.assert_array_equal(band_report['original_indices'],np.arange(20))
  np.testing.assert_allclose(band_sol.s,sol.s[:20],rtol=1e-8,atol=1e-10)
  assert band_report['verification']['full_pass']
  page.locator('#solLocalVerify').uncheck()
  report['browser_local_sol']=dict(points=len(sol),max_library_delta=float(np.max(abs(sol.s[:,0,0]-refs[:,0,0]))),physical_overlap_points=len(ix),physical_overlap_max_delta=float(err.max()),physical_overlap_full_export_refused=True,numerical_verification_passed=verified_sol_report['verification']['passed'],selected_band_points=len(band_sol),scope='Distinct measured mismatch with independently characterized exact overlap; full grid numerical oracle only, not uncertainty qualification')

  print(json.dumps(dict(dataset='browser to native SOL/SOLT',sol=report['browser_local_sol'],solt=report['browser_local_solt'])),flush=True)
  # Portable data-based kit using the four unmodified characterized source files.
  page.locator('#soltKitPlane').fill('METAS characterized connector reference plane; external data')
  manifest_bytes,_=download('soltKitSave');manifest=json.loads(manifest_bytes)
  assert manifest['format']=='RF Studio Data-based Cal Kit' and manifest['knownGrid']=='exact-subset'
  assert manifest['referenceZ0']==50 and manifest['commonExactPoints']>=len(common)
  assert [a['sourceSha256'] for a in manifest['assignments']]==[original_ids[r] for r in ['Short','Short','Load','Load','Open','Open','Thru']]
  # A tampered manifest must leave all current selections unchanged.
  bad=dict(manifest,commonExactPoints=manifest['commonExactPoints']+1);bad_path=Path(tmp)/'bad-kit.json';bad_path.write_text(json.dumps(bad))
  good_path=Path(tmp)/'kit.json';good_path.write_bytes(manifest_bytes)
  page.locator('#soltKitRestore').set_input_files(str(bad_path));page.wait_for_function("document.querySelector('#soltKitStatus').textContent.includes('metadata differs')")
  assert page.locator('#soltKnownShortP1').input_value()==original_ids['Short']
  page.locator('#soltKnownShortP1').select_option(ids['KnownShort'])
  page.locator('#soltKnownGrid').select_option('exact')
  page.locator('#soltKitPlane').fill('different note')
  page.locator('#soltKitRestore').set_input_files(str(good_path));page.wait_for_function("document.querySelector('#soltKitStatus').textContent.includes('已還原 7')")
  assert page.locator('#soltKnownShortP1').input_value()==original_ids['Short'] and page.locator('#soltKnownGrid').input_value()=='exact-subset'
  assert page.locator('#soltKitPlane').input_value()==manifest['referencePlane']
  restored_bytes,_=download('soltS2p');assert 'Calculated' in page.locator('#soltStatus').text_content()
  restored_path=Path(tmp)/'browser-restored-kit.s2p';restored_path.write_bytes(restored_bytes);restored_net=rf.Network(str(restored_path))
  np.testing.assert_array_equal(restored_net.f,common);np.testing.assert_array_equal(restored_net.s,original_net.s)
  restored_manifest,_=download('soltKitSave');assert restored_manifest==manifest_bytes
  assert not errors,errors;browser.close()
 report['browser_data_based_kit']=dict(points=len(restored_net),max_restored_difference=float(np.max(np.abs(restored_net.s-original_net.s))),common_exact_points=manifest['commonExactPoints'],roles=len(manifest['assignments']),manifest_byte_exact=True,tampered_metadata_rejected=True,original_sha256=original_ids)
 report['browser_original_known_grid']=dict(points=len(original_net),max_subset_difference=float(np.max(np.abs(original_net.s-network.s))),original_sha256=original_ids,exact_mode_refused=True,cache_policy_invalidated=True,first_ms=original_ms,repeat_ms=original_repeat_ms)
 report['browser_separate_s1p']=dict(points=len(network),max_core_difference=float(np.max(np.abs(network.s-expected))),repeat_byte_exact=True,changed_source_rejected=True,cache_invalidated=True,first_ms=first,repeat_ms=repeat,derived_input_sha256=ids)
 (out/'coax-raw-solt-reference.json').write_text(json.dumps(report,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='raw coax separate S1P browser',**report['browser_separate_s1p'])),flush=True)
 print(json.dumps(dict(dataset='raw coax original known grid browser',**report['browser_original_known_grid'])),flush=True)
 print(json.dumps(dict(dataset='raw coax portable data-based kit browser',**report['browser_data_based_kit'])),flush=True)


# Run the additional pinned PCB corpus in the existing public-measurement CI.
subprocess.run([sys.executable,str(ROOT/'tests/reference'/'reference_pcb_microstrip_solt.py')],cwd=ROOT,check=True)
