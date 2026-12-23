"""Intrinsic ratio, exported dimensions, focus isolation and persistence."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
from PIL import Image
from xml.etree import ElementTree as ET
import hashlib,json,io,zipfile,math
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
 p.click('#demo');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 p.click('#addPlot');c=p.locator('.plot-card');c.get_by_role('button',name='加入曲線').click();p.locator('#plotNavigation [data-nav-key^="plot:"]').click()
 svg=c.locator('.plot-canvas svg');original=svg.get_attribute('viewBox');assert original=='0 0 900 520'
 def ratio(v):
  fold=c.get_by_role('button',name='版面配置')
  if fold.get_attribute('aria-expanded')!='true':fold.click()
  c.get_by_label('圖表長寬比',exact=True).fill(str(v));c.get_by_role('button',name='套用長寬比').click()
 ratio(1.5);assert svg.get_attribute('viewBox')=='0 0 900 600';p.click('#undoPlot');assert svg.get_attribute('viewBox')==original;p.click('#redoPlot');assert svg.get_attribute('viewBox')=='0 0 900 600'
 ratio(4);assert '介於' in p.locator('#status').inner_text();assert svg.get_attribute('viewBox')=='0 0 900 600'
 # Check real pointer transformation after geometry changes, then restore range.
 svg.scroll_into_view_if_needed();pt=svg.evaluate('(e)=>{const a=new DOMPoint(450,300).matrixTransform(e.getScreenCTM());return [a.x,a.y]}');p.mouse.move(*pt);p.mouse.wheel(0,-150);p.wait_for_function("document.querySelector('.plot-canvas svg').getAttribute('viewBox') === '0 0 900 600'");
 def save(id):
  with p.expect_download() as dl:p.click(id)
  data=Path(dl.value.path()).read_bytes();p.wait_for_function("!document.querySelector('main > .bar').inert");return data
 j=json.loads(save('#saveProject'));assert j['plots'][0]['aspectRatio']==1.5 and j['plots'][0]['settings']['x']['min'] is not None
 c.get_by_role('button',name='自動範圍').click()
 print('PASS: aspect ratio, invalid ratio, undo/redo and actual pointer zoom in resized chart')
 # Single exports.
 with p.expect_download() as dl:c.get_by_role('button',name='匯出 SVG').click()
 s=ET.fromstring(Path(dl.value.path()).read_bytes());assert (s.get('width'),s.get('height'),s.get('viewBox'))==('900','600','0 0 900 600')
 with p.expect_download() as dl:c.get_by_role('button',name='匯出 PNG').click()
 im=Image.open(dl.value.path());assert im.size==(1800,1200);p.wait_for_function("!document.querySelector('main > .bar').inert")
 # Modal is read-only and has no duplicate SVG IDs.
 before=svg.evaluate('(n)=>n.outerHTML');focus=c.get_by_role('button',name='專注檢視');focus.click();d=p.locator('dialog[open]');assert d.count()==1 and d.locator('svg').get_attribute('viewBox')=='0 0 900 600';assert p.evaluate("(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return new Set(ids).size===ids.length})()")
 p.screenshot(path=str(root/'release/alpha21-focus.png'));p.keyboard.press('Escape');d.wait_for(state='detached');assert svg.evaluate('(n)=>n.outerHTML')==before;assert focus.evaluate('(e)=>document.activeElement===e')
 print('PASS: exact single SVG/PNG dimensions, modal unique IDs, Escape, focus restoration, chart unchanged')
 # Complex geometry must stay isotropic on both screen axes.
 c.get_by_label('圖表類型').select_option('smith');ratio(2);assert svg.get_attribute('viewBox')=='0 0 900 450';m=svg.evaluate('(e)=>{const m=e.getScreenCTM();return [Math.hypot(m.a,m.b),Math.hypot(m.c,m.d)]}');assert math.isclose(*m,rel_tol=1e-8)
 p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha21-preview.png'))
 for w in [320,384,600,768,1024,1366]:
  p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
  focus.click();assert d.is_visible();assert d.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'),w
  if w==384:p.screenshot(path=str(root/'release/alpha21-mobile.png'))
  d.get_by_role('button',name='關閉專注檢視').click();d.wait_for(state='detached')
 print('PASS: Smith isotropic transform, modal across six screen sizes')
 binary=save('#saveBinary');compat=save('#saveProject');assert json.loads(compat)['plots'][0]['aspectRatio']==2
 for data in [binary,compat]:
  ratio(0);assert svg.get_attribute('viewBox')==original
  p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/octet-stream','buffer':data});confirm_project_replacement(p);p.wait_for_function("!document.querySelector('main > .bar').inert && document.querySelector('#status').textContent.includes('完整性驗證通過')");assert svg.get_attribute('viewBox')=='0 0 900 450'
 bad=json.loads(compat);bad['plots'][0]['aspectRatio']=9;p.locator('#project').set_input_files({'name':'bad.rfproject','mimeType':'application/json','buffer':json.dumps(bad).encode()});p.wait_for_function("!document.querySelector('main > .bar').inert && document.querySelector('#status').textContent.includes('失敗')");assert svg.get_attribute('viewBox')=='0 0 900 450'
 p.get_by_role('tab',name='圖表',exact=True).click();p.locator('#dataTools').get_by_role('button',name='批次匯出').click();p.select_option('#batchFormat','png');p.fill('#exportWidth','1200');p.fill('#exportDpi','300');data=save('#batchExport');z=zipfile.ZipFile(io.BytesIO(data));assert z.testzip() is None;im=Image.open(io.BytesIO(z.read('chart-001.png')));assert im.size==(1200,600) and abs(im.info['dpi'][0]-300)<.1
 print('PASS: both projects, invalid ratio rejection without state loss, PNG batch 1200x600 300 DPI')
 # Force a crowded legend while a third trace is hidden. Showing it must fail safely.
 p.set_viewport_size({'width':1366,'height':1000});ratio(0);c.get_by_role('button',name='加入曲線').click();c.get_by_role('button',name='加入曲線').click()
 hide=c.get_by_label('顯示曲線',exact=True);hide.nth(2).uncheck();c.get_by_text('圖表屬性與註解',exact=True).click();c.get_by_label('圖例位置',exact=True).select_option('bottom');c.get_by_label('圖例欄數',exact=True).fill('1');c.get_by_role('button',name='套用設定').click();ratio(2.5)
 assert svg.get_attribute('viewBox')=='0 0 900 360';before=svg.evaluate('(e)=>e.outerHTML');hide.nth(2).click();assert not hide.nth(2).is_checked();assert '無法容納' in p.locator('#status').inner_text();assert svg.evaluate('(e)=>e.outerHTML')==before
 print('PASS: visibility toggle rejects an overflowing legend without corrupting plot or checkbox')
 assert not errors,errors;b.close()
