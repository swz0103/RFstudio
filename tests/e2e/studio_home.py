"""Real desktop and mobile UI, including the empty -> imported state."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
out=root/'release/studio-interface'
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch()
 issues=[]
 for name,w,h in [('desktop',1440,900),('mobile',390,844)]:
  page=browser.new_page(viewport=dict(width=w,height=h))
  page.set_default_timeout(5500)
  page.on('pageerror',lambda e:issues.append(str(e)))
  page.goto((root/'release/RF_Studio_R2_M1_preview.html').as_uri())
  def capture(phase):
   page.evaluate('document.fonts.ready')
   page.screenshot(path=out/(name+'-'+phase+'.png'))
   overflow=page.evaluate('document.documentElement.scrollWidth-innerWidth')
   print(name,phase,'overflow',overflow,'selects',page.locator('select:visible').count(),issues,flush=True)
   if overflow>1:issues.append((name,phase,overflow))
  capture('start')
  assert not page.locator('select:visible').count(),issues
  page.locator('.start-tasks button').nth(1).click()
  capture('analysis')
  assert page.locator('.analysis-hint').is_visible()
  page.locator('.analysis-launch [data-tool="2"]').click()
  assert 'TRL' in page.locator('.analysis-hint').inner_text()
  page.locator('.analysis-launch [data-tool="6"]').click()
  capture('designer')
  page.locator('a[href="#dataTools"]').first.click()
  page.locator('.start-tasks button').last.click()
  capture('visio')
  page.locator('a[href="#dataTools"]').first.click()
  page.locator('.start-tasks button').first.click()
  page.wait_for_function("document.querySelector('#chart svg') && !document.querySelector('#dataTools').inert")
  capture('loaded')
  page.locator('.work-nav a[href="#rfAnalysisPanel"]').click()
  page.locator('.analysis-launch [data-tool="1"]').click()
  capture('solt')
  assert page.locator('#soltDut').is_visible() and not page.locator('#trlDut').is_visible()
  page.close()
 browser.close()
 assert not issues,issues
