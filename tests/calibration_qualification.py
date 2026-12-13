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
items.append(row('Multiline TRL','UNQUALIFIED','propagation-only diagnostics and external reference; RF Studio DUT solver not implemented'))
if kit:
 cases=[r for q in kit.values() for r in q['results']]
 items.append(row('Cal Kit','MODEL_FIT_ONLY','characterized samples, frequency holdouts are not independent hardware',cases=len(cases),passed=sum(r['status']=='pass' for r in cases),rejected=sum(r['status']!='pass' for r in cases)))
else:items.append(row('Cal Kit','MISSING','broadband report missing'))
items.append(row('De-embedding','UNQUALIFIED','previous composite derived from measured operands; independent physically assembled DUT required'))
items.append(row('Full four-port calibration','UNQUALIFIED','no independent full multiport measurement evidence'))
items.append(row('NIST reference matrix analysis','REFERENCE_ONLY' if nist else 'MISSING','publisher measured reference characteristics; no raw error-box qualification',files=len(nist['files']) if nist else 0))
report=dict(schema=1,commit=a.commit,synthetic_counts_as_accuracy_evidence=False,production_calibration_qualified=all(q['status']=='PHYSICALLY_QUALIFIED' for q in items),evidence_sha256=inputs,modules=items)
root.mkdir(parents=True,exist_ok=True);(root/'calibration-qualification.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print(json.dumps(report),flush=True)
if a.require_qualified and not report['production_calibration_qualified']:sys.exit('Formal calibration release blocked: independent physical qualification incomplete')
