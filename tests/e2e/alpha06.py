from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
import hashlib,json,struct
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(accept_downloads=True,viewport={'width':1366,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
    p.locator('#file').set_input_files({'name':'a.csv','mimeType':'text/csv','buffer':b'X,Y\n0,0\n1,1\n2,2\n3,3\n'});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')")
    p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click()
    p.locator('#file').set_input_files({'name':'b.csv','mimeType':'text/csv','buffer':b'X,Y\n0,3\n1,2\n2,1\n3,0\n'});p.wait_for_function("document.querySelector('#current').selectedOptions[0]?.textContent==='b.csv'");c.get_by_role('button',name='加入曲線').click()
    def save():
        with p.expect_download() as dl:p.click('#saveProject')
        return json.loads(dl.value.path().read_bytes())
    # Coordinates are obtained from the real SVG transformation, not guessed screen coordinates.
    def point(x,y):
        c.locator('svg').scroll_into_view_if_needed();return c.locator('svg').evaluate('(el,p)=>{const a=new DOMPoint(p[0],p[1]).matrixTransform(el.getScreenCTM());return [a.x,a.y]}',[x,y])
    x,y=point(430,240);p.mouse.move(x,y);p.mouse.wheel(0,-160);p.wait_for_timeout(120)
    s=save()['plots'][0]['settings'];assert s['x']['max']-s['x']['min']<3.3;print('PASS: wheel zoom in actual SVG')
    p.click('#undoPlot');assert 'min' not in save()['plots'][0].get('settings',{}).get('x',{});p.click('#redoPlot');assert save()['plots'][0]['settings']==s;print('PASS: zoom undo and redo')
    c.get_by_role('combobox',name='檢視操作').select_option('pan');x,y=point(400,200);xx,yy=point(460,240);p.mouse.move(x,y);p.mouse.down();p.mouse.move(xx,yy,steps=6);p.mouse.up();s2=save()['plots'][0]['settings'];assert s2['x']['min']<s['x']['min'];print('PASS: pointer pan')
    c.get_by_role('combobox',name='檢視操作').select_option('box');x,y=point(230,110);xx,yy=point(630,350);p.mouse.move(x,y);p.mouse.down();p.mouse.move(xx,yy,steps=6);p.mouse.up();s3=save()['plots'][0]['settings'];assert s3['x']['max']-s3['x']['min']<s2['x']['max']-s2['x']['min'];print('PASS: rectangle zoom')
    c.get_by_role('button',name='自動範圍').click();assert 'min' not in save()['plots'][0]['settings']['x'];print('PASS: reset viewport')
    c.get_by_role('button',name='最小值').click();c.get_by_role('button',name='最大值').click();c.get_by_text('數據操作與匯出',exact=True).click();c.get_by_role('button',name='曲線交點').click();assert '1.500000' in p.locator('#status').inner_text();c.get_by_role('button',name='標記差值 B − A').click();assert '3.000000' in p.locator('#status').inner_text();print('PASS: interpolation intersection and delta marker')
    c.locator('input[placeholder="新 X 座標"]').fill('1');c.get_by_role('button',name='更新標記 A').click();assert save()['plots'][0]['markers'][0]['index']==1;p.click('#undoPlot');assert save()['plots'][0]['markers'][0]['index']==0;print('PASS: marker update and undo')
    c.get_by_text('數據操作與匯出',exact=True).click();
    with p.expect_download() as dl:c.get_by_role('button',name='匯出曲線 CSV').click()
    assert '0,0,' in dl.value.path().read_text(encoding='utf-8-sig');
    with p.expect_download() as dl:c.get_by_role('button',name='匯出標記 CSV').click()
    assert 'M1' in dl.value.path().read_text(encoding='utf-8-sig');print('PASS: actual curve and marker CSV')
    with p.expect_download() as dl:c.get_by_role('button',name='匯出 PNG').click()
    data=dl.value.path().read_bytes();assert data.startswith(b'\x89PNG\r\n\x1a\n');w,h=struct.unpack('>II',data[16:24]);assert w==1800 and h>1000;print('PASS: actual PNG signature and dimensions',w,h)
    p.screenshot(path=str(root/'release/alpha06-preview.png'),full_page=True);p.set_viewport_size({'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors;print('PASS: mobile width; no page exceptions. Native crypto substituted only if unavailable; IndexedDB not tested.');b.close()
