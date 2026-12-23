from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
import hashlib
root=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(accept_downloads=True,viewport={'width':1366,'height':800});errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()))
 p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})")
 p.set_content((root/'release/RF_Studio_R2_M1_preview.html').read_text());open_storage(p);p.click('#demo');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')",timeout=5000)
 p.locator('#file').set_input_files({'name':'pa.csv','mimeType':'text/csv','buffer':b'Pin,Pout,PAE\n0,20,10\n1,21,12\n2,22,14'});p.wait_for_function("document.querySelector('#info').textContent.includes('3 欄')");p.select_option('#param','2');assert 'PAE' in p.locator('#title').inner_text();p.screenshot(path=str(root/'release/alpha03-preview.png'))
 with p.expect_download() as d:p.click('#saveProject')
 archive=d.value.path().read_bytes();p.set_content((root/'release/RF_Studio_R2_M1_preview.html').read_text());open_storage(p);p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/json','buffer':archive});p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')");assert 'PAE' in p.locator('#title').inner_text();assert p.locator('#current option').count()==2
 p.set_viewport_size({'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors;print('PASS: CSV, SnP, project download/reopen, mobile width; errors:',errors,'(test hash bridge if WebCrypto unavailable; no IndexedDB validation)');b.close()
