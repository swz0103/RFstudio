"""Exercise the V0.49 parser and serializer, then migrate and reload with the current app."""
from pathlib import Path
from panes import resize
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    old=browser.new_page();old.set_content((root/'baseline/RF_Studio_DataPlot_v49.html').read_text())
    fixture=old.evaluate('''()=>{const sheet=rfData('asymmetric.s2p','# Hz S RI R 75\\n1000000000 .2 .3 .7 -.4 .05 .02 -.3 .1\\n2000000000 .2 .3 .6 -.2 .08 -.03 -.4 .2');const src={name:'asymmetric.s2p',sheets:[sheet]};const curve=k=>({source:0,sheet:0,x:sheet.cols.indexOf(k+' (Real)'),y:sheet.cols.indexOf(k+' (Imag)'),scale:1,rfParam:k,z0:sheet.z0,color:'#315d89',width:2,dash:'',name:k});const s=curve('S11'),q=curve('S21'),r=curve('S12');plotState.data=[src];rfMode='smith';plotState.curves=[s];pMarkers=[{id:1,curve:s,x:sheet.rows[1][s.x],y:sheet.rows[1][s.y],f:sheet.rows[1][0]}];rfStores.polar={curves:[q,r],markers:[{id:2,curve:r,x:sheet.rows[0][r.x],y:sheet.rows[0][r.y],f:sheet.rows[0][0]}]};rfStores.xy={curves:[{source:0,sheet:0,x:0,y:1,scale:1e9,name:'S11 dB',color:'#123456',width:2,dash:''}],markers:[]};plotState.rfGrid='zy';return plotSnapshot()}''')
    old.close();raw=json.dumps(fixture).encode();p=browser.new_page(accept_downloads=True,viewport={'width':1366,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html)
    def idle():p.wait_for_function("!document.querySelector('main > .bar').inert")
    def upload(selector,filename,content):p.locator(selector).set_input_files({'name':filename,'mimeType':'application/octet-stream','buffer':content})
    p.click('#demo');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");idle();p.click('#addPlot');assert p.locator('.plot-card').count()==1
    with p.expect_download() as dl:upload('#legacy','old.rfplot.json',raw)
    data=dl.value.path().read_bytes();idle();obj=json.loads(data);assert [v['kind'] for v in obj['plots']]==['smith','xy','polar'];assert p.locator('.plot-card').count()==1;assert hashlib.sha256(raw).hexdigest() in p.locator('#status').inner_text();assert '不是原始量測檔案' in p.locator('#status').inner_text()
    sheet=fixture['data'][0]['sheets'][0];rf=next(s for s in obj['sources'] if s['name'].endswith('.s2p'));content=bytes(rf['bytes']);assert hashlib.sha256(content).hexdigest()==rf['id'];lines=content.decode().splitlines();assert lines[1]=='# Hz S RI R 75';assert len(lines)==4
    for line,row in zip(lines[2:],sheet['rows']):
        expected=[row[0]]
        for k in ['S11','S21','S12','S22']:
            x=sheet['cols'].index(k+' (Real)');expected.extend(row[x:x+2])
        assert list(map(float,line.split()))==expected
    assert obj['plots'][0]['markers'][0]['index']==1 and obj['plots'][2]['markers'][0]['index']==0;assert [t['param'] for t in obj['plots'][2]['traces']]==['1,0','0,1'];print('PASS: actual V0.49 serializer fixture, all stores, independent matrix/Hz/Z0/marker check; separate migration download')
    upload('#project','migrated.rfproject',data);confirm_project_replacement(p);p.wait_for_function("document.querySelector('#status').textContent.includes('專案完整性驗證通過')");idle();assert p.locator('.plot-card').count()==3;assert p.locator('.plot-card svg').count()>=3
    p.locator('a[href="#plotWorkspace"]').click();p.get_by_label('總覽欄數').select_option('3');assert p.locator('.overview-tile').count()==3;p.screenshot(path=str(root/'release/alpha23-preview.png'))
    before=p.locator('.plot-card .plot-canvas svg').evaluate_all('(nodes)=>nodes.map(n=>n.outerHTML)');fixture['stores']['smith']['markers'][0]['f']=1500000000;upload('#legacy','wrong.rfplot.json',json.dumps(fixture).encode());p.wait_for_function("document.querySelector('#status').textContent.includes('舊工作區遷移失敗')");idle();assert p.locator('.plot-card .plot-canvas svg').evaluate_all('(nodes)=>nodes.map(n=>n.outerHTML)')==before
    print('PASS: migrated project reloads all plots; inconsistent legacy marker rejects without changing existing plots')
    resize(p,{'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors;print('PASS: mobile width; no uncaught browser exceptions; no IndexedDB validation');browser.close()
