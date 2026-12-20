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

 # P0 single-line TRL: physical length difference and predeclared velocity
 # interval, no DUT or oracle-derived phase/reflect hint. Use the same
 # full paired reflect matrix in both solvers; no fabricated cross channels.
 band=(lines[0].f>=1e9)&(lines[0].f<=6e9)
 assert np.any(band),'No measured points in priority 1–6 GHz band'
 def subset(n):
  a=unterminate(n,*st);return rf.Network(frequency=rf.Frequency.from_f(a.f[band],unit='hz'),s=a.s[band],z0=a.z0[band])
 th,ln,rr,du=map(subset,[lines[0],lines[4],short,lines[-1]])
 delta=3300e-6;vmin,vmax=1e8,2e8
 reflect=rr.copy()
 approx=ln.copy();approx.s[:]=0;approx.s[:,1,0]=approx.s[:,0,1]=np.exp(-1j*2*np.pi*th.f*delta/1.5e8)
 independent=rf.TRL(measured=[th,reflect,ln],ideals=[None,-1,approx],switch_terms=None)
 independent.run();expected=independent.apply_cal(du).s
 # Native scikit-rf TRL on the original measured observations, with finite
 # short-line length absorbed into virtual midpoint reference as above.
 # Exact RI serialization, no fabricated DUT or standards.
 import sys
 sys.path.insert(0,str(ROOT/'tools'))
 from calibration_engine import solve as mature_solve
 from native_coefficient_reference import compare_coefficients
 direct_paths=[]
 for name,n in zip(['native-thru','native-line','native-reflect','native-dut'],[th,ln,rr,du]):
  p=Path(tmp)/(name+'.s2p')
  n.frequency.unit='hz';n.write_touchstone(str(p),form='ri',format_spec_freq='{:.17g}',format_spec_A='{:.17g}',format_spec_B='{:.17g}',write_noise=False)
  q=rf.Network(str(p));np.testing.assert_array_equal(q.s,n.s);np.testing.assert_array_equal(q.f,n.f);direct_paths.append(str(p))
 direct,direct_report=mature_solve(dict(method='trl',lines=direct_paths[:2],lengths_m=[0.,delta],
   reflect=direct_paths[2],dut=direct_paths[3],reflect_sign=-1,reflect_offset_m=0.,
   er_est=(299792458/1.5e8)**2,reference_plane_evidence='Equivalent short-line midpoint; original physical length 200 um absorbed into error boxes',
   natural_reference={'ohms':50,'target_ohms':50,'evidence':'TEST ONLY numerical natural reference label; actual Zc not characterized'},
   isolation={'state':'explicit-zero'},switch_terms={'state':'resolved-before-import'}))
 assert all(direct_report['valid']);np.testing.assert_allclose(direct.s,expected,rtol=1e-8,atol=1e-10)
 mature_trl=dict(points=len(direct),max_reference_difference=float(np.max(abs(direct.s-expected))),coefficient_max_delta=compare_coefficients(direct_report,independent),scope='Numerical library wrapper parity at virtual midpoint')
 inputs=[dict(thru=[[c(z) for z in row] for row in th.s[i]],line=[[c(z) for z in row] for row in ln.s[i]],dut=[[c(z) for z in row] for row in du.s[i]],measuredPort1Reflect=c(rr.s[i,0,0]),measuredPort2Reflect=c(rr.s[i,1,1]),measuredReflectMatrix=[[c(z) for z in row] for row in rr.s[i]],thruLengthM=0,referenceOhms=float(th.z0[i,0].real),frequencyHz=float(hz),deltaLengthM=delta,phaseVelocityMin=vmin,phaseVelocityMax=vmax,measurementState='common-error-boxes-switch-terms-resolved',expectedReflectPhaseRad=np.pi,standardTolerance=.01) for i,hz in enumerate(th.f)]
 js3="const fs=require('node:fs'),{prepareMeasuredTrl}=require('./build/packages/calibration/trl-known-reflect');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>{try{return {status:'ok',value:prepareMeasuredTrl(q).apply(q.dut)}}catch(e){return {status:'refused',diagnostic:e.message}}})));"
 actual=json.loads(subprocess.run(['node','-e',js3],cwd=ROOT,input=json.dumps(inputs),text=True,capture_output=True,check=True).stdout)
 accepted=[];points=[];mismatches=0
 for i,q in enumerate(actual):
  row=dict(frequency_Hz=float(th.f[i]),result=q)
  if q['status']=='ok':
   result=np.array([[complex(v['re'],v['im']) for v in r] for r in q['value']['calibrated']])
   err=float(np.max(abs(result-expected[i])));accepted.append(err);row['max_dut_abs_error']=err;row['comparison']='pass' if err<=1e-6 else 'mismatch';mismatches+=int(err>1e-6)
  points.append(row)
 single=dict(direct_mature_library=mature_trl,scope='Independent physical-length branch hint, complete measured paired reflect representation, held-out 5250um physical line, midpoint natural reference numerical comparison; no absolute impedance or physical qualification',revision=REV,files=meta,frequency_points=len(th),frequency_range_Hz=[float(th.f[0]),float(th.f[-1])],thru_length_m=200e-6,line_length_m=3500e-6,phase_velocity_bounds=[vmin,vmax],standard_fit_tolerance=.01,accepted=len(accepted),refused=len(th)-len(accepted),mismatches=mismatches,max_dut_abs_error=max(accepted,default=None),classification='PASS' if len(accepted)==len(th) and mismatches==0 else 'NOT_VALIDATED',rows=points)
 (out/'tug-single-trl-priority-band.json').write_text(json.dumps(single,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz MPI single-line physical phase hint',**{k:v for k,v in single.items() if k not in ('files','rows')})),flush=True)

 # Wideband single-line TRL: test EVERY original MPI point (0.2–150 GHz),
 # each of four physical line differences independently. Compare the
 # measured 5250um DUT against NIST mTRL at the same virtual midpoint.
 # No oracle-assisted branch hints, no selected best pair, no interpolation.
 from calibration_engine import write_verified_touchstone
 sw_files=[write_verified_touchstone(n,Path(tmp),'full-'+name) for name,n in zip(['forward','reverse'],st)]
 full_reference=cal.apply_cal(lines[-1])
 full_f=lines[0].f
 full=[]
 for j in range(1,5):
  length=lengths[j]
  cfg=dict(method='trl',lines=[str(Path(tmp)/list(FILES)[0]),str(Path(tmp)/list(FILES)[j])],lengths_m=[0.,length],
      reflect=str(Path(tmp)/'MPI_short.s2p'),dut=str(Path(tmp)/'MPI_line_5250u.s2p'),
      reflect_sign=-1,reflect_offset_m=0.,er_est=5.,reference_plane_evidence='Virtual midpoint of physical 200um line; NIST comparison uses relative lengths and -100um reflect hint',
      natural_reference={'ohms':50,'target_ohms':50,'evidence':'TEST ONLY common natural reference label; actual absolute Zc not characterized'},
      isolation={'state':'explicit-zero'},switch_terms={'state':'measured','forward':str(sw_files[0]),'reverse':str(sw_files[1])})
  rec=dict(line_difference_m=length,original_points=len(full_f),rows=[])
  try:
   result,rrpt=mature_solve(cfg)
   np.testing.assert_array_equal(result.f,full_f)
   ideal=rf.media.DefinedGammaZ0(frequency=lines[0].frequency,z0=50,gamma=1j*2*np.pi*full_f*np.sqrt(5.)/299792458).line(length,unit='m')
   baseline=rf.TRL(measured=[lines[0],short,lines[j]],ideals=[None,-1,ideal],switch_terms=st)
   baseline.run();baseline_result=baseline.apply_cal(lines[-1])
   valid=np.array(rrpt['valid'],bool);condition=rrpt['line_condition']
   margin=np.array(condition['recommended_20deg_margin'],bool)
   assert len(valid)==len(margin)==len(full_f)
   delta=np.max(abs(result.s-baseline_result.s),axis=(1,2))
   other=np.max(abs(result.s-full_reference.s),axis=(1,2))
   np.testing.assert_allclose(result.s[valid],baseline_result.s[valid],rtol=1e-8,atol=1e-10)
   gated,gated_report=mature_solve(dict(cfg,minimum_line_phase_margin_deg=20.))
   np.testing.assert_array_equal(gated_report['valid'],valid&margin)
   np.testing.assert_array_equal(gated.s,result.s)
   # Every reported retry band must be exactly a maximal contiguous run
   # of original measured points, never bridge a phase-invalid sample.
   candidate_mask=valid&margin
   expected_indices=np.flatnonzero(candidate_mask)
   expected_runs=np.split(expected_indices,np.flatnonzero(np.diff(expected_indices)!=1)+1) if len(expected_indices) else []
   for phase_report in (rrpt,gated_report):
    info=phase_report['line_condition']
    assert info['retry_band_margin_deg']==20
    candidates=info['retry_band_candidates']
    assert len(candidates)==len(expected_runs)
    for candidate,run in zip(candidates,expected_runs,strict=True):
     assert candidate['band_hz']==[float(full_f[run[0]]),float(full_f[run[-1]])]
     assert candidate['original_index_start']==int(run[0])
     assert candidate['original_index_end']==int(run[-1])
     assert candidate['points']==len(run)

   # Exercise the actual offline CLI, not just the Python function, on
   # the predeclared longest line pair. A phase gate must withhold the
   # invalid full-band file while allowing an explicit valid sub-band.
   if j==4:
    def execute_band_job(name,settings):
     manifest=Path(tmp)/(name+'.json');manifest.write_text(json.dumps(settings),encoding='utf-8')
     dest=Path(tmp)/(name+'-out')
     process=subprocess.run([sys.executable,str(ROOT/'tools/calibration_engine.py'),str(manifest),str(dest)],cwd=ROOT,text=True,capture_output=True)
     payload=json.loads((dest/'calibration.json').read_text(encoding='utf-8'))
     return process,dest,payload
    gated_cfg=dict(cfg,minimum_line_phase_margin_deg=20.)
    assert (valid&margin).any() and not (valid&margin).all()
    proc,dest,payload=execute_band_job('trl-full-gated',gated_cfg)
    assert proc.returncode!=0 and 'Invalid frequencies' in proc.stderr,proc.stderr
    assert not list(dest.glob('corrected.s?p'))
    np.testing.assert_array_equal(payload['valid'],valid&margin)
    np.testing.assert_array_equal(payload['original_indices'],np.arange(len(full_f)))
    np.testing.assert_array_equal(np.asarray(payload['raw_dut_ri']),np.stack((lines[-1].s.real,lines[-1].s.imag),axis=-1))
    assert all(v is None for v,ok in zip(payload['corrected_ri'],valid&margin) if not ok)
    # Select the longest contiguous phase-valid interval from standard
    # diagnostics only; never choose the interval by DUT/reference error.
    ix=np.flatnonzero(valid&margin)
    runs=np.split(ix,np.flatnonzero(np.diff(ix)!=1)+1)
    chosen=max(runs,key=len)
    assert len(chosen)>1
    proc,dest,payload=execute_band_job('trl-phase-valid-band',dict(gated_cfg,band_hz=[float(full_f[chosen[0]]),float(full_f[chosen[-1]])]))
    assert proc.returncode==0,(proc.stdout,proc.stderr)
    exported=rf.Network(str(dest/'corrected.s2p'))
    np.testing.assert_array_equal(exported.f,full_f[chosen])
    np.testing.assert_array_equal(payload['original_indices'],chosen)
    assert all(payload['valid'])
    # Re-solving the selected band may change phase-branch estimation;
    # check against a direct library call on that same selected grid.
    band_cal=rf.TRL(measured=[lines[0][chosen],short[chosen],lines[j][chosen]],ideals=[None,-1,ideal[chosen]],switch_terms=tuple(n[chosen] for n in st))
    band_cal.run();band_expected=band_cal.apply_cal(lines[-1][chosen])
    np.testing.assert_allclose(exported.s,band_expected.s,rtol=1e-8,atol=1e-10)
    rec['cli_phase_gate']=dict(full_band_refused=True,original_points=len(full_f),selected_points=len(chosen),selected_band_Hz=[float(full_f[chosen[0]]),float(full_f[chosen[-1]])],max_library_delta=float(np.max(abs(exported.s-band_expected.s))),coefficient_max_delta=compare_coefficients(payload,band_cal),scope='Phase conditioning and numerical parity; no characterized absolute line impedance')

   for i,f in enumerate(full_f):
    rec['rows'].append(dict(original_index=i,frequency_Hz=float(f),finite_valid=bool(valid[i]),phase_margin_20deg=bool(margin[i]),
        phase_distance_deg=condition['solved_phase_distance_from_180_deg'][i],
        library_delta=float(delta[i]) if np.isfinite(delta[i]) else None,
        max_complex_delta_vs_multiline=float(other[i]) if np.isfinite(other[i]) else None,
        corrected_ri=rrpt['corrected_ri'][i],
        raw_dut_ri=[[[float(v.real),float(v.imag)] for v in r] for r in lines[-1].s[i]],
        multiline_reference_ri=[[[float(v.real),float(v.imag)] for v in r] for r in full_reference.s[i]]))
   rec.update(valid=int(valid.sum()),phase_margin_pass=int((valid&margin).sum()),
       library_max_delta=float(delta[valid].max()) if valid.any() else None,
       max_delta_vs_multiline=float(other[valid].max()) if valid.any() else None,
       max_delta_vs_multiline_in_margin=float(other[valid&margin].max()) if (valid&margin).any() else None,
       scope='Same measured held-out line, different calibration standard subsets; not independent characterized DUT truth')
  except (ValueError,np.linalg.LinAlgError) as e:
   rec.update(valid=0,phase_margin_pass=0,diagnostic=str(e))
   rec['rows']=[dict(original_index=i,frequency_Hz=float(f),finite_valid=False,diagnostic=str(e)) for i,f in enumerate(full_f)]
  # Deterministic reporting frequencies, including invalid cases; this
  # illustrates actual measured complex values, not just error summaries.
  example_hz=[.2e9,1e9,6e9,10e9,30e9,60e9,100e9,150e9]
  examples=[]
  for wanted in example_hz:
   i=int(np.searchsorted(full_f,wanted))
   if i<len(full_f) and full_f[i]==wanted:examples.append(rec['rows'][i])
  rec['examples']=examples
  full.append(rec)
  print(json.dumps(dict(dataset='TU Graz MPI wideband single-line TRL',**{k:v for k,v in rec.items() if k not in ('rows','examples')})),flush=True)
 assert all(len(q['rows'])==len(full_f) for q in full)
 assert any(q.get('valid',0)>0 for q in full)
 wide=dict(source='WinCal raw measurements of MPI standards, Anritsu MS4647B',revision=REV,files=meta,
     start_Hz=float(full_f[0]),stop_Hz=float(full_f[-1]),points=len(full_f),pairs=len(full),
     scope='Full measured grid, every pair reported, scikit-rf library parity and cross-method mTRL comparison at virtual midpoint; no absolute Zc or physical uncertainty qualification',
     results=full)
 (out/'tug-single-trl-full-band.json').write_text(json.dumps(wide,indent=2,allow_nan=False))
 # Full complex raw / corrected / cross-method reference, on the original
 # frequency grid. File is small enough for a practical spreadsheet review.
 import csv
 with (out/'tug-single-trl-full-band-examples.csv').open('w',newline='',encoding='utf-8') as stream:
  fields=['line_difference_um','original_index','frequency_Hz','finite_valid','phase_margin_20deg','phase_distance_deg','max_complex_delta_vs_multiline']
  channels=['S11','S12','S21','S22']
  for name in ['raw','corrected','multiline_reference']:
   fields.extend(f'{name}_{channel}_{part}' for channel in channels for part in ('real','imag'))
  writer=csv.DictWriter(stream,fieldnames=fields);writer.writeheader()
  for q in full:
   for row in q['rows']:
    entry={k:row.get(k) for k in fields[:7]}
    entry['line_difference_um']=q['line_difference_m']*1e6
    for name in ['raw','corrected','multiline_reference']:
     matrix=row.get('raw_dut_ri' if name=='raw' else name+'_ri')
     if matrix is None:continue
     for p,channel in enumerate(channels):
      for t,part in enumerate(('real','imag')):entry[f'{name}_{channel}_{part}']=matrix[p//2][p%2][t]
    writer.writerow(entry)
 print(json.dumps(dict(dataset='TU Graz MPI full-band TRL coverage',start_Hz=wide['start_Hz'],stop_Hz=wide['stop_Hz'],points=wide['points'],pairs=wide['pairs'],cases=sum(len(q['rows']) for q in full),valid=sum(q['valid'] for q in full),phase_margin_pass=sum(q['phase_margin_pass'] for q in full))),flush=True)
 
 # Real browser workflow with the original measured paired Reflect and
 # original full-length Thru/Line/DUT files. Only switch S1P are lossless
 # extracted representations of the pinned measured switch-term channels.
 import csv,io,os
 from playwright.sync_api import sync_playwright,TimeoutError as PlaywrightTimeout
 sw_paths=[]
 for name,network in zip(['forward','reverse'],st):
  path=Path(tmp)/(name+'.s1p')
  with path.open('w') as stream:
   stream.write('! Exact measured switch term extracted from '+meta['VNA_switch_term.s2p']['sha256']+'\n# Hz S RI R 50\n')
   for hz,z in zip(network.f,network.s[:,0,0]):stream.write(' '.join(format(float(v),'.17g') for v in [hz,z.real,z.imag])+'\n')
  np.testing.assert_array_equal(rf.Network(str(path)).s,network.s);sw_paths.append(path)
 # Independent scikit-rf correction of measured holdout; assumed natural
 # 50 ohm ONLY for numerical comparison, not characterized physical Zc.
 oracle_path=Path(tmp)/'independent-trl-numerical-oracle.s2p'
 with oracle_path.open('w') as stream:
  stream.write('! Independent scikit-rf numerical reference; not physical characterization\n# Hz S RI R 50\n')
  for hz,m in zip(th.f,expected):stream.write(' '.join([format(hz,'.17g'),*[format(x,'.17g') for z in m.T.flat for x in [z.real,z.imag]]])+'\n')
 np.testing.assert_array_equal(rf.Network(str(oracle_path)).s,expected)
 paths=[Path(tmp)/name for name in ['MPI_line_0200u.s2p','MPI_line_3500u.s2p','MPI_short.s2p','MPI_line_5250u.s2p']]+sw_paths+[oracle_path]
 ids=[hashlib.sha256(p.read_bytes()).hexdigest() for p in paths]
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
  page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
  page.locator('#file').set_input_files([str(p) for p in paths])
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
  page.locator('.work-nav a[href="#rfAnalysisPanel"]').click()
  if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
  page.locator('.analysis-launch [data-tool="-1"]').click()
  page.locator('#trlReflectInput').select_option('paired-s2p');assert page.locator('#trlR2').is_disabled()
  page.locator('#trlSwitchMode').select_option('measured');page.locator('#trlIsolationMode').select_option('explicit-zero-assumption')
  for key,source in zip(['trlThru','trlLine','trlR1','trlDut','trlForward','trlReverse'],ids):page.locator('#'+key).select_option(source)
  page.locator('#trlSolver').select_option('measured-qr');page.locator('#trlReflect').select_option('short');page.locator('#trlPlane').select_option('thru-midpoint')
  for key,value in dict(trlThruM=.2,trlLineM=3.5,trlMin=vmin,trlMax=vmax,trlFitTolerance=.01,trlBandStartGHz=th.f[0]/1e9,trlBandStopGHz=th.f[-1]/1e9).items():page.locator('#'+key).fill(str(value))
  page.locator('#trlAttest').check();page.locator('#trlRun').click()
  page.wait_for_function("document.querySelector('#trlStatus').textContent.includes('selected /') && !document.querySelector('main > .bar').inert")
  def download_button(selector):
   link=page.locator('#downloadFallbackLink');before=link.get_attribute('href')
   try:
    with page.expect_download(timeout=10000) as ev:page.locator(selector).click()
   except PlaywrightTimeout:
    page.wait_for_function("(old)=>{const a=document.querySelector('#downloadFallbackLink');return a.href.startsWith('blob:')&&a.getAttribute('href')!==old&&!document.querySelector('#downloadFallback').hidden}",arg=before)
    with page.expect_download(timeout=60000) as ev:link.click()
   return Path(ev.value.path()).read_bytes()
  diagnostics=download_button('#trlCsv');records=list(csv.DictReader(io.StringIO(diagnostics.decode('utf-8-sig'))));assert len(records)==len(th)
  np.testing.assert_array_equal([float(r['frequency_Hz']) for r in records],th.f)
  np.testing.assert_array_equal([int(r['index']) for r in records],np.flatnonzero(band))
  browser_delta=[];browser_status_mismatch=0
  for i,(r,q) in enumerate(zip(records,actual,strict=True)):
   assert r['reflect_input']=='paired-s2p' and r['isolation']=='explicit-zero-assumption' and r['reflect1_source']==r['reflect2_source']==ids[2]
   if r['status']!='ok' or q['status']!='ok':
    browser_status_mismatch+=int((r['status']=='ok')!=(q['status']=='ok'));continue
   matrix=np.array([complex(float(r[k+'_real']),float(r[k+'_imag'])) for k in ['S11','S12','S21','S22']]).reshape(2,2)
   core=np.array([[complex(v['re'],v['im']) for v in row] for row in q['value']['calibrated']])
   np.testing.assert_allclose(matrix,core,rtol=1e-8,atol=1e-10);browser_delta.append(float(np.max(abs(matrix-core))))
  assert browser_status_mismatch==0
  assert page.locator('#trlS2p').is_disabled()
  page.locator('#trlNaturalZ').fill('50');page.locator('#trlTargetZ').fill('50')
  page.locator('#trlReferenceEvidence').fill('TEST ONLY numerical natural reference label; not characterized Zc')
  page.locator('#trlReferenceAttest').check()
  page.locator('#trlVerifyReference').select_option(ids[6]);page.locator('#trlVerifyTolerance').fill('0.000001')
  page.locator('#trlVerifyPlaneEvidence').fill('Numerical comparison at identical thru midpoint convention only')
  verify_records=list(csv.DictReader(io.StringIO(download_button('#trlVerifyRun').decode('utf-8-sig'))))
  assert len(verify_records)==len(th)
  for i,(r,a) in enumerate(zip(verify_records,actual,strict=True)):
   assert r['reference_source']==ids[6] and int(r['index'])==np.flatnonzero(band)[i]
   if a['status']!='ok':assert r['status']=='invalid';continue
   core=np.array([[complex(v['re'],v['im']) for v in row] for row in a['value']['calibrated']])
   err=float(np.max(abs(core-expected[i])));np.testing.assert_allclose(float(r['max_abs_delta']),err,rtol=1e-8,atol=1e-10)
   assert r['status']==('pass' if err<=1e-6 else 'fail')
  single['browser_verification_numerical_only']=dict(points=len(verify_records),passed=sum(r['status']=='pass' for r in verify_records),failed=sum(r['status']=='fail' for r in verify_records),invalid=sum(r['status']=='invalid' for r in verify_records),scope='scikit-rf on physical held-out line; reference is numerical, not separately characterized physical DUT')
  if all(r['status']=='ok' for r in records):
   # Numerical renormalization-only assertion: assumed natural Z0 is
   # explicitly NOT independent characterization of these measured lines.
   page.locator('#trlNaturalZ').fill('50');page.locator('#trlTargetZ').fill('75')
   page.locator('#trlReferenceEvidence').fill('TEST ONLY numerical transform; not physical line reference evidence')
   page.locator('#trlReferenceAttest').check()
   snp=download_button('#trlS2p');path=Path(tmp)/'selected-trl-research.s2p';path.write_bytes(snp)
   converted=rf.Network(str(path));np.testing.assert_array_equal(converted.f,th.f)
   core_s=np.array([[[complex(v['re'],v['im']) for v in row] for row in q['value']['calibrated']] for q in actual])
   target=rf.Network(frequency=th.frequency,s=core_s,z0=50);target.renormalize(75)
   np.testing.assert_allclose(converted.s,target.s,rtol=1e-8,atol=1e-10)
  # Execute both mature Web-exported single-line jobs against the exact
  # original raw measured files and switch terms. First the virtual midpoint
  # TRL, then finite-line LRL at the line ends with explicit 50->75 transform.
  from local_job_reference import run_local_job
  page.locator('#trlThruM').fill('0');page.locator('#trlLineM').fill('3.3')
  page.locator('#trlLocalEr').fill(str((299792458/1.5e8)**2));page.locator('#trlLocalReflectOffset').fill('0')
  page.locator('#trlLocalPlane').fill('Equivalent virtual short-line midpoint; test-only impedance label')
  page.locator('#trlNaturalZ').fill('50');page.locator('#trlTargetZ').fill('50')
  page.locator('#trlReferenceEvidence').fill('TEST ONLY numerical natural reference label; not characterized Zc')
  page.locator('#trlAttest').check();page.locator('#trlReferenceAttest').check()
  trl_bytes=download_button('#trlLocalJob');job=json.loads(trl_bytes)
  assert job['method']=='trl' and job['dut']['sha256']==ids[3]
  trl,trl_report=run_local_job(tmp,'trl-browser-local',trl_bytes)
  np.testing.assert_array_equal(trl_report['original_indices'],np.flatnonzero(band));np.testing.assert_allclose(trl.s,expected,rtol=1e-8,atol=1e-10)
  # Explicit native TRL conditioning gate must survive Web manifest export.
  margin=page.locator('#trlLocalPhaseMargin');assert margin.is_enabled()
  assert 'minimum_line_phase_margin_deg' not in job
  margin.fill('90');page.locator('#trlLocalJob').click()
  assert '小於 90°' in page.locator('#trlStatus').text_content()
  margin.fill('20')
  gated_job=json.loads(download_button('#trlLocalJob'))
  assert gated_job['minimum_line_phase_margin_deg']==20 and gated_job['method']=='trl'
  manifest=Path(tmp)/'trl-web-phase-gate.json';manifest.write_text(json.dumps(gated_job),encoding='utf-8')
  dest=Path(tmp)/'trl-web-phase-gate-out'
  call=subprocess.run([sys.executable,str(ROOT/'tools/calibration_engine.py'),str(manifest),str(dest)],cwd=ROOT,text=True,capture_output=True)
  report=json.loads((dest/'calibration.json').read_text(encoding='utf-8'))
  expected_valid=np.asarray(trl_report['valid'])&np.asarray(trl_report['line_condition']['recommended_20deg_margin'])
  np.testing.assert_array_equal(report['valid'],expected_valid)
  assert bool(call.returncode==0)==bool(expected_valid.all())
  assert (dest/'corrected.s2p').exists()==bool(expected_valid.all())
  page.locator('#trlThruM').fill('.2');page.locator('#trlLineM').fill('3.5');page.locator('#trlPlane').select_option('thru-ends')
  assert margin.is_disabled()

  page.locator('#trlLocalEr').fill('5');page.locator('#trlLocalPlane').fill('Short-line ends; test-only impedance label')
  page.locator('#trlTargetZ').fill('75')
  page.locator('#trlAttest').check();page.locator('#trlReferenceAttest').check()
  lrl_bytes=download_button('#trlLocalJob');assert json.loads(lrl_bytes)['method']=='lrl'
  assert 'minimum_line_phase_margin_deg' not in json.loads(lrl_bytes)
  lrl,lrl_report=run_local_job(tmp,'lrl-browser-local',lrl_bytes)
  idx=np.flatnonzero(band)
  lrl_oracle=NISTMultilineTRL(measured=[lines[0][idx],short[idx],lines[4][idx]],Grefls=[-1],l=[200e-6,3500e-6],er_est=5.,refl_offset=[0.],ref_plane=0,z0_line=50,z0_ref=75,switch_terms=(st[0][idx],st[1][idx]))
  lrl_oracle.run();lrl_ref=lrl_oracle.apply_cal(lines[-1][idx]);np.testing.assert_allclose(lrl.s,lrl_ref.s,rtol=1e-8,atol=1e-10)
  single['browser_local_jobs']=dict(trl_points=len(trl),trl_max_library_delta=float(np.max(abs(trl.s-expected))),lrl_points=len(lrl),lrl_max_library_delta=float(np.max(abs(lrl.s-lrl_ref.s))),lrl_target_ohms=75,scope='Measured held-out line, library numerical parity; no characterized absolute line Zc')
  print(json.dumps(dict(dataset='browser to native TRL and LRL',**single['browser_local_jobs'])),flush=True)
  page.locator('#trlBandStopGHz').fill(str(th.f[-1]/1e9-.001));assert page.locator('#trlCsv').is_disabled() and page.locator('#trlS2p').is_disabled()
  assert not errors,errors;browser.close()
 single['browser']=dict(selected_points=len(records),accepted=len(browser_delta),max_core_difference=max(browser_delta,default=None),status_mismatches=browser_status_mismatch,raw_paired_reflect=True,original_source_sha256=ids[:4],derived_switch_sha256=ids[4:6],stale_result_invalidated=True,conditional_s2p_exercised=all(r['status']=='ok' for r in records))
 (out/'tug-single-trl-priority-band.json').write_text(json.dumps(single,indent=2,allow_nan=False))
 print(json.dumps(dict(dataset='TU Graz MPI measured single-line TRL browser',**single['browser'])),flush=True)
