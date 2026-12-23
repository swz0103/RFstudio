"""Exercise inspection camera with real mouse, keyboard and Chromium touch input; verify exports."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
import hashlib,json,math
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True,has_touch=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
    def idle():p.wait_for_function("!document.querySelector('main > .bar').inert")
    def download(selector):
        with p.expect_download() as dl:p.locator(selector).click()
        raw=dl.value.path().read_bytes();idle();return raw
    def box(svg):return list(map(float,svg.get_attribute('viewBox').split()))
    def point(svg,x=.5,y=.5):
        return svg.evaluate('(s,a)=>{const v=s.viewBox.baseVal,q=new DOMPoint(v.x+v.width*a[0],v.y+v.height*a[1]).matrixTransform(s.getScreenCTM());return [q.x,q.y]}',[x,y])
    p.locator('#file').set_input_files({'name':'test.s1p','mimeType':'text/plain','buffer':b'# GHz S RI R 75\n1 .2 .3\n2 .6 .1\n3 -.3 .5'});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");idle();p.click('#addPlot');c=p.locator('.plot-card');c.get_by_role('button',name='加入曲線').click();c.get_by_label('圖表類型').select_option('smith');p.locator('#plotNavigation [data-nav-key^="plot:"]').click();svg=c.locator('.plot-canvas svg');controls=c.locator('.camera-controls');base=box(svg);content=svg.inner_html();before=json.loads(download('#saveProject'));export_before=download('.plot-card button:has-text("匯出 SVG")')
    controls.get_by_role('button',name='局部檢視',exact=True).click();controls.get_by_role('button',name='局部放大').click();assert box(svg)[2]<base[2];assert svg.inner_html()==content
    svg.evaluate("s=>s.scrollIntoView({block:'center'})");x,y=point(svg);assert p.evaluate('([x,y])=>!!document.elementFromPoint(x,y)?.closest("svg")',[x,y]);b=box(svg);p.mouse.move(x,y);p.mouse.wheel(0,-350);p.wait_for_function('(b)=>document.querySelector(".plot-card .plot-canvas svg").viewBox.baseVal.width<b',arg=b[2]);b=box(svg);p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+55,y+25,steps=5);p.mouse.up();assert box(svg)[0]<b[0] and box(svg)[1]<b[1];b=box(svg);svg.focus();p.keyboard.press('ArrowRight');assert box(svg)[0]>b[0];assert svg.inner_html()==content
    assert json.loads(download('#saveProject'))['plots']==before['plots'];assert download('.plot-card button:has-text("匯出 SVG")')==export_before;assert box(svg)[2]<base[2];assert svg.inner_html()==content
    print('PASS: real mouse zoom/pan, keyboard, identical engineering SVG/project export',flush=True)
    controls.get_by_role('button',name='重設局部檢視').click();assert box(svg)==base;controls.get_by_role('button',name='局部檢視',exact=True).click();assert svg.get_attribute('tabindex') is None;assert box(svg)==base
    # Focus is an independent camera, and has no access to the project model.
    c.get_by_role('button',name='專注檢視').click();d=p.locator('dialog.chart-focus');f=d.locator('svg');fbase=box(f);d.get_by_role('button',name='局部檢視',exact=True).click();d.get_by_role('button',name='局部放大').click();d.get_by_role('button',name='局部放大').click();assert box(f)[2]<fbase[2];p.screenshot(path=str(root/'release/alpha26-focus.png'));p.keyboard.press('Escape');d.wait_for(state='detached');assert box(svg)==base
    print('PASS: independent focus camera, Escape and unchanged main view',flush=True)
    # Actual browser touch events via CDP, including pointer capture and pinch release.
    p.set_viewport_size({'width':384,'height':844});controls.get_by_role('button',name='局部檢視',exact=True).click();svg.evaluate("s=>s.scrollIntoView({block:'center'})");x,y=point(svg);cdp=p.context.new_cdp_session(p)
    def touch(kind,pts):cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[{'x':xx,'y':yy,'id':i} for i,xx,yy in pts]})
    touch('touchStart',[(1,x-25,y),(2,x+25,y)]);touch('touchMove',[(1,x-65,y),(2,x+65,y)]);p.wait_for_timeout(150);touch('touchEnd',[]);assert box(svg)[2]<base[2]*.8,box(svg);b=box(svg);touch('touchStart',[(1,x,y)]);touch('touchMove',[(1,x+20,y+10)]);p.wait_for_timeout(100);touch('touchEnd',[]);assert box(svg)[0]<b[0],(box(svg),b);assert svg.inner_html()==content;p.screenshot(path=str(root/'release/alpha26-mobile.png'));controls.get_by_role('button',name='局部檢視',exact=True).click();assert box(svg)==base
    print('PASS: Chromium CDP two-finger pinch and one-finger pan; reset',flush=True)
    for w in [320,384,600,768,1024,1366]:
        p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
    # Portable Smith style uses an explicit draft/apply boundary, never changes radius/data.
    panel=c.locator('details').filter(has_text='Smith 格線與刻度');panel.locator('summary').click();panel.get_by_label('Smith 格線密度').select_option('basic');panel.get_by_label('Smith Z 格線顏色').fill('#123456');panel.get_by_label('Smith 刻度字級').fill('15');
    with p.expect_download() as dl:panel.get_by_role('button',name='匯出 Smith 格線模板').click()
    template=dl.value.path().read_bytes();assert json.loads(template)['appearance']['zColor']=='#123456';panel.get_by_label('Smith Z 格線顏色').fill('#654321');panel.get_by_label('匯入 Smith 格線模板').set_input_files({'name':'test.rfsmith.json','mimeType':'application/json','buffer':template});p.wait_for_function("document.querySelector('.plot-inspector')?.textContent.includes('模板已載入表單')");assert panel.get_by_label('Smith Z 格線顏色').input_value()=='#123456';assert 'smithAppearance' not in json.loads(download('#saveProject'))['plots'][0].get('settings',{});panel.get_by_role('button',name='套用 Smith 格線').click();assert json.loads(download('#saveProject'))['plots'][0]['settings']['smithAppearance']['zColor']=='#123456';assert 'rfRadius' not in json.loads(download('#saveProject'))['plots'][0]['settings'];p.click('#undoPlot');assert 'smithAppearance' not in json.loads(download('#saveProject'))['plots'][0].get('settings',{})
    print('PASS: Smith template actual download, import draft, explicit apply, undo and no radius change',flush=True)
    c.get_by_label('圖表類型').select_option('polar');assert c.locator('.camera-controls').count()==1;c.locator('.camera-controls').get_by_role('button',name='局部檢視',exact=True).click();c.locator('.camera-controls').get_by_role('button',name='局部放大').click();assert box(svg)[2]<base[2];c.get_by_label('圖表類型').select_option('xy');assert c.locator('.camera-controls').count()==0
    assert not errors,errors;print('PASS: six responsive widths, Polar/XY separation, no uncaught errors',flush=True);browser.close()
