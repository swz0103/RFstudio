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
from reference_published_tug import level,published_tug,shown_lengths
ROOT=Path(__file__).resolve().parents[2]
# The product takes one round from the delays to the lengths. Another round, which is what the check does, may still move them
# a little: 5 µm is the way of light in 17 fs.
TUG_LIMIT,NIST_LIMIT,LENGTH_LIMIT=1e-9,.006,5e-6
SOLVE="""const fs=require('node:fs'),B='./build/packages/',{prepareMultilineTrl}=require(B+'calibration/trl-multiline'),{shownLengths}=require(B+'calibration/line-lengths'),{expectation}=require(B+'rf-core/propagation');
const cases=JSON.parse(fs.readFileSync(0,'utf8')),alike=process.argv[3]==='alike',solve=(k,lengths,expectedPerM)=>prepareMultilineTrl({...cases[k],...(alike?{weights:lengths.map(()=>1)}:{}),lines:lengths.map((lengthM,i)=>({lengthM,measured:cases[k].measured[i]})),expectedPerM});
const {lengths,speed}=shownLengths({hz:cases.map(q=>q.frequencyHz),lengths:JSON.parse(process.argv[2]),speed:Number(process.argv[1]),line:(i,k)=>cases[k].measured[i],solve:(k,l,e)=>solve(k,l,e).diagnostics}),e=expectation(speed);
const rows=cases.map((q,k)=>{try{const p=solve(k,lengths,e.at(q.frequencyHz));e.learn(q.frequencyHz,p.diagnostics.gammaPerM,lengths);return {status:'estimated',calibrated:p.apply(q.dut),diagnostics:p.diagnostics}}catch(x){return {status:'refused',reason:x.message}}});
process.stdout.write(JSON.stringify({lengths,rows}));"""
def compare_joint(lines,reflect,dut,absolute_lengths,reflect_offset,switch_terms=None,er_est=5+0j,browser_check=False):
    """The product's multiline solver against the authors' program for the same method and scikit-rf's NIST one.
    Both limits are asserted, so a solver that gets worse fails here. Both programs take the transmission from the first
    line; the product sets it by all lines, and so do the references here, by a calculation of their own (`level`). The
    lengths are those that the lines themselves show; the product finds them and `shown_lengths` has to find them as well.
    In both programs all lines count the same, so they do here, too. What it is worth that the product lets a line with a bad
    contact count less, and that it does that right, is in reference_multiline_robust.py. The check of the page has it."""
    def resolved(n):return unterminate(n,*switch_terms) if switch_terms is not None else n.copy()
    lc=[resolved(n) for n in lines];rc=resolved(reflect);dc=resolved(dut);typed=list(absolute_lengths)
    def c(v):return dict(re=float(v.real),im=float(v.imag))
    def matrix(v):return [[c(x) for x in row] for row in v]
    def array(m):return np.array([[complex(v['re'],v['im']) for v in r] for r in m])
    cases=[dict(measured=[matrix(n.s[i]) for n in lc],frequencyHz=float(f),
                measurementState='common-error-boxes-switch-terms-resolved',
                isolation='explicit-zero-assumption',measuredPort1Reflect=c(rc.s[i,0,0]),
                measuredPort2Reflect=c(rc.s[i,1,1]),reflectOffsetM=reflect_offset,
                expectedReflectPhaseRad=float(np.pi),outputPlane='thru-ends',dut=matrix(dc.s[i]))
           for i,f in enumerate(dut.f)]
    # The product follows the propagation from point to point, as its own sweep does; the speed starts it.
    speed=299792458/np.sqrt(float(np.real(er_est)))
    run=lambda inputs,shares='alike':json.loads(subprocess.run(['node','-e',SOLVE,str(speed),json.dumps(typed),shares],cwd=ROOT,input=json.dumps(inputs),text=True,capture_output=True,check=True).stdout)
    solution=run(cases);actual=solution['rows'];absolute_lengths=solution['lengths'];assert len(actual)==len(dut)
    ref=NISTMultilineTRL(measured=[lines[0],reflect,*lines[1:]],Grefls=[-1],
                         l=list(absolute_lengths),refl_offset=[reflect_offset],
                         ref_plane=0,er_est=er_est,switch_terms=switch_terms)
    ref.run()
    expected=level(ref.apply_cal(dut).s,[ref.apply_cal(n).s for n in lines],absolute_lengths,ref.gamma)
    # The product takes the two reflections alone, as single-port files give them. What leaks between the
    # ports of the reflect enters the authors' program, so it is left out there too; its effect is reported.
    leak=float(np.max(np.abs(rc.s[:,[0,1],[1,0]])));bare=rc.copy();bare.s[:,0,1]=0;bare.s[:,1,0]=0
    full,full_lines,full_gamma,_=published_tug(lines,reflect,dut,absolute_lengths,reflect_offset,switch_terms,er_est)
    full=level(full,full_lines,absolute_lengths,full_gamma)
    tug,tug_lines,tug_gamma,tug_meta=published_tug(lc,bare,dc,absolute_lengths,reflect_offset,None,er_est)
    again=shown_lengths(dut.f,tug_lines,absolute_lengths,tug_gamma);length_gap=float(max(abs(again-absolute_lengths)));assert length_gap<LENGTH_LIMIT,length_gap
    tug=level(tug,tug_lines,absolute_lengths,tug_gamma)
    # What the product makes of the first line, as a part of what that line must be: one, in programs that start from it.
    first=run([dict(q,dut=q['measured'][0]) for q in cases])['rows'];start=[float(abs(array(q['calibrated'])[1,0]*np.exp(complex(*(q['diagnostics']['gammaPerM'][k] for k in ('re','im')))*absolute_lengths[0]))) for q in first]
    toss=[];rows=[];tug_errors=[];errors=[];gamma=[];tug_gamma_errors=[];db=[]
    for i,(f,q) in enumerate(zip(dut.f,actual)):
        row=dict(frequency_Hz=float(f),result=q,tug_s=matrix(tug[i]),natural_reference_s=matrix(expected[i]))
        if q['status']=='estimated':
            s=array(q['calibrated']);assert np.isfinite(s).all()
            g=complex(*(q['diagnostics']['gammaPerM'][k] for k in ('re','im')));seen=complex(*(q['diagnostics']['solvedReflect'][k] for k in ('re','im')))
            # The reflect settles nothing but a sign. Where it is a quarter turn from the phase that was given for it, no program can
            # tell the sign, and each takes its own. How the transmission is set turns the reflect by up to 1.7 degrees, so that far
            # from a quarter turn the other sign is as good.
            other=s*np.array([[-1,1],[1,-1]])
            if abs(np.cos(np.angle(seen)-np.pi+2*g.imag*(reflect_offset-absolute_lengths[0]/2)))<.03 and np.max(np.abs(other-tug[i]))<np.max(np.abs(s-tug[i])):
                toss.append(float(f));s=other
            err=float(np.max(np.abs(s-expected[i])));errors.append(err)
            t_err=float(np.max(np.abs(s-tug[i])));tug_errors.append(t_err)
            ge=float(abs(g-ref.gamma[i]));gamma.append(ge)
            tug_gamma_errors.append(float(abs(g-tug_gamma[i])))
            e=float(20*np.log10(abs(s[1,0])/abs(expected[i,1,0])));db.append(abs(e))
            row.update(max_complex_s_error=err,max_tug_complex_s_error=t_err,gamma_abs_error_per_m=ge,s21_delta_db=e)
        rows.append(row)
    assert len(errors)==len(dut),(len(errors),len(dut))
    assert max(tug_errors)<TUG_LIMIT,max(tug_errors)
    assert len(toss)<=.02*len(dut),toss
    # At a few points of one set scikit-rf's own answer jumps away from both programs; there it settles nothing.
    split=np.max(np.abs(full-expected),axis=(1,2))>NIST_LIMIT;clear=np.array(errors)[~split]
    assert split.mean()<.01 and max(clear)<NIST_LIMIT,(int(split.sum()),max(clear))
    browser=None
    if browser_check:
        # What the page assumes: the reflect at the middle of the thru.
        er=float(np.real(er_est));page=run([dict(q,reflectOffsetM=typed[0]/2) for q in cases],'as the page')['rows']
        browser=browser_measured_sweep(lc,rc,dc,typed,er,page)
        print(json.dumps(dict(dataset='measured MPI multiline Web sweep',**browser)),flush=True)
    return dict(first_line_transmission=start,browser_sweep=browser,published_tug=tug_meta,scope='external physical holdout; natural line impedance; zero isolation assumption; not formal qualification',
                typed_lengths_m=typed,absolute_lengths_m=list(absolute_lengths),length_difference_m=length_gap,reflect_offset_m=reflect_offset,
                points=len(dut),estimated=len(errors),refused=len(dut)-len(errors),
                tug_max_complex_s_error=max(tug_errors),tug_median_complex_s_error=float(np.median(tug_errors)),tug_max_gamma_error_per_m=max(tug_gamma_errors),
                tug_vs_nist_max_complex_s_error=float(np.max(np.abs(full-expected))),
                reflect_leak_max=leak,reflect_leak_effect=float(np.max(np.abs(full-tug))),
                reflect_tells_no_sign_hz=toss,references_disagree_hz=[float(f) for f in dut.f[split]],max_complex_s_error=float(max(clear)),median_complex_s_error=float(np.median(errors)),
                max_gamma_error_per_m=max(gamma),median_gamma_error_per_m=float(np.median(gamma)),
                max_s21_delta_db=max(db),median_s21_delta_db=float(np.median(db)),rows=rows)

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
