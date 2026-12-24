"""Independent natural-reference comparisons for external measured mTRL holdouts.
Physical line lengths and reflect offsets come from the upstream examples.
No DUT used in RF Studio or reference solve. Diagnostic only: no uncertainty
qualification, no implicit 50-ohm renormalization or measured isolation claim."""
import json,subprocess
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','e2e'))
from product import PAGE, Calibration, bring
from pathlib import Path
import numpy as np
from skrf.calibration import NISTMultilineTRL,unterminate
from reference_published_tug import published_tug
ROOT=Path(__file__).resolve().parents[2]
def compare_joint(lines,reflect,dut,absolute_lengths,reflect_offset,switch_terms=None,method='shortest-anchor',velocity=(1e8,2e8),er_est=5+0j,browser_check=False):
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
    browser=None
    if browser_check:
        # What the page assumes: the reflect at the middle of the thru, and a speed within 12 % of the one entered.
        er=float(np.real(er_est));v=299792458/np.sqrt(er)
        page_wave=run([dict(q,dutCorrection='wave',reflectOffsetM=absolute_lengths[0]/2,phaseVelocityMin=v*(1-.12),phaseVelocityMax=v*(1+.12)) for q in cases])
        browser=browser_measured_sweep(lc,rc,dc,absolute_lengths,er,page_wave)
    if browser:print(json.dumps(dict(dataset='measured MPI multiline Web sweep',**browser)),flush=True)
    return dict(browser_sweep=browser,method=method,published_tug=tug_meta,published_tug_error=oracle_error,wave_chain_failure_hz=wave_failures,tug_max_complex_s_error=max(tug_errors,default=None),tug_median_complex_s_error=float(np.median(tug_errors)) if tug_errors else None,tug_max_gamma_error_per_m=max(tug_gamma_errors,default=None),tug_vs_nist_max_complex_s_error=max(tug_nist_errors,default=None),wave_chain_compared=len(wave_errors),wave_chain_max_error=max(wave_errors,default=None),scope='research common eigenspace; external physical holdout; natural line impedance; zero isolation assumption; not formal qualification',
                absolute_lengths_m=list(absolute_lengths),reflect_offset_m=reflect_offset,
                points=len(dut),estimated=len(errors),refused=len(dut)-len(errors),
                max_complex_s_error=max(errors,default=None),median_complex_s_error=float(np.median(errors)) if errors else None,
                max_gamma_error_per_m=max(gamma,default=None),median_gamma_error_per_m=float(np.median(gamma)) if gamma else None,
                max_s21_delta_db=max(db,default=None),median_s21_delta_db=float(np.median(db)) if db else None,rows=rows)

def browser_measured_sweep(lines,reflect,dut,lengths,er,wave):
    """Browser input uses actual switch-resolved observations, not synthetic S.
    Reflect files are the actual driven diagonal entries after switch correction.
    SHA identifies derived representations of pinned external observations."""
    import hashlib,os,tempfile
    import skrf as rf
    from playwright.sync_api import sync_playwright
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
        files=[];ids={}
        def write(role,s):
            ports=s.shape[1];p=Path(tmp)/(role+'.s'+str(ports)+'p')
            with p.open('w') as stream:
                stream.write('! Derived exact representation of actual public switch-resolved observations\n# Hz S RI R 50\n')
                for f,m in zip(dut.f,s):
                    stream.write(' '.join([format(f,'.17g'),*[format(x,'.17g') for z in m.T.flat for x in (z.real,z.imag)]])+'\n')
            ids[role]=hashlib.sha256(p.read_bytes()).hexdigest();files.append(str(p))
        for i,n in enumerate(lines):write('line'+str(i),n.s)
        write('reflect1',reflect.s[:,0:1,0:1]);write('reflect2',reflect.s[:,1:2,1:2]);write('dut',dut.s)
        browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(PAGE)
        bring(page,files)
        cal=Calibration(page,'多線 TRL')
        cal.lines([(f'line{i}.s2p',l*1000) for i,l in enumerate(lengths) if i],('line0.s2p',lengths[0]*1000))
        cal.files(reflect=('reflect1.s1p','reflect2.s1p'),dut='dut.s2p')
        cal.select('反射板種類','short');cal.select('參考面','thru-ends');cal.fill('等效介電常數',er)
        def result(name):
            """Corrected file of the page and the frequencies the reference solved as well."""
            path=Path(tmp)/name;path.write_bytes(cal.export());net=rf.Network(str(path));assert np.all(net.z0==50)
            at=np.searchsorted(dut.f,net.f);np.testing.assert_array_equal(dut.f[at],net.f)
            both=[k for k,i in enumerate(at) if wave[i]['status']=='estimated']
            return net.s[both],np.array([[[complex(v['re'],v['im']) for v in row] for row in wave[at[k]]['calibrated']] for k in both]),len(net)
        cal.run();actual,expected,solved=result('natural.s2p');compared=len(actual);assert compared>0
        assert solved>=sum(q['status']=='estimated' for q in wave)
        np.testing.assert_allclose(actual,expected,rtol=1e-8,atol=1e-10)
        maximum=float(np.max(abs(actual-expected)))
        # A line impedance other than that of the files: a numerical exercise, the lines were not characterized.
        cal=Calibration(page,'多線 TRL');cal.fill('線的阻抗',75);cal.run()
        actual,natural,_=result('line-75.s2p');expected_50=rf.network.renormalize_s(natural,75,50)
        np.testing.assert_allclose(actual,expected_50,rtol=1e-8,atol=1e-10)
        renorm_error=float(np.max(abs(actual-expected_50)))
        assert not errors,errors;browser.close()
    return dict(points=len(dut),compared=compared,refused=len(dut)-solved,max_core_difference=maximum,conditional_renormalization_max_error=renorm_error,conditional_reference_not_physically_established=True,derived_input_sha256=ids)
