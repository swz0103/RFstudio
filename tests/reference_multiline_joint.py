"""Independent natural-reference comparisons for external measured mTRL holdouts.
Physical line lengths and reflect offsets come from the upstream examples.
No DUT used in RF Studio or reference solve. Diagnostic only: no uncertainty
qualification, no implicit 50-ohm renormalization or measured isolation claim."""
import json,subprocess
from pathlib import Path
import numpy as np
from skrf.calibration import NISTMultilineTRL,unterminate
ROOT=Path(__file__).resolve().parents[1]
def compare_joint(lines,reflect,dut,absolute_lengths,reflect_offset,switch_terms=None,method='shortest-anchor',velocity=(1e8,2e8),er_est=5+0j):
    ref=NISTMultilineTRL(measured=[lines[0],reflect,*lines[1:]],Grefls=[-1],
                         l=list(absolute_lengths),refl_offset=[reflect_offset],
                         ref_plane=0,er_est=er_est,switch_terms=switch_terms)
    ref.run()
    expected=ref.apply_cal(dut).s
    def resolved(n):return unterminate(n,*switch_terms) if switch_terms is not None else n
    lc=[resolved(n) for n in lines];rc=resolved(reflect);dc=resolved(dut)
    def c(v):return dict(re=float(v.real),im=float(v.imag))
    def matrix(v):return [[c(x) for x in row] for row in v]
    cases=[dict(lines=[dict(lengthM=l,measured=matrix(n.s[i])) for l,n in zip(absolute_lengths,lc)],
                referenceOhms=float(lines[0].z0[i,0].real),frequencyHz=float(f),
                phaseVelocityMin=velocity[0],phaseVelocityMax=velocity[1],method=method,
                measurementState='common-error-boxes-switch-terms-resolved',
                isolation='explicit-zero-assumption',measuredPort1Reflect=c(rc.s[i,0,0]),
                measuredPort2Reflect=c(rc.s[i,1,1]),reflectOffsetM=reflect_offset,
                expectedReflectPhaseRad=float(np.pi),outputPlane='thru-ends',dut=matrix(dc.s[i]))
           for i,f in enumerate(dut.f)]
    js="""const fs=require('node:fs'),{prepareMultilineResearchTrl}=require('./build/packages/calibration/trl-multiline-research');process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>{try{const p=prepareMultilineResearchTrl(q);return {status:'estimated',diagnostics:p.diagnostics,calibrated:p.apply(q.dut)}}catch(e){return {status:'refused',diagnostic:e.message}}})));"""
    actual=json.loads(subprocess.run(['node','-e',js],cwd=ROOT,input=json.dumps(cases),text=True,capture_output=True,check=True).stdout)
    assert len(actual)==len(dut)
    rows=[];errors=[];gamma=[];db=[]
    for i,(f,q) in enumerate(zip(dut.f,actual)):
        row=dict(frequency_Hz=float(f),result=q)
        if q['status']=='estimated':
            s=np.array([[complex(v['re'],v['im']) for v in r] for r in q['calibrated']])
            assert np.isfinite(s).all()
            err=float(np.max(np.abs(s-expected[i])));errors.append(err)
            g=q['diagnostics']['gammaPerM'];ge=float(abs(complex(g['re'],g['im'])-ref.gamma[i]));gamma.append(ge)
            row.update(natural_reference_s=matrix(expected[i]),max_complex_s_error=err,gamma_abs_error_per_m=ge)
            if abs(s[1,0])>0 and abs(expected[i,1,0])>0:
                e=float(20*np.log10(abs(s[1,0])/abs(expected[i,1,0])));db.append(abs(e));row['s21_delta_db']=e
        rows.append(row)
    return dict(method=method,scope='research common eigenspace; external physical holdout; natural line impedance; zero isolation assumption; not formal qualification',
                absolute_lengths_m=list(absolute_lengths),reflect_offset_m=reflect_offset,
                points=len(dut),estimated=len(errors),refused=len(dut)-len(errors),
                max_complex_s_error=max(errors,default=None),median_complex_s_error=float(np.median(errors)) if errors else None,
                max_gamma_error_per_m=max(gamma,default=None),median_gamma_error_per_m=float(np.median(gamma)) if gamma else None,
                max_s21_delta_db=max(db,default=None),median_s21_delta_db=float(np.median(db)) if db else None,rows=rows)
