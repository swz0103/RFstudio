"""Long titles are contained within the tab strip; selected tabs stay visible."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    p=browser.new_page(viewport={'width':320,'height':844});errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_content((root/'release/RF_Studio_R2_M1_preview.html').read_text())
    p.get_by_role('link',name='圖表工作區').click()
    assert p.locator('#plotWorkspace').is_visible() and not p.locator('#batchFormat').is_visible()
    p.click('#addPlot');p.locator('[data-nav-key^="plot:"]').first.click()
    name=p.locator('.plot-card').get_by_label('圖表名稱');name.fill('長圖表名稱測試'*30);name.press('Tab')
    for _ in range(8):p.click('#addPlot')
    assert p.locator('.plot-card').count()==1
    assert p.locator('[data-nav-key^="plot:"]').count()==9
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert p.evaluate('''()=>{const group=document.querySelector('.plot-tabs'),item=group.querySelector('[aria-pressed=true]');const a=group.getBoundingClientRect(),b=item.getBoundingClientRect();return group.scrollWidth>group.clientWidth&&b.right<=a.right+1&&b.left>=a.left-1}''')
    p.locator('[data-nav-key=all]').click();assert p.locator('.plot-card').count()==9
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors,errors
    print('PASS: 9 plot pages, long title, 320px strip overflow contained and selected page visible')
    browser.close()
