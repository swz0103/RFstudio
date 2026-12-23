from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(accept_downloads=True,viewport={'width':1366,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
 p.locator('#file').set_input_files({'name':'pa.csv','mimeType':'text/csv','buffer':b'Pin,Pout,PAE\n1,10,20\n2,15,30\n3,20,45\n4,25,55\n'});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')")
 p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click();p.select_option('#param','2');c.get_by_role('button',name='加入曲線').click();c.locator('li').nth(1).get_by_role('button',name='曲線樣式').click();c.locator('li').nth(1).locator('select').first.select_option('right');print('PASS: two curves and dual axes')
 c.get_by_text('圖表屬性與註解',exact=True).click();c.locator('details select').first.select_option('log');c.get_by_role('button',name='套用設定').click();c.get_by_text('圖表屬性與註解',exact=True).click();c.locator('details input[placeholder="參考值"]').fill('15');c.locator('details button',has_text='加入參考線').click();c.get_by_text('圖表屬性與註解',exact=True).click();c.locator('details input[placeholder="X"]').fill('2');c.locator('details input[placeholder="左 Y"]').fill('15');c.locator('details input[placeholder="註解文字"]').fill('Test point');c.get_by_role('button',name='加入註解').click();assert 'Test point' in c.locator('svg').inner_html();print('PASS: log axis, reference, annotation')
 c.get_by_role('button',name='最大值').click();assert 'M1' in c.locator('.marker-list').inner_text();print('PASS: extremum marker')
 g=c.locator('[data-legend]')
 def drag_start():
  g.evaluate('(e)=>e.scrollIntoView({block:"center",inline:"nearest"})')
  box=g.bounding_box()
  assert g.evaluate('(e)=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+20,r.y+10))}'), 'legend pointer target obstructed'
  g.evaluate('(e)=>e.addEventListener("pointerdown",v=>{e.dataset.testPointer=String(v.pointerId)},{once:true})')
  p.mouse.move(box['x']+20,box['y']+10);p.mouse.down()
  p.mouse.move(box['x']+100,box['y']-70,steps=8)
 old=g.get_attribute('transform')
 drag_start();assert old!=g.get_attribute('transform')
 g.evaluate('(e)=>e.dispatchEvent(new PointerEvent("pointercancel",{pointerId:Number(e.dataset.testPointer),bubbles:true}))')
 p.mouse.up();assert old==g.get_attribute('transform')
 p.click('#undoPlot');assert 'M1' not in c.locator('.marker-list').inner_text();assert old==g.get_attribute('transform')
 p.click('#redoPlot');assert 'M1' in c.locator('.marker-list').inner_text()
 print('PASS: legend cancellation does not commit or create history')
 drag_start();p.mouse.up();committed=g.get_attribute('transform');assert old!=committed
 p.click('#undoPlot');assert old==g.get_attribute('transform');assert 'M1' in c.locator('.marker-list').inner_text()
 p.click('#redoPlot');assert committed==g.get_attribute('transform')
 print('PASS: legend drag commits exactly one undoable step')
 with p.expect_download() as dl:p.click('#saveProject')
 data=dl.value.path().read_bytes();j=json.loads(data);assert j['plots'][0]['settings']['x']['scale']=='log';assert j['plots'][0]['settings']['legendPosition'];assert j['plots'][0]['traces'][1]['axis']=='right';p.set_content(html);open_storage(p);p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/json','buffer':data});p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')");assert 'Test point' in p.locator('.plot-card svg').inner_html();assert 'M1' in p.locator('.marker-list').inner_text();print('PASS: project download and restore advanced settings')
 p.screenshot(path=str(root/'release/alpha05-preview.png'),full_page=True);p.set_viewport_size({'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors;print('PASS: mobile width; no page exceptions. Native crypto substituted only if unavailable; IndexedDB not tested.');b.close()
