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
  page.locator('[data-symbol="amplifier"]').click()
  assert page.locator('[data-canvas] svg svg').count()==1
  page.locator('[data-symbol="filter"]').click()
  page.locator('[data-symbol="load"]').click()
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
  tabs=page.locator('.plot-tabs button[data-nav-key^="plot:"]')
  while tabs.count()>1:
   before=tabs.count()
   tabs.last.click()
   chart=page.locator('.plot-card').first
   chart.locator('.plot-chart-tools summary').click()
   chart.get_by_role('button',name='刪除',exact=True).click()
   assert tabs.count()==before-1, name
  assert tabs.count()==1, name
  assert page.locator('.plot-tabs button[data-nav-key="all"]').count()==0, name
  assert page.locator('.plot-page-actions').count()==0, name
  page.locator('#addPlot').click()
  assert tabs.count()==2, name
  page.locator('.plot-tabs button[data-nav-key="all"]').click()
  assert page.locator('.plot-card').count()==2, name
  assert page.locator('.plot-page-actions').count()==0, name
  tabs.first.click()
  assert page.locator('.plot-page-actions').count()==1, name
  assert page.locator('[data-nav-key="previous"]').is_disabled(), name
  assert page.locator('[data-nav-key="next"]').is_enabled(), name
  tabs.last.click()
  assert page.locator('[data-nav-key="previous"]').is_enabled(), name
  assert page.locator('[data-nav-key="next"]').is_disabled(), name
  chart=page.locator('.plot-card').first
  chart.locator('.plot-chart-tools summary').click()
  chart.get_by_role('button',name='刪除',exact=True).click()
  assert tabs.count()==1, name
  assert page.locator('.plot-tabs button[data-nav-key="all"]').count()==0, name
  assert page.locator('.plot-page-actions').count()==0, name
  page.locator('.plot-tabs button[data-nav-key^="plot:"]').first.click()
  card=page.locator('.plot-card').first
  assert page.locator('.plot-card').count()==1
  assert 'plot-single' in (card.get_attribute('class') or '').split(), name
  tools=card.locator('.plot-chart-tools')
  summary=tools.locator('summary')
  assert not tools.evaluate('e=>e.open'), name
  assert not card.get_by_role('button',name='加入曲線',exact=True).is_visible()
  summary.focus()
  summary.press('Enter')
  assert tools.evaluate('e=>e.open'), name
  assert card.get_by_label('圖表類型').is_visible()
  summary.click()
  assert not tools.evaluate('e=>e.open'), name
  summary.click()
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
  if name=='mobile':
   assert edit.evaluate("e=>getComputedStyle(e).flexWrap==='nowrap' && getComputedStyle(e).overflowX==='auto'")
   assert edit.locator('button').first.bounding_box()['height'] >= 44
   assert card.locator('.plot-canvas > div > svg').first.evaluate("e=>getComputedStyle(e).maxHeight==='none'")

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
  assert not card.locator('select[aria-label="選取曲線屬性"]').count()
  canvas=card.locator('.plot-canvas')
  inspector=card.locator('.plot-inspector')
  assert 'plot-single' in (card.get_attribute('class') or '').split(), name
  cb,ib=canvas.bounding_box(),inspector.bounding_box()
  assert cb and ib, (name,cb,ib)
  if name=='desktop':
   assert ib['x'] >= cb['x']+cb['width']-1 and abs(ib['y']-cb['y']) < 15, (name,cb,ib)
  else:
   assert ib['y'] >= cb['y']+cb['height']-1 and abs(cb['width']-ib['width']) <= 2, (name,cb,ib)
  advanced=inspector.locator('details').filter(has=page.locator('summary',has_text='名稱與匯出')).first
  assert not advanced.evaluate('e=>e.open'), name
  advanced.locator('summary').click()
  assert advanced.get_by_label('圖表名稱').is_visible()
  advanced.locator('summary').click()
  assert not advanced.get_by_label('圖表名稱').is_visible()
  single=card.locator('.plot-canvas > div > svg').first
  assert single.evaluate('s=>s.viewBox.baseVal.width')==(480 if name=='mobile' else 900)
  capture('plot-context-complete')
  # Two curves on independent Y ranges, using the real curve and axis controls.
  card.locator('.plot-chart-tools summary').click()
  card.get_by_role('button',name='加入曲線',exact=True).click()
  chart=card.locator('.plot-canvas > div > svg').first
  assert chart.evaluate('s=>s.viewBox.baseVal.width')==(480 if name=='mobile' else 900)
  g=chart.locator('[data-plot-curve="1"]').first.locator('path[stroke]').first
  g.scroll_into_view_if_needed()
  # The second curve may overlap the first, so select it from the legend.
  curves=card.locator('.plot-inspector > details').filter(has=page.locator('summary',has_text='曲線設定')).first
  curves.locator(':scope > summary').click()
  manage=curves.locator('details').first
  manage.locator('summary').click()
  manage.locator('button').nth(1).click()
  card.locator('select[aria-label="Y 軸位置"]:visible').select_option('right')
  chart=card.locator('.plot-canvas > div > svg').first
  expected=480 if name=='mobile' else 900
  assert chart.evaluate('s=>s.viewBox.baseVal.width')==expected
  assert chart.locator('[data-plot-edit="right"]').count()==(4 if name=='mobile' else 6)
  if name=='mobile':
   # Resize within the compact breakpoint and hit the second trace via the new CTM.
   page.set_viewport_size(dict(width=360,height=844))
  sample=chart.locator('[data-plot-curve="1"] path[stroke]').first
  sample.scroll_into_view_if_needed()
  hit=sample.evaluate("""path=>{
   const matrix=path.getScreenCTM(),len=path.getTotalLength();
   for(let i=1;i<40;i++){
    const p=path.getPointAtLength(len*i/40).matrixTransform(matrix);
    if(document.elementFromPoint(p.x,p.y)?.closest('[data-plot-curve]')===path.closest('[data-plot-curve]'))return {x:p.x,y:p.y};
   }throw Error('No visible right-axis trace hit');
  }""")
  (page.touchscreen.tap if name=='mobile' else page.mouse.click)(hit['x'],hit['y'])
  assert card.locator('.trace-selection').is_visible()
  card.get_by_role('button',name='完成',exact=True).click()
  capture('plot-dual-y')
  page.close()
 browser.close()
 assert not issues,issues
