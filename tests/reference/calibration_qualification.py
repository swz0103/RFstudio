"""Evidence ledger, deliberately separate from synthetic regression success.
The release qualification policy is conservative: no self-generated data,
reference-assisted branch selection, repeats of same hardware or derived
composites can establish independent physical calibration accuracy."""
import argparse,hashlib,json,math,sys
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--directory',default='release/public-solt')
p.add_argument('--commit',required=True)
p.add_argument('--require-qualified',action='store_true')
a=p.parse_args();root=Path(a.directory)
inputs={}
def load(name):
 f=root/name
 if not f.is_file():return None
 b=f.read_bytes();inputs[name]=hashlib.sha256(b).hexdigest();return json.loads(b)
def metric(v):return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and v>=0
def row(name,status,scope,**kw):return dict(module=name,status=status,scope=scope,**kw)
coax=load('coax-raw-solt-reference.json')
tier=load('tier2-triplet-holdouts.json')
trl=load('public-trl-reference.json')
kit=load('kit-broadband-holdout.json')
nist=load('nist-calnet-reference.json')
mature=load('mature-calibration-reference.json')
kit_joint=load('kit-bounded-joint-reference.json')
kit_impact=load('kit-downstream-calibration-impact.json')
kit_stability=load('kit-parameter-stability.json')
native_nist=load('nist-2970/native-nist-attenuator.json')
priority_trl=load('tug-single-trl-priority-band.json')
wide_trl=load('tug-single-trl-full-band.json')
items=[]
if coax and tier:
 n=coax['frequency_points'];e=coax['sol_max_reference_error'];hold=coax['nominal_holdout']
 ok=n>0 and coax['sol_accepted']==n and metric(e) and e<=1e-8 and tier['points_total']>0 and tier['points_accepted']==tier['points_total']
 items.append(row('SOL','SOLVER_AGREEMENT' if ok else 'FAILED','raw measurements, independent solvers and separate reflection standards; no complete uncertainty budget',raw_points=n,tier2_holdout_comparisons=tier['points_total'],max_reference_error=e,physical_holdout=hold))
 t=coax['solt_repeat_max_wave_error']
 items.append(row('SOLT','REPEATABILITY_ONLY' if n>0 and coax['solt_repeat_accepted']==n and metric(t) and t<=1e-8 else 'FAILED','raw measurements; same physical thru repeat, assumed zero isolation; independent two-port DUT required',raw_points=n,max_wave_error=t,max_repeat_deviation=coax['solt_repeat_max_standard_deviation']))
else:
 items.extend(row(k,'MISSING','raw evidence missing') for k in ('SOL','SOLT'))
if trl:
 cases=[v for g in trl.values() for v in g['results'].values()]
 items.append(row('TRL','UNQUALIFIED','oracle-assisted branch comparison; not independent physical qualification',compared=sum(q['points_compared'] for q in cases),accepted=sum(q['accepted'] for q in cases),failed_cases=sum(q['classification']!='PASS' for q in cases)))
else:items.append(row('TRL','MISSING','public TRL report missing'))
joint_sources={
 'NIST independent attenuator':'nist-2970/rf-studio-multiline-research.json',
 'TU Graz MPI longest line':'tug-mpi-joint-research.json',
 'TU Graz Cascade longest line':'tug-cascade-joint-research.json',
}
joint={}
for label,filename in joint_sources.items():
 q=load(filename)
 if q is None:
  joint[label]=dict(status='MISSING');continue
 points=q.get('points');estimated=q.get('estimated');refused=q.get('refused')
 valid=all(type(v) is int and v>=0 for v in (points,estimated,refused)) and points>0 and estimated+refused==points and len(q.get('rows',[]))==points
 joint[label]=dict(status='RESEARCH_ONLY' if valid and estimated>0 else 'FAILED_OR_NO_ESTIMATES',points=points,estimated=estimated,refused=refused,max_complex_s_error=q.get('max_complex_s_error'),median_complex_s_error=q.get('median_complex_s_error'),max_s21_delta_db=q.get('max_s21_delta_db'))
items.append(row('Multiline TRL','UNQUALIFIED','experimental joint eigenspace DUT correction; natural line reference only, assumed zero isolation, no validated uncertainty or absolute reference renormalization; no formal acceptance',external_holdouts=joint))
if kit:
 cases=[r for q in kit.values() for r in q['results']]
 items.append(row('Cal Kit','MODEL_FIT_ONLY','characterized samples, frequency holdouts are not independent hardware',cases=len(cases),passed=sum(r['status']=='pass' for r in cases),rejected=sum(r['status']!='pass' for r in cases)))
else:items.append(row('Cal Kit','MISSING','broadband report missing'))
items.append(row('De-embedding','UNQUALIFIED','previous composite derived from measured operands; independent physically assembled DUT required'))
items.append(row('Full four-port calibration','UNQUALIFIED','no independent full multiport measurement evidence'))
items.append(row('NIST reference matrix analysis','REFERENCE_ONLY' if nist else 'MISSING','publisher measured reference characteristics; no raw error-box qualification',files=len(nist['files']) if nist else 0))
# Preserve the legacy research evidence and formal independent-physical
# release gate. Modern mature engine evidence is recorded separately,
# never conflated with the prior approximate solver or a certificate.
def max_terms(q):
 if not isinstance(q,dict) or not q or not all(metric(v) for v in q.values()):return None
 return max(q.values())
evidence={}
if coax:
 native=coax.get('direct_mature_library',{})
 for key in ('sol_p1','sol_p2','solt'):
  q=native.get(key)
  if q:
   evidence[key]=dict(points=q.get('points'),library_coefficient_max_delta=max_terms(q.get('coefficient_max_delta')),independent_wave_coefficient_max_delta=max_terms(q.get('independent_wave_coefficient_delta')),library_s_max_delta=q.get('max_reference_difference',q.get('wrapper_parity_max')),scope='Independent wave agreement when present; not complete physical uncertainty')
 repeat=coax.get('repeat_level_solt',[])
 if repeat:
  good=all(type(r.get('points')) is int and r['points']>0 and metric(r.get('max_numerical_delta')) and metric(r.get('max_same_device_deviation')) and max_terms(r.get('coefficient_max_delta')) is not None for r in repeat)
  if good:evidence['solt_repeat_acquisitions']=dict(cases=len(repeat),points=sum(r['points'] for r in repeat),max_independent_wave_delta=max(r['max_numerical_delta'] for r in repeat),max_independent_coefficient_delta=max(max_terms(r['coefficient_max_delta']) for r in repeat),max_same_device_deviation=max(r['max_same_device_deviation'] for r in repeat),scope='Same physical Thru repeatability only; independent physical two-port DUT missing')
if priority_trl:
 q=priority_trl.get('direct_mature_library',{})
 evidence['trl_priority_band']=dict(points=priority_trl.get('frequency_points'),qr_accepted=priority_trl.get('accepted'),qr_mismatches=priority_trl.get('mismatches'),qr_refused=priority_trl.get('refused'),qr_max_dut_abs_error=priority_trl.get('max_dut_abs_error'),mature_library_s_max_delta=q.get('max_reference_difference'),mature_library_coefficient_max_delta=max_terms(q.get('coefficient_max_delta')),scope='Held-out physical line with numerical solver reference; absolute line impedance not independently characterized')
if wide_trl:
 evidence['trl_full_measured_band']=dict(start_Hz=wide_trl.get('start_Hz'),stop_Hz=wide_trl.get('stop_Hz'),points=wide_trl.get('points'),pairs=wide_trl.get('pairs'),results=[{k:v for k,v in q.items() if k not in ('rows','examples')} for q in wide_trl.get('results',[])],scope=wide_trl.get('scope'))
if native_nist:
 q=native_nist.get('publisher_reference',{})
 points=q.get('points');within=q.get('within_published_systematic_interval')
 ok=type(points) is int and points>0 and within==points and q.get('finite')==points and metric(q.get('max_abs_db'))
 evidence['nist_mtrl_physical_s21']=dict(status='PUBLISHED_S21_INTERVAL_AGREEMENT' if ok else 'NOT_VALIDATED',points=points,within_published_interval=within,max_s21_delta_db=q.get('max_abs_db'),library_full_complex_s_max_delta=native_nist.get('max_full_complex_s_library_difference'),library_coefficient_max_delta=max_terms(native_nist.get('coefficient_max_delta')),scope='Independent attenuator and published S21 magnitude interval only; not full complex physical S uncertainty')
if mature:
 rows=[r for q in mature.get('kits',{}).get('files',{}).values() for r in q.get('cases',[])]
 evidence['mature_kit_models']=dict(cases=len(rows),passed=sum(r.get('status')=='pass' for r in rows),rejected=sum(r.get('status')=='model-rejected' for r in rows),refused=sum(r.get('status')=='refused' for r in rows),reference_mismatches=sum(r.get('status')=='reference-mismatch' for r in rows),scope='Characterized standard fit; no independent physical parameter truth')
if kit_joint:
 evidence['kit_joint_comparison']=dict(**kit_joint.get('summary',{}))
if kit_stability:evidence['kit_partition_sensitivity']=kit_stability
if kit_impact:
 evidence['kit_downstream_physical_reflections']=dict(band_hz=kit_impact.get('band_hz'),models={k:dict(accepted=v.get('accepted'),max_error=v.get('maxError')) for k,v in kit_impact.get('model_reports',{}).items()},holdouts={k:{p:v for p,v in q.items() if p!='rows'} for k,q in kit_impact.get('reflect_holdouts',{}).items()},scope='Actual separate reflection holdouts; no independent full two-port physical qualification')
report=dict(schema=1,commit=a.commit,mature_engine_evidence=evidence,synthetic_counts_as_accuracy_evidence=False,production_calibration_qualified=all(q['status']=='PHYSICALLY_QUALIFIED' for q in items),evidence_sha256=inputs,modules=items)
root.mkdir(parents=True,exist_ok=True);(root/'calibration-qualification.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print(json.dumps(report),flush=True)
if a.require_qualified and not report['production_calibration_qualified']:sys.exit('Formal calibration release blocked: independent physical qualification incomplete')
