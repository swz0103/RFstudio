"""Explicit point display count; Polar appearance, template, actual project and export."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
    def idle():p.wait_for_function("!document.querySelector('main > .bar').inert")
    def download(selector):
        with p.expect_download() as dl:p.locator(selector).click()
        raw=dl.value.path().read_bytes();idle();return raw
    def upload(selector,name,raw):p.locator(selector).set_input_files({'name':name,'mimeType':'application/octet-stream','buffer':raw})
    def load(raw):
        upload('#project','test.rfproject',raw);confirm_project_replacement(p);p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')");idle()
    upload('#file','test.s1p',b'# GHz S RI R 75\n'+b'\n'.join(f'{i} {i/20} {(.5-i/30):.8f}'.encode() for i in range(1,11)));p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");idle();p.click('#addPlot');c=p.locator('.plot-card');c.get_by_role('button',name='加入曲線').click();p.locator('#plotNavigation [data-nav-key^="plot:"]').click();svg=c.locator('.plot-canvas svg')
    c.get_by_text('標記',exact=True).click() if not c.get_by_placeholder('X 值').is_visible() else None
    c.get_by_placeholder('X 值').fill('5');c.get_by_role('button',name='新增標記',exact=True).click();before=json.loads(download('#saveProject'))
    c.get_by_role('button',name='曲線樣式').first.click();c.get_by_label('曲線顯示方式').select_option('both');c.get_by_label('指定資料點數').fill('3');c.get_by_role('button',name='套用曲線樣式').click();assert svg.locator('[data-point-symbols="3"] circle').count()==3;assert svg.get_by_text('M1',exact=True).count()==1;after=json.loads(download('#saveProject'));assert after['plots'][0]['markers']==before['plots'][0]['markers'];assert after['files']==before['files'] if 'files' in before else after['sources']==before['sources']
    c.get_by_label('指定資料點數').fill('10001');c.get_by_role('button',name='套用曲線樣式').click();assert '10000' in p.locator('#status').inner_text();assert svg.locator('[data-point-symbols="3"]').count()==1;p.click('#undoPlot');assert svg.locator('[data-point-symbols]').count()==0;p.click('#redoPlot');assert svg.locator('[data-point-symbols="3"]').count()==1
    c.get_by_label('指定資料點數').fill('');c.get_by_role('button',name='套用曲線樣式').click();assert svg.locator('[data-point-symbols="10"]').count()==1;p.click('#undoPlot');assert svg.locator('[data-point-symbols="3"]').count()==1
    print('PASS: sample count, marker and raw source unchanged, invalid input rejected, all points restore and undo/redo',flush=True)
    c.get_by_label('圖表類型').select_option('polar');panel=c.locator('details').filter(has_text='Polar 格線與刻度');panel.locator('summary').click();panel.get_by_label('Polar 同心圓數').fill('8');panel.get_by_label('Polar 角度間距').select_option('45');panel.get_by_label('Polar 格線顏色').fill('#123456');panel.get_by_label('Polar 外圈顏色').fill('#654321');panel.get_by_label('Polar 刻度字級').fill('16');template=download('button:has-text("匯出 Polar 格線模板")');assert json.loads(template)['appearance']['rings']==8;panel.get_by_label('Polar 同心圓數').fill('4');upload('[aria-label="匯入 Polar 格線模板"]','test.rfpolar.json',template);p.wait_for_function("document.querySelector('.plot-inspector')?.textContent.includes('模板已載入表單')");assert panel.get_by_label('Polar 同心圓數').input_value()=='8';assert svg.locator('[data-polar-ring]').count()==0;panel.get_by_role('button',name='套用 Polar 格線').click();assert svg.locator('[data-polar-ring]').count()==8;assert svg.locator('[data-polar-angle]').count()==8;assert svg.locator('[data-polar-ring="8"]').get_attribute('stroke')=='#654321';p.click('#undoPlot');assert svg.locator('[data-polar-ring]').count()==0;p.click('#redoPlot');assert svg.locator('[data-polar-ring]').count()==8
    js=download('#saveProject');bi=download('#saveBinary');load(js);load(bi);assert svg.locator('[data-polar-ring]').count()==8;assert svg.locator('[data-point-symbols="3"]').count()==1;assert json.loads(download('#saveProject'))['plots'][0]['settings']['polarAppearance']['rings']==8
    exported=download('.plot-card button:has-text("匯出 SVG")');assert b'data-polar-ring="8"' in exported and b'data-point-symbols="3"' in exported
    print('PASS: Polar template draft/apply, independent grid settings, undo/redo, actual SVG and JSON/binary round trip',flush=True)
    panel=c.locator('details').filter(has_text='Polar 格線與刻度');panel.locator('summary').click();panel.get_by_label('Polar 同心圓數').fill('10');panel.get_by_label('Polar 角度間距').select_option('15');panel.get_by_label('Polar 刻度字級').fill('18');panel.get_by_role('button',name='套用 Polar 格線').click();assert svg.locator('[data-polar-ring]').count()==10
    def check_labels():
        assert svg.evaluate('''s=>{const a=[...s.querySelectorAll('[data-polar-label]')].map(e=>e.getBBox());return a.every((r,i)=>a.slice(i+1).every(q=>r.x+r.width<=q.x||q.x+q.width<=r.x||r.y+r.height<=q.y||q.y+q.height<=r.y))}''')
    check_labels();p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha27-polar.png'))
    for w in [320,384,600,768,1024,1366]:
        p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w;check_labels()
    c.get_by_label('圖表類型').select_option('smith');assert svg.locator('[data-polar-ring]').count()==0;assert svg.locator('.smith-axis-label').count()>0;c.get_by_label('圖表類型').select_option('polar');assert svg.locator('[data-polar-ring]').count()==10
    panel=c.locator('details').filter(has_text='Polar 格線與刻度');panel.locator('summary').click();panel.get_by_role('button',name='重設 Polar 格線').click();assert svg.locator('[data-polar-ring]').count()==0;assert not errors,errors;print('PASS: dense Polar label bounds, six viewport widths, Smith separation and reset',flush=True);browser.close()
