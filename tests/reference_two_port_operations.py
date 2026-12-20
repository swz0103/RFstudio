"""Real measured network operands; cascaded fixture-DUT-fixture is derived,
not a new physical measurement. Full browser path and independent scikit-rf."""
import hashlib,urllib.request,urllib.parse,tempfile,os,csv,io,json
from pathlib import Path
import numpy as np
import skrf as rf
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
BASE='doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/'
FILES={'left':('P1-MSL_Thru_100-P2.s2p','63bea38e84e1d11fe6f6318e5a7a60c490b0c299'),'right':('P1-MSL_Thru_200-P2.s2p','52f45af15728624b3d66819dc51a983f7fa83f9a'),'dut':('P1-MSL_Stepped_140-P2.s2p','0ab5276d480020058d6bf563fe57177cb5ad5b36')}
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    tmp=Path(tmp);nets={};files={};ids={}
    for role,(name,sha) in FILES.items():
        url='https://raw.githubusercontent.com/scikit-rf/scikit-rf/'+REV+'/'+urllib.parse.quote(BASE+name)
        with urllib.request.urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
        assert len(data)<=2*1024*1024 and b'CORRECTED.DATA' in data
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
        files[role]=tmp/name;files[role].write_bytes(data);ids[role]=hashlib.sha256(data).hexdigest();nets[role]=rf.Network(str(files[role]))
        assert len(nets[role])==10000
    measured=nets['left']**nets['dut']**nets['right'];measured.write_touchstone(str(tmp/'derived-composite.s2p'))
    files['composite']=tmp/'derived-composite.s2p';ids['composite']=hashlib.sha256(files['composite'].read_bytes()).hexdigest()
    browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto((ROOT/'release/RF_Studio_R2_M1_preview.html').as_uri())
    page.locator('#file').set_input_files([str(v) for v in files.values()])
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    page.get_by_role('link',name='RF 分析',exact=True).click()
    if not page.locator('.analysis-launch [data-tool="9"]').is_visible():page.locator('.more-analysis').click()
    page.locator('.analysis-launch [data-tool="9"]').click()
    def download(button):
        with page.expect_download(timeout=60000) as info:page.locator('#'+button).click()
        return Path(info.value.path()).read_bytes()
    def run(mode,roles):
        page.locator('#connMode').select_option(mode)
        for key,role in zip(('connA','connB','connC'),roles):page.locator('#'+key).select_option(ids[role])
        page.locator('#connRun').click()
        page.wait_for_function("!document.querySelector('#connCsv').disabled && !document.querySelector('main > .bar').inert")
    report={'revision':REV,'source_sha256':ids,'measured_operands':3,'derived_composite':True,'points':10000}
    for mode,roles,expected in [('cascade',['left','right'],nets['left']**nets['right']),('deembed',['composite','left','right'],nets['dut'])]:
        run(mode,roles)
        snp=download('connSnp');path=tmp/(mode+'.s2p');path.write_bytes(snp);n=rf.Network(str(path))
        np.testing.assert_array_equal(n.f,expected.f);np.testing.assert_allclose(n.s,expected.s,rtol=1e-8,atol=1e-10)
        rows=list(csv.DictReader(io.StringIO(download('connCsv').decode('utf-8-sig'))))
        assert len(rows)==len(n) and all(q['status']=='ok' for q in rows)
        values=np.array([[complex(float(q[k+'_real']),float(q[k+'_imag'])) for k in ('S11','S12','S21','S22')] for q in rows]).reshape(n.s.shape)
        np.testing.assert_array_equal(values,n.s)
        report[mode]={'max_error':float(np.max(np.abs(n.s-expected.s))),'csv_snp_exact':True}
        if mode=='deembed':report[mode]['max_reembed_residual']=max(float(q['reembed_residual']) for q in rows)
    # Independent reference file is different measured hardware; reject the
    # comparison when it exceeds explicit tolerance, rather than hide it.
    run('verify',['left','right']);q=json.loads(download('connSummary'))
    diff=nets['left'].s-nets['right'].s
    assert abs(q['maxError']-np.max(np.abs(diff)))<1e-12
    assert abs(q['rmsError']-np.sqrt(np.mean(np.abs(diff)**2)))<1e-12 and not q['accepted']
    report['verification']=q
    # Verify an actual independent measured pair of S1P standards as well.
    reflect={}
    for name,sha in [('P1-MSL_Open_50.s1p','d86553ec61b1a1e882026c888729963557ceddba'),('P2-MSL_Open_50.s1p','93c2cdb70c8c01ef5758554ad0ca2f5ff9a85fd8')]:
        with urllib.request.urlopen('https://raw.githubusercontent.com/scikit-rf/scikit-rf/'+REV+'/'+urllib.parse.quote(BASE+name),timeout=60) as response:data=response.read(2*1024*1024+1)
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
        path=tmp/name;path.write_bytes(data);reflect[name]=rf.Network(str(path));files[name]=path;ids[name]=hashlib.sha256(data).hexdigest()
    page.locator('#file').set_input_files([str(files[k]) for k in reflect])
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    page.get_by_role('link',name='RF 分析',exact=True).click()
    if not page.locator('.analysis-launch [data-tool="9"]').is_visible():page.locator('.more-analysis').click()
    page.locator('.analysis-launch [data-tool="9"]').click()
    run('verify',list(reflect));q=json.loads(download('connSummary'));a,b=reflect.values();diff=a.s-b.s
    assert abs(q['maxError']-np.max(np.abs(diff)))<1e-12 and abs(q['rmsError']-np.sqrt(np.mean(np.abs(diff)**2)))<1e-12
    report['s1p_verification']=q;assert not errors,errors;browser.close()
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'two-port-real-measurement-report.json').write_text(json.dumps(report,indent=2))
    print('REAL_TWO_PORT '+json.dumps(report),flush=True)
