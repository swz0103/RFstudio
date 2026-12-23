from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(accept_downloads=True,viewport={'width':1366,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
 p.locator('#file').set_input_files({'name':'test.csv','mimeType':'text/csv','buffer':b'Pin,Pout\n1,10\n2,15\n3,20\n'});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click();c.get_by_text('圖表外觀與模板',exact=True).click();c.get_by_label('外觀模板').select_option('paper');c.get_by_role('button',name='載入模板設定').click();c.get_by_label('顯示格線').uncheck();c.get_by_role('button',name='套用外觀').click();assert c.locator('svg').get_attribute('font-family')=='Georgia,serif';assert 'stroke="#dddddd"' not in c.locator('svg').inner_html();print('PASS: paper preset and grid visibility')
 p.click('#undoPlot');assert c.locator('svg').get_attribute('font-family')=='Arial,sans-serif';p.click('#redoPlot');assert c.locator('svg').get_attribute('font-family')=='Georgia,serif';print('PASS: appearance undo and redo')
 with p.expect_download() as dl:p.click('#saveProject')
 data=dl.value.path().read_bytes();j=json.loads(data);assert j['plots'][0]['settings']['appearance']['font']=='serif';assert j['plots'][0]['settings']['appearance']['grid'] is False
 p.set_content(html);open_storage(p);p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/json','buffer':data});p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')");assert c.locator('svg').get_attribute('font-family')=='Georgia,serif';print('PASS: appearance project restore')
 c.get_by_text('圖表外觀與模板',exact=True).click();c.get_by_label('圖表字級').fill('99');c.get_by_role('button',name='套用外觀').click();assert '外觀設定錯誤' in p.locator('#status').inner_text();assert c.locator('svg').get_attribute('font-size')=='12';c.get_by_label('圖表字級').fill('12');p.screenshot(path=str(root/'release/alpha13-preview.png'),full_page=True);p.set_viewport_size({'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors;print('PASS: invalid appearance rejected; mobile width; no page exceptions; IndexedDB not tested');b.close()
