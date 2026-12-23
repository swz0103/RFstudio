from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import hashlib,json,struct
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(accept_downloads=True,viewport={'width':1366,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
    raw=b'x,y\n1,2\n3,4\n';p.locator('#file').set_input_files({'name':'test.csv','mimeType':'text/csv','buffer':raw});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click();c.get_by_role('button',name='最大值',exact=True).click();assert '3.00000, 4.00000' in c.locator('.marker-list').inner_text()
    with p.expect_download() as dl:p.click('#saveBinary')
    b=dl.value.path().read_bytes();assert b[:8]==b'RFSBIN01';length=struct.unpack_from('<I',b,8)[0];manifest=b[76:76+length];assert hashlib.sha256(manifest).hexdigest().encode()==b[12:76];meta=json.loads(manifest);assert b[76+length:]==raw and meta['sources'][0]['id']==hashlib.sha256(raw).hexdigest();assert meta['plots'][0]['markers'][0]['index']==1;print('PASS: downloaded binary independently decoded; metadata and raw SHA-256 verified')
    c.get_by_role('button',name='刪除',exact=True).click();assert p.locator('.plot-card').count()==0
    def upload(data):
        p.evaluate("document.querySelector('#status').textContent='測試載入中'")
        p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/octet-stream','buffer':data})
    upload(b);confirm_project_replacement(p);p.wait_for_function("document.querySelector('#status').textContent.includes('專案完整性驗證通過')");assert p.locator('.plot-card').count()==1;assert '3.00000, 4.00000' in p.locator('.marker-list').first.inner_text();print('PASS: binary project restores source, plot, marker')
    for pos in [76,len(b)-1]:
        bad=bytearray(b);bad[pos]^=1;upload(bytes(bad));p.wait_for_function("document.querySelector('#status').textContent.includes('專案載入失敗')");assert '雜湊' in p.locator('#status').inner_text();assert p.locator('.plot-card').count()==1;assert '3.00000, 4.00000' in p.locator('.marker-list').first.inner_text()
    print('PASS: damaged metadata or data rejected without replacing active plot')
    p.locator('#file').set_input_files({'name':'test.s1p','mimeType':'application/octet-stream','buffer':raw});p.wait_for_function("document.querySelector('#status').textContent.includes('不同副檔名')");assert p.locator('#current option').count()==1;print('PASS: conflicting file-extension identity rejected')
    p.screenshot(path=str(root/'release/alpha10-preview.png'),full_page=True);p.set_viewport_size({'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors;print('PASS: mobile width; no page exceptions; IndexedDB not tested');browser.close()
