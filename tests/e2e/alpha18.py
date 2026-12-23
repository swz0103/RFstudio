"""Data library: original bytes, metadata, history and derived reference protection."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
a=b'X,Y\n1,2\n2,\n3,4\n';b=b'X,Y\n1,10\n2,20\n3,30\n';aid=hashlib.sha256(a).hexdigest();bid=hashlib.sha256(b).hexdigest()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept());p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
 p.locator('#file').set_input_files([{'name':'A.csv','mimeType':'text/csv','buffer':a},{'name':'B.csv','mimeType':'text/csv','buffer':b}]);p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 lib=p.locator('#sourceManager');detail=lib.locator('#sourceDetail');items=lib.locator('.source-item');remove=detail.get_by_role('button',name='移除工作區來源');assert items.count()==2
 def pick(id):lib.locator('[data-source-id="'+id+'"]').click()
 def save(id):
  with p.expect_download() as dl:p.click(id)
  data=Path(dl.value.path()).read_bytes();p.wait_for_function("!document.querySelector('main > .bar').inert");return data
 def load(data):
  p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/octet-stream','buffer':data});confirm_project_replacement(p);p.wait_for_function("!document.querySelector('main > .bar').inert && document.querySelector('#status').textContent.includes('完整性驗證通過')")
 pick(aid);assert detail.locator('tbody tr').count()==3;assert detail.locator('tbody tr').nth(1).locator('td').nth(1).inner_text()=='—';assert p.locator('#current').input_value()==aid
 original_svg=p.locator('#chart svg').evaluate('(n)=>n.outerHTML');detail.get_by_label('資料顯示名稱').fill('測試 <A>');detail.get_by_role('button',name='套用名稱').click();assert '測試 <A>' in detail.locator('h3').inner_text();assert p.locator('#chart svg').evaluate('(n)=>n.outerHTML')==original_svg
 lib.get_by_label('搜尋來源').fill('測試');assert items.count()==1;lib.get_by_label('搜尋來源').fill('A.csv');assert items.count()==1;lib.get_by_label('搜尋來源').fill('not found');assert items.count()==0;lib.get_by_label('搜尋來源').fill('');assert items.count()==2
 with p.expect_download() as dl:detail.get_by_role('button',name='下載原始檔').click()
 assert dl.value.suggested_filename=='A.csv' and Path(dl.value.path()).read_bytes()==a
 print('PASS: search, selection, missing data preview, safe alias, original bytes and unchanged SVG')
 p.click('#addPlot');card=p.locator('.plot-card').first;card.get_by_role('button',name='加入曲線').click();assert remove.is_disabled();pick(bid);card.get_by_role('button',name='加入曲線').click();assert remove.is_disabled();card.get_by_text('數據操作與匯出',exact=True).click();card.get_by_role('button',name='建立衍生曲線').click();assert '2 條曲線' in lib.locator('[data-source-id="'+bid+'"]').inner_text()
 # Project roundtrip before deleting anything, with original names preserved.
 pick(aid);binary=save('#saveBinary');manifest=json.loads(binary[76:76+int.from_bytes(binary[8:12],'little')]);assert manifest['sources'][0]['alias']=='測試 <A>' and manifest['sources'][0]['name']=='A.csv';compat=save('#saveProject');assert json.loads(compat)['sources'][0]['alias']=='測試 <A>'
 load(binary);assert detail.locator('h3').inner_text()=='測試 <A>';assert remove.is_disabled();load(compat);assert remove.is_disabled();pick(bid);assert remove.is_disabled()
 print('PASS: direct/derived dependencies and binary/JSON alias roundtrip')
 # Delete graph, then verify both history directions, explicit clear, deletion, reimport.
 card.get_by_role('button',name='刪除',exact=True).click();assert remove.is_disabled();assert '復原／重做紀錄' in detail.inner_text();p.click('#undoPlot');assert remove.is_disabled();p.click('#redoPlot');assert remove.is_disabled();detail.get_by_role('button',name='清除工作區歷史').click();assert remove.is_enabled();remove.click();assert items.count()==1;assert p.locator('#current').input_value()==aid;remove.click();assert items.count()==0;assert p.locator('#chart svg').count()==0;assert p.locator('#param option').count()==0
 p.locator('#file').set_input_files({'name':'A.csv','mimeType':'text/csv','buffer':a});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert");assert items.count()==1;assert p.locator('#chart svg').count()==1
 print('PASS: history protection, explicit clear, active fallback, empty preview, reimport after cache release')
 # Add network for screenshot and verify bounded exact S11 data.
 p.click('#demo');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert");assert detail.locator('th').all_text_contents()==['頻率 (Hz)','S11 實部','S11 虛部'];assert detail.locator('tbody tr').first.locator('td').all_text_contents()==['1000000000','0.1','0']
 p.evaluate("document.getElementById('sourceManager').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha18-preview.png'))
 for w in (320,384,600,768,1024,1366):
  p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
 p.set_viewport_size({'width':384,'height':844});p.evaluate("document.getElementById('sourceManager').scrollIntoView({block:'start'})");assert p.locator('#sourceManager h2').bounding_box()['y']>=p.locator('.work-nav').bounding_box()['y']+p.locator('.work-nav').bounding_box()['height'];p.screenshot(path=str(root/'release/alpha18-mobile.png'));assert not errors,errors
 print('PASS: S11 complex preview, six viewport sizes, no browser exceptions; IndexedDB not tested')
 browser.close()
