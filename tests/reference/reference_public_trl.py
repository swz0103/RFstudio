"""Pinned public TRL measurement comparison. Strict ideal-model refusal is
reported, never treated as successful calibration. Independent scikit-rf 2.0
solves the same measured standards; phase hints from its solved line are
explicitly oracle-assisted (not a blind extraction test)."""
import hashlib,json,subprocess,tempfile,urllib.parse
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import TRL,unterminate
ROOT=Path(__file__).resolve().parents[2]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
SETS={
 'trl_data':{'thru.s2p':'f2d09911549f06315f6f8e9c4e2bb905f4eecba7','reflect.s2p':'c1d861bebaac3549638f0cdb3be0de6278f82b71','line.s2p':'b4d5dce84a2d1cd8a7e9b0d81d24937c6b678243','mismatched line.s2p':'84dc71e51b3e099d845f0a5fb91ae99f1e3e45ba','forward switch term.s1p':'32d8436a8254907b14e41c051b84fbc5bc20c45e','reverse switch term.s1p':'fd84c3f49ab75d04af19891d1351e5ac658174e3'},
 'multiline_trl_data':{'thru.s2p':'a49bd21b65055369939a29a81df7501d372b4f84','reflect.s2p':'986254e5333e0e5e65d07cabac1957c6ad3d3c8f','linep3mm.s2p':'ff71a636c0b766870a1953d28e7fe3958c37cbfb','line2p3mm.s2p':'67587674214c1fd8d36f5b5910300a79681e18b6','DUT.s2p':'91e2d5f35248dd73885d24ee16a66c8a3cb56414','gamma_f.s1p':'4bf7ceff3cee212560a5e16fc306154ff3c5024c','gamma_r.s1p':'e0e2e790902d957294f7a41eb12268a7dad89ada','res_50ohm.s2p':'ef74571664824b033f68528b7a6e4d92c42f3c20'}}
def wire(s):return [[dict(re=float(z.real),im=float(z.imag)) for z in row] for row in s]
def scalar(z):return dict(re=float(z.real),im=float(z.imag))
bridge=r"""
const fs=require('node:fs'),{unterminateSwitchTerms}=require('./build/packages/calibration/switch-terms');
const {prepareUnknownReflectTrl,prepareMeasuredTrl,fitTrlEightTerm}=require('./build/packages/calibration/trl-known-reflect');
const x=JSON.parse(fs.readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(x.map(q=>{
 const corrected=q.matrices.map(m=>unterminateSwitchTerms(m,q.terms));
 const [thru,reflect,line,dut]=corrected;
 let measuredFit;try{measuredFit=prepareMeasuredTrl({...q.input,thru,line,standardTolerance:.01,measuredPort1Reflect:reflect[0][0],measuredPort2Reflect:reflect[1][1]}).apply(dut);}catch(e){measuredFit={diagnostic:e.message};}
 let pairedFit;try{pairedFit=prepareMeasuredTrl({...q.input,thru,line,standardTolerance:.01,measuredPort1Reflect:reflect[0][0],measuredPort2Reflect:reflect[1][1],measuredReflectMatrix:reflect}).apply(dut);}catch(e){pairedFit={diagnostic:e.message};}
 let fixedFit;try{const fit=fitTrlEightTerm({thru,line,measuredPort1Reflect:reflect[0][0],measuredPort2Reflect:reflect[1][1],measuredReflectMatrix:reflect,lineTransmission:q.knownLine,reflect:q.knownReflect,standardTolerance:.01});fixedFit={calibrated:fit.apply(dut),standardFitResidual:fit.standardFitResidual,errorVector:fit.errorVector};}catch(e){fixedFit={diagnostic:e.message};}
 try{
 const value=prepareUnknownReflectTrl({...q.input,thru,line,measuredPort1Reflect:reflect[0][0],measuredPort2Reflect:reflect[1][1]}).apply(dut);
 return {corrected,value,measuredFit,pairedFit,fixedFit};
 }catch(e){return {corrected,measuredFit,pairedFit,fixedFit,diagnostic:e.message,determinantResidual:e.determinantResidual,solveRcond:e.solveRcond};}
})));
"""
report={}
with tempfile.TemporaryDirectory() as tmp:
 for group,files in SETS.items():
  nets={};meta={}
  for name,blob in files.items():
   url='https://raw.githubusercontent.com/scikit-rf/scikit-rf/'+REV+'/doc/source/examples/metrology/'+group+'/'+urllib.parse.quote(name)
   with urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
   assert len(data)<=2*1024*1024
   assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob
   path=Path(tmp)/name;path.write_bytes(data);n=rf.Network(str(path));nets[name]=n
   meta[name]=dict(url=url,git_blob=blob,sha256=hashlib.sha256(data).hexdigest(),points=len(n),ports=n.nports,start_Hz=float(n.f[0]),stop_Hz=float(n.f[-1]))
  basic=group=='trl_data'
  t,r=nets['thru.s2p'],nets['reflect.s2p']
  st=(nets['forward switch term.s1p'],nets['reverse switch term.s1p']) if basic else (nets['gamma_f.s1p'],nets['gamma_r.s1p'])
  dut=nets['mismatched line.s2p' if basic else 'DUT.s2p']
  results={}
  for name in (['line.s2p'] if basic else ['linep3mm.s2p','line2p3mm.s2p']):
   line=nets[name];raw=[t,r,line,dut]
   for n in [*raw,*st]:assert np.array_equal(n.f,t.f) and np.all(n.z0==t.z0[0,0])
   cal=TRL(measured=[t,r,line],ideals=None,switch_terms=st);cal.run()
   expected=cal.apply_cal(dut).s;corrected=[unterminate(n,*st).s for n in raw]
   # A normalized 1m equivalent phase length: this test compares S, not physical gamma.
   ideal=cal.ideals[-1].s[:,1,0];phase=-np.unwrap(np.angle(ideal))
   cases=[];indices=[]
   for i,f in enumerate(t.f):
    # Independent reference provides branch hint, not truth for the DUT.
    beta=float(phase[i])
    if f<=0 or beta<=0:continue
    v=2*np.pi*f/beta
    cases.append(dict(knownLine=scalar(ideal[i]),knownReflect=scalar(cal.ideals[1].s[i,0,0]),matrices=[wire(n.s[i]) for n in raw],terms=dict(forward=scalar(st[0].s[i,0,0]),reverse=scalar(st[1].s[i,0,0])),input=dict(referenceOhms=float(t.z0[i,0].real),deltaLengthM=1.,frequencyHz=float(f),phaseVelocityMin=float(v*.999),phaseVelocityMax=float(v*1.001),measurementState='common-error-boxes-switch-terms-resolved',thruLengthM=0,expectedReflectPhaseRad=float(np.angle(cal.ideals[1].s[i,0,0])))))
    indices.append(i)
   assert cases
   actual=json.loads(subprocess.run(['node','-e',bridge],cwd=ROOT,input=json.dumps(cases),text=True,check=True,capture_output=True).stdout)
   switch_error=0.;errors=[];diagnostics={};points=[];determinants=[];conditions=[];fit_errors=[];fit_refused={};fit_mismatch=0;fit_rows=[];paired_rows=[];fixed_rows=[]
   for i,q in zip(indices,actual,strict=True):
    a=np.array([[[complex(v['re'],v['im']) for v in row] for row in m] for m in q['corrected']]);b=np.array([m[i] for m in corrected])
    np.testing.assert_allclose(a,b,rtol=1e-10,atol=1e-12);switch_error=max(switch_error,float(np.max(np.abs(a-b))))
    for key,collection in [('pairedFit',paired_rows),('fixedFit',fixed_rows)]:
     value=q[key];row=dict(frequency_Hz=float(t.f[i]),result=value)
     if 'calibrated' in value:
      a=np.array([[complex(v['re'],v['im']) for v in m] for m in value['calibrated']])
      err=float(np.max(abs(a-expected[i])));row.update(max_dut_abs_error=err,status='pass' if err<=1e-6 else 'mismatch')
     else:row['status']='refused'
     collection.append(row)
    fit=q['measuredFit'];fr=dict(frequency_Hz=float(t.f[i]),result=fit)
    if 'calibrated' in fit:
     fs=np.array([[complex(v['re'],v['im']) for v in row] for row in fit['calibrated']]);fe=float(np.max(abs(fs-expected[i])));fit_errors.append(fe);fr['max_dut_abs_error']=fe;fr['status']='pass' if fe<=1e-6 else 'mismatch';fit_mismatch+=int(fe>1e-6)
    else:
     fr['status']='refused';d=fit['diagnostic'];fit_refused[d]=fit_refused.get(d,0)+1
    fit_rows.append(fr)
    if 'value' not in q:
     d=q['diagnostic'];diagnostics[d]=diagnostics.get(d,0)+1
     if 'determinantResidual' in q:determinants.append(q['determinantResidual']);conditions.append(q['solveRcond'])
     points.append(dict(frequency_Hz=float(t.f[i]),status='refused',diagnostic=d,determinantResidual=q.get('determinantResidual'),solveRcond=q.get('solveRcond')));continue
    s=np.array([[complex(v['re'],v['im']) for v in row] for row in q['value']['calibrated']])
    err=float(np.max(np.abs(s-expected[i])));errors.append(err);points.append(dict(frequency_Hz=float(t.f[i]),status='pass' if err<=1e-6 else 'mismatch',max_abs_error=err))
   def summary(rows):
    accepted=[r['max_dut_abs_error'] for r in rows if 'max_dut_abs_error' in r]
    return dict(accepted=len(accepted),refused=len(rows)-len(accepted),mismatches=sum(r['status']=='mismatch' for r in rows),max_dut_abs_error=max(accepted,default=None),classification='PASS' if len(accepted)==len(t) and max(accepted,default=1)<=1e-6 else 'NOT_VALIDATED',per_frequency=rows)
   results[name]=dict(paired_qr=summary(paired_rows),fixed_ideals_qr=summary(fixed_rows),points_total=len(t),points_compared=len(indices),switch_max_abs_error=switch_error,accepted=len(errors),refused=len(indices)-len(errors),skipped=len(t)-len(indices),max_dut_abs_error=max(errors,default=None),diagnostics=diagnostics,determinant_residual_quantiles=np.quantile(determinants,[0,.5,.95,1]).tolist() if determinants else None,min_solve_rcond=min(conditions,default=None),measured_qr=dict(standard_fit_tolerance=.01,accepted=len(fit_errors),refused=len(indices)-len(fit_errors),mismatches=fit_mismatch,max_dut_abs_error=max(fit_errors,default=None),refusal_reasons=fit_refused,per_frequency=fit_rows,classification='PASS' if len(fit_errors)==len(t) and fit_mismatch==0 else 'NOT_VALIDATED'),per_frequency=points,classification='PASS' if len(errors)==len(t) and max(errors,default=1)<=1e-6 else 'NOT_VALIDATED')
  report[group]=dict(files=meta,results=results,reference='scikit-rf '+rf.__version__,scope='oracle-assisted branch; ideal model diagnostic, not absolute impedance or uncertainty validation')
# What a person gets: the solver used by the program, against scikit-rf, at the frequencies that the program does not
# mark as weak (line and thru differ by 20 to 160 degrees). A reflect kept as one S2P file must give the same answer;
# two S1P files lack the coupling between the ports and may differ, but not more than what is written in EVIDENCE.md.
WEAK=float(np.sin(np.deg2rad(20)));failures=[]
for g,v in report.items():
 for n,r in v['results'].items():
  for mode,limits in (('paired_qr',dict(over=2,p90=1e-9,top=.01)),('measured_qr',dict(over=None,p90=.01,top=.06))):
   rows=r[mode]['per_frequency'];good=[q for q in rows if 'max_dut_abs_error' in q];e=np.array([q['max_dut_abs_error'] for q in good if abs(np.sin(q['result']['gammaPerM']['im']))>=WEAK])
   got=dict(accepted=len(good)/len(rows),trusted=len(e),over=int(np.sum(e>1e-6)),p90=float(np.quantile(e,.9)),max=float(e.max()));r[mode]['gate']=dict(limits=limits,**got)
   if got['accepted']<.97 or got['p90']>limits['p90'] or got['max']>limits['top'] or limits['over'] is not None and got['over']>limits['over']:failures.append((g,n,mode,got))
out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
(out/'public-trl-reference.json').write_text(json.dumps(report,indent=2,allow_nan=False))
print(json.dumps({g:{n:{k:v for k,v in q.items() if k not in ('per_frequency','measured_qr','paired_qr','fixed_ideals_qr')} | {mode:{k:v for k,v in q[mode].items() if k not in ('per_frequency','refusal_reasons')} for mode in ('measured_qr','paired_qr','fixed_ideals_qr')} for n,q in x['results'].items()} for g,x in report.items()}))
assert not failures,failures
