from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
import hashlib
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page(accept_downloads=True,viewport={'width':1366,'height':1000})
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()))
    # Hold the first hash deliberately to create a reproducible overlapping-operation window.
    p.evaluate('''() => {window.holdHash=true; window.hashWaiting=false; Object.defineProperty(crypto,'subtle',{configurable:true,value:{digest:async(_,b)=>{if(window.holdHash){window.hashWaiting=true;await new Promise(r=>window.releaseHash=r);}return new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer;}}});}''')
    p.set_content(html);open_storage(p)
    p.click('#demo');p.wait_for_function('window.hashWaiting===true')
    assert p.evaluate("[...document.querySelectorAll('main > :not(#status)')].every(e=>e.inert)")
    assert '處理中' in p.locator('#status').inner_text()
    # Invoke another command while the first is pending; verify no empty archive is downloaded.
    p.evaluate("document.querySelector('#saveBinary').onclick()")
    assert p.locator('#current option').count()==0
    p.evaluate('window.holdHash=false; window.releaseHash()')
    p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    assert p.locator('#current option').count()==1
    print('PASS: controlled pending hash, workspace inert, overlapping command ignored, unlock after completion')
    def load(name,raw,status):
        p.locator('#file').set_input_files({'name':name,'mimeType':'text/plain','buffer':raw})
        p.wait_for_function("document.querySelector('#status').textContent.includes("+repr(status)+") && !document.querySelector('main > .bar').inert")
        assert p.locator('#file').input_value()==''
    raw=b'x,y\n1,2\n3,4\n'
    load('bad.csv',b'x,y\n1,0x2','匯入失敗');assert p.locator('#current option').count()==1
    load('good.csv',raw,'已解析');assert p.locator('#current option').count()==2
    load('good.csv',raw,'已解析');assert p.locator('#current option').count()==2
    print('PASS: failure unlocks workspace; same file can be selected again; duplicate source not added')
    before=p.locator('#current').input_value()
    def batch(files,status):
        p.locator('#file').set_input_files([{'name':name,'mimeType':'text/plain','buffer':raw} for name,raw in files])
        p.wait_for_function("document.querySelector('#status').textContent.includes("+repr(status)+") && !document.querySelector('main > .bar').inert")
    batch([('new.csv',b'x,y\n8,9'),('bad.csv',b'x,y\n1,0x2')],'匯入失敗')
    assert p.locator('#current option').count()==2 and p.locator('#current').input_value()==before
    batch([('new.csv',b'x,y\n8,9'),('next.csv',b'x,y\n9,10')],'已解析')
    assert p.locator('#current option').count()==4
    assert p.locator('#current option:checked').inner_text()=='next.csv'
    print('PASS: batch failure preserves sources and selection; valid batch commits all files')
    p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click()
    with p.expect_download() as dl:c.get_by_role('button',name='匯出 PNG',exact=True).click()
    assert dl.value.path().read_bytes()[:8]==b'\x89PNG\r\n\x1a\n'
    p.wait_for_function("document.querySelector('#status').textContent==='已匯出 PNG' && !document.querySelector('main > .bar').inert")
    print('PASS: individual PNG export protected and unlocks')
    p.screenshot(path=str(root/'release/alpha12-preview.png'),full_page=True)
    p.set_viewport_size({'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors
    print('PASS: 384px mobile width; no page exceptions; hash test bridge; persistent IndexedDB not tested')
    browser.close()
