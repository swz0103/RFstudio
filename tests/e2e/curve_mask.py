"""Plot UI geometry/worksheet test, not RF calibration accuracy."""
import csv,io,json,os,math
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM') or None)
 page=browser.new_page(accept_downloads=True)
 page.goto((root/'release/RF_Studio_R2_M1_preview.html').as_uri())
 def upload(name,rows):
  page.locator('#file').set_input_files(dict(name=name,mimeType='text/plain',buffer=('# GHz S DB R 50\n'+rows).encode()))
  page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
  modes=page.locator('#mode option').evaluate_all('(items)=>items.map(o=>[o.value,o.textContent])')
  db=next(value for value,label in modes if 'dB' in label and not any(x in label for x in ['損耗','增益','Loss','Gain']))
  page.locator('#mode').select_option(db)
 upload('signal.s1p','1 -2 0\n3 2 0\n5 -2 0\n')
 page.locator('#addPlot').click()
 chart=page.locator('.plot-card')
 chart.get_by_role('button',name='加入曲線').click()
 upload('lower.s1p','1 -1 0\n5 -1 0\n');chart.get_by_role('button',name='加入曲線').click()
 upload('upper.s1p','1 1 0\n5 1 0\n');chart.get_by_role('button',name='加入曲線').click()
 ops=chart.locator('details').filter(has=page.locator('summary',has_text='數據操作與匯出'))
 ops.locator('summary').click()
 ops.get_by_label('曲線 A').select_option(index=0)
 ops.get_by_label('規格下限曲線').select_option(index=1);ops.get_by_label('規格上限曲線').select_option(index=2)
 ops.get_by_placeholder('遮罩起點 X').fill('1');ops.get_by_placeholder('遮罩終點 X').fill('5')
 ops.get_by_role('button',name='三曲線規格遮罩分析').click()
 result=ops.locator('output').filter(has_text='最小裕量');assert result.count()==1
 with page.expect_download() as e:ops.get_by_role('button',name='匯出遮罩結果 CSV').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))
 actual=[[float(x) for x in r] for r in rows[1:]]
 expected=[[1,1.5,.5,-1],[1.5,2.5,1,0],[2.5,3.5,1,1],[3.5,4.5,1,0],[4.5,5,.5,-1]]
 assert len(actual)==len(expected),actual
 assert all(abs(a-b)<1e-8 for x,y in zip(actual,expected) for a,b in zip(x,y)),actual
 ops.get_by_role('button',name='建立遮罩裕量工作表').click()
 page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 with page.expect_download() as d:page.locator('#saveProject').click()
 project=json.loads(Path(d.value.path()).read_text(encoding='utf-8'))
 assert 'mask-margin-' in json.dumps(project)
 browser.close()
 print('Curve mask browser: exact classified spans and margin worksheet PASS')
