"""Inspector layout and independently selectable raw Sij data."""
from pathlib import Path
from panes import resize
from playwright.sync_api import sync_playwright
import hashlib,json
root=Path(__file__).resolve().parents[2]
html=(root/'release/RF_Studio_R2_M1_preview.html').read_text()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(viewport={'width':1366,'height':1000},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.expose_function('testHash',lambda v:list(hashlib.sha256(bytes(v)).digest()));p.evaluate("if(!crypto.subtle) Object.defineProperty(crypto,'subtle',{value:{digest:async(_,b)=>new Uint8Array(await window.testHash(Array.from(new Uint8Array(b)))).buffer}})");p.set_content(html)
 p.click('#demo');p.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 d=p.locator('#sourceDetail');d.locator('details.source-preview > summary').click();d.get_by_label('預覽輸出埠').select_option(label='2');d.locator('th').nth(1).wait_for();p.wait_for_function("document.querySelector('#sourceDetail th:nth-child(2)').textContent==='S21 實部'");assert d.locator('th').all_text_contents()==['頻率 (Hz)','S21 實部','S21 虛部'];assert d.locator('tbody tr').first.locator('td').all_text_contents()==['1000000000','0.8','0'];d.get_by_label('預覽輸入埠').select_option(label='2');assert d.locator('th').nth(1).inner_text()=='S22 實部';assert p.locator('#param').input_value()=='0,0';print('PASS: independent S21/S22 raw preview and correct port order')
 p.click('#addPlot');c=p.locator('.plot-card').first;c.get_by_role('button',name='加入曲線').click();p.select_option('#param','1,0');c.get_by_role('button',name='加入曲線').click();assert d.get_by_label('預覽輸出埠').input_value()=='1';assert d.get_by_label('預覽輸入埠').input_value()=='1'
 deps=d.locator('.source-dependencies');deps.locator('summary').click();assert len(deps.locator('li').all_text_contents())==2;assert 'S2,1' in deps.locator('li').nth(1).inner_text();print('PASS: named source dependency list')
 svg=c.locator('svg').evaluate('(n)=>n.outerHTML');p.locator('[data-nav-key^="plot:"]').first.click();assert c.locator('svg').evaluate('(n)=>n.outerHTML')==svg
 aside=c.locator('.plot-inspector');assert aside.count()==1 and aside.get_by_label('曲線名稱',exact=True).count()==2
 assert aside.bounding_box()['x']>=c.locator('.plot-canvas').bounding_box()['x']+c.locator('.plot-canvas').bounding_box()['width']-1
 print('PASS: selected plot uses a single inspector on the right, no SVG geometry changes')
 aside.get_by_text('圖表屬性與註解',exact=True).click();aside.locator('input[placeholder="自動下限"]').first.fill('4');aside.locator('input[placeholder="自動上限"]').first.fill('2');aside.get_by_role('button',name='套用設定').click();assert '錯誤' in p.locator('#status').inner_text();assert c.locator('svg').evaluate('(n)=>n.outerHTML')==svg
 aside.get_by_text('圖表屬性與註解',exact=True).click();aside.locator('details select').first.select_option('log');aside.get_by_role('button',name='套用設定').click();assert c.locator('svg').evaluate('(n)=>n.outerHTML')!=svg
 p.click('#undoPlot');assert c.locator('svg').evaluate('(n)=>n.outerHTML')==svg;p.click('#redoPlot');assert c.locator('svg').evaluate('(n)=>n.outerHTML')!=svg
 print('PASS: inspector rejects invalid bounds, valid edit and undo/redo')
 p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha19-preview.png'))
 for w in (320,384,600,768,1024,1366):
  resize(p,{'width':w,'height':844});assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
  canvas=c.locator('.plot-canvas').bounding_box();box=aside.bounding_box()
  # Inspector stacks under the chart on narrow screens and sits beside it on desktop widths.
  if w<=768:assert box['y']>=canvas['y']+canvas['height']-1,w
  if w==1366:assert box['x']>=canvas['x']+canvas['width']-1 and box['y']<canvas['y']+canvas['height'],w
 resize(p,{'width':384,'height':844});p.evaluate("document.getElementById('plotWorkspace').scrollIntoView({block:'start'})");p.screenshot(path=str(root/'release/alpha19-mobile.png'));aside.scroll_into_view_if_needed();p.screenshot(path=str(root/'release/alpha19-mobile-inspector.png'));assert not errors,errors
 print('PASS: six responsive widths, stacked mobile inspector, no uncaught page exceptions')
 b.close()
