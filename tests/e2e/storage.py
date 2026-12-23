from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import hashlib
root=Path(__file__).resolve().parents[2]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root/'release')))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/RF_Studio_R2_M1_preview.html'
raw=b'! original\r\n# RI MHz\r\n1 .3 .4\r\n2 .1 0\r\n'
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=b.new_page(viewport={'width':1366,'height':800},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url);open_storage(page)
  page.locator('#file').set_input_files({'name':'test.s1p','mimeType':'text/plain','buffer':raw});page.wait_for_function("document.querySelector('#status').textContent.includes('已解析並保存原始檔')")
  page.reload();open_storage(page);page.click('#saved');page.wait_for_function("document.querySelector('#savedList').options.length===1");assert page.locator('#savedList').input_value()==hashlib.sha256(raw).hexdigest();page.click('#restore');page.wait_for_function("document.querySelector('#status').textContent.includes('已解析並保存原始檔')");assert '2 點' in page.locator('#info').inner_text();assert page.locator('#chart svg').count()==1
  with page.expect_download() as dl:page.locator('#sourceDetail').get_by_role('button',name='下載原始檔').click()
  assert Path(dl.value.path()).read_bytes()==raw
  page.screenshot(path=str(root/'release/storage-preview.png'));page.set_viewport_size({'width':384,'height':800});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors;print('Original-byte SHA256, IndexedDB save, reload, restore, mobile width: PASS; page errors:',errors);b.close()
finally:server.shutdown()
