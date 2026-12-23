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
  page=browser.new_page(viewport=dict(width=w,height=h),has_touch=name=='mobile')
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
  assert page.locator('[data-canvas]').bounding_box()['y'] < h/2
  assert not page.locator('#rfVisioPanel select:visible').count()
  library=page.locator('.drawing-library-toggle')
  palette=page.locator('.drawing-palette')
  assert not palette.is_visible()
  library.click()
  assert palette.is_visible() and library.get_attribute('aria-expanded')=='true'
  page.locator('[data-symbol="amplifier"]').click()
  if name=='mobile':
   assert not palette.is_visible()
   library.click()
  assert page.locator('[data-canvas] svg svg').count()==1
  page.locator('[data-symbol="filter"]').click()
  if name=='mobile':library.click()
  page.locator('[data-symbol="load"]').click()
  if name=='desktop':library.click()
  assert not palette.is_visible() and library.get_attribute('aria-expanded')=='false'
  capture('compact-library')
  assert page.locator('[data-canvas] svg svg').count()==3
  quick=page.locator('.drawing-selection')
  assert quick.is_visible()
  width=quick.locator('input')
  previous=width.input_value()
  width.fill('3.5');width.press('Tab')
  assert page.locator('[data-prop="strokeWidth"]').input_value()=='3.5'
  page.locator('[data-undo]').click()
  assert page.locator('[data-prop="strokeWidth"]').input_value()==previous
  page.locator('[data-redo]').click()
  quick.locator('[data-ink="#008477"]').click()
  assert page.locator('[data-prop="stroke"]').input_value()=='#008477'
  quick.get_by_role('button',name='右轉90°',exact=True).click()
  assert page.locator('[data-angle]').input_value()=='90'
  page.locator('[data-undo]').click()
  assert page.locator('[data-angle]').input_value()=='0'
  inspector=page.locator('.drawing-context-inspector')
  assert inspector.is_visible() and not inspector.locator('[data-context-prop="opacity"]').is_visible()
  assert inspector.locator('[data-context-prop="strokeWidth"]').count()==0
  inspector.locator('summary').click()
  opacity=inspector.locator('[data-context-prop="opacity"]')
  assert opacity.is_visible()
  opacity.fill('0.5');opacity.press('Tab')
  assert page.locator('[data-prop="opacity"]').input_value()=='0.5'
  page.locator('[data-undo]').click()
  assert opacity.input_value()=='1'
  if name=='mobile':
   stage=page.locator('.drawing-stage-tools')
   assert stage.evaluate("e=>getComputedStyle(e).position")=='sticky'
   assert page.locator('[data-canvas]').bounding_box()['height'] <= h*0.35
   stage.scroll_into_view_if_needed()
  capture('drawing-context')
  inspector.locator('summary').click()
  assert not opacity.is_visible()
  capture('drawing')
  quick.get_by_role('button',name='取消選取',exact=True).click()
  assert not quick.is_visible() and not inspector.is_visible()
  capture('drawing-cleared')
  page.locator('.drawing-tools').click()
  assert page.locator('[data-png]').is_visible()
  page.locator('.drawing-tools').click()
  # Select a real imported connection, then open its routing tools from
  # the compact inspector without changing selection.
  import json
  fixture={'version':1,'shapes':[dict(id='a',kind='source',x=20,y=40,width=80,height=60,label='A'),dict(id='b',kind='load',x=240,y=40,width=80,height=60,label='B')],'connectors':[{'id':'ab','from':{'shapeId':'a','portId':'out'},'to':{'shapeId':'b','portId':'in'},'bends':[]}]}
  panel=page.locator('#rfVisioPanel')
  panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='context.rfdiagram',mimeType='application/json',buffer=json.dumps(fixture).encode()))
  page.locator('.drawing-tools').click()
  wire=panel.locator('[data-wirepick]')
  page.wait_for_function("document.querySelector('[data-wirepick] option[value=ab]')")
  wire.select_option('ab')
  page.locator('.drawing-tools').click()
  assert quick.is_visible()
  capture('wire-context')
  quick.get_by_text('折點編輯',exact=True).click()
  bend=quick.get_by_role('textbox',name='快速折點座標')
  bend.fill('140,70\n180,70')
  quick.get_by_role('button',name='套用折點',exact=True).click()
  assert panel.locator('[data-bends]').input_value()=='140,70\n180,70'
  assert not panel.locator('[data-png]').is_visible()
  quick.get_by_text('折點編輯',exact=True).click()
  capture('context-bends')
  quick.get_by_role('button',name='自動路徑',exact=True).click()
  assert panel.locator('[data-bends]').input_value()==''

  quick.get_by_role('button',name='路徑與折點工具',exact=True).click()
  assert wire.is_visible() and wire.input_value()=='ab'
  assert panel.locator('[data-png]').is_visible()
  page.locator('.drawing-tools').click()
  assert quick.is_visible()
  quick.get_by_role('button',name='取消選取',exact=True).click()
  assert not quick.is_visible()

  page.locator('a[href="#dataTools"]').first.click()
  page.locator('.start-tasks button').first.click()
  page.wait_for_function("document.querySelector('#chart svg') && !document.querySelector('#dataTools').inert")
  capture('loaded')
  assert page.locator('#chart').bounding_box()['y'] < h*0.75
  page.locator('.work-nav a[href="#rfAnalysisPanel"]').click()
  page.locator('.analysis-launch [data-tool="1"]').click()
  capture('solt')
  assert not page.locator('#soltVerifyGrid').is_visible()
  page.locator('.show-advanced').click()
  assert page.locator('#soltVerifyGrid').is_visible()
  page.locator('.show-advanced').click()
  assert not page.locator('#trlDut').is_visible()
  assert not page.locator('.solt-setup select:visible').count()
  page.locator('.setup-mode button[data-value="ideal"]').click()
  assert page.locator('#soltStandardMode').input_value()=='ideal'
  page.locator('.setup-file[aria-label="獨立 DUT"] button').click()
  page.locator('.source-choices button').first.click()
  assert page.locator('#soltDut').input_value()
  page.locator('.setup-mode button[data-value="separate"]').click()
  assert page.locator('#soltMeasuredShortField').evaluate('e=>e.hidden')
  page.locator('.analysis-launch [data-tool="0"]').click()
  assert page.locator('#analysisRenormZ').is_visible() and page.locator('#analysisKind').is_visible()
  page.locator('.work-nav a[href="#plotWorkspace"]').click()
  page.locator('#addPlot').click()
  card=page.locator('.plot-card').first
  card.get_by_role('button',name='加入曲線',exact=True).click()
  stroke=card.locator('[data-plot-curve] path[stroke]').first
  stroke.scroll_into_view_if_needed()
  hit=stroke.evaluate("""path=>{
   const matrix=path.getScreenCTM(),len=path.getTotalLength();
   for(let i=1;i<40;i++){
    const point=path.getPointAtLength(len*i/40).matrixTransform(matrix);
    const target=document.elementFromPoint(point.x,point.y);
    if(target?.closest('[data-plot-curve]')===path.closest('[data-plot-curve]'))return {x:point.x,y:point.y};
   }
   throw Error('No visible plotted stroke can receive pointer input');
  }""")
  (page.touchscreen.tap if name=='mobile' else page.mouse.click)(hit['x'],hit['y'])
  edit=card.locator('.trace-selection')
  assert edit.is_visible() and not card.locator('.plot-inspector').is_visible()
  edit.locator('[data-ink="#008477"]').click()
  assert card.get_by_label('曲線顏色',exact=True).first.input_value()=='#008477'
  edit.locator('[data-pattern="1"]').click()
  edit.locator('input').fill('3.5');edit.locator('input').press('Tab')
  assert card.get_by_label('曲線線寬',exact=True).first.input_value()=='3.5'
  edit.get_by_role('button',name='資料點',exact=True).click()
  card.evaluate("c=>c.scrollIntoView({block:'start'})")
  capture('trace')
  edit.get_by_role('button',name='完成',exact=True).click()
  assert card.locator('.plot-inspector').is_visible()
  page.close()
 browser.close()
 assert not issues,issues
