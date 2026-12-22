"""Vector diagram (向量圖) browser acceptance: stencil drag, connectors that follow their shapes,
scoped undo/redo, in-place text editing, SVG/PNG export, project file and autosave round-trips."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import functools,http.server,re,threading
root=Path(__file__).resolve().parents[2]
release=root/'release'
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
handler=functools.partial(Quiet,directory=str(release))
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),handler);threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_address[1]}/RF_Studio_R2_M1_preview.html'
def num(s):return [float(v) for v in re.findall(r'-?\d+(?:\.\d+)?',s)]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':1440,'height':900},accept_downloads=True);p=ctx.new_page()
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(url)
    def idle():p.wait_for_function("!document.querySelector('main > .bar').inert")
    def status(t):p.wait_for_function("t=>document.querySelector('#status').textContent.includes(t)",arg=t)
    idle()
    # A workspace change first, so we can prove the diagram's Ctrl+Z never reaches the workspace history.
    p.click('#addPlot');assert p.locator('.plot-card').count()==1;assert not p.locator('#undoPlot').is_disabled()
    # Open from the ribbon (圖表 → 向量圖); the left rail marks it as the current page.
    p.get_by_role('tab',name='圖表').click();p.locator('#dataTools .ribbon-panel:not([hidden])').get_by_role('button',name='向量圖').click()
    sec=p.locator('#diagramWorkspace');assert sec.is_visible();assert not p.locator('#plotWorkspace').is_visible()
    assert p.locator('.work-nav a[href="#diagramWorkspace"]').get_attribute('aria-current')=='location'
    canvas=p.locator('#diagramCanvas');svg=p.locator('#diagramSvg')
    shapes=lambda:svg.locator('.dg-content [data-shape]').count();conns=lambda:svg.locator('.dg-content [data-connector]').count()
    def page_to_screen(x,y):return p.evaluate("([x,y])=>{const w=document.querySelector('#diagramSvg .dg-world'),m=w.getScreenCTM();return [m.a*x+m.e,m.d*y+m.f]}",[x,y])
    # 1. Drag from the stencil onto the page.
    p.locator('.dg-stencil-item[data-shape=amplifier]').drag_to(canvas,target_position={'x':260,'y':260})
    p.locator('.dg-stencil-item[data-shape=mixer]').drag_to(canvas,target_position={'x':520,'y':330})
    assert shapes()==2,shapes();assert svg.locator('[data-shape="s1"][data-type=amplifier]').count()==1
    print('PASS: drag RF symbols from the stencil onto the page',flush=True)
    # 2. Connect: hover the amplifier, drag from its output connection point to the mixer.
    box=svg.locator('[data-shape="s1"]').bounding_box();p.mouse.move(box['x']+box['width']/2,box['y']+box['height']/3)
    a=svg.locator('[data-anchor="s1:1"]');a.wait_for();ab=a.bounding_box()
    m=svg.locator('[data-shape="s2"] > g').bounding_box()
    p.mouse.move(ab['x']+ab['width']/2,ab['y']+ab['height']/2);p.mouse.down();p.mouse.move(m['x']+5,m['y']+m['height']/2,steps=6);p.mouse.up()
    assert conns()==1;status('已建立連接線')
    path=lambda:svg.locator('.dg-content [data-connector="c1"] path').first.get_attribute('d')
    before=num(path());assert len(before)>=4
    assert all(re.fullmatch(r'M[-\d. L]+',path()) for _ in [0])
    print('PASS: connector drawn between connection points',flush=True)
    # 3. Move the mixer: the connector end follows exactly.
    tf=lambda:num(svg.locator('[data-shape="s2"] > g').get_attribute('transform'))[:2]
    t0=tf();c=svg.locator('[data-shape="s2"] > g').bounding_box()
    p.mouse.move(c['x']+c['width']/2,c['y']+c['height']/2);p.mouse.down();p.mouse.move(c['x']+c['width']/2+90,c['y']+c['height']/2+70,steps=8);p.mouse.up()
    t1=tf();dx,dy=t1[0]-t0[0],t1[1]-t0[1];assert dx>0 and dy>0,(t0,t1)
    after=num(path());assert abs(after[-2]-before[-2]-dx)<1e-6 and abs(after[-1]-before[-1]-dy)<1e-6,(before,after)
    assert after[:2]==before[:2]
    print('PASS: connector follows the moved shape',flush=True)
    # 4. Undo/redo with the canvas focused; the workspace history is untouched.
    canvas.focus();p.keyboard.press('Control+z');assert tf()==t0 and num(path())==before
    p.keyboard.press('Control+y');assert tf()==t1 and num(path())==after
    p.keyboard.press('Control+z');p.keyboard.press('Control+z');assert conns()==0
    p.keyboard.press('Control+Shift+z');assert conns()==1
    p.keyboard.press('Control+y');assert tf()==t1
    assert p.locator('.plot-card').count()==1,'workspace undo must not run'
    p.locator('[aria-label="復原向量圖"]').click();assert tf()==t0;p.locator('[aria-label="重做向量圖"]').click();assert tf()==t1
    print('PASS: own undo/redo (keyboard and toolbar), workspace history unaffected',flush=True)
    # 5. Double-click to edit text in place.
    b=svg.locator('[data-shape="s1"] > g').bounding_box();p.mouse.dblclick(b['x']+b['width']/3,b['y']+b['height']/2)
    ed=p.locator('.dg-text-editor');ed.wait_for();ed.fill('PA 1');p.keyboard.press('Enter')
    assert ed.count()==0;assert 'PA 1' in svg.locator('[data-shape="s1"]').text_content()
    # Nudge, duplicate, delete, rotate from the keyboard.
    canvas.focus();p.keyboard.press('Control+d');assert shapes()==3;p.keyboard.press('Delete');assert shapes()==2
    p.mouse.click(b['x']+b['width']/3,b['y']+b['height']/2);canvas.focus();p.keyboard.press('Control+r')
    assert 'rotate(90' in svg.locator('[data-shape="s1"] > g').get_attribute('transform');p.keyboard.press('Control+l')
    assert 'rotate' not in svg.locator('[data-shape="s1"] > g').get_attribute('transform')
    # Right-click menu on a shape acts on it.
    p.mouse.click(*page_to_screen(5,5));p.mouse.click(b['x']+b['width']/3,b['y']+b['height']/2,button='right')
    menu=p.get_by_role('menu',name='向量圖');menu.wait_for();menu.get_by_role('menuitem',name='向右旋轉 90°').click()
    assert 'rotate(90' in svg.locator('[data-shape="s1"] > g').get_attribute('transform');canvas.focus();p.keyboard.press('Control+z')
    assert 'rotate' not in svg.locator('[data-shape="s1"] > g').get_attribute('transform')
    print('PASS: in-place text editing, duplicate, delete, rotate, context menu',flush=True)
    # 6. Marquee selects both shapes and the connector; format pane shows the multi-selection.
    x0,y0=page_to_screen(5,5);x1,y1=page_to_screen(1000,700)
    p.mouse.move(x0,y0);p.mouse.down();p.mouse.move(x1,y1,steps=5);p.mouse.up()
    assert '2 個圖形、1 條連接線' in p.locator('#diagramFormat').inner_text()
    p.mouse.click(x0,y0)
    assert '頁面設定' in p.locator('#diagramFormat').inner_text()
    # 7. Export SVG and PNG.
    with p.expect_download() as d:p.get_by_role('button',name='匯出向量圖 SVG').click()
    assert d.value.suggested_filename=='頁面-1.svg';text=d.value.path().read_text(encoding='utf-8')
    assert text.startswith('<svg xmlns="http://www.w3.org/2000/svg"') and 'PA 1' in text and text.count('data-shape=')==2 and text.count('data-connector=')==1
    with p.expect_download() as d:p.get_by_role('button',name='匯出向量圖 PNG').click()
    png=d.value.path().read_bytes();assert png[:8]==b'\x89PNG\r\n\x1a\n' and len(png)>1000
    print('PASS: SVG and PNG export',flush=True)
    # 8. Save as a project file and load it into a fresh browser profile.
    # In the diagram page the data pane is hidden; saving goes through the File menu, as a user would.
    p.locator('.ribbon-file').click()
    with p.expect_download() as d:p.get_by_role('menuitem',name='下載二進位專案').click()
    project=d.value.path().read_bytes();idle()
    p2=browser.new_context(viewport={'width':1440,'height':900}).new_page();p2.on('pageerror',lambda e:errors.append(str(e)));p2.goto(url)
    p2.wait_for_function("!document.querySelector('main > .bar').inert")
    p2.locator('#project').set_input_files({'name':'diagram.rfproject','mimeType':'application/octet-stream','buffer':project})
    p2.wait_for_function("document.querySelector('#status').textContent.includes('專案完整性驗證通過')")
    p2.click('.work-nav a[href="#diagramWorkspace"]')
    s2=p2.locator('#diagramSvg')
    assert s2.locator('.dg-content [data-shape]').count()==2 and s2.locator('.dg-content [data-connector]').count()==1
    assert 'PA 1' in s2.locator('[data-shape="s1"]').text_content()
    assert p2.locator('#diagramSvg .dg-content').inner_html()==svg.locator('.dg-content').inner_html()
    p2.context.close()
    print('PASS: project file round-trip',flush=True)
    # 9. Autosave: reload restores the diagram from the browser workspace snapshot.
    p.wait_for_function("document.querySelector('#autosave').textContent.includes('已自動保存')")
    snapshot=svg.locator('.dg-content').inner_html()
    p.reload();idle();p.wait_for_function("document.querySelector('#status').textContent.includes('已恢復上次工作區')")
    p.click('.work-nav a[href="#diagramWorkspace"]')
    assert p.locator('#diagramSvg .dg-content').inner_html()==snapshot
    # Leaving the page restores the chart workspace.
    p.click('.work-nav a[href="#plotWorkspace"]');assert not sec.is_visible() and p.locator('#plotWorkspace').is_visible()
    vis=lambda:[p.locator(x).is_visible() for x in ['#diagramWorkspace','#calibrationPage','#plotWorkspace']]
    nav=lambda h:p.click(f'.work-nav a[href="#{h}"]')
    nav('diagramWorkspace');assert vis()==[True,False,False];nav('calibrationPage');assert vis()==[False,True,False]
    nav('diagramWorkspace');assert vis()==[True,False,False]
    p.get_by_role('tab',name='常用').click();p.click('#addPlot');assert vis()==[False,False,True]
    assert p.locator('.work-nav a[href="#plotWorkspace"]').get_attribute('aria-current')=='location'
    print('PASS: autosave restore and page switching (charts, calibration, Home commands)',flush=True)
    assert not errors,errors
    browser.close()
server.shutdown()
print('DIAGRAM SUITE PASSED',flush=True)
