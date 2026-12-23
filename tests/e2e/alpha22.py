"""Safe rebinding: project bytes, cancellation, failure, history, and responsive UI."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
a=b'X,Y\n1,2\n2,3\n3,4\n';b=b'X,Y\n1,10\n2,20\n3,30\n';bad=b'X,Y\n1,10\n2,20\n4,30\n';missing=b'X,Y\n1,10\n2,\n3,30\n'
ids=[hashlib.sha256(x).hexdigest() for x in (a,b,bad,missing)];aid,bid,cid,did=ids
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));dialogs=[];cancel=[False]
 def dialog(d):
  dialogs.append(d.message)
  if cancel[0]:d.dismiss()
  else:d.accept()
 p.on('dialog',dialog);p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
 p.locator('#file').set_input_files([{'name':name,'mimeType':'text/csv','buffer':data} for name,data in zip(['Original.csv','Replacement.csv','Wrong-grid.csv','Missing-marker.csv'],[a,b,bad,missing])]);p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 lib=p.locator('#sourceManager');detail=lib.locator('#sourceDetail');items=lib.locator('.source-item');assert items.count()==4
 def pick(id):lib.locator('[data-source-id="'+id+'"]').click()
 def save(id):
  with p.expect_download() as dl:p.click(id)
  data=Path(dl.value.path()).read_bytes();p.wait_for_function("!document.querySelector('main > .bar').inert");return data
 def load(data):
  p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/octet-stream','buffer':data});confirm_project_replacement(p);p.wait_for_function("!document.querySelector('main > .bar').inert && document.querySelector('#status').textContent.includes('完整性驗證通過')")
 def replace(id):
  panel=detail.locator('details').filter(has_text='替換圖表資料來源')
  if panel.get_attribute('open') is None:panel.locator('summary').click()
  panel.get_by_label('替換目標來源').select_option(value=id);panel.get_by_role('button',name='驗證並替換').click()
 pick(aid);p.click('#addPlot');card=p.locator('.plot-card').first
 card.get_by_role('button',name='加入曲線').click()
 if not card.locator('input[placeholder="X 值"]').is_visible():card.get_by_text('標記',exact=True).click()
 card.locator('input[placeholder="X 值"]').fill('2');card.get_by_role('button',name='新增標記').click();assert '2.00000, 3.00000' in card.locator('.marker-list').inner_text();original=card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')
 replace(cid);assert '表格 X 座標不一致' in p.locator('#status').inner_text();assert card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==original;assert not dialogs
 replace(did);assert '標記' in p.locator('#status').inner_text();assert card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==original;assert not dialogs
 cancel[0]=True;replace(bid);assert card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==original;cancel[0]=False
 replace(bid);assert '已替換' in p.locator('#status').inner_text();assert '2.00000, 20.0000' in card.locator('.marker-list').inner_text();assert items.count()==4;assert 'Replacement.csv' in card.locator('.trace-origin').inner_text();assert 'Original.csv' not in card.locator('.trace-origin').inner_text();changed=card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML');assert original!=changed
 assert detail.get_by_role('button',name='移除工作區來源').is_disabled();assert '復原／重做紀錄' in detail.inner_text()
 p.click('#undoPlot');assert 'Original.csv' in card.locator('.trace-origin').inner_text();assert card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==original
 p.click('#redoPlot');assert card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==changed
 print('PASS: grid/missing marker rejection, cancel, successful rebinding, marker recompute, old source history protection, undo/redo')
 compat=save('#saveProject');manifest=json.loads(compat);assert manifest['plots'][0]['traces'][0]['sourceId']==bid;assert {x['id']:bytes(x['bytes']) for x in manifest['sources']}==dict(zip(ids,[a,b,bad,missing]));binary=save('#saveBinary');load(binary);assert card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==changed;load(compat);assert card.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==changed
 print('PASS: both project formats preserve original bytes and rebound trace')
 pick(bid);panel=detail.locator('details').filter(has_text='替換圖表資料來源');panel.locator('summary').click();panel.get_by_label('替換目標來源').select_option(value=aid);p.evaluate("document.getElementById('sourceManager').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha22-preview.png'))
 for w in (320,384,600,768,1024,1366):
  p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
 assert not errors,errors;print('PASS: six viewport widths; no uncaught browser errors; IndexedDB not tested');browser.close()
