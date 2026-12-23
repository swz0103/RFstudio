"""Joint style library, actual browser downloads and visual shell regression."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
import hashlib,json
root=Path(__file__).resolve().parents[2];html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept());p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
    def idle():p.wait_for_function("!document.querySelector('main > .bar').inert")
    def dl(selector):
        with p.expect_download() as d:p.locator(selector).click()
        raw=d.value.path().read_bytes();idle();return raw
    def upload(selector,name,raw):p.locator(selector).set_input_files({'name':name,'mimeType':'application/octet-stream','buffer':raw})
    upload('#file','test.s1p',b'# GHz S RI R 75\n1 .2 .3\n2 .3 .4\n3 .5 .1\n');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");idle();p.click('#addPlot');c=p.locator('.plot-card');c.get_by_role('button',name='加入曲線').click();p.locator('#plotNavigation [data-nav-key^="plot:"]').click();c.get_by_label('圖表類型').select_option('smith');svg=c.locator('.plot-canvas svg');lib=c.locator('.style-library')
    panel=c.locator('details').filter(has_text='Smith 格線與刻度');panel.locator('summary').click();panel.get_by_label('Smith 刻度字級').fill('13');panel.get_by_role('button',name='套用 Smith 格線').click()
    lib.locator('summary').click();lib.get_by_label('新樣式名稱').fill('Lab Smith');lib.get_by_role('button',name='儲存目前樣式').click();assert lib.get_by_label('已存樣式').input_value()=='Lab Smith';backup=dl('.style-library button:has-text("匯出樣式庫")');entry=json.loads(backup)['entries'][0];assert entry['smith']['labelSize']==13
    panel.locator('summary').click();panel.get_by_role('button',name='重設 Smith 格線').click();before=json.loads(dl('#saveProject'));lib.locator('summary').click();lib.get_by_role('button',name='套用已存樣式').click();after=json.loads(dl('#saveProject'));assert after['plots'][0]['settings']['smithAppearance']['labelSize']==13;assert before['sources']==after['sources'];assert before['plots'][0]['traces']==after['plots'][0]['traces'];assert before['plots'][0]['markers']==after['plots'][0]['markers'];p.click('#undoPlot');assert 'smithAppearance' not in json.loads(dl('#saveProject'))['plots'][0]['settings'];p.click('#redoPlot');assert json.loads(dl('#saveProject'))['plots'][0]['settings']['smithAppearance']['labelSize']==13
    lib.locator('summary').click();lib.get_by_role('button',name='刪除樣式').click();assert lib.get_by_role('button',name='套用已存樣式').is_disabled();upload('[aria-label="匯入樣式庫"]','saved.rfstyles.json',backup);p.wait_for_function("document.querySelector('#status').textContent.includes('已匯入樣式庫')");assert lib.get_by_label('已存樣式').input_value()=='Lab Smith';upload('[aria-label="匯入樣式庫"]','invalid.json',b'{"format":"wrong"}');p.wait_for_function("document.querySelector('#status').textContent.includes('樣式庫格式錯誤')");assert lib.get_by_label('已存樣式').input_value()=='Lab Smith'
    upload('[aria-label="匯入樣式庫"]','saved.rfstyles.json',backup);p.wait_for_function("document.querySelector('#status').textContent.includes('已匯入樣式庫')")
    print('PASS: capture, library download, apply, undo/redo, data isolation, deletion, import and invalid import atomicity',flush=True)
    p.locator('.work-nav a[href="#plotWorkspace"]').click();assert p.locator('.work-nav a[aria-current="location"]').get_attribute('href')=='#plotWorkspace';p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha29-preview.png'))
    for w in [320,384,600,768,1024,1366]:
        p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
        if w==384:p.evaluate("document.querySelector('.style-library').scrollIntoView({block:'center'})");p.screenshot(path=str(root/'release/alpha29-mobile.png'))
    assert svg.locator('.smith-axis-label').count()>0;assert not errors,errors;print('PASS: active navigation, six widths, Smith labels and no page exceptions',flush=True);browser.close()
