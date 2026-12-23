from pathlib import Path
from panes import resize
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
p=root/'release/RF_Studio_R2_M1_preview.html'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']); page=b.new_page(viewport={'width':1366,'height':800},accept_downloads=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(p.read_text());page.click('#demo');page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析')");assert '75 Ω' in page.locator('#info').inner_text();page.select_option('#param','1,0');assert 'S2,1' in page.locator('#title').inner_text();page.select_option('#mode','re');assert page.locator('#chart svg').count()==1;page.screenshot(path=str(root/'release/preview.png'));print(page.locator('#status').inner_text());
 with page.expect_download() as dl:page.click('#export')
 assert dl.value.suggested_filename=='rf-chart.svg';print('SVG download passed')
 page.locator('#file').set_input_files({'name':'test.s1p','mimeType':'text/plain','buffer':b'# RI MHz\n1 .3 .4\n2 .1 0'});page.wait_for_function("document.querySelector('#info').textContent.includes('1 埠')");resize(page,{'width':384,'height':800});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');print('file import and mobile width passed; errors:',errors);assert not errors;b.close()
