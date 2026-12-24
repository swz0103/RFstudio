"""Cross-band and interleaved frequency holdout of characterized standards.
Held-out points are not independent physical hardware. Never accept a model
from training residual alone; all selected original frequencies are evaluated.
Independent model reconstruction uses scikit-rf DistributedCircuit."""
import json,hashlib,urllib.parse,subprocess,tempfile,os
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.media import DistributedCircuit
ROOT=Path(__file__).resolve().parents[2]
REFINE=os.environ.get('RF_KIT_REFINEMENT')=='1'
AUTO=os.environ.get('RF_KIT_DIRECT_AUTO')=='1'
REV='0141813e80e4376f3129e9cd9efb169f536cc944'
FILES={
 'open(f)_101165.s1p':('open','df0b62dd407c24cf167f39791b75c488bcdc56dd',19),
 'short(f)_101180.s1p':('short','a94ed915f2fe98e5546f951f63b71252b28ee3de',19),
 'match(f)_101170.s1p':('load','27dd4b4bec611629c2fcf46490fef436565ec41b',0),
 'Thru(ff)_101504.s2p':('thru','643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6',78),
 'MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p':('load','52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0',0),
 'OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p':('short','0620702ec0781114fd76e33ac77473a90b9b5970',40)}
def reconstruct(q,freq):
 f=freq.f;o=q['offset'];t=o['delayPs']*1e-12;z=o['offsetZ0'];zr=q['referenceZ0']
 if t:
  R=o['lossGohmPerS']*1e9*t*np.sqrt(f/1e9);line=DistributedCircuit(frequency=freq,R=R,L=t*z+R/(2*np.pi*f),C=t/z,G=0,z0_port=zr).line(1,'m')
 else:
  s=np.zeros((len(f),2,2),complex);s[:,0,1]=s[:,1,0]=1;line=rf.Network(frequency=freq,s=s,z0=zr)
 if q['kind']=='thru':return line.s
 p=q['parametersSI'];kind=q['kind']
 if kind=='load':
  zz=complex(p['loadRealOhm'],p['loadImagOhm']);g=np.full(len(f),(zz-zr)/(zz+zr))
 else:
  prefix='C' if kind=='open' else 'L';v=np.polynomial.polynomial.polyval(f,[p[prefix+str(i)] for i in range(4)])
  u=1j*2*np.pi*f*v*(zr if kind=='open' else 1/zr);g=(1-u)/(1+u) if kind=='open' else (u-1)/(u+1)
 return (line**rf.Network(frequency=freq,s=g[:,None,None],z0=zr)).s

def reconstruct_abcd(q,freq):
 """Independent normalized voltage/current transfer model.
 Avoid S-to-Z conversion at a lossless half-wave (I-S singular).
 Returns reflection and an explicit analytic load identity mask."""
 f=freq.f;o=q['offset'];t=o['delayPs']*1e-12;z=o['offsetZ0'];zr=q['referenceZ0']
 w=2*np.pi*f
 if t:
  R=o['lossGohmPerS']*1e9*t*np.sqrt(f/1e9)
  series=R+1j*w*(t*z+R/w);shunt=1j*w*t/z
  gamma=np.sqrt(series*shunt);zc=np.sqrt(series/shunt)
  A=np.cosh(gamma);B=(zc/zr)*np.sinh(gamma);C=(zr/zc)*np.sinh(gamma)
 else:
  A=np.ones(len(f),complex);B=np.zeros(len(f),complex);C=B.copy()
 # Reciprocity of a uniform scalar transmission line implies determinant 1.
 if q['kind']=='thru':
  den=2*A+B+C;s=np.empty((len(f),2,2),complex)
  s[:,0,0]=s[:,1,1]=(B-C)/den;s[:,0,1]=s[:,1,0]=2/den
  return s,np.zeros(len(f),bool),None
 p=q['parametersSI'];kind=q['kind']
 if kind=='load':
  zz=complex(p['loadRealOhm'],p['loadImagOhm']);g=np.full(len(f),(zz-zr)/(zz+zr))
 else:
  prefix='C' if kind=='open' else 'L'
  v=np.polynomial.polynomial.polyval(f,[p[prefix+str(i)] for i in range(4)])
  u=1j*w*v*(zr if kind=='open' else 1/zr)
  g=(1-u)/(1+u) if kind=='open' else (u-1)/(u+1)
 # Terminate with voltage/current waves, including open and short without
 # division by load admittance or impedance.
 vin=A*(1+g)+B*(1-g);iin=C*(1+g)+A*(1-g)
 reflection=((vin-iin)/(vin+iin))[:,None,None]
 phase=w*t;k=np.rint(phase/np.pi)
 halfwave=(kind=='load')&(o['lossGohmPerS']==0)&(k>=1)&(np.abs(phase-k*np.pi)<=8*np.finfo(float).eps*np.maximum(1,np.abs(phase)))
 return reflection,halfwave,g

js="""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{fitReflectionKit,fitThruKit,evaluateKitModel,uniformThruResidualBound}=require('./build/packages/calibration/kit-fit');const {searchReflectionOffset,refineReflectionOffset}=require('./build/packages/calibration/offset-search');const {fitAutomaticKit}=require('./build/packages/calibration/automatic-kit-fit');const p=JSON.parse(fs.readFileSync(0,'utf8'));const read=x=>parseTouchstone(x,fs.readFileSync(x,'utf8'));try{const n=read(p.train),full=read(p.full);const auto=p.auto?fitAutomaticKit(n,p.kind,p.order,p.min,p.max,.01):null;const fixed=auto?auto.baseline:p.kind==='thru'?fitThruKit(n,p.seed,p.min,p.max,.01):fitReflectionKit(n,p.kind,p.seed,p.order,p.min,p.max,.01);let q=auto?auto.best:fixed,search=null;if(auto&&q.maxError>fixed.maxError)throw Error('Automatic training regression'); if(p.refine&&p.kind!=='thru'){const bounds={minDelayPs:Math.max(0,p.seed.delayPs-40),maxDelayPs:p.seed.delayPs+40,minLoss:0,maxLoss:5,offsetZ0:50,minZ0:35,maxZ0:75};search=refineReflectionOffset(n,p.kind,p.seed,bounds,p.order,p.min,p.max,.01);if(search.best.maxError<q.maxError)q=search.best; if(search.best.maxError>search.refinement.baseline.maxError)throw Error('Refinement regressed training maximum');}const all=evaluateKitModel(full,p.kind,q.offset,q.parametersSI,p.min,p.max,.01);process.stdout.write(JSON.stringify({train:{points:q.points,maxError:q.maxError,accepted:q.accepted},full:all,thruBound:p.kind==='thru'?uniformThruResidualBound(all):null,fixed: evaluateKitModel(full,p.kind,fixed.offset,fixed.parametersSI,p.min,p.max,.01),refinement:search?.refinement??null,automatic:auto?{selected:auto.selected,hintDelayPs:auto.hintDelayPs,alternativeError:auto.alternativeError,alternativeDiagnostic:auto.alternativeDiagnostic,baselineTrainMax:fixed.maxError,adaptiveRefinement:auto.refinement,coefficientRefinement:auto.coefficientRefinement}:null}));}catch(e){process.stdout.write(JSON.stringify({diagnostic:e.message}));}"""
with tempfile.TemporaryDirectory() as tmp:
 tmp=Path(tmp);report={}
 for name,(kind,sha,delay) in FILES.items():
  url='https://raw.githubusercontent.com/ZiadHatab/srm-calibration/'+REV+'/Coaxial_40ghz_measurements/'+urllib.parse.quote(name)
  with urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
  assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
  path=tmp/name;path.write_bytes(data);n=rf.Network(str(path));results=[]
  for lo,hi in [(1e8,6e9),(6e9,18e9),(18e9,40e9),(1e8,40e9)]:
   ix=np.flatnonzero((n.f>=lo)&(n.f<=hi))
   if len(ix)<8:results.append(dict(band_Hz=[lo,hi],status='insufficient-points'));continue
   sel=ix[::2];held=ix[1::2]
   train=tmp/('training.s'+str(n.nports)+'p');n[sel].write_touchstone(str(train))
   for order in ([0,1,2,3] if kind in ['open','short'] else [0]):
    payload=dict(train=str(train),full=str(path),kind=kind,seed=dict(delayPs=delay,lossGohmPerS=.5,offsetZ0=50),order=order,min=lo,max=hi,refine=REFINE,auto=AUTO)
    r=json.loads(subprocess.check_output(['node','-e',js],cwd=ROOT,input=json.dumps(payload).encode()))
    row=dict(band_Hz=[lo,hi],order=order,train_points=len(sel),holdout_points=len(held),scope='automatic training-only candidates; not manufacturer offset' if AUTO else 'explicit approximate seed; not manufacturer offset')
    if 'diagnostic' in r:row.update(status='refused',diagnostic=r['diagnostic']);results.append(row);continue
    q=r['full'];model=np.array([[complex(v['re'],v['im']) for v in x['modeled']] for x in q['rows']]).reshape(-1,n.nports,n.nports)
    np.testing.assert_array_equal([x['frequencyHz'] for x in q['rows']],n.f[ix])
    independent=reconstruct(q,rf.Frequency.from_f(n.f[ix],unit='hz'))
    stable,halfwave,terminal=reconstruct_abcd(q,rf.Frequency.from_f(n.f[ix],unit='hz'))
    agreement=np.isclose(model,independent,rtol=1e-8,atol=1e-10)
    abcd_agreement=np.isclose(model,stable,rtol=1e-8,atol=1e-10)
    failures=[];oracle_singularities=[]
    def record(i,a,b,y,oracle):
     x=model[i,a,b]
     return dict(frequency_Hz=float(n.f[ix[i]]),element=f'S{a+1}{b+1}',rfstudio=[float(x.real),float(x.imag)],independent=[float(y.real),float(y.imag)],absolute_error=float(abs(x-y)),oracle=oracle)
    for i,a,b in np.argwhere(~abcd_agreement):
     failures.append(record(i,a,b,stable[i,a,b],'normalized ABCD voltage/current'))
    for i,a,b in np.argwhere(~agreement):
     entry=record(i,a,b,independent[i,a,b],'scikit-rf DistributedCircuit')
     # Only an exact lossless half-wave load is eligible for the analytic
     # identity: the input reflection equals the terminating reflection.
     # Require BOTH unchanged ABCD and analytic-identity tolerances.
     if halfwave[i] and abcd_agreement[i,a,b] and np.isclose(model[i,a,b],terminal[i],rtol=1e-8,atol=1e-10) and np.isclose(stable[i,a,b],terminal[i],rtol=1e-8,atol=1e-10):
      entry.update(reason='lossless half-wave load identity confirms stable independent oracle; scikit-rf result numerically inconsistent',abcd_error=float(abs(model[i,a,b]-stable[i,a,b])),analytic_error=float(abs(model[i,a,b]-terminal[i])))
      oracle_singularities.append(entry)
     else:failures.append(entry)
    row['independent_mismatches']=failures;row['scikit_oracle_singularities']=oracle_singularities
    row['max_abcd_error']=float(np.max(np.abs(model-stable)))
    if failures or oracle_singularities:print(json.dumps(dict(standard=name,band_Hz=[lo,hi],order=order,failures=failures,oracle_singularities=oracle_singularities,offset=q['offset'],parametersSI=q['parametersSI'])),flush=True)
    errors=np.max(np.abs(model-n.s[ix]),axis=(1,2));holdout=float(np.max(errors[1::2]));full=float(np.max(errors))
    assert abs(full-q['maxError'])<1e-9 and q['accepted']==(q['maxError']<=.01)
    if kind=='thru':
     # Independent NumPy evaluation on actual original measurement grid.
     sm=n.s[ix];sym=np.abs(sm[:,0,0]-sm[:,1,1])/2;rec=np.abs(sm[:,0,1]-sm[:,1,0])/2
     bound=r['thruBound'];floor=float(max(sym.max(),rec.max()));np.testing.assert_allclose([bound['reflection']['bound'],bound['transmission']['bound']],[sym.max(),rec.max()],rtol=1e-10,atol=1e-12)
     assert bound['impossiblePoints']==int(np.sum(np.maximum(sym,rec)>.01))
     assert bound['modelIncompatible']==(floor>.01) and bound['maximum']<=full+1e-10
     if lo==18e9 or hi==40e9 and lo==1e8:
      assert bound['modelIncompatible'] and floor>.014,name
     row['uniform_thru_bound']=bound
    fixed=r['fixed'];fixed_model=np.array([[complex(v['re'],v['im']) for v in x['modeled']] for x in fixed['rows']]).reshape(-1,n.nports,n.nports);fixed_holdout=float(np.max(np.abs(fixed_model[1::2]-n.s[ix[1::2]])));row.update(fixed_full_max_error=fixed['maxError'],fixed_holdout_max_error=fixed_holdout,refinement=r['refinement'],automatic=r['automatic']);row.update(status='reference-mismatch' if failures else 'pass' if q['accepted'] else 'model-rejected',train_max_error=r['train']['maxError'],holdout_max_error=holdout,full_max_error=full,independent_max_error=float(np.max(np.abs(model-independent))),parametersSI=q['parametersSI'],offset=q['offset'])
    results.append(row)
  report[name]=dict(url=url,git_blob=sha,sha256=hashlib.sha256(data).hexdigest(),original_points=len(n),results=results)
 out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/('kit-broadband-auto-holdout.json' if AUTO else 'kit-broadband-refined-holdout.json' if REFINE else 'kit-broadband-holdout.json')).write_text(json.dumps(report,indent=2,allow_nan=False))
 rows=[r for q in report.values() for r in q['results']]
 print(json.dumps(dict(dataset='characterized coax standards automatic holdout' if AUTO else 'characterized coax standards refined holdout' if REFINE else 'characterized coax standards broadband holdout',files=len(report),cases=len(rows),baseline_pass_count=sum(r.get('fixed_full_max_error',float('inf'))<=.01 for r in rows),pass_count=sum(r['status']=='pass' for r in rows),model_rejected=sum(r['status']=='model-rejected' for r in rows),refused=sum(r['status']=='refused' for r in rows),reference_mismatch=sum(r['status']=='reference-mismatch' for r in rows),scikit_oracle_singularities=sum(len(r.get('scikit_oracle_singularities',[])) for r in rows),max_abcd_error=max((r['max_abcd_error'] for r in rows if 'max_abcd_error' in r),default=None),holdout_improved=sum(r.get('holdout_max_error',float('inf'))<r.get('fixed_holdout_max_error',0)-1e-12 for r in rows),holdout_regressed=sum(r.get('holdout_max_error',0)>r.get('fixed_holdout_max_error',float('inf'))+1e-12 for r in rows),max_independent_error=max((r['independent_max_error'] for r in rows if 'independent_max_error' in r),default=None))),flush=True)

# Persist every case before rejecting any independent reference disagreement.
assert not any(r['status']=='reference-mismatch' for r in rows),'Independent reconstruction disagreement; see per-frequency diagnostics'


# Regression on fixed characterized records, not synthetic standards. Each
# candidate is selected on even-indexed training points only; the odd
# original frequency points remain untouched until independent evaluation.
if AUTO:
 for name,band,order in [
  ('open(f)_101165.s1p',[18e9,40e9],0),
  ('open(f)_101165.s1p',[1e8,40e9],1),
  ('short(f)_101180.s1p',[18e9,40e9],0),
  ('Thru(ff)_101504.s2p',[6e9,18e9],0),
 ]:
  row=next(r for r in report[name]['results'] if r['band_Hz']==band and r['order']==order)
  assert row['status']=='pass' and row['holdout_max_error']<=.01 and row['full_max_error']<=.01, (name,row)
  ref=row['automatic']['adaptiveRefinement']
  assert ref and 0<ref['attempted']<=ref['maxEvaluations']<=192 and ref['acceptedSteps']>0,(name,row)

if AUTO:
 # Physical characterized Load: direct complex-S minimax terminal coefficient
 # refinement held out every other original measured frequency (no tuning on holdout).
 row=next(r for r in report['match(f)_101170.s1p']['results'] if r['band_Hz']==[6e9,18e9] and r['order']==0)
 assert row['status']=='pass' and row['holdout_max_error']<=.01 and row['full_max_error']<=.01,row
 ref=row['automatic']['coefficientRefinement']
 assert ref and 0<ref['attempted']<=ref['maxEvaluations']<=280 and ref['acceptedSteps']>0,row
