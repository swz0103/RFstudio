"""Fixed vs bounded joint Keysight model on pinned characterized hardware.
Trial bounds are a diagnostic experiment, NOT independently known geometry.
Do not tune on held-out points, pick the better fit, or relax the 0.01 gate.
All original measurements, same frequency partitions and numerical model.
"""
import csv,hashlib,json,subprocess,sys,tempfile,urllib.parse
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"tools"))
from characterize_cal_kit import fit
from auto_kit_batch import batch, export_candidate_kit, verified_candidate_sources
from auto_characterize_cal_kit import automatic_subbands, automatic
REV="0141813e80e4376f3129e9cd9efb169f536cc944"
FILES={
 "open(f)_101165.s1p":("open","df0b62dd407c24cf167f39791b75c488bcdc56dd",19),
 "short(f)_101180.s1p":("short","a94ed915f2fe98e5546f951f63b71252b28ee3de",19),
 "match(f)_101170.s1p":("load","27dd4b4bec611629c2fcf46490fef436565ec41b",0),
 "MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p":("load","52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0",0),
 "OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p":("short","0620702ec0781114fd76e33ac77473a90b9b5970",40)}
BANDS=[(1e8,6e9),(6e9,18e9),(18e9,40e9),(1e8,40e9)]
rows=[]
auto_cases=[]
with tempfile.TemporaryDirectory() as td:
 for name,(kind,blob,delay) in FILES.items():
  url=f"https://raw.githubusercontent.com/ZiadHatab/srm-calibration/{REV}/Coaxial_40ghz_measurements/"+urllib.parse.quote(name)
  with urlopen(url,timeout=60) as response:raw=response.read(2*1024*1024+1)
  assert len(raw)<=2*1024*1024 and hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==blob
  path=Path(td)/name;path.write_bytes(raw)
  auto_cases.append(dict(kind=kind,source=name))
  n=rf.Network(str(path))
  for lo,hi in BANDS:
   if np.count_nonzero((n.f>=lo)&(n.f<=hi))<8:continue
   for order in ([0,1,2,3] if kind in ("open","short") else [0]):
    cfg=dict(kind=kind,source=str(path),band_hz=[lo,hi],max_abs_s_error=.01,order=order,
      characterization_evidence="Published characterized METAS SRM corpus",
      reference_plane_evidence="Published connector reference",
      fixed_offset_evidence="TEST ONLY approximate trial offset, not independently identified physical parameter",
      offset_ps_loss_gohm_s_z0=[delay,.5,50])
    # Deliberately predeclare the trial ranges, independent of any DUT
    # or holdout score. Fix offset impedance at the trial 50 ohm value.
    # An offset mismatch has a substantial one-way delay; seed 40ps as a
    # generic trial (not certified geometry). Near-match seed 1ps.
    if kind=="load":
     seed=40 if name.startswith("MISMATCH") else 1
     lower=[0,0,50];upper=[100 if name.startswith("MISMATCH") else 30,10,50]
    else:
     seed=delay;lower=[max(0,delay-10),0,50];upper=[delay+10,10,50]
    modes={"fixed":cfg,"bounded_joint":dict(cfg,offset_ps_loss_gohm_s_z0=[seed,.5,50],
      reflection_offset_fit={"bounds":[lower,upper],"bounds_evidence":"TEST ONLY predeclared diagnostic bounds, not independent geometry; 50-ohm offset fixed"},
      diagnose_parameter_stability=False)}
    modes["seeded_joint"]=dict(modes["bounded_joint"],initialization="deembed-training")
    # Separate constrained approximation: keep independently specified
    # delay and impedance fixed, fit only offset loss and termination.
    # Trial values below are NOT independent physical geometry; report
    # the model as a diagnostic only, never choose by validation error.
    # In particular, do not allow delay and polynomial C/L to trade off.
    if kind in ("open","short"):
     fixed_delay=[delay,.5,50]
     modes["fixed_delay_loss_fit"]=dict(cfg,offset_ps_loss_gohm_s_z0=fixed_delay,
       reflection_offset_fit={"bounds":[[delay,0,50],[delay,10,50]],
         "bounds_evidence":"TEST ONLY trial delay and 50-ohm impedance fixed; fit loss 0-10 Gohm/s"},
       initialization="deembed-training",diagnose_parameter_stability=False)

    row=dict(file=name,kind=kind,order=order,band_hz=[lo,hi],source_sha256=hashlib.sha256(raw).hexdigest())
    for mode,job in modes.items():
     try:
      model,q=fit(job)
      assert q["physical_parameter_status"]=="NOT_INDEPENDENTLY_VALIDATED"
      assert q["maxAllowedError"]==.01
      np.testing.assert_array_equal(model.f,n.f[(n.f>=lo)&(n.f<=hi)])
      row[mode]=q
     except (ValueError,np.linalg.LinAlgError) as e:
      row[mode]=dict(accepted=False,diagnostic=str(e))
    # Predeclared low-band trial for all standards and polynomial orders,
    # including failures. Do not select candidates using held-out error.
    if lo==1e8 and hi==6e9:
     try:
      model,q=fit(dict(modes["seeded_joint"],fit_objective="minimax-training"))
      assert q["engine"]=="scipy.optimize.minimize:SLSQP"
      assert q["maxAllowedError"]==.01 and q["physical_parameter_status"]=="NOT_INDEPENDENTLY_VALIDATED"
      assert q["accepted"]==bool(q["solver_success"] and q["jacobian_rank"]==q["parameter_count"] and q["jacobian_rcond"]>=np.sqrt(np.finfo(float).eps) and q["maxError"]<=.01)
      if q["solver_success"]:
       d=q["minimax"];assert d["feasible"] and d["final_training_max"]<=d["initial_training_max"]+1e-8
      np.testing.assert_array_equal(model.f,n.f[(n.f>=lo)&(n.f<=hi)])
      row["minimax_training"]=q
     except (ValueError,np.linalg.LinAlgError) as e:
      row["minimax_training"]=dict(accepted=False,diagnostic=str(e))
    # Targeted regression from independently characterized 25-point offset
    # mismatch. Lossless matched line is a separate, explicitly selected
    # approximation, not a fallback or physical geometry determination.
    if name.startswith("MISMATCH") and lo==1e8 and hi==6e9:
     lossless=dict(cfg,offset_ps_loss_gohm_s_z0=[40,0,50],
       reflection_offset_fit={"bounds":[[0,0,50],[100,0,50]],"bounds_evidence":"TEST ONLY lossless 50-ohm offset approximation; delay bound 0-100ps"})
     _,diagnostic=fit(lossless)
     assert diagnostic["points"]==25 and diagnostic["parameter_count"]==3
     assert not row["fixed"]["accepted"] and diagnostic["accepted"]
     assert diagnostic["maxError"]<.002 and diagnostic["holdout_max"]<.002
     assert 34<diagnostic["offset"]["delayPs"]<37
     assert 59<diagnostic["parametersSI"]["loadRealOhm"]<61
     row["explicit_lossless_offset"]=diagnostic
     _,seeded=fit(dict(lossless,initialization="deembed-training",diagnose_parameter_stability=True))
     assert seeded["accepted"] and seeded["maxError"]<.002 and seeded["holdout_max"]<.002
     assert seeded["parameter_stability"]["primary_scaled_initial"]!=seeded["parameter_stability"]["alternate_scaled_initial"]
     row["explicit_lossless_offset_seeded"]=seeded
     print(json.dumps(dict(dataset="Cal Kit measured offset mismatch targeted regression",fixed_max=row["fixed"]["maxError"],
      maxError=diagnostic["maxError"],holdout_max=diagnostic["holdout_max"],offset=diagnostic["offset"],parametersSI=diagnostic["parametersSI"])),flush=True)
    rows.append(row)
    print(json.dumps(dict(dataset="Cal Kit bounded joint case",file=name,order=order,band_hz=[lo,hi],
      fixed={k:row["fixed"].get(k) for k in ("accepted","maxError","rejection_reasons","diagnostic")},
      joint={k:row["bounded_joint"].get(k) for k in ("accepted","maxError","rejection_reasons","diagnostic","offset","parametersSI")},
      seeded={k:row["seeded_joint"].get(k) for k in ("accepted","maxError","rejection_reasons","diagnostic","offset","parametersSI")})),flush=True)
 name="Thru(ff)_101504.s2p"
 url=f"https://raw.githubusercontent.com/ZiadHatab/srm-calibration/{REV}/Coaxial_40ghz_measurements/"+urllib.parse.quote(name)
 with urlopen(url,timeout=60) as response:raw=response.read(2*1024*1024+1)
 assert len(raw)<=2*1024*1024 and hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()=="643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6"
 (Path(td)/name).write_bytes(raw)
 auto_cases.append(dict(kind="thru",source=name))
 auto_result=batch(auto_cases,Path(td))
 assert len(auto_result['cases'])==len(FILES)+1
 assert sum(auto_result['counts'].values())==len(FILES)+1
 expected_points = dict(zip(FILES, (436, 436, 436, 162, 162)))
 for case in auto_result['cases']:
  assert case.get('source_sha256')
  assert case['status'] != 'refused', case
  positive_points = expected_points.get(case['source'], 436)
  excluded = [0] if case['source'] in FILES else []
  coverage = case['report']['frequency_coverage']
  assert coverage == dict(original_points=positive_points+len(excluded),
                          modeled_positive_points=positive_points,
                          excluded_dc_original_indices=excluded), case['source']
  assert case['report']['original_indices'] == list(range(len(excluded), coverage['original_points']))
  print(json.dumps({k:v for k,v in case.items() if k!='report'}),flush=True)
  if 'report' in case:
   assert not case['report']['accepted']
   assert case['report']['maxAllowedError']==.01
 subband_results=[]
 for case in auto_result['cases']:
  if case['status'] != 'candidate-rejected':
   continue
  source=Path(td)/case['source']
  candidates=automatic_subbands(case['kind'],source)
  assert len(candidates)==2
  combined=[]
  for candidate in candidates:
   assert 'report' in candidate, candidate
   r=candidate['report']
   assert not r['accepted'] and r['maxAllowedError']==.01
   assert r['source_sha256']==case['source_sha256']
   combined.extend(r['original_indices'])
   observed=np.asarray(r['observed_ri'])
   modeled=np.asarray(r['modeled_ri'])
   delta=modeled-observed
   assert np.isclose(np.hypot(delta[...,0],delta[...,1]).max(),r['maxError'])
   print(json.dumps(dict(dataset='Automatic Cal Kit subband',source=case['source'],
     band_hz=candidate['band_hz'],points=r['points'],candidate_pass=r['candidate_fit_accepted'],
     maxError=r['maxError'])),flush=True)
  assert combined==case['report']['original_indices']
  subband_results.append(dict(source=case['source'],candidates=candidates))
 auto_result['subband_regression']=subband_results
 # Predeclared engineering band used by the existing measured kit regression.
 # Build a complete candidate kit only if every standard meets its own gate.
 kit=[]
 for case in auto_result['cases']:
  if case['source'].startswith(("MISMATCH","OFFSET_SHORT")):
   continue
  try:
   r=automatic(case['kind'],Path(td)/case['source'],_band=[1e8,6e9])
   kit.append(dict(kind=case['kind'],report=r))
  except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
   kit.append(dict(kind=case['kind'],reason=str(exc)))
 assert {x['kind'] for x in kit}=={'open','short','load','thru'}
 # Compare the optimized and exhaustive existing policy on the same
 # pinned measured Open and Short, never using holdout to stop the search.
 order_comparisons=[]
 for kind in ("open","short"):
  case=next(c for c in auto_cases if c["kind"]==kind and not c["source"].startswith(("MISMATCH","OFFSET_SHORT")))
  optimized=next(x["report"] for x in kit if x["kind"]==kind)
  exhaustive=automatic(kind,Path(td)/case["source"],_band=[1e8,6e9],_exhaustive_orders=True)
  for key in ("automatic_offset_model","offset","parametersSI","modeled_ri","original_indices","candidate_fit_accepted","maxError","holdout_max","selection_max","rejection_reasons"):
   assert optimized[key]==exhaustive[key],(kind,key)
  assert optimized["settings"]["polynomial_order"]==exhaustive["settings"]["polynomial_order"]
  a,b=optimized["order_search_execution"],exhaustive["order_search_execution"]
  assert b["attempted_candidates"]==12 and a["attempted_candidates"]<=12
  assert a["attempted_candidates"]+3*len(a["skipped_higher_orders"])==12
  order_comparisons.append(dict(kind=kind,optimized=a,exhaustive=b,identical_result=True))
 auto_result["order_search_comparison"]=order_comparisons
 print(json.dumps(dict(dataset="Measured Open Short order-search equivalence",cases=order_comparisons)),flush=True)
 auto_result['solt_candidate_kit']=dict(band_hz=[1e8,6e9],standards=kit,
   numerical_ready=all(x.get('report',{}).get('candidate_fit_accepted',False) for x in kit),
   physical_qualification=False)
 print(json.dumps(dict(dataset='Automatic SOLT candidate kit',standards=[
   dict(kind=x['kind'],accepted=x.get('report',{}).get('candidate_fit_accepted',False),
        maxError=x.get('report',{}).get('maxError'),reason=x.get('reason')) for x in kit])),flush=True)
 if auto_result['solt_candidate_kit']['numerical_ready']:
  export_dir=Path(td)/'automatic-solt-kit'
  export_candidate_kit(dict(cases=[dict(x,status='candidate-pass') for x in kit]),export_dir)
  manifest=json.loads((export_dir/'exploratory-kit.json').read_text())
  assert manifest['version']==2 and not manifest['physical_qualification']
  common=np.asarray(manifest['frequency_Hz'])
  assert len(common)>=12
  for x in kit:
   r=x['report'];kind=x['kind']
   model=rf.Network(str(export_dir/(kind+('.s2p' if kind=='thru' else '.s1p'))))
   np.testing.assert_array_equal(model.f,common)
   ix=np.searchsorted(r['frequency_Hz'],common)
   ri=np.asarray(r['modeled_ri'])[ix]
   np.testing.assert_allclose(model.s,ri[...,0]+1j*ri[...,1],rtol=1e-10,atol=1e-12)
  originals={c["kind"]:c["source"] for c in auto_cases if not c["source"].startswith(("MISMATCH","OFFSET_SHORT"))}
  verified=verified_candidate_sources(export_dir,originals,Path(td))
  assert set(verified)=={"open","short","load","thru"}
  wrong=dict(originals,open=originals["short"])
  try:verified_candidate_sources(export_dir,wrong,Path(td))
  except ValueError as exc:assert "role SHA-256 mismatch" in str(exc)
  else:raise AssertionError("Wrong original role accepted")
  model=export_dir/"open.s1p";payload=model.read_bytes()
  try:
   model.write_bytes(payload+b"\\n! changed model bytes\\n")
   try:verified_candidate_sources(export_dir,originals,Path(td))
   except ValueError as exc:assert "SHA-256 mismatch" in str(exc)
   else:raise AssertionError("Modified candidate bytes accepted")
  finally:model.write_bytes(payload)
  # A valid digest alone cannot establish that the exported model still
  # fits its original standard. Substitute the actual measured Short
  # model for Open, with a matching digest, role metadata and frequency grid.
  manifest_path=export_dir/"exploratory-kit.json"
  original_manifest=manifest_path.read_bytes()
  try:
   model.write_bytes((export_dir/"short.s1p").read_bytes())
   altered=json.loads(original_manifest)
   next(row for row in altered["standards"] if row["kind"]=="open")["model_sha256"]=hashlib.sha256(model.read_bytes()).hexdigest()
   manifest_path.write_text(json.dumps(altered),encoding="utf-8")
   try:verified_candidate_sources(export_dir,originals,Path(td))
   except ValueError as exc:assert "residual limit 0.01" in str(exc),str(exc)
   else:raise AssertionError("Rehashed but incompatible standard model accepted")
  finally:
   model.write_bytes(payload)
   manifest_path.write_bytes(original_manifest)
  assert set(verified_candidate_sources(export_dir,originals,Path(td)))==set(originals)
  # Exercise the production band-aware batch path on the pinned measured files.
  band_cases=[c for c in auto_cases if not c['source'].startswith(("MISMATCH","OFFSET_SHORT"))]
  fit_cache={}
  band_result=batch(band_cases,Path(td),band=[1e8,6e9],_fit_cache=fit_cache)
  assert band_result["fit_execution"]["solver_calls"]==4 and band_result["fit_execution"]["reused"]==0
  cached=batch(band_cases,Path(td),band=[1e8,6e9],_fit_cache=fit_cache)
  assert cached["cases"]==band_result["cases"] and cached["counts"]==band_result["counts"]
  assert cached["fit_execution"]["solver_calls"]==0 and cached["fit_execution"]["reused"]==4
  assert cached["fit_execution"]["solver_seconds"]==0
  auto_result["same_job_fit_reuse"]=dict(cold=band_result["fit_execution"],reused=cached["fit_execution"])
  print(json.dumps(dict(dataset="Measured Cal Kit same-job fit reuse",**auto_result["same_job_fit_reuse"])),flush=True)
  assert band_result['counts']==dict(zip(("candidate-pass","candidate-rejected","refused"),(4,0,0))), band_result['counts']
  for c in band_result['cases']:
   r=c['report']
   original=rf.Network(str(Path(td)/c['source']))
   ix=np.flatnonzero((original.f>=1e8)&(original.f<=6e9))
   np.testing.assert_array_equal(r['original_indices'],ix)
   np.testing.assert_array_equal(r['frequency_Hz'],original.f[ix])
  port2_dir=Path(td)/'automatic-reflect-kit'
  export_candidate_kit(dict(cases=[c for c in band_result['cases'] if c['kind']!='thru']),port2_dir)
  assert {p.name for p in port2_dir.iterdir()}=={'open.s1p','short.s1p','load.s1p','exploratory-kit.json'}
  auto_result['solt_candidate_kit']['band_batch_counts']=band_result['counts']
  auto_result['solt_candidate_kit']['export_verified_points']=len(common)
  print(json.dumps(dict(dataset='Automatic SOLT kit export roundtrip',points=len(common),standards=4)),flush=True)
 # End-to-end packaged job uses the original published matched Load.
 from stage_native_package import stage
 root=Path(td);package=stage(root/"automatic-package")
 name="match(f)_101170.s1p";source=root/name
 job=dict(automatic_kit=True,kind="load",source=dict(path=name,sha256=hashlib.sha256(source.read_bytes()).hexdigest()))
 path=root/"automatic-job.json";path.write_text(json.dumps(job),encoding="utf-8")
 dest=root/"automatic-job-output"
 result=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(path),str(dest)],cwd=root,text=True,capture_output=True)
 native=json.loads((dest/"automatic-kit.json").read_text())
 assert (result.returncode==0)==native["candidate_fit_accepted"],result.stderr
 assert not native["accepted"] and not native["physical_qualification"]
 assert not (dest/"exploratory-instrument-entry.csv").exists()
 assert (dest/"exploratory-model.s1p").exists()==native["candidate_fit_accepted"]
 with (dest/"fit-diagnostics.csv").open(newline="",encoding="utf-8") as stream:diagnostic=list(csv.DictReader(stream))
 assert len(diagnostic)==native["points"]
 # Independently recompute the new S11 diagnostic from the pinned measured file.
 measured=rf.Network(str(source))
 indices=np.asarray(native["original_indices"],dtype=int)
 ri=np.asarray(native["modeled_ri"])
 residual=np.abs(ri[...,0]+1j*ri[...,1]-measured.s[indices])
 assert set(native["measured_residual_by_s_parameter"])=={"S11"}
 metrics=native["measured_residual_by_s_parameter"]["S11"]
 np.testing.assert_allclose(metrics["max_abs_error"],residual.max(),rtol=1e-12,atol=1e-15)
 np.testing.assert_allclose(metrics["rms_abs_error"],np.sqrt(np.mean(residual**2)),rtol=1e-12,atol=1e-15)

 np.testing.assert_array_equal([float(x["frequency_Hz"]) for x in diagnostic],native["frequency_Hz"])
 restored=json.loads(subprocess.check_output(["node",str(ROOT/"tests/reference/reference_automatic_kit_restore.cjs")],cwd=ROOT,input=json.dumps(dict(path=str(source),report=native)).encode()))
 assert restored["points"]==native["points"] and not restored["accepted"]
 auto_result["packaged_automatic_load"]=dict(points=len(diagnostic),candidate_pass=native["candidate_fit_accepted"],maxError=native["maxError"],web_reconstruction=restored)
 # Explicit user-selected band; no full-band failure is overwritten.
 band_path=root/"automatic-band-job.json";band_path.write_text(json.dumps(dict(job,band_hz=[1e8,6e9])))
 band_dest=root/"automatic-band-output"
 band_run=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(band_path),str(band_dest)],cwd=root,text=True,capture_output=True)
 assert band_run.returncode==0,band_run.stderr
 band_native=json.loads((band_dest/"automatic-kit.json").read_text())
 assert band_native["automatic_requested_band_hz"]==[1e8,6e9] and band_native["candidate_fit_accepted"] and not band_native["accepted"]
 f=rf.Network(str(source)).f;ix=np.flatnonzero((f>=1e8)&(f<=6e9))
 np.testing.assert_array_equal(band_native["original_indices"],ix)
 np.testing.assert_array_equal(band_native["frequency_Hz"],f[ix])
 band_restored=json.loads(subprocess.check_output(["node",str(ROOT/"tests/reference/reference_automatic_kit_restore.cjs")],cwd=ROOT,input=json.dumps(dict(path=str(source),report=band_native)).encode()))
 assert band_restored["points"]==len(ix) and not band_restored["accepted"]
 assert json.loads((dest/"automatic-kit.json").read_text())==native
 auto_result["packaged_automatic_load"]["selected_band"]=band_restored
 # Real measured Load: explicitly opt into the alternative objective.
 # Keep the existing accepted baseline test above; do not lower its gate.
 refine_path=root/"automatic-refine-job.json";refine_path.write_text(json.dumps(dict(job,band_hz=[1e8,6e9],reflection_minimax=True)))
 refine_dest=root/"automatic-refine-output"
 refine_run=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(refine_path),str(refine_dest)],cwd=root,text=True,capture_output=True)
 refined=json.loads((refine_dest/"automatic-kit.json").read_text())
 assert refined["reflection_minimax_requested"] is True and not refined["physical_qualification"]
 detail=refined["reflection_minimax_comparison"]
 assert len(detail["candidates"])==4
 warm=next(x for x in detail["candidates"] if x["model"]=="selected-structure")
 assert warm["minimax"]["warm_start"] and warm["minimax"]["least_squares_nfev"]==0
 np.testing.assert_allclose(warm["minimax"]["initial_training_max"],band_native["train_max"],rtol=1e-12,atol=1e-15)
 eligible=[x for x in detail["candidates"] if x["identifiable"]]
 if eligible:
  best=min(eligible,key=lambda x:(x["selection_max"],x["parameter_count"]))
  assert detail["candidate_model"]==best["model"]
  assert detail["candidate_selection_max"]==best["selection_max"]
 assert detail["baseline_full_max"]==band_native["maxError"]
 assert detail["baseline_selection_max"]==band_native["selection_max"]
 assert detail["final_full_max"]==refined["maxError"]
 assert (refine_run.returncode==0)==refined["candidate_fit_accepted"],refine_run.stderr
 assert (refine_dest/"exploratory-model.s1p").exists()==refined["candidate_fit_accepted"]
 np.testing.assert_array_equal(refined["original_indices"],ix)
 if detail["selected"]:
  assert detail["candidate_identifiable"] and refined["fit_objective"]=="minimax-training"
  assert detail["candidate_selection_max"]<detail["baseline_selection_max"] or band_native["jacobian_rank"]!=band_native["parameter_count"] or not band_native["solver_success"] or band_native["jacobian_rcond"]<np.sqrt(np.finfo(float).eps)
 else:assert refined["modeled_ri"]==band_native["modeled_ri"]
 auto_result["packaged_automatic_load"]["minimax_comparison"]=detail
 print(json.dumps(dict(dataset="Measured automatic Load minimax comparison",**detail)),flush=True)
 # Packaged complete kit job, using the same pinned measured OSLT archives.
 standards={c["kind"]:dict(path=c["source"],sha256=hashlib.sha256((root/c["source"]).read_bytes()).hexdigest())
            for c in auto_cases if not c["source"].startswith(("MISMATCH","OFFSET_SHORT"))}
 assert set(standards)=={"open","short","load","thru"}
 batch_job=dict(automatic_kit_batch=True,standards=standards,band_hz=[1e8,6e9])
 batch_path=root/"automatic-oslt-job.json";batch_path.write_text(json.dumps(batch_job))
 batch_dest=root/"automatic-oslt-output"
 batch_run=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(batch_path),str(batch_dest)],cwd=root,text=True,capture_output=True)
 assert batch_run.returncode==0,batch_run.stderr
 kit_report=json.loads((batch_dest/"automatic-kit-batch.json").read_text())
 assert kit_report["complete_candidate_pass"] and not kit_report["physical_qualification"]
 assert kit_report["counts"]==dict(zip(("candidate-pass","candidate-rejected","refused"),(4,0,0)))
 kit_dir=batch_dest/"exploratory-kit"
 common=np.asarray(kit_report["exact_common_frequency_Hz"])
 assert len(common)>=12
 for kind,src in standards.items():
  measured=rf.Network(str(root/src["path"]))
  model=rf.Network(str(kit_dir/(kind+(".s2p" if kind=="thru" else ".s1p"))))
  np.testing.assert_array_equal(model.f,common)
  np.testing.assert_array_equal(measured.f[np.searchsorted(measured.f,common)],common)
 assert json.loads((kit_dir/"exploratory-kit.json").read_text())["physical_qualification"] is False
 auto_result["packaged_oslt_batch"]=dict(points=len(common),counts=kit_report["counts"])
 # Test the complete measured kit through the same public native launcher.
 refine_batch_path=root/"automatic-oslt-refine.json";refine_batch_path.write_text(json.dumps(dict(batch_job,reflection_minimax=True)))
 refine_batch_dest=root/"automatic-oslt-refine-output"
 refined_run=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(refine_batch_path),str(refine_batch_dest)],cwd=root,text=True,capture_output=True)
 refined_kit=json.loads((refine_batch_dest/"automatic-kit-batch.json").read_text())
 assert refined_kit["reflection_minimax_requested"] and not refined_kit["physical_qualification"]
 assert (refined_run.returncode==0)==refined_kit["complete_candidate_pass"],refined_run.stderr
 assert (refine_batch_dest/"exploratory-kit").exists()==refined_kit["complete_candidate_pass"]
 assert refined_kit["exact_common_frequency_Hz"]==kit_report["exact_common_frequency_Hz"]
 for case in refined_kit["cases"]:
  assert case["status"]!="refused",case
  if case["kind"]=="thru":
   fit=case["report"];options=fit["thru_objective_candidates"]
   warm=next((x for x in options if x["objective"]=="minimax-warm-training"),None)
   if warm is not None:
    assert warm["minimax"]["warm_start"] and warm["minimax"]["least_squares_nfev"]==0
   else:assert any(x["model"]=="minimax-warm-training" for x in fit["thru_objective_candidate_failures"])
   usable=[x for x in options if x["identifiable"]]
   if usable:assert fit["selected_thru_objective"]==min(usable,key=lambda x:x["selection_max"])["objective"]
   print(json.dumps(dict(dataset="Measured METAS Thru objective comparison",selected=fit["selected_thru_objective"],candidates=options,maximum=fit["maxError"])),flush=True)
  else:
   detail=case["report"]["reflection_minimax_comparison"]
   original=next(x["report"] for x in kit_report["cases"] if x["kind"]==case["kind"])
   assert detail["baseline_full_max"]==original["maxError"]
 auto_result["packaged_oslt_batch"]["minimax_counts"]=refined_kit["counts"]
 bad_path=root/"automatic-oslt-incomplete.json";bad_path.write_text(json.dumps(dict(batch_job,standards={k:v for k,v in standards.items() if k!="load"})))
 bad_dest=root/"automatic-oslt-incomplete-output"
 bad_run=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(bad_path),str(bad_dest)],cwd=root,text=True,capture_output=True)
 assert bad_run.returncode!=0 and not bad_dest.exists()

 invalid_path=root/"automatic-invalid-band.json";invalid_path.write_text(json.dumps(dict(job,band_hz=[0,1e15])))
 invalid=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(invalid_path),str(root/"invalid-band-output")],cwd=root,text=True,capture_output=True)
 assert invalid.returncode!=0 and not (root/"invalid-band-output").exists()

 auto_out=ROOT/'release'/'public-solt';auto_out.mkdir(parents=True,exist_ok=True)
 (auto_out/'kit-auto-full-band-reference.json').write_text(json.dumps(auto_result,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='Automatic Cal Kit full-band',**auto_result['counts'])),flush=True)
minimax_rows=[r for r in rows if "minimax_training" in r]
assert len(minimax_rows)==14
fixed_delay_rows=[r for r in rows if "fixed_delay_loss_fit" in r]
assert len(fixed_delay_rows)==48
summary=dict(fixed_delay_cases=len(fixed_delay_rows),
 fixed_delay_pass=sum(r["fixed_delay_loss_fit"]["accepted"] for r in fixed_delay_rows),
 fixed_delay_baseline_pass=sum(r["seeded_joint"]["accepted"] for r in fixed_delay_rows),
 fixed_delay_rescued=sum(not r["seeded_joint"]["accepted"] and r["fixed_delay_loss_fit"]["accepted"] for r in fixed_delay_rows),
 fixed_delay_regressed=sum(r["seeded_joint"]["accepted"] and not r["fixed_delay_loss_fit"]["accepted"] for r in fixed_delay_rows),
 minimax_cases=len(minimax_rows),
 minimax_pass=sum(r["minimax_training"]["accepted"] for r in minimax_rows),
 minimax_baseline_pass=sum(r["seeded_joint"]["accepted"] for r in minimax_rows),
 minimax_rescued=sum(not r["seeded_joint"]["accepted"] and r["minimax_training"]["accepted"] for r in minimax_rows),
 minimax_regressed=sum(r["seeded_joint"]["accepted"] and not r["minimax_training"]["accepted"] for r in minimax_rows),
 cases=len(rows),fixed_pass=sum(r["fixed"]["accepted"] for r in rows),
 joint_pass=sum(r["bounded_joint"]["accepted"] for r in rows),
 seeded_joint_pass=sum(r["seeded_joint"]["accepted"] for r in rows),
 seeded_joint_rescued=sum(not r["bounded_joint"]["accepted"] and r["seeded_joint"]["accepted"] for r in rows),
 seeded_joint_regressed=sum(r["bounded_joint"]["accepted"] and not r["seeded_joint"]["accepted"] for r in rows),
 rescued=sum(not r["fixed"]["accepted"] and r["bounded_joint"]["accepted"] for r in rows),
 regressed=sum(r["fixed"]["accepted"] and not r["bounded_joint"]["accepted"] for r in rows),
 unchanged_rejected=sum(not r["fixed"]["accepted"] and not r["bounded_joint"]["accepted"] for r in rows),
 scope="Fixed vs bounded joint model, identical gate. Numerical fit only; no physical parameter truth or independent hardware validation.")
out=ROOT/"release"/"public-solt";out.mkdir(parents=True,exist_ok=True)
(out/"kit-bounded-joint-reference.json").write_text(json.dumps(dict(summary=summary,rows=rows),indent=2,allow_nan=False))
print(json.dumps(dict(dataset="Cal Kit bounded joint summary",**summary)),flush=True)
assert rows and summary["cases"]==56
