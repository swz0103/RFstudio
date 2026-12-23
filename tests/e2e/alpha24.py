"""RF radius, sampled marker metadata, portable legacy appearance and migration."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import csv,hashlib,io,json,math
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
    def idle():p.wait_for_function("!document.querySelector('main > .bar').inert")
    def upload(selector,filename,content):p.locator(selector).set_input_files({'name':filename,'mimeType':'application/octet-stream','buffer':content})
    def download(selector):
        with p.expect_download() as dl:p.click(selector)
        content=dl.value.path().read_bytes();idle();return content
    def load(content):
        upload('#project','test.rfproject',content);confirm_project_replacement(p);p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')");idle()
    upload('#file','markers.s2p',b'# Hz S RI R 75\n1000000000 .2 .3 .7 -.4 .05 .02 -.3 .1\n2000000000 1 0 .6 -.2 .08 -.03 -.4 .2\n3000000000 2 0 .4 .1 .1 .2 .3 .2\n4000000000 0 0 0 0 0 0 0 0');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");idle()
    p.click('#addPlot');c=p.locator('.plot-card');c.get_by_role('button',name='加入曲線').click();c.get_by_label('圖表類型').select_option('smith');p.locator('#plotNavigation [data-nav-key^="plot:"]').click()
    def radius(value):
        d=c.locator('details').filter(has_text='圖表屬性與註解');
        if d.get_attribute('open') is None:d.locator('summary').click()
        d.get_by_label('RF 顯示半徑（空白自動）').fill(str(value));d.get_by_role('button',name='套用設定').click()
    def add(f,trace=None):
        v=c.get_by_label('指定頻率 (GHz)');
        if not v.is_visible():c.get_by_text('標記',exact=True).click()
        if trace is not None:v.locator('..').locator('select').select_option(index=trace)
        v.fill(str(f));c.get_by_role('button',name='新增最近頻率標記').click()
    svg=c.locator('.plot-canvas svg');original=svg.evaluate('(e)=>e.outerHTML');radius(1);assert svg.locator('[id^="rf-limit-"]').count()==1;p.click('#undoPlot');assert svg.evaluate('(e)=>e.outerHTML')==original;p.click('#redoPlot');assert svg.locator('[id^="rf-limit-"]').count()==1
    radius(.5);assert '不得小於 1' in p.locator('#status').inner_text();assert svg.locator('[id^="rf-limit-"]').count()==1
    add(1.1);text=c.locator('.marker-list').inner_text();assert '1 GHz' in text and '75 Ω' in text and 'Z =' in text
    add(2);assert '開路' in c.locator('.marker-list').inner_text();add(3);assert '超出顯示半徑' in c.locator('.marker-list').inner_text();assert svg.get_by_text('M3',exact=True).count()==0
    add(4);assert '−∞ dB' in c.locator('.marker-list').inner_text();c.locator('.marker-list').screenshot(path=str(root/'release/alpha24-marker.png'))
    c.get_by_text('數據操作與匯出',exact=True).click()
    with p.expect_download() as dl:c.get_by_role('button',name='匯出標記 CSV').click()
    rows=list(csv.DictReader(io.StringIO(dl.value.path().read_text(encoding='utf-8-sig'))));r=rows[0];den=(1-.2)**2+.3**2;assert float(r['頻率 (Hz)'])==1e9 and math.isclose(float(r['R (Ω)']),75*(1-.2**2-.3**2)/den,rel_tol=1e-12);assert math.isclose(float(r['X (Ω)']),150*.3/den,rel_tol=1e-12);assert rows[1]['阻抗狀態']=='open' and rows[1]['R (Ω)']=='' and rows[3]['幅度 (dB)']=='' and rows[3]['相位 (°)']==''
    print('PASS: independent RF marker CSV values, actual sample Hz, open/zero, out-of-radius marker retained, undo and invalid radius rejection')
    js=download('#saveProject');bi=download('#saveBinary');assert json.loads(js)['plots'][0]['settings']['rfRadius']==1
    for data in [js,bi]:
        radius(2);load(data);assert svg.locator('[id^="rf-limit-"]').count()==1;assert '超出顯示半徑' in c.locator('.marker-list').inner_text()
    c.get_by_label('圖表類型').select_option('polar');radius(.5);p.select_option('#param','1,0');c.get_by_role('button',name='加入曲線').click();add(1,1);assert '傳輸參數，不換算阻抗' in c.locator('.marker-list').inner_text();c.get_by_label('圖表類型').select_option('smith');assert c.get_by_label('圖表類型').input_value()=='polar'
    print('PASS: JSON/binary round trip, Polar fractional range, S21 not treated as impedance, invalid Smith transition rejected')
    raw=json.loads((root/'tests/fixtures/alpha23-v49-rf.json').read_text());raw['settings'].update(rfRadius=2,kind='scatter',pointMode='all',pointShape='diamond',pointSize=5,legendColumns=2)
    with p.expect_download() as dl:upload('#legacy','old.rfplot.json',json.dumps(raw).encode())
    migrated=dl.value.path().read_bytes();idle();m=json.loads(migrated);assert m['plots'][0]['settings']['rfRadius']==2;assert m['plots'][1]['traces'][0]['display']=='points';assert m['plots'][1]['settings']['legendStyle']['columns']==2
    load(migrated);p.locator('#plotNavigation [data-nav-key="plot:legacy-1-xy"]').click();c=p.locator('.plot-card');a=c.locator('details').filter(has_text='圖表外觀與模板');a.locator('summary').click();style={'format':'RF Studio Style','settings':raw['settings']};style['settings']['bg']='#f0f3f6';a.get_by_label('匯入自訂模板').set_input_files({'name':'RF_Studio_Style.json','mimeType':'application/json','buffer':json.dumps(style).encode()});p.wait_for_function("document.body.textContent.includes('舊版樣式部分轉換')");a.get_by_role('button',name='套用外觀').click();assert c.locator('.plot-canvas svg > rect').first.get_attribute('fill')=='#f0f3f6'
    print('PASS: migrated radius/legend/scatter, actual legacy style import and apply, partial conversion notice')
    p.locator('#plotNavigation [data-nav-key="plot:legacy-1"]').click();c=p.locator('.plot-card');c.get_by_text('圖表屬性與註解',exact=True).click();p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha24-preview.png'))
    for w in [320,384,600,768,1024,1366]:
        p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
    assert not errors,errors;print('PASS: six viewport widths; no uncaught browser errors; IndexedDB not tested');browser.close()
