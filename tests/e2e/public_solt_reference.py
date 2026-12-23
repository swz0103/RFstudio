"""Actual NanoVNA V2 raw standard and held-out splitter measurements.
Upstream notebook documents 3-receiver, switched physical DUT orientation,
ideal OSLT assumptions and matched unused ports. Do not treat reverse
placeholder values as measured or manufacturer values as exact truth.
"""
import hashlib,json,subprocess,tempfile,urllib.request,os,time,csv,io
from playwright.sync_api import sync_playwright
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import TwoPortOnePath
ROOT=Path(__file__).resolve().parents[2]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
BASE='doc/source/examples/metrology/data_MiniCircuits_splitter/'
FILES={
'cal_short_raw.s2p':'071a15b6912e39b74289af8f6e6c0422ac31e704',
'cal_open_raw.s2p':'4d407eb86148e970403f95c9d3f417e3a639697d',
'cal_match_raw.s2p':'f3917491afc6cf195ca33d30a8fbf09adfda15d4',
'cal_thru_raw.s2p':'56790bb065f882f7b42f704e5941f366c62c73c6',
'dut_raw_21.s2p':'bdf04e02edf12653ce4e5b909e3dd5a2c4118f22',
'dut_raw_12.s2p':'4a414ca93e821db7c956b8015880fe2e8c413317',
}
with tempfile.TemporaryDirectory() as tmp:
    paths=[];hashes={}
    for name,sha in FILES.items():
        with urllib.request.urlopen('https://raw.githubusercontent.com/scikit-rf/scikit-rf/'+REV+'/'+BASE+name,timeout=60) as response:
            data=response.read(2*1024*1024)
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
        path=Path(tmp)/name;path.write_bytes(data);paths.append(str(path));hashes[name]=hashlib.sha256(data).hexdigest()
    nets=[rf.Network(p) for p in paths]
    assert all(np.array_equal(n.f,nets[0].f) and np.all(n.z0==50) for n in nets)
    line=rf.media.DefinedGammaZ0(frequency=nets[0].frequency,z0=50)
    cal=TwoPortOnePath(ideals=[line.short(nports=2),line.open(nports=2),line.match(nports=2),line.thru()],measured=nets[:4],n_thrus=1,source_port=1)
    cal.run();expected=cal.apply_cal((nets[4],nets[5]))
    # Test-only adaptation of historical public data, never in the product.
    def composite(a,b):
        s=np.stack((a.s[:,0,0],b.s[:,1,0],a.s[:,1,0],b.s[:,0,0]),axis=1).reshape(-1,2,2)
        return rf.Network(frequency=a.frequency,s=s,z0=50)
    fixtures=[composite(n,n) for n in (nets[0],nets[2],nets[1],nets[3])]+[composite(nets[4],nets[5])]
    fixture_paths=[];fixture_hashes=[]
    for i,net in enumerate(fixtures):
        path=Path(tmp)/('test-composite-'+str(i)+'.s2p')
        net.write_touchstone(str(path));fixture_paths.append(str(path));fixture_hashes.append(hashlib.sha256(path.read_bytes()).hexdigest())
    rows=json.loads(subprocess.check_output(['node',str(ROOT/'tests/reference/public_solt_cli.cjs'),*fixture_paths],cwd=ROOT))
    assert len(rows)==len(expected.f) and all(q['status']=='ok' for q in rows),[q for q in rows if q['status']!='ok'][:3]
    assert np.array_equal([q['frequencyHz'] for q in rows],expected.f)
    actual=np.array([[[complex(v['re'],v['im']) for v in row] for row in q['corrected']] for q in rows])
    np.testing.assert_allclose(actual,expected.s,rtol=1e-8,atol=1e-10)
    # Independent incident/reflected wave and SVD solver on the raw forward path.
    import sys
    sys.path.insert(0,str(ROOT/'tests/reference'))
    from calibration_wave_reference import mobius_solve,wave_fit_thru,wave_correct
    mirror=lambda m:np.array([[m[0,0],m[1,0]],[m[1,0],m[0,0]]])
    thru=np.array([[0,1],[1,0]],complex)
    raw=np.array([[[a[0,0],b[1,0]],[a[1,0],b[0,0]]] for a,b in zip(nets[4].s,nets[5].s)])
    independent=[]
    for i,m in enumerate(raw):
        t=mobius_solve(np.array([-1,1,0]),np.array([n.s[i,0,0] for n in nets[:3]]))
        e=wave_fit_thru(thru,mirror(nets[3].s[i]),{'forward':t,'reverse':t},{'forward':0j,'reverse':0j})
        independent.append(wave_correct(m,e))
    independent=np.array(independent)
    np.testing.assert_allclose(actual,independent,rtol=1e-8,atol=1e-10)
    # Raw and corrected magnitude differences are NOT measurement uncertainty.
    def db(x):return 20*np.log10(np.maximum(np.abs(x),np.finfo(float).tiny))
    result={'dataset':'NanoVNA V2 Mini-Circuits splitter ports 1/2','points':len(rows),'start_Hz':float(expected.f[0]),'end_Hz':float(expected.f[-1]),'raw_files':hashes,'derived_test_fixture_sha256':fixture_hashes,'fixture_scope':'test-only composite, not independently measured full two-port standards','isolation':'explicit-zero, upstream assumption','max_skrf_error':float(np.max(np.abs(actual-expected.s))),'max_independent_wave_error':float(np.max(np.abs(actual-independent))),'max_correction_delta':float(np.max(np.abs(actual-raw))),'max_reembed_residual':max(q['relativeResidual'] for q in rows),'raw_s21_db_range':[float(np.min(db(raw[:,1,0]))),float(np.max(db(raw[:,1,0])))],'corrected_s21_db_range':[float(np.min(db(actual[:,1,0]))),float(np.max(db(actual[:,1,0])))]}
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
    np.savetxt(out/'comparison.csv',np.column_stack([expected.f,raw.reshape(-1,4).real,raw.reshape(-1,4).imag,actual.reshape(-1,4).real,actual.reshape(-1,4).imag]),delimiter=',',header='frequency_Hz,raw11_re,raw12_re,raw21_re,raw22_re,raw11_im,raw12_im,raw21_im,raw22_im,cal11_re,cal12_re,cal21_re,cal22_re,cal11_im,cal12_im,cal21_im,cal22_im',comments='')
    rf.Network(frequency=expected.frequency,s=actual,z0=50).write_touchstone(str(out/'corrected'))
    # Actual Web full two-port path using five explicitly derived test fixtures.
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        page=browser.new_page(accept_downloads=True);errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
        start=time.perf_counter();page.locator('#file').set_input_files(fixture_paths)
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
        import_ms=(time.perf_counter()-start)*1000
        page.get_by_role('link',name='RF 分析',exact=True).click()
        if not page.locator('.analysis-launch [data-tool="-1"]').is_visible():page.locator('.more-analysis').click()
        page.locator('.analysis-launch [data-tool="-1"]').click()
        for key,val in [('soltStandardMode','ideal'),('soltIsolationMode','explicit-zero')]:page.locator('#'+key).select_option(val)
        assert page.locator('#soltMode,#soltReverseDut').count()==0
        for key,sha in zip(['soltMeasuredShort','soltMeasuredLoad','soltMeasuredOpen','soltMeasuredThru','soltDut'],fixture_hashes):page.locator('#'+key).select_option(sha)
        def download(button):
            start=time.perf_counter()
            with page.expect_download(timeout=60000) as info:page.locator('#'+button).click()
            data=Path(info.value.path()).read_bytes()
            page.wait_for_function("!document.querySelector('main > .bar').inert")
            return data,(time.perf_counter()-start)*1000
        snp,ms=download('soltS2p');assert 'Calculated' in page.locator('#soltStatus').text_content()
        snp2,ms2=download('soltS2p');assert snp==snp2
        assert 'Result Cache hit' in page.locator('#soltStatus').text_content()
        file=Path(tmp)/'browser.s2p';file.write_bytes(snp);network=rf.Network(str(file))
        np.testing.assert_array_equal(network.f,expected.f)
        # Compare actual product browser and independent reference at all points.
        np.testing.assert_allclose(network.s,actual,rtol=1e-8,atol=1e-10)
        before_after,cmpms=download('soltCompare');assert 'Result Cache hit' in page.locator('#soltStatus').text_content()
        compared=list(csv.DictReader(io.StringIO(before_after.decode('utf-8-sig'))))
        assert len(compared)==len(rows) and all(q['correction_valid']=='1' for q in compared)
        for k,(i,j) in zip(('S11','S12','S21','S22'),((0,0),(0,1),(1,0),(1,1))):
            np.testing.assert_array_equal([float(q[k+'_cal_real']) for q in compared],network.s[:,i,j].real)
            np.testing.assert_array_equal([float(q[k+'_cal_imag']) for q in compared],network.s[:,i,j].imag)
        diagnostic,diagms=download('soltCsv')
        diagnostics=list(csv.DictReader(io.StringIO(diagnostic.decode('utf-8-sig'))))
        assert len(diagnostics)==len(rows) and all(q['status']=='ok' for q in diagnostics)
        page.locator('#soltDut').select_option(fixture_hashes[3])
        page.locator('#soltS2p').click()
        page.wait_for_function("document.querySelector('#soltStatus').textContent.includes('不同來源')")
        assert not errors,errors
        browser.close()
        (out/'browser-corrected.s2p').write_bytes(snp);(out/'browser-comparison.csv').write_bytes(before_after);(out/'browser-diagnostics.csv').write_bytes(diagnostic)
        result.update(browser_max_error=float(np.max(np.abs(network.s-expected.s))),browser_repeat_s2p_exact=True,browser_timing_ms={'import':import_ms,'s2p_first':ms,'s2p_repeat':ms2,'comparison':cmpms,'diagnostics':diagms})
    (out/'report.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result),flush=True)
