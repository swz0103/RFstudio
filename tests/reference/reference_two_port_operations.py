"""Real measured network operands; cascaded fixture-DUT-fixture is derived,
not a new physical measurement. Full browser path and independent scikit-rf."""
import csv,io,hashlib,urllib.parse,tempfile,os,json
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','e2e'))
from product import ANALYSIS_PAGE, Analysis, go
from pathlib import Path
import numpy as np
import skrf as rf
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[2]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
BASE='doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/'
FILES={'left':('P1-MSL_Thru_100-P2.s2p','63bea38e84e1d11fe6f6318e5a7a60c490b0c299'),'right':('P1-MSL_Thru_200-P2.s2p','52f45af15728624b3d66819dc51a983f7fa83f9a'),'dut':('P1-MSL_Stepped_140-P2.s2p','0ab5276d480020058d6bf563fe57177cb5ad5b36')}
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    tmp=Path(tmp);nets={};files={};ids={}
    for role,(name,sha) in FILES.items():
        url='https://raw.githubusercontent.com/scikit-rf/scikit-rf/'+REV+'/'+urllib.parse.quote(BASE+name)
        with urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
        assert len(data)<=2*1024*1024 and b'CORRECTED.DATA' in data
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
        files[role]=tmp/name;files[role].write_bytes(data);ids[role]=hashlib.sha256(data).hexdigest();nets[role]=rf.Network(str(files[role]))
        assert len(nets[role])==10000
    measured=nets['left']**nets['dut']**nets['right'];measured.write_touchstone(str(tmp/'derived-composite.s2p'))
    files['composite']=tmp/'derived-composite.s2p';ids['composite']=hashlib.sha256(files['composite'].read_bytes()).hexdigest()
    browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(ANALYSIS_PAGE)
    page.locator('#file').set_input_files([str(v) for v in files.values()])
    page.wait_for_function("() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert")
    def compare(a,b):
        tool=Analysis(page,'檔案比對');tool.pick(Path(a).name);tool.pick(Path(b).name,1)
        rows=[r for r in csv.reader(io.StringIO(tool.export('輸出報告').decode('utf-8-sig'))) if r];head={r[0]:r[1] for r in rows[:7]}
        return dict(accepted=head['結果']=='合格',max_error=float(head['最大差異']),rms_error=float(head['平均差異']),points=len(rows)-8)
    report={'revision':REV,'source_sha256':ids,'measured_operands':3,'derived_composite':True,'points':10000}
    names={k:v.name for k,v in files.items()}
    def check(mode,data,expected):
        path=tmp/(mode+'.s2p');path.write_bytes(data);n=rf.Network(str(path))
        np.testing.assert_array_equal(n.f,expected.f);np.testing.assert_allclose(n.s,expected.s,rtol=1e-8,atol=1e-10)
        report[mode]={'max_error':float(np.max(np.abs(n.s-expected.s)))}
    tool=Analysis(page,'S 參數串接');tool.pick(names['left']);tool.pick(names['right'],1)
    check('cascade',tool.export('輸出 S2P'),nets['left']**nets['right'])
    # Known fixtures on both sides: the 去嵌入 method of the calibration page.
    go(page,'校正');page.get_by_role('button',name='去嵌入',exact=True).click()
    for label,role in [('左側治具','left'),('待測件','composite'),('右側治具','right')]:
        page.locator('.b-embed .b-slot').filter(has_text=label).locator('.b-field').click()
        page.locator('.b-pick').filter(has=page.get_by_text(names[role],exact=True)).first.click()
    page.get_by_role('button',name='開始扣除',exact=True).click();page.locator('.b-cal-result h1').wait_for(timeout=60000)
    with page.expect_download(timeout=60000) as info:page.get_by_role('button',name='輸出 S2P',exact=True).click()
    check('deembed',Path(info.value.path()).read_bytes(),nets['dut'])
    # Independent reference file is different measured hardware; reject the
    # comparison when it exceeds explicit tolerance, rather than hide it.
    q=compare(files['left'],files['right']);diff=nets['left'].s-nets['right'].s
    assert abs(q['max_error']-np.max(np.abs(diff)))<1e-12 and q['points']==10000
    assert abs(q['rms_error']-np.sqrt(np.mean(np.abs(diff)**2)))<1e-12 and not q['accepted']
    report['verification']=q
    # Verify an actual independent measured pair of S1P standards as well.
    reflect={}
    for name,sha in [('P1-MSL_Open_50.s1p','d86553ec61b1a1e882026c888729963557ceddba'),('P2-MSL_Open_50.s1p','93c2cdb70c8c01ef5758554ad0ca2f5ff9a85fd8')]:
        with urlopen('https://raw.githubusercontent.com/scikit-rf/scikit-rf/'+REV+'/'+urllib.parse.quote(BASE+name),timeout=60) as response:data=response.read(2*1024*1024+1)
        assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==sha
        path=tmp/name;path.write_bytes(data);reflect[name]=rf.Network(str(path));files[name]=path;ids[name]=hashlib.sha256(data).hexdigest()
    page.locator('#file').set_input_files([str(files[k]) for k in reflect])
    page.wait_for_function("() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert")
    q=compare(*reflect);a,b=reflect.values();diff=a.s-b.s
    assert abs(q['max_error']-np.max(np.abs(diff)))<1e-12 and abs(q['rms_error']-np.sqrt(np.mean(np.abs(diff)**2)))<1e-12
    report['s1p_verification']=q;assert not errors,errors;browser.close()
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'two-port-real-measurement-report.json').write_text(json.dumps(report,indent=2))
    print('REAL_TWO_PORT '+json.dumps(report),flush=True)
