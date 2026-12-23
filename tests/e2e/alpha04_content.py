from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import hashlib,json
root=Path(__file__).resolve().parents[2]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root/'release')))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/RF_Studio_R2_M1_preview.html'
raw=b'# GHz S RI R 75\n1 .3 .4\n2 .1 -.2\n3 .2 .1\n'
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(accept_downloads=True,viewport={'width':1366,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content((root/'release/RF_Studio_R2_M1_preview.html').read_text());open_storage(p)
  workers=[];p.on('worker',lambda w:workers.append(w.url));p.locator('#file').set_input_files({'name':'test.s1p','mimeType':'text/plain','buffer':raw});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')",timeout=7000);assert workers and '備援' not in p.locator('#status').inner_text();print('PASS: SnP import via Worker; status:',p.locator('#status').inner_text())
  p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click();c.locator('select').first.select_option('smith');c.locator('select').nth(1).select_option('zy');assert c.locator('svg').count()==1;assert 'rfUnit-' in c.locator('svg').inner_html();c.get_by_placeholder('資料索引 (從 0 開始)').fill('1');c.get_by_role('button',name='新增標記').click();assert 'M1' in c.locator('.marker-list').inner_text();c.get_by_role('button',name='複製').click();assert p.locator('.plot-card').count()==2;p.locator('.plot-card').nth(1).locator('select').first.select_option('polar');print('PASS: Smith Z+Y, marker, clone and polar')
  p.locator('#file').set_input_files(str(root/'tests/fixtures/alpha04.xlsx'));p.wait_for_function("document.querySelector('#sheet').options.length===2");p.select_option('#sheet','1');assert 'PAE' in p.locator('#title').inner_text();p.click('#addPlot');c=p.locator('.plot-card').nth(2);c.get_by_role('button',name='加入曲線').click();assert 'PAE' in c.locator('svg').inner_html();print('PASS: XLSX two worksheets and chart')
  with p.expect_download() as d:p.click('#saveProject')
  archive=d.value.path().read_bytes();j=json.loads(archive);assert len(j['plots'])==3;assert len(j['plots'][0]['markers'])==1;assert j['view']['mode']=='table:1:0';assert j['view']['param']=='1'
  p.set_content((root/'release/RF_Studio_R2_M1_preview.html').read_text());open_storage(p);p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/json','buffer':archive});p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')");assert p.locator('.plot-card').count()==3;assert 'PAE' in p.locator('#title').inner_text();assert 'M1' in p.locator('.plot-card').first.locator('.marker-list').inner_text();print('PASS: v2 project real download and restore')
  # Presentation is persisted from the controller, not an uncommitted DOM draft.
  assert p.locator('#sheet').input_value()=='1' and p.locator('#xcol').input_value()=='0' and p.locator('#param').input_value()=='1'
  p.select_option('#xcol','1')
  p.locator('#overviewOptions select').select_option('2')
  p.locator('[data-nav-key="plot:'+j['plots'][2]['id']+'"]').click()
  assert p.locator('.plot-card').count()==1
  p.locator('#xcol').evaluate('(e)=>{e.value="0"}')
  with p.expect_download() as d:p.click('#saveProject')
  second=d.value.path().read_bytes();k=json.loads(second)
  assert k['view']['mode']=='table:1:1' and k['view']['param']=='1'
  assert k['plotView']==j['plots'][2]['id'] and k['overviewColumns']==2
  p.set_content((root/'release/RF_Studio_R2_M1_preview.html').read_text());open_storage(p)
  p.locator('#project').set_input_files({'name':'presentation.rfproject','mimeType':'application/json','buffer':second})
  p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')")
  assert p.locator('#sheet').input_value()=='1' and p.locator('#xcol').input_value()=='1'
  assert p.locator('#overviewOptions select').input_value()=='2' and p.locator('.plot-card').count()==1
  assert p.locator('[data-nav-key="plot:'+k['plotView']+'"]').get_attribute('aria-pressed')=='true'
  print('PASS: committed preview and navigation snapshot roundtrip, uncommitted DOM ignored')
  p.screenshot(path=str(root/'release/alpha04-preview.png'),full_page=True);p.set_viewport_size({'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors;print('PASS: mobile width; no browser exceptions; SHA256 bridge used if WebCrypto unavailable; IndexedDB not verified');b.close()
finally:server.shutdown()
