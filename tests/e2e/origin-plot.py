"""Origin-style XY plots: publication template for new plots, data reader, double-click shortcuts,
axis-title / tick / frame settings, project round-trip and unchanged rendering of classic plots."""
from panes import open_storage
from pathlib import Path
from playwright.sync_api import sync_playwright
import hashlib,json,re
root=Path(__file__).resolve().parents[2];html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
CSV=b'Freq,Gain\n1,10\n2,15\n3,12\n4,18\n5,16\n'
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(accept_downloads=True,viewport={'width':1440,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html);open_storage(p)
    def idle():p.wait_for_function("!document.querySelector('main > .bar').inert")
    p.locator('#file').set_input_files({'name':'gain.csv','mimeType':'text/csv','buffer':CSV});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");idle()
    p.click('#addPlot');c=p.locator('.plot-card').last;c.get_by_role('button',name='加入曲線').click();c.get_by_role('button',name='加入曲線').click()
    p.locator('#plotNavigation [data-nav-key^="plot:"]').last.click();c=p.locator('.plot-card').last;svg=c.locator('.plot-canvas svg').first
    def html_():return svg.evaluate('n=>n.outerHTML')
    s=html_()
    assert 'data-axes="scientific"' in s and '<rect x="76" y="45" width="802" height="410" fill="none" stroke="#000000"' in s,s[:400]
    assert 'stroke="#d4dde5"' not in s and 'stroke="#d9d9d9"' not in s,'no background grid by default'
    assert re.search(r'font-weight="bold"[^>]*data-axis-title="x"',s)
    colors=[i.input_value() for i in c.get_by_label('曲線顏色').all()];assert colors==['#000000','#e00000'],colors
    lw=int(re.search(r'data-lw="(\d+)"',s).group(1));assert f'translate({900-22-lw-10} 55)' in s,'legend sits inside the frame, top right'
    print('PASS: new XY plot uses the Origin-style template (frame, inward ticks, no grid, bold titles, framed legend, palette)',flush=True)
    # Data reader
    def client(x,y):return svg.evaluate('(n,[x,y])=>{const m=n.getScreenCTM();const q=new DOMPoint(x,y).matrixTransform(m);return [q.x,q.y]}',[x,y])
    before=html_();x,y=client(450,250);p.mouse.move(x,y);p.wait_for_function("document.querySelector('.plot-card:last-child .data-reader') && !document.querySelector('.plot-card:last-child .data-reader').hidden")
    reader=c.locator('.data-reader .reader-box');assert reader.is_visible();t=reader.inner_text();assert 'X = 3' in t and 'Y = 12' in t,t
    assert c.locator('.plot-canvas > [data-reader-x]').get_attribute('data-reader-x')=='3'
    assert html_()==before,'reader never changes the chart SVG'
    with p.expect_download() as dl:c.get_by_role('button',name='匯出 SVG').click()
    exported=Path(dl.value.path()).read_text();assert 'reader' not in exported and 'data-axes="scientific"' in exported
    p.mouse.move(5,5);p.wait_for_function("document.querySelector('.plot-card:last-child .data-reader').hidden")
    print('PASS: data reader shows nearest point with crosshair; SVG and export unchanged',flush=True)
    # Double-click shortcuts
    def focused():return p.evaluate("document.activeElement?.getAttribute('aria-label')")
    def in_pane():return p.evaluate("(()=>{const a=document.activeElement,pane=a.closest('.plot-inspector');if(!pane)return false;const r=a.getBoundingClientRect(),q=pane.getBoundingClientRect();return r.top>=q.top&&r.bottom<=q.bottom})()")
    def details_open():return c.locator('details:has(> summary:text-is("圖表屬性與註解"))').evaluate('d=>d.open')
    x,y=client(450,470);p.mouse.dblclick(x,y);p.wait_for_function("document.activeElement?.getAttribute('aria-label')==='X 軸標題'");assert details_open() and in_pane()
    c.locator('details:has(> summary:text-is("圖表屬性與註解")) > summary').click();assert not details_open()
    x,y=client(40,250);p.mouse.dblclick(x,y);p.wait_for_function("document.activeElement?.getAttribute('aria-label')==='左 Y 軸標題'");assert details_open()
    x,y=client(900-22-lw/2-10,62);p.mouse.dblclick(x,y);p.wait_for_function("document.activeElement?.getAttribute('aria-label')==='圖例位置'");assert in_pane()
    folds=c.get_by_role('button',name='曲線樣式');assert folds.first.get_attribute('aria-expanded')=='false'
    x,y=client(450,250);p.mouse.move(x,y);dot=c.locator('.data-reader .reader-dot');p.wait_for_timeout(100);bb=dot.bounding_box();p.mouse.dblclick(bb['x']+bb['width']/2,bb['y']+bb['height']/2)
    p.wait_for_function("[...document.querySelectorAll('.plot-card:last-child [aria-label=\"曲線樣式\"]')].some(b=>b.getAttribute('aria-expanded')==='true')")
    assert focused()=='曲線樣式' and in_pane()
    print('PASS: double-click axis / legend / curve opens the matching format controls',flush=True)
    # Axis titles, tick settings, frame
    c.get_by_label('X 軸標題').fill('Frequency (GHz)');c.get_by_label('左 Y 軸標題').fill('Gain (dB)');c.get_by_role('button',name='套用設定').click()
    s=html_();assert '>Frequency (GHz)</text>' in s and '>Gain (dB)</text>' in s
    c.get_by_text('圖表外觀與模板',exact=True).click();assert c.get_by_label('刻度方向').input_value()=='in' and c.get_by_label('次刻度數').input_value()=='1'
    c.get_by_label('刻度方向').select_option('out');c.get_by_label('次刻度數').fill('4');c.get_by_label('座標軸外框').uncheck();c.get_by_role('button',name='套用外觀').click()
    s=html_();assert 'data-axes="scientific"' in s and 'width="802" height="410" fill="none"' not in s
    c.get_by_text('圖表外觀與模板',exact=True).click();c.get_by_label('次刻度數').fill('12');c.get_by_role('button',name='套用外觀').click();assert '座標軸刻度設定錯誤' in p.locator('#status').inner_text()
    with p.expect_download() as dl:p.click('#saveProject')
    data=Path(dl.value.path()).read_bytes();j=json.loads(data);ps=j['plots'][-1]['settings']
    assert ps['axisTitles']=={'x':'Frequency (GHz)','left':'Gain (dB)'} and ps['appearance']['tickDirection']=='out' and ps['appearance']['minorTicks']==4 and ps['appearance']['frame'] is False
    p.click('#undoPlot');assert 'width="802" height="410" fill="none"' in html_();p.click('#redoPlot')
    print('PASS: axis titles, tick direction, minor ticks and frame apply, validate, undo and save',flush=True)
    # Reload: settings persist; a plot without the new fields renders classic, exactly like before
    j['plots'].append({**j['plots'][-1],'id':'classic1','title':'Classic'});del j['plots'][-1]['settings'];j.pop('plotView',None)
    p.set_content(html);open_storage(p);p.locator('#project').set_input_files({'name':'o.rfproject','mimeType':'application/json','buffer':json.dumps(j).encode()});p.wait_for_function("document.querySelector('#status').textContent.includes('完整性驗證通過')");idle()
    cards=p.locator('.plot-card');assert cards.count()>=2
    svgs=[cards.nth(i).locator('.plot-canvas svg').first.evaluate('n=>n.outerHTML') for i in range(cards.count())]
    assert '>Frequency (GHz)</text>' in svgs[-2] and 'data-axes="scientific"' in svgs[-2]
    assert 'data-axes' not in svgs[-1] and 'stroke="#d4dde5"' in svgs[-1],'classic plot keeps classic axes and grid'
    cl=[i.input_value() for i in cards.last.get_by_label('曲線顏色').all()];assert cl==['#000000','#e00000']
    print('PASS: project reload keeps Origin settings; plots without them render classic',flush=True)
    # Classic template can still be chosen for a new plot
    p.click('#addPlot');c=p.locator('.plot-card').last;c.get_by_text('圖表外觀與模板',exact=True).click();c.get_by_label('外觀模板').select_option('standard');c.get_by_role('button',name='載入模板設定').click();assert c.get_by_label('刻度方向').input_value()==''
    c.get_by_role('button',name='套用外觀').click();c.get_by_role('button',name='加入曲線').click();c=p.locator('.plot-card').last
    s=c.locator('.plot-canvas svg').first.evaluate('n=>n.outerHTML');assert 'data-axes' not in s and 'stroke="#d4dde5"' in s
    assert c.get_by_label('曲線顏色').first.input_value()=='#315d89'
    assert not errors,errors
    print('PASS: classic template remains available; no page exceptions',flush=True);b.close()
