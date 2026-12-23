from pathlib import Path
from panes import resize
from playwright.sync_api import sync_playwright
from project_dialog import confirm_project_replacement
from PIL import Image
import hashlib,json,zipfile,io
root=Path(__file__).resolve().parents[2]; html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=browser.new_page(accept_downloads=True,viewport={'width':1366,'height':1000});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html)
    p.locator('#file').set_input_files({'name':'a.csv','mimeType':'text/csv','buffer':b'X,Y\n0,1\n1,2\n2,3\n'});p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click();c.get_by_role('button',name='複製',exact=True).click();assert p.locator('.plot-card').count()==2
    p.get_by_text('批次圖表匯出',exact=True).click()
    def batch():
        with p.expect_download() as dl:p.click('#batchExport')
        return zipfile.ZipFile(io.BytesIO(dl.value.path().read_bytes()))
    z=batch();assert z.testzip() is None and z.namelist()==['chart-001.svg','chart-002.svg'];assert all(b'<svg' in z.read(n) for n in z.namelist());print('PASS: real batch SVG ZIP, independent ZIP CRC validation')
    p.select_option('#batchFormat','png');p.fill('#exportWidth','1200');p.fill('#exportDpi','300');z=batch();assert z.testzip() is None and len(z.namelist())==2
    for n in z.namelist():
        im=Image.open(io.BytesIO(z.read(n)));im.load();assert im.size==(1200,693),im.size;assert abs(im.info['dpi'][0]-300)<.03,im.info
    print('PASS: real batch PNG, Pillow verifies dimensions and 300 DPI metadata')
    p.fill('#exportWidth','999999');p.click('#batchExport');p.wait_for_function("document.querySelector('#status').textContent.includes('批次匯出失敗')");assert p.locator('#batchExport').is_enabled();print('PASS: oversized export rejected')
    v={'format':'RF Studio Multi Plot','version':2,'data':[{'name':'a.csv','sheets':[{'cols':['Hz','dB'],'rows':[[1e9,-2],[None,None],[2e9,-4]]}]}],'pages':[]}
    for i in range(2):v['pages'].append({'name':f'Page {i+1}','snapshot':{'format':'RF Studio Plot','version':1,'mode':'xy','settings':{'kind':'line'},'stores':{'xy':{'curves':[{'source':0,'sheet':0,'x':0,'y':1,'scale':1e9,'name':'S11','color':'#123456','width':2,'dash':'6 4'}],'markers':[{'curveIndex':0,'x':2,'y':-4,'id':1}]},'smith':{'curves':[],'markers':[]},'polar':{'curves':[],'markers':[]}}},'extras':{'lines':[{'axis':'y','value':-3}],'notes':[],'ratio':0}})
    raw=json.dumps(v).encode()
    with p.expect_download() as dl:p.locator('#legacy').set_input_files({'name':'old.rfplot.json','mimeType':'application/json','buffer':raw})
    data=dl.value.path().read_bytes();a=json.loads(data);assert len(a['plots'])==2 and a['plots'][0]['markers'][0]['index']==2;assert p.locator('.plot-card').count()==2;assert hashlib.sha256(raw).hexdigest() in p.locator('#status').inner_text();print('PASS: multi-page legacy XY migration, original hash, separate download')
    p.locator('#project').set_input_files({'name':'migrated.rfproject','mimeType':'application/json','buffer':data});confirm_project_replacement(p);p.wait_for_function("document.querySelector('#status').textContent.includes('專案完整性驗證通過')");assert p.locator('.plot-card').count()==2;assert '2.00000, -4.00000' in p.locator('.marker-list').first.inner_text();print('PASS: migrated project opened; exact marker retained')
    v['pages'][0]['snapshot']['mode']='invalid';p.locator('#legacy').set_input_files({'name':'bad.rfplot.json','mimeType':'application/json','buffer':json.dumps(v).encode()});p.wait_for_function("document.querySelector('#status').textContent.includes('舊工作區遷移失敗')");assert p.locator('.plot-card').count()==2;print('PASS: unsupported legacy mode rejected without replacing active project')
    p.fill('#exportWidth','1800');p.screenshot(path=str(root/'release/alpha08-preview.png'),full_page=True);resize(p,{'width':384,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors;print('PASS: mobile width; no page exceptions; IndexedDB not tested; crypto bridge only if unavailable');browser.close()
