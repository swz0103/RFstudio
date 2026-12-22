"""UI roundtrip for RF drawing exact coordinates and array duplication."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError
root=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM') or None)
 page=browser.new_page(accept_downloads=True)
 page.goto((root/'release/RF_Studio_R2_M1_preview.html').as_uri())
 page.get_by_role('link',name='RF Visio',exact=True).click()
 panel=page.locator('#rfVisioPanel')
 panel.locator('.drawing-tools').click()
 panel.get_by_label('RF 元件',exact=True).select_option('amplifier')
 panel.locator('[data-add]').click();panel.locator('[data-add]').click();panel.locator('[data-all]').click();panel.locator('[data-group]').click()
 def save():
  fallback=page.locator('#downloadFallbackLink')
  old=fallback.get_attribute('href')
  try:
   with page.expect_download(timeout=5000) as event:panel.locator('[data-save]').click()
   downloaded=event.value
  except PlaywrightTimeoutError:
   # Chromium may throttle repeated programmatic downloads. Exercise the
   # existing visible, user-activated fallback, never read a stale file.
   assert fallback.is_visible() and fallback.get_attribute('href')!=old
   assert fallback.get_attribute('download')=='drawing.rfdiagram'
   with page.expect_download(timeout=30000) as event:fallback.click()
   downloaded=event.value
  data=json.loads(Path(downloaded.path()).read_text())
  page.locator('#downloadFallbackClose').click()
  return data
 before=save();assert len(before['shapes'])==2
 panel.get_by_label('位置基準點').select_option('center')
 panel.get_by_role('button',name='讀取目前位置').click()
 x=float(panel.get_by_label('目標 X').input_value());y=float(panel.get_by_label('目標 Y').input_value())
 panel.get_by_label('目標 X').fill(str(x+75));panel.get_by_label('目標 Y').fill(str(y+20))
 panel.get_by_role('button',name='移至指定座標').click()
 moved=save();assert all(b['x']==a['x']+75 and b['y']==a['y']+20 for a,b in zip(before['shapes'],moved['shapes']))
 panel.locator('[data-undo]').click();assert save()==before
 panel.locator('[data-redo]').click();assert save()==moved
 panel.locator('[data-all]').click()
 panel.get_by_label('目標 X').fill('0');panel.get_by_label('目標 Y').fill('0')
 panel.get_by_label('旋轉角度（度）').fill('90')
 panel.get_by_label('自訂變換中心（使用上方座標）').check()
 panel.get_by_role('button',name='繞基準點旋轉').click()
 turned=save()
 for a,b in zip(moved['shapes'],turned['shapes']):
  assert abs(b['x']+b['width']/2+(a['y']+a['height']/2))<1e-8
  assert abs(b['y']+b['height']/2-(a['x']+a['width']/2))<1e-8
  assert b['rotation']==90
 panel.locator('[data-undo]').click();assert save()==moved
 panel.locator('[data-all]').click()
 panel.get_by_label('目標 X',exact=True).fill('0');panel.get_by_label('目標 Y',exact=True).fill('0')
 panel.get_by_label('基準點縮放（%）').fill('200')
 panel.get_by_role('button',name='繞基準點等比例縮放').click()
 scaled=save()
 for a,b in zip(moved['shapes'],scaled['shapes']):
  assert all(abs(b[k]-2*a[k])<1e-8 for k in ['x','y','width','height'])
 panel.get_by_role('button',name='基準點左右鏡射').click();mirrored=save()
 for a,b in zip(scaled['shapes'],mirrored['shapes']):assert abs(b['x']+a['x']+a['width'])<1e-8 and b['flipX']
 panel.locator('[data-undo]').click();assert save()==scaled
 panel.locator('[data-undo]').click();assert save()==moved
 panel.locator('[data-all]').click()
 panel.get_by_text('陣列複製',exact=True).click()
 panel.get_by_label('列數（含原件）').fill('2');panel.get_by_label('欄數（含原件）').fill('3')
 panel.get_by_role('button',name='建立陣列').click();array=save();assert len(array['shapes'])==12
 panel.locator('[data-undo]').click();assert save()==moved
 panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='position.rfdiagram',mimeType='application/json',buffer=json.dumps(array).encode()))
 page.wait_for_function("document.querySelectorAll('#rfVisioPanel [data-canvas] svg svg').length===12",timeout=10000)
 reopened=save();assert reopened==array
 # Replace a connected three-port symbol without invalidating wire IDs.
 fixture={'version':1,'shapes':[dict(id='split',kind='splitter',x=30,y=20,width=80,height=60,label='Splitter'),dict(id='a',kind='amplifier',x=250,y=10,width=80,height=60,label='A'),dict(id='b',kind='amplifier',x=250,y=100,width=80,height=60,label='B')],'connectors':[dict(id='w1',from_={'shapeId':'split','portId':'out1'},to={'shapeId':'a','portId':'in'},bends=[dict(x=180,y=35)]),dict(id='w2',from_={'shapeId':'split','portId':'out2'},to={'shapeId':'b','portId':'in'},bends=[dict(x=180,y=65)])]}
 for w in fixture['connectors']:w['from']=w.pop('from_')
 panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='swap.rfdiagram',mimeType='application/json',buffer=json.dumps(fixture).encode()))
 page.wait_for_function("document.querySelectorAll('#rfVisioPanel [data-canvas] svg svg').length===3")
 before=save()
 panel.locator('[data-objects]').get_by_role('button',name='splitter ·',exact=False).click()
 panel.get_by_label('替換成 RF 元件').select_option('coupler')
 panel.get_by_role('button',name='載入選取元件連接埠').click()
 panel.get_by_label('原連接埠 out1 的新連接埠').select_option('out')
 panel.get_by_label('原連接埠 out2 的新連接埠').select_option('coupled')
 panel.get_by_role('button',name='替換元件',exact=True).click()
 swapped=save();assert swapped['shapes'][0]['kind']=='coupler'
 assert [w['id'] for w in swapped['connectors']]==['w1','w2']
 assert [w['from']['portId'] for w in swapped['connectors']]==['out','coupled']
 assert [w['bends'] for w in swapped['connectors']]==[w['bends'] for w in before['connectors']]
 panel.locator('[data-undo]').click();assert save()==before
 print('RF Visio connected component replacement with explicit remapping PASS')
 # Connected topology follows connector direction, without altering the drawing.
 panel.locator('[data-objects]').get_by_role('button',name='splitter ·',exact=False).click()
 panel.locator('[data-downstream]').click()
 assert panel.locator('[data-objects] button').filter(has_text='✓').count()==3
 panel.locator('[data-objects]').get_by_role('button',name='amplifier ·',exact=False).first.click()
 panel.locator('[data-upstream]').click()
 assert panel.locator('[data-objects] button').filter(has_text='✓').count()==2
 panel.locator('[data-connected]').click()
 assert panel.locator('[data-objects] button').filter(has_text='✓').count()==3
 assert save()==before

 # Batch dynamic routing preserves topology and commits one undo operation.
 panel.locator('[data-all]').click()
 panel.locator('#visioBatchRouteClearance').fill('8');panel.locator('#visioBatchRouteDynamic').check()
 panel.locator('#visioBatchRouteRun').click();routed=save()
 assert routed['shapes']==before['shapes']
 assert all(w['autoRouteClearance']==8 for w in routed['connectors'])
 assert [(w['id'],w['from'],w['to']) for w in routed['connectors']]==[(w['id'],w['from'],w['to']) for w in before['connectors']]
 panel.locator('[data-undo]').click();assert save()==before
 # One-time wire clearance detours around an unrelated visible connection.
 fixture={'version':1,'shapes':[dict(id='left',kind='source',x=0,y=90,width=20,height=20,label='Left'),dict(id='right',kind='load',x=200,y=90,width=20,height=20,label='Right'),dict(id='top',kind='filter',x=100,y=0,width=20,height=20,label='Top',rotation=90),dict(id='bottom',kind='filter',x=100,y=180,width=20,height=20,label='Bottom',rotation=90)],'connectors':[{'id':'horizontal','from':{'shapeId':'left','portId':'out'},'to':{'shapeId':'right','portId':'in'}},{'id':'vertical','from':{'shapeId':'top','portId':'out'},'to':{'shapeId':'bottom','portId':'in'}}]}
 panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='wire-clearance.rfdiagram',mimeType='application/json',buffer=json.dumps(fixture).encode()))
 page.wait_for_function("Array.from(document.querySelectorAll('#rfVisioPanel [data-objects] input')).some(el=>el.value==='Bottom')")
 wire_before=save()
 panel.locator('[data-objects]').get_by_role('button',name='source ·',exact=False).click()
 panel.locator('[data-objects]').get_by_role('button',name='load ·',exact=False).click(modifiers=['Control'])
 panel.locator('#visioBatchRouteDynamic').uncheck();panel.locator('#visioBatchRouteAvoidWires').check();panel.locator('#visioBatchRouteClearance').fill('4')
 panel.locator('#visioBatchRouteRun').click();wire_after=save()
 assert wire_after['shapes']==wire_before['shapes'] and wire_after['connectors'][1]==wire_before['connectors'][1]
 assert len(wire_after['connectors'][0]['bends'])>=2 and 'autoRouteClearance' not in wire_after['connectors'][0]
 panel.locator('[data-undo]').click();assert save()==wire_before
 panel.locator('#visioBatchRouteDynamic').check()
 panel.locator('#visioBatchRouteRun').click();dynamic_wire=save()
 assert dynamic_wire['connectors'][0]['autoRouteAvoidWires'] is True and dynamic_wire['connectors'][0]['autoRouteClearance']==4
 panel.locator('[data-undo]').click();assert save()==wire_before
 # Joint route: both old crossing paths are replaced in a single transaction.
 panel.locator('[data-all]').click()
 panel.locator('#visioBatchRouteRun').click();joint=save()
 assert all(w['autoRouteAvoidWires'] is True and w['autoRouteClearance']==4 for w in joint['connectors'])
 assert joint['shapes']==wire_before['shapes'] and any(len(w['bends'])>=2 for w in joint['connectors'])
 panel.locator('[data-undo]').click();assert save()==wire_before
 panel.locator('#visioBatchRouteDynamic').uncheck();panel.locator('#visioBatchRouteAvoidWires').uncheck()
 # The last selected shape is the interior, locked distribution anchor.
 fixture={'version':1,'shapes':[dict(id='l',kind='amplifier',x=0,y=20,width=20,height=20,label='L'),dict(id='r',kind='amplifier',x=260,y=20,width=20,height=20,label='R'),dict(id='key',kind='amplifier',x=150,y=20,width=30,height=20,label='Key',locked=True)],'connectors':[]}
 panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='anchored-distribution.rfdiagram',mimeType='application/json',buffer=json.dumps(fixture).encode()))
 page.wait_for_function("Array.from(document.querySelectorAll('#rfVisioPanel [data-objects] input')).some(el=>el.value==='Key')")
 anchor_before=save();panel.locator('[data-all]').click()
 panel.locator('[data-alignreference]').check();panel.locator('[data-exactspacing]').fill('20')
 panel.locator('[data-horizontal]').click()
 arr=save();xs={s['id']:s['x'] for s in arr['shapes']};assert xs=={'l':110,'r':200,'key':150},xs
 panel.locator('[data-undo]').click();assert save()==anchor_before

 # Existing selection, not array duplication: document row-major order.
 grid={'version':1,'shapes':[dict(id='a',kind='amplifier',x=10,y=20,width=40,height=20,label='GA'),dict(id='b',kind='amplifier',x=200,y=160,width=20,height=40,label='GB'),dict(id='c',kind='amplifier',x=90,y=80,width=20,height=20,label='GC'),dict(id='d',kind='amplifier',x=280,y=50,width=30,height=10,label='GD')],'connectors':[]}
 panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='matrix.rfdiagram',mimeType='application/json',buffer=json.dumps(grid).encode()))
 page.wait_for_function("Array.from(document.querySelectorAll('#rfVisioPanel [data-objects] input')).some(el=>el.value==='GA')")
 grid_before=save();panel.locator('[data-all]').click()
 panel.get_by_text('既有物件矩陣排列',exact=True).click()
 panel.get_by_label('排列欄數').fill('2');panel.get_by_label('排列水平間隙').fill('10');panel.get_by_label('排列垂直間隙').fill('15')
 panel.get_by_role('button',name='矩陣排列選取物件').click()
 matrix=save();assert len(matrix['shapes'])==4
 assert {s['id']:(s['x'],s['y']) for s in matrix['shapes']}=={'a':(10,30),'b':(65,20),'c':(20,75),'d':(60,80)}
 panel.locator('[data-undo]').click();assert save()==grid_before
 panel.locator('[data-redo]').click();assert save()==matrix
 print('RF Visio existing-object matrix arrangement and history PASS')

 styled={'version':1,'shapes':[dict(id='a',kind='filter',x=10,y=20,width=40,height=20,label='SA'),dict(id='b',kind='filter',x=110,y=20,width=40,height=20,label='SB'),dict(id='c',kind='filter',x=210,y=20,width=40,height=20,label='SC')],'connectors':[dict(id='ab',from_={'shapeId':'a','portId':'out'},to={'shapeId':'b','portId':'in'},bends=[]),dict(id='bc',from_={'shapeId':'b','portId':'out'},to={'shapeId':'c','portId':'in'},bends=[])]}
 for w in styled['connectors']:w['from']=w.pop('from_')
 panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='batch-style.rfdiagram',mimeType='application/json',buffer=json.dumps(styled).encode()))
 page.wait_for_function("Array.from(document.querySelectorAll('#rfVisioPanel [data-objects] input')).some(el=>el.value==='SA')")
 style_before=save();panel.locator('[data-all]').click()
 panel.locator('#visioBatchStyleWidth').fill('4.5');panel.locator('#visioBatchStyleType').select_option('dash');panel.locator('#visioBatchStyleEndArrow').select_option('yes');panel.locator('#visioBatchStyleRun').click()
 styled_after=save();assert styled_after['shapes']==style_before['shapes'];assert all(w['style']['strokeWidth']==4.5 and w['style']['lineType']=='dash' and w['style']['endArrow'] for w in styled_after['connectors'])
 panel.locator('[data-undo]').click();assert save()==style_before
 panel.locator('[data-redo]').click();assert save()==styled_after
 print('RF Visio atomic batch connection style and Undo/Redo PASS')
 panel.locator('[data-all]').click();panel.locator('#visioReverseKeepArrows').check();panel.locator('#visioReverseRun').click()
 reversed_doc=save();assert reversed_doc['shapes']==styled_after['shapes']
 for old,new in zip(styled_after['connectors'],reversed_doc['connectors']):
  assert old['from']==new['to'] and old['to']==new['from'] and old['bends']==list(reversed(new['bends']))
  assert new['style']['startArrow'] and not new['style']['endArrow'] and new['style']['strokeWidth']==4.5
 panel.locator('[data-undo]').click();assert save()==styled_after
 panel.locator('[data-redo]').click();assert save()==reversed_doc
 panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='reversed.rfdiagram',mimeType='application/json',buffer=json.dumps(reversed_doc).encode()))
 page.wait_for_function("Array.from(document.querySelectorAll('#rfVisioPanel [data-objects] input')).some(el=>el.value==='SA')")
 assert save()==reversed_doc
 print('RF Visio batch directed connectivity reversal, arrows, undo/redo and roundtrip PASS')
 # Copy only a selected source network into an already existing destination.
 source_page=panel.locator('[data-pagepick]').input_value()
 panel.locator('[data-pageadd]').click();dest_page=panel.locator('[data-pagepick]').input_value()
 panel.locator('[data-add]').click();dest_before=save()
 panel.locator('[data-pagepick]').select_option(source_page);assert save()==reversed_doc
 panel.locator('[data-all]').click();panel.locator('#visioCrossPageTarget').select_option(dest_page)
 panel.locator('#visioCrossPageAnchor').select_option('top-left');panel.locator('#visioCrossPageX').fill('400');panel.locator('#visioCrossPageY').fill('180')
 panel.locator('#visioCrossPageRun').click();assert panel.locator('[data-pagepick]').input_value()==dest_page
 cross=save();assert len(cross['shapes'])==len(dest_before['shapes'])+len(reversed_doc['shapes'])
 assert cross['shapes'][:len(dest_before['shapes'])]==dest_before['shapes']
 copied=cross['shapes'][len(dest_before['shapes']):];assert min(s['x'] for s in copied)==400 and min(s['y'] for s in copied)==180
 assert len(cross['connectors'])==len(reversed_doc['connectors']);source_ids={s['id'] for s in reversed_doc['shapes']};new_ids={s['id'] for s in copied}
 assert not (source_ids&new_ids) and all(w['from']['shapeId'] in new_ids and w['to']['shapeId'] in new_ids for w in cross['connectors'])
 panel.locator('[data-undo]').click();assert save()==dest_before
 panel.locator('[data-redo]').click();assert save()==cross
 panel.locator('[data-pagepick]').select_option(source_page);assert save()==reversed_doc
 panel.locator('[data-all]').click()
 panel.locator('#visioFlowLayout').evaluate("b=>{for(let p=b.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true}")
 panel.locator('#visioFlowLayout').click()
 flow=save();xs={v['id']:v['x'] for v in flow['shapes']}
 assert xs['c']<xs['b']<xs['a'] and flow['connectors']==reversed_doc['connectors']
 panel.locator('[data-undo]').click();assert save()==reversed_doc
 panel.locator('[data-pagepick]').select_option(dest_page);assert save()==cross
 print('RF Visio precise cross-page subnetwork copy, destination undo/redo and unchanged source PASS')



 # Crossed straight paths; only the two destinations are aligned vertically.
 branched=dict(version=1,shapes=[dict(id=name,kind='filter',label='Flow'+name,x=x,y=y,width=40,height=20) for name,x,y in [('a',10,10),('b',20,140),('c',250,10),('d',250,140)]],
  connectors=[{'id':a+b,'from':{'shapeId':a,'portId':'out'},'to':{'shapeId':b,'portId':'in'},'bends':[]} for a,b in [('a','d'),('b','c')]])
 def open_flow(doc):
  panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='flow.rfdiagram',mimeType='application/json',buffer=json.dumps(doc).encode()))
  page.wait_for_function("Array.from(document.querySelectorAll('#rfVisioPanel [data-objects] input')).some(el=>el.value==='Flowa')")
 open_flow(branched);prior=save();panel.locator('[data-all]').click()
 panel.locator('#visioUntangle').evaluate("b=>{for(let p=b.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true}")
 panel.locator('#visioInspectWires').click()
 assert '交叉' in panel.locator('#visioConflictList').inner_text()
 hit=panel.locator('[data-wire-inspection="cross"]')
 assert hit.locator('path').count()==2 and save()==prior
 assert abs(float(hit.locator('circle').get_attribute('cx'))-152.5641025641)<1e-6
 with page.expect_download() as dl:panel.locator('[data-svg]').click()
 assert b'data-wire-inspection' not in Path(dl.value.path()).read_bytes()
 page.locator('#downloadFallbackClose').click()
 panel.locator('#visioUntangle').click();clean=save()
 assert panel.locator('[data-wire-inspection]').count()==0
 assert clean['connectors']==prior['connectors'] and [s['y'] for s in clean['shapes']]==[10,140,140,10]
 panel.locator('[data-all]').click();panel.locator('#visioUntangle').click();assert save()==clean
 panel.locator('[data-undo]').click();assert save()==prior
 open_flow(clean)
 page.wait_for_function("document.querySelector('#rfVisioPanel [data-canvas] svg')!==null")
 assert save()==clean
 for fmt in ['svg','png']:
  with page.expect_download() as dl:panel.locator('[data-'+fmt+']').click()
  content=Path(dl.value.path()).read_bytes()
  assert (b'Flowa' in content and b'Flowd' in content) if fmt=='svg' else content.startswith(b'\x89PNG')
  page.locator('#downloadFallbackClose').click()
 flat=json.loads(json.dumps(branched))
 for k,shape in enumerate(flat['shapes']):shape.update(y=20,x=[10,80,200,300][k])
 open_flow(flat)
 page.wait_for_function("document.querySelector('#rfVisioPanel [data-canvas] svg')!==null")
 assert save()['shapes'][1]['x']==80
 panel.locator('#visioInspectWires').click()
 assert '重疊' in panel.locator('#visioConflictList').inner_text()
 assert float(panel.locator('[data-wire-inspection="overlap"] circle').get_attribute('cx'))==160
 local=json.loads(json.dumps(branched))
 for k,shape in enumerate(local['shapes']):shape.update(x=[20,160,290,440][k],y=[160,60,260,160][k])
 local['connectors'][1]['bends']=[dict(x=245,y=70),dict(x=245,y=270)]
 open_flow(local);original=save()
 panel.locator('#visioInspectWires').click();panel.locator('#visioLocalPreview').click()
 assert panel.locator('[data-local-route="ad"]').count()==1 and save()==original
 panel.get_by_label('局部改線間距').fill('16')
 assert panel.locator('#visioLocalApply').is_disabled()
 panel.get_by_label('局部改線間距').fill('12');panel.locator('#visioLocalPreview').click()
 panel.locator('#visioLocalApply').click();routed=save()
 assert routed['shapes']==original['shapes'] and routed['connectors'][1]==original['connectors'][1]
 assert routed['connectors'][0]['bends']==[dict(x=60,y=48),dict(x=440,y=48)]
 panel.locator('[data-undo]').click();assert save()==original
 open_flow(routed);assert save()==routed
 panel.locator('#visioInspectWires').click();assert panel.locator('#visioConflictList').is_disabled()
 for fmt in ['svg','png']:
  with page.expect_download() as dl:panel.locator('[data-'+fmt+']').click()
  content=Path(dl.value.path()).read_bytes()
  assert (b'data-local-route' not in content and b'Flowa' in content) if fmt=='svg' else content.startswith(b'\x89PNG')
  page.locator('#downloadFallbackClose').click()
 multi=json.loads(json.dumps(local))
 duplicate=json.loads(json.dumps(local))
 for v in duplicate['shapes']:
  v['y']+=320;v['id']+='2';v['label']+='2'
 for w in duplicate['connectors']:
  w['id']+='2';w['from']['shapeId']+='2';w['to']['shapeId']+='2'
  for pt in w['bends']:pt['y']+=320
 multi['shapes']+=duplicate['shapes'];multi['connectors']+=duplicate['connectors']
 open_flow(multi);start_multi=save()
 panel.locator('#visioPairScan').click();checks=panel.locator('[data-conflict-pair]')
 assert checks.count()==2
 limit=panel.get_by_label('最大路徑增長百分比')
 limit.fill('-1');panel.locator('#visioPairPreview').click()
 assert panel.locator('#visioPairApply').is_disabled() and save()==start_multi
 limit.fill('0');panel.locator('#visioPairPreview').click()
 assert panel.locator('[data-batch-preview]').count()==0
 assert panel.locator('#visioPairApply').is_disabled() and save()==start_multi
 limit.fill('100000')
 checks.nth(1).uncheck();panel.locator('#visioPairPreview').click()
 assert panel.locator('[data-batch-preview]').count()==1 and save()==start_multi
 checks.nth(1).check();assert panel.locator('#visioPairApply').is_disabled()
 panel.locator('#visioPairPreview').click();assert panel.locator('[data-batch-preview]').count()==2
 assert panel.locator('[data-route-metric]').count()==2
 assert '中心線長度' in panel.locator('[data-route-metric]').first.inner_text()
 limit.fill('0');assert panel.locator('#visioPairApply').is_disabled() and save()==start_multi
 limit.fill('100000');panel.locator('#visioPairPreview').click()
 panel.locator('#visioPairApply').click();final_multi=save()
 assert final_multi['shapes']==start_multi['shapes']
 assert final_multi['connectors'][1::2]==start_multi['connectors'][1::2]
 panel.locator('#visioInspectWires').click();assert panel.locator('#visioConflictList').is_disabled()
 panel.locator('[data-undo]').click();assert save()==start_multi
 panel.locator('[data-redo]').click();assert save()==final_multi
 panel.locator('[data-undo]').click();assert save()==start_multi
 panel.locator('#visioPairScan').click()
 panel.get_by_label('最大路徑增長百分比').fill('100000')
 panel.locator('[data-conflict-pair]').evaluate_all('(els)=>els.forEach(e=>{if(!e.checked)e.click()})')
 panel.locator('#visioPairPreview').click();assert save()==start_multi
 panel.locator('#visioPairApply').click();assert save()==final_multi
 # Reverse document connector order: independent conflict groups must
 # produce identical geometry by wire ID, with no mutation during preview.
 reversed_multi=json.loads(json.dumps(start_multi))
 reversed_multi['connectors'].reverse()
 open_flow(reversed_multi);reversed_start=save()
 panel.locator('#visioPairScan').click()
 panel.get_by_label('最大路徑增長百分比').fill('100000')
 panel.locator('[data-conflict-pair]').evaluate_all('(els)=>els.forEach(e=>{if(!e.checked)e.click()})')
 panel.locator('#visioPairPreview').click();assert save()==reversed_start
 panel.locator('#visioPairApply').click();reversed_final=save()
 assert {w['id']:w for w in reversed_final['connectors']}=={w['id']:w for w in final_multi['connectors']}
 panel.locator('[data-undo]').click();assert save()==reversed_start
 panel.locator('[data-redo]').click();assert save()==reversed_final
 # Interacting conflict pairs: add a second manually routed obstacle
 # crossing the same automatic wire. Preview must remain transactional.
 interacting=json.loads(json.dumps(local))
 extra=json.loads(json.dumps(local['connectors'][1]))
 extra['id']='shared-obstacle'
 extra['bends']=[dict(x=265,y=70),dict(x=265,y=270)]
 interacting['connectors'].append(extra)
 open_flow(interacting);shared_start=save()
 panel.locator('#visioPairScan').click()
 assert panel.locator('[data-conflict-pair]').count()>=2
 panel.get_by_label('最大路徑增長百分比').fill('100000')
 panel.locator('[data-conflict-pair]').evaluate_all('(els)=>els.forEach(e=>{if(!e.checked)e.click()})')
 panel.locator('#visioPairPreview').click()
 assert save()==shared_start
 if not panel.locator('#visioPairApply').is_disabled():
  panel.locator('#visioPairApply').click();shared_final=save()
  assert shared_final['shapes']==shared_start['shapes']
  assert shared_final['connectors'][1:]==shared_start['connectors'][1:]
  panel.locator('[data-undo]').click();assert save()==shared_start
  panel.locator('[data-redo]').click();assert save()==shared_final
 open_flow(final_multi);assert save()==final_multi
 for fmt in ['svg','png']:
  with page.expect_download() as dl:panel.locator('[data-'+fmt+']').click()
  content=Path(dl.value.path()).read_bytes()
  assert (b'data-batch-preview' not in content and b'Flowa2' in content) if fmt=='svg' else content.startswith(b'\x89PNG')
  page.locator('#downloadFallbackClose').click()
 browser.close()
 print('RF Visio precise group placement + rectangular array + undo, redo and file roundtrip PASS')



