"""Workspace navigation, responsive layout and keyboard access regression."""
from pathlib import Path
from panes import resize
from playwright.sync_api import sync_playwright
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
assert '__STYLES__' not in html and '__VERSION_LABEL__' not in html
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page(viewport={'width':1366,'height':1000},accept_downloads=True)
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.expose_function('testHash',lambda values:list(hashlib.sha256(bytes(values)).digest()))
    p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})")
    p.set_content(html)
    assert p.locator('.version').inner_text()=='R2 · Alpha 0.'+json.loads((root/'package.json').read_text())['version'].split('.')[-1]
    assert p.evaluate("new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size===document.querySelectorAll('[id]').length")
    # Wide screens start with the icon rail; the toggle expands it and collapses it back.
    toggle=p.locator('#navToggle');assert toggle.get_attribute('aria-expanded')=='false';w=p.locator('.work-nav').bounding_box()['width'];toggle.focus();p.keyboard.press('Enter');assert toggle.get_attribute('aria-expanded')=='true';assert p.locator('.work-nav').bounding_box()['width']>w
    p.keyboard.press('Enter');assert toggle.get_attribute('aria-expanded')=='false';assert p.locator('.work-nav').bounding_box()['width']==w
    p.get_by_role('link',name='圖表工作區').click();assert p.evaluate("document.activeElement.id==='plotWorkspace'")
    p.get_by_role('link',name='資料與專案').click();assert p.evaluate("document.activeElement.id==='dataTools'")
    p.locator('#file').focus();assert p.evaluate("document.activeElement.id==='file'")
    print('PASS: standalone version, unique IDs, keyboard collapse, real navigation and file input focus')
    p.locator('#file').set_input_files({'name':'test.csv','mimeType':'text/csv','buffer':b'Pin,Pout\n1,10\n2,15\n3,20\n'})
    p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    p.click('#addPlot');p.locator('.plot-card').first.get_by_role('button',name='加入曲線').click()
    assert p.locator('.plot-card svg').count()==1
    assert p.locator('#treeSourceCount').inner_text()=='1' and p.locator('#treePlotCount').inner_text()=='1'
    assert p.locator('#treeSources .tree-item[aria-pressed=true]').inner_text()=='test.csv'
    # The project tree belongs to the expanded rail.
    toggle.click()
    p.locator('#treePlots .tree-item').last.click()
    assert p.locator('#treePlots .tree-item').last.get_attribute('aria-pressed')=='true'
    assert p.locator('.plot-card.plot-single').count()==1
    p.locator('#dataPaneToggle').click()
    assert p.locator('#dataPaneToggle').get_attribute('aria-expanded')=='false'
    assert not p.locator('#sourceManager').is_visible() and not p.locator('#previewPanel').is_visible()
    assert p.locator('.plot-card svg').count()==1
    p.locator('#treeSources .tree-item').click()
    assert p.locator('#dataPaneToggle').get_attribute('aria-expanded')=='true'
    assert p.locator('#previewPanel').is_visible()
    p.locator('#treePlots .tree-item').first.click()
    assert p.locator('#treePlots .tree-item').first.get_attribute('aria-pressed')=='true'
    assert p.locator('.plot-card.plot-single').count()==0
    toggle.click()
    print('PASS: committed project tree, focus workspace, source navigation and overview')
    p.evaluate('window.scrollTo(0,0)');p.screenshot(path=str(root/'release/alpha16-preview.png'),full_page=False)
    for width in (320,384,600,768,1024,1366):
        resize(p,{'width':width,'height':800});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'overflow {width}'
    resize(p,{'width':384,'height':844});p.evaluate('window.scrollTo(0,0)');p.screenshot(path=str(root/'release/alpha16-mobile.png'),full_page=True)
    p.get_by_role('link',name='圖表工作區').click();assert p.evaluate("document.activeElement.id==='plotWorkspace'");assert p.locator('.plot-card svg').count()==1
    assert not errors,errors
    print('PASS: import and plot, 320/384/600/768/1024/1366 px no horizontal overflow, mobile navigation, no page exceptions')
    browser.close()
