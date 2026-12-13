"""Independent natural-reference comparisons for external measured mTRL holdouts.
Physical line lengths and reflect offsets come from the upstream examples.
No DUT used in RF Studio or reference solve. Diagnostic only: no uncertainty
qualification, no implicit 50-ohm renormalization or measured isolation claim."""
import json,subprocess
from pathlib import Path
import numpy as np
from skrf.calibration import NISTMultilineTRL,unterminate
from reference_published_tug import published_tug
ROOT=Path(__file__).resolve().parents[1]
def compare_joint(lines,reflect,dut,absolute_lengths,reflect_offset,switch_terms=None,method='shortest-anchor',velocity=(1e8,2e8),er_est=5+0j):
    ref=NISTMultilineTRL(measured=[lines[0],reflect,*lines[1:]],Grefls=[-1],
                         l=list(absolute_lengths),refl_offset=[reflect_offset],
                         ref_plane=0,er_est=er_est,switch_terms=switch_terms)
    ref.run()
    expected=ref.apply_cal(dut).s
    tug=tug_gamma=tug_meta=None;oracle_error=None
    try:tug,tug_gamma,tug_meta=published_tug(lines,reflect,dut,absolute_lengths,reflect_offset,switch_terms,er_est)
    except Exception as e:oracle_error=f'{type(e).__name__}: {e}'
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
    run=lambda inputs:json.loads(subprocess.run(['node','-e',js],cwd=ROOT,input=json.dumps(inputs),text=True,capture_output=True,check=True).stdout)
    actual=run(cases);wave=run([dict(q,dutCorrection='wave') for q in cases])
    assert len(actual)==len(wave)==len(dut)
    wave_errors=[];wave_failures=[];tug_errors=[];tug_gamma_errors=[];tug_nist_errors=[]
    rows=[];errors=[];gamma=[];db=[]
    for i,(f,q) in enumerate(zip(dut.f,actual)):
        row=dict(frequency_Hz=float(f),result=q,wave_result=wave[i],tug_s=matrix(tug[i]) if tug is not None else None)
        if tug is not None:tug_nist_errors.append(float(np.max(np.abs(tug[i]-expected[i]))))
        if q['status']=='estimated':
            s=np.array([[complex(v['re'],v['im']) for v in r] for r in q['calibrated']])
            assert np.isfinite(s).all()
            if tug is not None:
                t_err=float(np.max(np.abs(s-tug[i])));tug_errors.append(t_err);row['max_tug_complex_s_error']=t_err
            if wave[i]['status']=='estimated':
                ws=np.array([[complex(v['re'],v['im']) for v in r] for r in wave[i]['calibrated']]);we=float(np.max(np.abs(ws-s)));wave_errors.append(we);row['wave_chain_max_error']=we
                if not np.allclose(ws,s,rtol=1e-8,atol=1e-10):wave_failures.append(float(f))
            else:wave_failures.append(float(f))
            err=float(np.max(np.abs(s-expected[i])));errors.append(err)
            g=q['diagnostics']['gammaPerM'];ge=float(abs(complex(g['re'],g['im'])-ref.gamma[i]));gamma.append(ge)
            if tug_gamma is not None:tug_gamma_errors.append(float(abs(complex(g['re'],g['im'])-tug_gamma[i])))
            row.update(natural_reference_s=matrix(expected[i]),max_complex_s_error=err,gamma_abs_error_per_m=ge)
            if abs(s[1,0])>0 and abs(expected[i,1,0])>0:
                e=float(20*np.log10(abs(s[1,0])/abs(expected[i,1,0])));db.append(abs(e));row['s21_delta_db']=e
        rows.append(row)
    return dict(method=method,published_tug=tug_meta,published_tug_error=oracle_error,wave_chain_failure_hz=wave_failures,tug_max_complex_s_error=max(tug_errors,default=None),tug_median_complex_s_error=float(np.median(tug_errors)) if tug_errors else None,tug_max_gamma_error_per_m=max(tug_gamma_errors,default=None),tug_vs_nist_max_complex_s_error=max(tug_nist_errors,default=None),wave_chain_compared=len(wave_errors),wave_chain_max_error=max(wave_errors,default=None),scope='research common eigenspace; external physical holdout; natural line impedance; zero isolation assumption; not formal qualification',
                absolute_lengths_m=list(absolute_lengths),reflect_offset_m=reflect_offset,
                points=len(dut),estimated=len(errors),refused=len(dut)-len(errors),
                max_complex_s_error=max(errors,default=None),median_complex_s_error=float(np.median(errors)) if errors else None,
                max_gamma_error_per_m=max(gamma,default=None),median_gamma_error_per_m=float(np.median(gamma)) if gamma else None,
                max_s21_delta_db=max(db,default=None),median_s21_delta_db=float(np.median(db)) if db else None,rows=rows)
