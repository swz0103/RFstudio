"""Unified source/plot history, batch atomicity, branch and source capacity UI."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import hashlib,json
root=Path(__file__).resolve().parents[2];html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
data=[f'X,Y\n1,{i}\n2,{i+1}\n3,{i+2}\n'.encode() for i in [1,10,20]];ids=[hashlib.sha256(v).hexdigest() for v in data]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept());p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html)
    lib=p.locator('#sourceManager');detail=lib.locator('#sourceDetail');items=lib.locator('.source-item');batch=lib.get_by_role('button',name='批次移除');undo=lib.get_by_role('button',name='復原工作區操作');redo=lib.get_by_role('button',name='重做工作區操作');clear=lib.get_by_role('button',name='清除工作區歷史')
    def idle():p.wait_for_function("!document.querySelector('main > .bar').inert")
    def upload(values):
        p.locator('#file').set_input_files([{'name':f'{chr(65+i)}.csv','mimeType':'text/csv','buffer':data[i]} for i in values]);p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");idle()
    def pick(i):lib.locator(f'[data-source-id="{ids[i]}"]').click()
    def save(selector='#saveProject'):
        with p.expect_download() as dl:p.locator(selector).click()
        raw=Path(dl.value.path()).read_bytes();idle();return raw
    def select(i):lib.locator(f'.source-batch-item:has([data-source-id="{ids[i]}"]) input').check()
    upload([0,1,2]);assert items.count()==3;undo.click();assert items.count()==0 and not lib.get_by_label('搜尋來源').is_visible()
    assert redo.is_visible() and redo.is_enabled();redo.click();assert items.count()==3
    pick(0);detail.get_by_label('資料顯示名稱').fill('Sample A');detail.get_by_role('button',name='套用名稱').click();assert detail.locator('h3').inner_text()=='Sample A';undo.click();assert detail.locator('h3').inner_text()=='A.csv';redo.click();assert detail.locator('h3').inner_text()=='Sample A'
    p.click('#addPlot');p.locator('.plot-card').get_by_role('button',name='加入曲線').click();svg=p.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')
    select(0);select(1);batch.click();assert items.count()==3 and '圖表仍使用' in p.locator('#status').inner_text();assert p.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==svg
    lib.get_by_role('button',name='取消選取').click();lib.get_by_label('搜尋來源').fill('B.csv');lib.get_by_role('button',name='選取搜尋結果').click();lib.get_by_label('搜尋來源').fill('C.csv');select(2);lib.get_by_label('搜尋來源').fill('');assert '已選 2 個' in lib.inner_text();batch.click();assert items.count()==1;assert '歷史另保留 2 個來源' in lib.inner_text();assert p.locator('.plot-canvas svg').evaluate('(n)=>n.outerHTML')==svg
    undo.click();assert items.count()==3;redo.click();assert items.count()==1;assert len(json.loads(save())['sources'])==1
    undo.click();assert items.count()==3;pick(1);detail.get_by_label('資料顯示名稱').fill('B branch');detail.get_by_role('button',name='套用名稱').click();assert redo.is_disabled()
    print('PASS: chronological import/rename/plot/removal history, atomic dependency rejection, cross-search selection, redo invalidation, SVG unchanged',flush=True)
    select(1);select(2);batch.click();assert items.count()==1;upload([1]);assert items.count()==2 and '歷史另保留 1 個來源' in lib.inner_text();pick(1);assert detail.locator('h3').inner_text()=='B branch'
    with p.expect_download() as dl:detail.get_by_role('button',name='下載原始檔').click()
    assert Path(dl.value.path()).read_bytes()==data[1]
    clear.click();assert undo.is_disabled() and redo.is_disabled() and '歷史另保留' not in lib.inner_text()
    binary=save('#saveBinary');select(1);lib.get_by_label('搜尋來源').fill('B branch');manifest=json.loads(binary[76:76+int.from_bytes(binary[8:12],'little')]);assert {s['id'] for s in manifest['sources']}==set(ids[:2]);p.locator('#project').set_input_files({'name':'test.rfproject','mimeType':'application/octet-stream','buffer':binary});confirm_project_replacement(p);p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')");idle();assert items.count()==2 and undo.is_disabled() and batch.is_disabled() and lib.get_by_label('搜尋來源').input_value()==''
    print('PASS: retired reimport, original bytes, history clear releases retained membership, current-only archive, project reset',flush=True)
    p.evaluate("document.getElementById('sourceManager').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha28-preview.png'))
    for w in (320,384,600,768,1024,1366):
        p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
    assert not errors,errors;print('PASS: six viewport widths and no page exceptions',flush=True);browser.close()
