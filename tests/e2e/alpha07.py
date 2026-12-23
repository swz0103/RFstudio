from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(accept_downloads=True,viewport={'width':1366,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
    def load(name,data):
        p.locator('#file').set_input_files({'name':name,'mimeType':'text/csv','buffer':data});p.wait_for_function("n=>document.querySelector('#current').selectedOptions[0]?.textContent===n",arg=name)
    load('a.csv',b'X,Y\n0,1\n1,2\n2,3\n');p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click()
    load('b.csv',b'X,Y\n0,3\n1,4\n2,5\n');c.get_by_role('button',name='加入曲線').click()
    c.get_by_text('數據操作與匯出',exact=True).click();c.get_by_role('button',name='建立衍生曲線').click();assert '已建立衍生曲線' in p.locator('#status').inner_text();assert c.get_by_label('曲線名稱',exact=True).count()==3
    def save():
        with p.expect_download() as dl:p.click('#saveProject')
        return dl.value.path().read_bytes()
    a=json.loads(save());assert a['version']==3 and len(a['sources'])==2 and len(a['plots'][0]['traces'])==3;assert a['plots'][0]['traces'][2]['derivation']['op']=='add';assert a['operations'][2]['algorithm']=='curve-math';print('PASS: derived trace provenance and unchanged source count')
    p.click('#undoPlot');assert len(json.loads(save())['plots'][0]['traces'])==2;p.click('#redoPlot');assert len(json.loads(save())['plots'][0]['traces'])==3;print('PASS: derived trace undo/redo')
    c.get_by_text('圖表屬性與註解',exact=True).click();c.get_by_label('圖例不透明度',exact=True).fill('40');c.get_by_label('圖例邊框',exact=True).uncheck();c.get_by_label('圖例欄數',exact=True).fill('2');c.get_by_role('button',name='套用設定').click();assert c.locator('[data-legend] rect').get_attribute('fill-opacity')=='0.4';assert c.locator('[data-legend] rect').get_attribute('stroke')=='none';data=save();print('PASS: legend appearance and project serialization')
    p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/json','buffer':data});confirm_project_replacement(p);p.wait_for_function("document.querySelector('#status').textContent.includes('專案完整性驗證通過')");assert c.get_by_label('曲線名稱',exact=True).count()==3;assert c.locator('[data-legend] rect').get_attribute('fill-opacity')=='0.4';c.get_by_text('數據操作與匯出',exact=True).click();derived=json.loads(data)['plots'][0]['traces'][2]['id'];c.get_by_label('曲線 A',exact=True).select_option(derived)
    with p.expect_download() as dl:c.get_by_role('button',name='匯出曲線 CSV').click()
    text=dl.value.path().read_text(encoding='utf-8-sig');assert '0,4,' in text and '1,6,' in text and '2,8,' in text;print('PASS: reopened derived curve recomputes correct values; actual CSV')
    bad=json.loads(data);bad['plots'][0]['traces'][2]['derivation']['b']['sourceId']='missing';p.locator('#project').set_input_files({'name':'bad.rfproject','mimeType':'application/json','buffer':json.dumps(bad).encode()});p.wait_for_function("document.querySelector('#status').textContent.includes('專案載入失敗')");assert c.get_by_label('曲線名稱',exact=True).count()==3;print('PASS: invalid derived dependency rejected without replacing current project')
    p.screenshot(path=str(root/'release/alpha07-preview.png'),full_page=True);p.set_viewport_size({'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors;print('PASS: mobile width; no page exceptions. Native crypto substituted only if unavailable; IndexedDB not tested.');browser.close()
