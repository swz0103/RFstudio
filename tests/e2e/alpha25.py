"""Smith-axis physical anchors + actual browser bounding boxes, marker IDs, migration and RF appearance."""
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
    upload('#file','axis.s1p',b'# Hz S RI R 75\n1000000000 .2 .3\n2000000000 .6 .1\n3000000000 -.3 .5');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");idle();p.click('#addPlot');c=p.locator('.plot-card');c.get_by_role('button',name='加入曲線').click();c.get_by_label('圖表類型').select_option('smith');p.locator('#plotNavigation [data-nav-key^="plot:"]').click()
    svg=c.locator('.plot-canvas svg')
    def radius(value):
        d=c.locator('details').filter(has_text='圖表屬性與註解')
        if d.get_attribute('open') is None:d.locator('summary').click()
        d.get_by_label('RF 顯示半徑（空白自動）').fill(str(value));d.get_by_role('button',name='套用設定').click()
    count=0
    for mode in ['z','y','zy']:
        c.get_by_label('史密斯圖格線').select_option(mode)
        for r in [1,2,5,10]:
            radius(r)
            result=svg.evaluate('''svg=>{const circle=svg.querySelector('clipPath[id^="rfUnit-"] circle'),cx=+circle.getAttribute('cx'),cy=+circle.getAttribute('cy'),R=+circle.getAttribute('r');const labels=[...svg.querySelectorAll('.smith-axis-label')];const bounds=el=>{const b=el.getBBox(),m=el.transform.baseVal.consolidate().matrix;const pts=[[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(m));return [Math.min(...pts.map(p=>p.x)),Math.min(...pts.map(p=>p.y)),Math.max(...pts.map(p=>p.x)),Math.max(...pts.map(p=>p.y))]};const all=[...svg.querySelectorAll('.smith-tick-label')].map(e=>({label:e.textContent,axis:e.classList.contains('smith-axis-label'),b:bounds(e)}));const overlaps=[];for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){const a=all[i],b=all[j];if((a.axis||b.axis)&&a.b[0]<b.b[2]&&b.b[0]<a.b[2]&&a.b[1]<b.b[3]&&b.b[1]<a.b[3])overlaps.push([a.label,b.label]);}return {R,cx,cy,labels:labels.map(el=>({r:+el.dataset.gridValue,s:+el.dataset.gridSign,x:el.transform.baseVal.consolidate().matrix.e,y:el.transform.baseVal.consolidate().matrix.f,text:el.textContent,b:bounds(el)})),overlaps}}''')
            assert any(q['r']==1 for q in result['labels']),(mode,r,result)
            for q in result['labels']:
                assert q['s']==(-1 if mode=='y' else 1);expected=result['cx']+q['s']*result['R']*(q['r']-1)/(q['r']+1);assert abs(q['x']-expected)<.001,(mode,r,q,expected);assert float(q['text'])==q['r'];assert q['b'][1]>result['cy'] or q['b'][3]<result['cy'],q
            assert not result['overlaps'],(mode,r,result['overlaps']);count+=1
    print(f'PASS: {count} real browser Smith mode/radius combinations, actual text boxes no overlap involving real-axis labels, exact physical intersections',flush=True)
    c.get_by_label('史密斯圖格線').select_option('zy');radius(1);svg.screenshot(path=str(root/'release/alpha25-smith.png'));p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha25-preview.png'))
    c.get_by_role('button',name='縮小圓圖').click();assert json.loads(download('#saveProject'))['plots'][0]['settings']['rfRadius']==1.25;c.get_by_role('button',name='放大圓圖').click();assert json.loads(download('#saveProject'))['plots'][0]['settings']['rfRadius']==1;p.click('#undoPlot');assert json.loads(download('#saveProject'))['plots'][0]['settings']['rfRadius']==1.25;c.get_by_role('button',name='自動半徑').click();assert 'rfRadius' not in json.loads(download('#saveProject'))['plots'][0]['settings']
    print('PASS: actual centred zoom controls, Smith min, undo and auto reset',flush=True)
    a=c.locator('details').filter(has_text='圖表外觀與模板');a.locator('summary').click();a.get_by_label('圖表背景').fill('#f0f3f6');a.get_by_label('顯示格線').uncheck();a.get_by_label('顯示標題').uncheck();a.get_by_role('button',name='套用外觀').click();assert svg.locator('.smith-tick-label').count()==0;assert svg.locator(':scope > rect').first.get_attribute('fill')=='#f0f3f6';assert svg.get_by_text('圖表 1',exact=True).count()==0
    c.get_by_label('圖表類型').select_option('polar');assert svg.get_by_text('30°',exact=True).count()==0;c.get_by_label('圖表類型').select_option('xy');assert svg.locator(':scope > rect').first.get_attribute('fill')=='#ffffff';c.get_by_label('圖表類型').select_option('smith');assert svg.locator(':scope > rect').first.get_attribute('fill')=='#f0f3f6';js=download('#saveProject');bi=download('#saveBinary');load(js);load(bi);assert svg.locator(':scope > rect').first.get_attribute('fill')=='#f0f3f6'
    print('PASS: independent circular appearance, grid/title visibility, both project containers',flush=True)
    a=c.locator('details').filter(has_text='圖表外觀與模板');a.locator('summary').click();a.get_by_label('顯示格線').check();a.get_by_label('顯示標題').check();a.get_by_label('圖表字型').select_option('mono');a.get_by_role('button',name='套用外觀').click()
    c.get_by_label('史密斯圖格線').select_option('zy');d=c.locator('details').filter(has_text='Smith 格線與刻度');d.locator('summary').click();d.get_by_label('Smith 格線密度').select_option('basic');d.get_by_label('Smith 刻度字級').fill('18');d.get_by_label('Smith 格線粗細').fill('1.2');d.get_by_label('Smith Z 格線顏色').fill('#123456');d.get_by_label('Smith Y 格線顏色').fill('#654321');d.get_by_role('button',name='套用 Smith 格線').click();assert svg.locator('path[stroke="#123456"]').count()>0 and svg.locator('path[stroke="#654321"]').count()>0;assert svg.locator('.smith-axis-label').count()>0
    d=c.locator('details').filter(has_text='Smith 格線與刻度');d.locator('summary').click();d.get_by_label('顯示 Smith 刻度').uncheck();d.get_by_role('button',name='套用 Smith 格線').click();assert svg.locator('.smith-tick-label').count()==0;p.click('#undoPlot');assert svg.locator('.smith-axis-label').count()>0
    d=c.locator('details').filter(has_text='Smith 格線與刻度');d.locator('summary').click();d.get_by_label('Smith 刻度字級').fill('99');d.get_by_role('button',name='套用 Smith 格線').click();assert 'Smith 格線外觀設定錯誤' in p.locator('#status').inner_text();assert json.loads(download('#saveProject'))['plots'][0]['settings']['smithAppearance']['labelSize']==18
    js=download('#saveProject');bi=download('#saveBinary');load(js);load(bi);assert svg.locator('path[stroke="#123456"]').count()>0
    d=c.locator('details').filter(has_text='Smith 格線與刻度');d.locator('summary').click();d.get_by_role('button',name='重設 Smith 格線').click();assert 'smithAppearance' not in json.loads(download('#saveProject'))['plots'][0]['settings'];print('PASS: Smith dedicated style controls, validation, undo, reset and persistence',flush=True)

    raw=json.loads((root/'tests/fixtures/alpha23-v49-rf.json').read_text());raw['stores']['smith']['markers'][0]['id']=12;raw['stores']['polar']['markers'][0]['id']=7
    multi={'format':'RF Studio Multi Plot','version':2,'data':raw['data'],'pages':[{'name':'one','snapshot':raw},{'name':'two','snapshot':{**raw,'mode':'polar'}}],'active':1,'layout':2}
    with p.expect_download() as dl:upload('#legacy','old.rfplot.json',json.dumps(multi).encode())
    migrated=dl.value.path().read_bytes();idle();m=json.loads(migrated);assert m['plotView']=='legacy-2';load(migrated);assert c.count()==1 and c.get_by_label('圖表類型').input_value()=='polar';assert 'M7' in c.locator('.marker-list').inner_text();assert svg.get_by_text('M7',exact=True).count()==1
    mark=c.get_by_label('指定頻率 (GHz)');c.get_by_text('標記',exact=True).click() if not mark.is_visible() else None;mark.fill('2');c.get_by_role('button',name='新增最近頻率標記').click();assert 'M8' in c.locator('.marker-list').inner_text();c.locator('.marker-list p').first.get_by_role('button',name='移除').click();assert 'M8' in c.locator('.marker-list').inner_text() and 'M7' not in c.locator('.marker-list').inner_text();p.click('#undoPlot');assert 'M7' in c.locator('.marker-list').inner_text();c.get_by_text('數據操作與匯出',exact=True).click();assert c.get_by_label('標記 A').locator('option').all_text_contents()==['M7','M8']
    with p.expect_download() as dl:c.get_by_role('button',name='匯出標記 CSV').click()
    rows=list(csv.DictReader(io.StringIO(dl.value.path().read_text(encoding='utf-8-sig'))));assert [x['標記'] for x in rows]==['M7','M8'];js=download('#saveProject');bi=download('#saveBinary');load(js);load(bi);assert 'M7' in c.locator('.marker-list').inner_text() and 'M8' in c.locator('.marker-list').inner_text()
    print('PASS: legacy active page, retained marker numbers, add/delete/undo, SVG/list/select/CSV, JSON and binary round trips',flush=True)
    for w in [320,384,600,768,1024,1366]:
        p.set_viewport_size({'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
    assert not errors,errors;print('PASS: six viewport widths, no uncaught browser errors; IndexedDB not tested',flush=True);browser.close()
