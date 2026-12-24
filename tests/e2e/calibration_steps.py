"""Guided navigation using the pinned published ZVA67 acquisitions.
No RF accuracy assertion is made by this UI test."""
import hashlib,os,sys,tempfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
from playwright.sync_api import sync_playwright
from product import PAGE, panels
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'tests/reference'))
from reference_indirect_switch_terms import BASE,FILES
out=root/'release/studio-interface'
out.mkdir(exist_ok=True)
thru,line,long,reflect,dut='line_0_0mm.s2p','line_2_5mm.s2p','line_10_0mm.s2p','short_0_0mm.s2p','step_line.s2p'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    paths=[]
    for name in (thru,line,long,reflect,dut):
        raw=urlopen(BASE+name,timeout=45).read(1024*1024+1)
        assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==FILES[name]
        p=Path(tmp)/name;p.write_bytes(raw);paths.append(str(p))
    browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM') or None)
    for device,w,h in [('desktop',1440,900),('mobile',390,844)]:
        page=browser.new_page(viewport=dict(width=w,height=h))
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_default_timeout(7000)
        page.goto(PAGE)
        page.locator('#file').set_input_files(paths)
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')&&!document.querySelector('#bench').inert")
        def tool(n):panels(page,n)
        def assign(role,file):
            page.locator(f'[data-role="{role}"]').click()
            page.locator('.source-picker[open] input').fill(file)
            page.locator('.source-choices button').filter(has_text=file).click()
            assert page.locator('#'+role).input_value()
        def snap(label):
            page.evaluate("window.scrollTo(0,0)")
            page.evaluate("document.fonts.ready")
            page.screenshot(path=out/(device+'-'+label+'.png'))
            overflow=page.evaluate("document.documentElement.scrollWidth-innerWidth")
            selects=page.locator('.guided select:visible').count()
            print(device,label,'overflow',overflow,'selects',selects,errors,flush=True)
            assert not errors and overflow<=1 and selects==0
        def option(key,value):page.locator(f'[data-choice="{key}"][data-value="{value}"]').click()
        def step(i):page.locator('.guided .cal-tabs button').nth(i).click()
        tool(2)
        option('trlReflectInput','paired-s2p')
        assert not page.locator('[data-role="trlR2"]').count()
        for key,name in [('trlThru',thru),('trlLine',line),('trlR1',reflect),('trlDut',dut)]:assign(key,name)
        assert page.locator('.guided .cal-progress').inner_text()=='已指定 4 / 4'
        page.get_by_role('button',name='新增批次 DUT').click()
        page.locator('.source-picker[open] input').fill(long)
        page.locator('.source-choices button').filter(has_text=long).click()
        assert page.locator('#trlBatchSources').evaluate('(s)=>s.selectedOptions.length')==1
        snap('trl-batch-selection')
        step(2)
        assert page.get_by_role('button',name='執行批次校正（2 件）').is_disabled()
        step(0)
        page.get_by_role('button',name='移除 '+long,exact=False).click()
        assert page.locator('#trlBatchSources').evaluate('(s)=>s.selectedOptions.length')==0
        snap('trl-files')
        step(1)
        page.locator('#trlLineM').fill('2.5')
        option('trlSwitchMode','measured')
        assert page.locator('[data-role="trlForward"]').is_visible()
        snap('trl-conditions')
        step(2)
        assert not page.locator('#trlAttest').is_checked()
        assert page.locator('.guided .cal-actions button').first.is_disabled()
        assert page.locator('#trlNaturalZ').is_visible()
        assert not page.locator('#trlReferenceAttest').is_checked()
        assert page.get_by_role('button',name='匯出校正 S2P',exact=True).is_disabled()
        assert page.get_by_role('button',name='獨立驗證與匯出',exact=True).is_disabled()
        page.locator('#trlNaturalZ').fill('50')
        page.locator('#trlReferenceEvidence').fill('UI test only')
        snap('trl-reference-review')
        step(1)
        step(2)
        assert page.locator('#trlNaturalZ').input_value()=='50'
        assert page.locator('#trlReferenceEvidence').input_value()=='UI test only'
        assert not page.locator('#trlReferenceAttest').is_checked()
        step(0)
        page.locator('.guided .cal-switch').click()
        assert page.locator('#trlLineM').input_value()=='2.5' and page.locator('#trlDut').is_visible()
        page.locator('.cal-switch:visible').click()
        option('trlReflectInput','separate-s1p')
        assert not page.locator('#trlR1').input_value() and page.locator('[data-role="trlR2"]').is_visible()
        tool(3)
        page.get_by_role('button',name='增加校正線').click()
        assert page.locator('[data-role="mtrlSource3"]').is_visible()
        assert not page.locator('#mtrlLength3').is_visible()
        step(1)
        assert page.locator('#mtrlLength3').is_visible()
        step(0)
        page.get_by_role('button',name='減少校正線').click()
        assert not page.locator('[data-role="mtrlSource3"]').count()
        for i,(file,mm) in enumerate([(thru,'0'),(line,'2.5'),(long,'10')]):
            assign('mtrlSource'+str(i),file)
            assert not page.locator('#mtrlLength'+str(i)).is_visible()
        assign('mtrlDut',dut)
        snap('multi-lines')
        step(1)
        assert not page.locator('#mtrlLength3').is_visible()
        for i,mm in enumerate(['0','2.5','10']):
            page.locator('#mtrlLength'+str(i)).fill(mm)
        snap('multi-dimensions')
        assert not page.locator('#mtrlIso').input_value()
        option('mtrlIso','resolved')
        step(0)
        assert not page.locator('#mtrlLength1').is_visible()
        step(1)
        assert page.locator('#mtrlLength1').input_value()=='2.5'
        assert page.locator('#mtrlLength2').input_value()=='10'
        tool(5)
        option('kitKind','thru')
        assign('kitSource',thru)
        snap('kit-source')
        step(1)
        assert not page.locator('#kitKnown').is_checked()
        snap('kit-band')
        step(0)
        option('kitKind','open')
        step(1)
        assert page.locator('#kitAutomaticOrder').is_visible()
        assert not page.locator('#kitAutomaticOrder').is_checked()
        page.locator('#kitAutomaticOrder').check()
        step(0)
        step(1)
        assert page.locator('#kitAutomaticOrder').is_checked()
        snap('kit-model-options')
        step(0)
        option('kitKind','thru')
        assign('kitSource',thru)
        step(1)
        assert not page.locator('#kitAutomaticOrder').is_visible()
        step(2)
        assert page.locator('.guided .cal-actions button').first.is_enabled()
        assert not errors,errors
        page.close()
    browser.close()
