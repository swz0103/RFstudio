"""Plot page end-to-end: state, history, compatibility and render isolation."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import hashlib,json,zipfile,io
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True)
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()))
    p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})")
    p.set_content(html);open_storage(p)
    p.locator('#file').set_input_files({'name':'test.csv','mimeType':'text/csv','buffer':b'Pin,Pout\n1,10\n2,15\n3,20\n'})
    p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    cards=p.locator('.plot-card'); nav=p.locator('#plotNavigation'); allbtn=nav.locator('[data-nav-key=all]')
    def headings():return cards.locator('h3').all_text_contents()
    def tab_keys():return nav.locator('[data-nav-key^="plot:"]').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.navKey)')
    def pick(key):nav.locator('[data-nav-key="'+key+'"]').click()
    p.click('#addPlot'); cards.first.get_by_role('button',name='加入曲線').click()
    p.click('#addPlot'); cards.last.get_by_role('button',name='加入曲線').click()
    keys=tab_keys();assert len(keys)==2 and len(headings())==2
    paths=cards.locator('svg').evaluate_all('(nodes)=>nodes.map(n=>n.outerHTML)')
    pick(keys[0]);assert headings()==['圖表 1'] and cards.locator('svg').count()==1
    assert p.locator('#undoPlot').is_enabled() # selection not an edit; verified after reorder undo below
    name=cards.get_by_label('圖表名稱');name.fill('增益測試');name.press('Tab');assert headings()==['增益測試'];assert '增益測試' in nav.locator('[aria-pressed=true]').inner_text()
    pick(keys[1]);assert headings()==['圖表 2'];assert cards.locator('svg').evaluate('(n)=>n.outerHTML')==paths[1]
    nav.get_by_role('button',name='往前移').click();assert tab_keys()==keys[::-1];assert headings()==['圖表 2']
    p.click('#undoPlot');assert tab_keys()==keys;assert headings()==['圖表 2']
    p.click('#redoPlot');assert tab_keys()==keys[::-1];assert headings()==['圖表 2']
    # Switching views must not change undo or redo state.
    p.click('#undoPlot');allbtn.click();pick(keys[1]);assert p.locator('#redoPlot').is_enabled();p.click('#redoPlot');assert tab_keys()==keys[::-1]
    print('PASS: overview, single render, rename, unchanged hidden SVG, reorder, undo/redo and navigation preserves history')
    def save(id):
        with p.expect_download() as dl:p.click(id)
        data=Path(dl.value.path()).read_bytes();p.wait_for_function("!document.querySelector('main > .bar').inert");return data
    binary=save('#saveBinary');manifest=json.loads(binary[76:76+int.from_bytes(binary[8:12],'little')]);assert manifest['plotView']==keys[1][5:];assert [q['id'] for q in manifest['plots']]==[k[5:] for k in keys[::-1]]
    compat=save('#saveProject');assert json.loads(compat)['plotView']==keys[1][5:]
    batch=save('#batchExport') if p.locator('#batchExport').is_visible() else None
    if batch is None:
        p.locator('#plotWorkspace > details > summary').click();batch=save('#batchExport')
    assert len(zipfile.ZipFile(io.BytesIO(batch)).namelist())==2
    def load(data):
        p.locator('#project').set_input_files({'name':'project.rfproject','mimeType':'application/octet-stream','buffer':data});confirm_project_replacement(p);p.wait_for_function("!document.querySelector('main > .bar').inert && document.querySelector('#status').textContent.includes('專案')")
    allbtn.click();load(binary);assert headings()==['圖表 2'];assert tab_keys()==keys[::-1]
    allbtn.click();load(compat);assert headings()==['圖表 2'];assert tab_keys()==keys[::-1]
    bad=json.loads(compat);bad['plotView']='missing';load(json.dumps(bad).encode());assert '失敗' in p.locator('#status').inner_text();assert headings()==['圖表 2']
    del bad['plotView'];load(json.dumps(bad).encode());assert headings()==['圖表 2','增益測試']
    print('PASS: binary/JSON selection persistence, old default overview, invalid selection rejection, batch exports hidden plots')
    pick(keys[0]);cards.get_by_role('button',name='複製',exact=True).click();assert headings()==['增益測試 副本'];assert len(tab_keys())==3
    cards.get_by_role('button',name='刪除',exact=True).click();assert len(headings())==2 and allbtn.get_attribute('aria-pressed')=='true'
    p.click('#undoPlot');assert len(headings())==3
    pick(keys[1]);p.click('#addPlot');assert len(headings())==1 and len(tab_keys())==4
    p.click('#undoPlot');assert len(headings())==3 and allbtn.get_attribute('aria-pressed')=='true'
    pick(keys[0]);tab=nav.locator('[data-nav-key="'+keys[0]+'"]');tab.focus();p.keyboard.press('Enter');assert p.evaluate('document.activeElement.dataset.navKey')==keys[0]
    if p.locator('#plotWorkspace > details').get_attribute('open') is not None:p.locator('#plotWorkspace > details > summary').click()
    p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha17-preview.png'),full_page=False)
    for width in (320,384,600,768,1024,1366):
        p.set_viewport_size({'width':width,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
    p.set_viewport_size({'width':384,'height':844});p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha17-mobile.png'))
    assert not errors,errors
    print('PASS: duplicate/delete/add, undo fallback, keyboard focus, six viewport widths, no page exceptions')
    browser.close()
