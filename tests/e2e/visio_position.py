"""UI roundtrip for RF drawing exact coordinates and array duplication."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM') or None)
 page=browser.new_page(accept_downloads=True)
 page.goto((root/'release/RF_Studio_R2_M1_preview.html').as_uri())
 page.get_by_role('link',name='RF Visio',exact=True).click()
 panel=page.locator('#rfVisioPanel')
 panel.get_by_label('RF 元件').select_option('amplifier')
 panel.locator('[data-add]').click();panel.locator('[data-add]').click();panel.locator('[data-all]').click();panel.locator('[data-group]').click()
 def save():
  with page.expect_download() as event:panel.locator('[data-save]').click()
  return json.loads(Path(event.value.path()).read_text())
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
 panel.get_by_text('陣列複製',exact=True).click()
 panel.get_by_label('列數（含原件）').fill('2');panel.get_by_label('欄數（含原件）').fill('3')
 panel.get_by_role('button',name='建立陣列').click();array=save();assert len(array['shapes'])==12
 panel.locator('[data-undo]').click();assert save()==moved
 panel.locator('input[type="file"][accept=".rfdiagram"]:not([data-pageimportfile])').set_input_files(dict(name='position.rfdiagram',mimeType='application/json',buffer=json.dumps(array).encode()))
 page.wait_for_function("document.querySelectorAll('#rfVisioPanel [data-canvas] svg svg').length===12",timeout=10000)
 reopened=save();assert reopened==array
 browser.close()
 print('RF Visio precise group placement + rectangular array + undo, redo and file roundtrip PASS')
