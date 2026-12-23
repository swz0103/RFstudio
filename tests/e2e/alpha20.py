"""Overview layout: view-only SVG comparison, responsive columns, persistence and history."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import json, hashlib, io, zipfile
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
 p.click('#demo');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 cards=p.locator('.plot-card'); nav=p.locator('#plotNavigation'); allbtn=nav.locator('[data-nav-key=all]'); columns=p.get_by_label('總覽欄數',exact=True)
 for i in range(3):
  p.click('#addPlot'); cards.last.get_by_role('button',name='加入曲線').click()
 # Third is Smith, second is S21 magnitude, first S11.
 cards.nth(2).get_by_label('圖表類型').select_option('smith');p.select_option('#param','1,0');cards.nth(1).get_by_role('button',name='加入曲線').click()
 # Compare engineering SVG after stripping only neutral, editor-only selection wrappers.
 svg=cards.locator('.plot-canvas svg').evaluate_all('(nodes)=>nodes.map(n=>{const c=n.cloneNode(true);c.removeAttribute("style");c.querySelector("[data-legend]")?.removeAttribute("style");for(const g of c.querySelectorAll("g[data-plot-curve],g[data-plot-edit]")){if(g.getAttribute("data-selected")==="true"||g.style.opacity&&g.style.opacity!=="1")throw Error("Unexpected active selection");for(const k of Array.from(g.attributes).map(a=>a.name))if(!["data-plot-curve","data-plot-edit","data-selected","style"].includes(k))throw Error("Unexpected geometry attribute "+k);if(g.style.cssText&&Array.from(g.style).some(k=>!["opacity","cursor"].includes(k)))throw Error("Unexpected interaction style");g.replaceWith(...Array.from(g.childNodes));}return c.outerHTML})')
 columns.select_option('3');assert cards.count()==3 and p.locator('.overview-tile').count()==3 and cards.locator('.plot-inspector').count()==0
 assert cards.locator('.plot-canvas svg').evaluate_all('(nodes)=>nodes.map(n=>{const c=n.cloneNode(true);c.removeAttribute("style");c.querySelector("[data-legend]")?.removeAttribute("style");for(const g of c.querySelectorAll("g[data-plot-curve],g[data-plot-edit]")){if(g.getAttribute("data-selected")==="true"||g.style.opacity&&g.style.opacity!=="1")throw Error("Unexpected active selection");for(const k of Array.from(g.attributes).map(a=>a.name))if(!["data-plot-curve","data-plot-edit","data-selected","style"].includes(k))throw Error("Unexpected geometry attribute "+k);if(g.style.cssText&&Array.from(g.style).some(k=>!["opacity","cursor"].includes(k)))throw Error("Unexpected interaction style");g.replaceWith(...Array.from(g.childNodes));}return c.outerHTML})')==svg
 assert len(p.locator('#plots').evaluate('(n)=>getComputedStyle(n).gridTemplateColumns.split(" ")'))==3
 assert abs(cards.nth(0).bounding_box()['y']-cards.nth(1).bounding_box()['y'])<1
 p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha20-three-columns.png'))
 cards.first.get_by_role('button',name='編輯圖表').click();assert cards.count()==1 and cards.locator('.plot-inspector').count()==1
 cards.get_by_role('button',name='版面配置').click();cards.get_by_label('圖表欄位跨度').select_option('2');cards.get_by_label('圖表最小高度 (px)').fill('400');cards.get_by_role('button',name='套用配置').click()
 assert cards.get_by_label('圖表欄位跨度').input_value()=='2'
 p.click('#undoPlot');assert cards.get_by_label('圖表欄位跨度').input_value()=='1';p.click('#redoPlot');assert cards.get_by_label('圖表欄位跨度').input_value()=='2'
 cards.get_by_label('圖表最小高度 (px)').fill('2001');cards.get_by_role('button',name='套用配置').click();assert '錯誤' in p.locator('#status').inner_text();allbtn.click()
 assert cards.first.get_attribute('data-span')=='2';assert cards.first.evaluate('(n)=>n.style.minHeight')=='400px';assert cards.locator('.plot-canvas svg').evaluate_all('(nodes)=>nodes.map(n=>{const c=n.cloneNode(true);c.removeAttribute("style");c.querySelector("[data-legend]")?.removeAttribute("style");for(const g of c.querySelectorAll("g[data-plot-curve],g[data-plot-edit]")){if(g.getAttribute("data-selected")==="true"||g.style.opacity&&g.style.opacity!=="1")throw Error("Unexpected active selection");for(const k of Array.from(g.attributes).map(a=>a.name))if(!["data-plot-curve","data-plot-edit","data-selected","style"].includes(k))throw Error("Unexpected geometry attribute "+k);if(g.style.cssText&&Array.from(g.style).some(k=>!["opacity","cursor"].includes(k)))throw Error("Unexpected interaction style");g.replaceWith(...Array.from(g.childNodes));}return c.outerHTML})')==svg
 print('PASS: 3-column view, read-only tiles, edit entry, layout undo/redo, invalid height rejection and unchanged SVG')
 def save(id):
  with p.expect_download() as dl:p.click(id)
  data=Path(dl.value.path()).read_bytes();p.wait_for_function("!document.querySelector('main > .bar').inert");return data
 binary=save('#saveBinary');manifest=json.loads(binary[76:76+int.from_bytes(binary[8:12],'little')]);assert manifest['overviewColumns']==3 and manifest['plots'][0]['tile']=={'span':2,'minHeight':400}
 compat=save('#saveProject');assert json.loads(compat)['overviewColumns']==3
 def load(data):
  p.locator('#project').set_input_files({'name':'project.rfproject','mimeType':'application/octet-stream','buffer':data});confirm_project_replacement(p);p.wait_for_function("!document.querySelector('main > .bar').inert && document.querySelector('#status').textContent.includes('專案')")
 for data in [binary,compat]:
  columns.select_option('1');load(data);assert columns.input_value()=='3';assert cards.first.get_attribute('data-span')=='2';assert cards.locator('.plot-canvas svg').evaluate_all('(nodes)=>nodes.map(n=>{const c=n.cloneNode(true);c.removeAttribute("style");c.querySelector("[data-legend]")?.removeAttribute("style");for(const g of c.querySelectorAll("g[data-plot-curve],g[data-plot-edit]")){if(g.getAttribute("data-selected")==="true"||g.style.opacity&&g.style.opacity!=="1")throw Error("Unexpected active selection");for(const k of Array.from(g.attributes).map(a=>a.name))if(!["data-plot-curve","data-plot-edit","data-selected","style"].includes(k))throw Error("Unexpected geometry attribute "+k);if(g.style.cssText&&Array.from(g.style).some(k=>!["opacity","cursor"].includes(k)))throw Error("Unexpected interaction style");g.replaceWith(...Array.from(g.childNodes));}return c.outerHTML})')==svg
 bad=json.loads(compat);bad['overviewColumns']=99;load(json.dumps(bad).encode());assert '失敗' in p.locator('#status').inner_text();assert columns.input_value()=='3'
 bad=json.loads(compat);bad['plots'][0]['tile']['span']=0;load(json.dumps(bad).encode());assert '失敗' in p.locator('#status').inner_text();assert cards.first.get_attribute('data-span')=='2'
 p.locator('#plotWorkspace > details > summary').click();batch=save('#batchExport');assert len(zipfile.ZipFile(io.BytesIO(batch)).namelist())==3
 print('PASS: both archive formats, invalid layout rejection preserves workbench, all 3 charts exported')
 p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha20-preview.png'))
 for w,n in [(320,1),(384,1),(600,1),(768,1),(1024,2),(1366,3)]:
  p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
  assert len(p.locator('#plots').evaluate('(n)=>getComputedStyle(n).gridTemplateColumns.split(" ")'))==n,w
  assert cards.first.bounding_box()['width']<=p.locator('#plots').bounding_box()['width']+1,w
 p.set_viewport_size({'width':384,'height':844});p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha20-mobile.png'));assert not errors,errors
 print('PASS: 6 widths, responsive span clamping, no horizontal overflow or uncaught page exceptions')
 b.close()
