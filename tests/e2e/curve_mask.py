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
 def add_curve(card):
  tools=card.locator('.plot-chart-tools')
  if tools.get_attribute('open') is None:
   tools.locator('summary').click()
  card.get_by_role('button',name='加入曲線',exact=True).click()
 upload('signal.s1p','1 -2 0\n3 2 0\n5 -2 0\n')
 page.locator('#addPlot').click()
 chart=page.locator('.plot-card')
 add_curve(chart)
 upload('lower.s1p','1 -1 0\n5 -1 0\n');add_curve(chart)
 upload('upper.s1p','1 1 0\n5 1 0\n');add_curve(chart)
 ops=chart.locator('details').filter(has=page.locator('summary',has_text='數據操作與匯出'))
 ops.locator('summary').click()
 ops.get_by_label('曲線 A').select_option(index=0)
 # UI and CSV schema only; actual measured extrema are checked separately in unit tests.
 filt=ops.locator('fieldset').filter(has=page.locator('legend',has_text='濾波器通帶／阻帶規格'))
 for label,value in [('通帶起始 X','2'),('通帶結束 X','4'),('第一阻帶起始 X','1'),('第一阻帶結束 X','1.5'),('第二阻帶起始 X（選填）','4.5'),('第二阻帶結束 X（選填）','5'),('通帶最低 dB','-0.1'),('通帶最大漣波 dB','2.1'),('阻帶最高 dB','-0.9')]:
  filt.get_by_label(label,exact=True).fill(value)
 filt.get_by_role('button',name='分析濾波器規格').click()
 assert 'PASS' in filt.locator('output p').inner_text(),filt.locator('output').inner_text()
 with page.expect_download() as e:filt.get_by_role('button',name='匯出濾波器規格 CSV').click()
 bands=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(bands)==3 and all(row[-1]=='1' for row in bands)
 filt.get_by_label('第一阻帶起始 X',exact=True).fill('0.5');filt.get_by_role('button',name='分析濾波器規格').click()
 assert 'INCOMPLETE' in filt.locator('output p').inner_text(),filt.locator('output').inner_text()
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
 # Three independent curves; exact-grid middle point lacks two contributors.
 chart=page.locator('.plot-card');outer=chart.get_by_text('數據操作與匯出',exact=True)
 if outer.locator('..').get_attribute('open') is None:outer.click()
 ensemble=chart.get_by_text('多曲線統計包絡',exact=True).locator('..')
 ensemble.get_by_label('統計曲線（多選）').select_option(index=[0,1,2])
 ensemble.get_by_placeholder('統計起點 X').fill('1');ensemble.get_by_placeholder('統計終點 X').fill('5')
 def ensemble_csv():
  ensemble.get_by_role('button',name='計算統計包絡').click()
  with page.expect_download() as e:ensemble.get_by_role('button',name='匯出統計包絡 CSV').click()
  return list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 rows=ensemble_csv();assert len(rows)==3 and rows[1][1]=='1' and rows[1][2:]==['','','',''],rows
 ensemble.get_by_label('統計頻率網格').select_option('linear')
 rows=ensemble_csv();assert len(rows)==3 and rows[1][1]=='3' and abs(float(rows[1][4])-2/3)<1e-8,rows
 # Repeatability preserves incomplete exact knots and classifies all interpolated rows.
 ensemble.get_by_label('多曲線峰峰值容差').fill('3')
 ensemble.get_by_label('統計頻率網格').select_option('exact')
 def repeatability_csv():
  ensemble.get_by_role('button',name='檢查重複性容差').click()
  with page.expect_download() as e:ensemble.get_by_role('button',name='匯出統計包絡 CSV').click()
  return list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 rows=repeatability_csv();assert [int(r[-1]) for r in rows]==[0,2,0],rows
 ensemble.get_by_label('統計頻率網格').select_option('linear')
 rows=repeatability_csv();assert all(int(r[-1])==0 and abs(float(r[6])-3)<1e-8 for r in rows),rows
 ensemble.get_by_label('多曲線峰峰值容差').fill('2.9')
 rows=repeatability_csv();assert all(int(r[-1])==1 for r in rows),rows
 ensemble.get_by_role('button',name='連續重複性頻寬').click()
 with page.expect_download() as e:ensemble.get_by_role('button',name='匯出統計包絡 CSV').click()
 spans=[[float(v) for v in r] for r in list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]]
 assert [int(r[3]) for r in spans]==[1,0,1,0,1],spans
 assert abs(sum(r[2] for r in spans if r[3]==1)-.2)<1e-8,spans
 ensemble.get_by_role('button',name='計算統計包絡').click()
 ensemble.get_by_role('button',name='建立統計包絡工作表').click()
 page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 with page.expect_download() as d:page.locator('#saveProject').click()
 project=json.loads(Path(d.value.path()).read_text(encoding='utf-8'));assert 'curve-ensemble-' in json.dumps(project)
 print('Multi-curve ensemble exact/interpolated grids and worksheet PASS')
 # Real measured line, unwrapped S21 in an independent plot.
 page.locator('#file').set_input_files(str(root/'tests/fixtures/public-skrf-trl/mismatched line.s2p'))
 page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 page.locator('#projectionVersion').select_option('2');page.locator('#param').select_option('1,0')
 page.locator('#mode').select_option('phase-unwrapped')
 page.locator('#addPlot').click()
 new_chart=page.locator('.plot-card').last
 add_curve(new_chart)
 new_ops=new_chart.locator('details').filter(has=page.locator('summary',has_text='數據操作與匯出'))
 new_ops.locator('summary').click()
 fit=new_ops.locator('fieldset').filter(has=page.locator('legend',has_text='電氣延遲／線性相位擬合'))
 fit.get_by_label('相位擬合起點 GHz').fill('80');fit.get_by_label('相位擬合終點 GHz').fill('100')
 fit.get_by_role('button',name='擬合電氣延遲').click()
 assert '電氣延遲' in fit.locator('output p').inner_text()
 assert fit.locator('output svg').count()>=1
 with page.expect_download() as e:fit.get_by_role('button',name='匯出相位擬合 CSV').click()
 phase_rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(phase_rows)>100 and float(phase_rows[0][0])==80 and float(phase_rows[-1][0])==100
 assert all(math.isfinite(float(v)) for row in phase_rows for v in row)
 # Capture the actual measured W-band plot at desktop and mobile widths.
 shots=Path(os.environ.get('RF_PLOT_SCREENSHOTS',str(root/'artifacts/data-plot')))
 shots.mkdir(parents=True,exist_ok=True)
 fit.locator('output').wait_for(state='visible')
 new_ops.locator('summary').click()
 for width,height,label in [(1440,900,'desktop'),(390,844,'mobile')]:
  page.set_viewport_size(dict(width=width,height=height))
  page.evaluate("document.fonts.ready")
  new_chart.scroll_into_view_if_needed()
  new_chart.screenshot(path=str(shots/f'wband-{label}.png'),animations='disabled')
 page.set_viewport_size(dict(width=1280,height=720))
 # Compare distinct actual line acquisitions on the same plot.
 page.locator('#file').set_input_files(str(root/'tests/fixtures/public-skrf-trl/line.s2p'))
 page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 page.locator('#projectionVersion').select_option('2');page.locator('#param').select_option('1,0');page.locator('#mode').select_option('phase-unwrapped')
 add_curve(new_chart)
 if new_ops.get_attribute('open') is None:new_ops.locator('summary').click()
 new_ops.get_by_label('曲線 A').select_option(index=0);new_ops.get_by_label('曲線 B').select_option(index=1)
 match=new_ops.locator('fieldset').filter(has=page.locator('legend',has_text='雙曲線相位匹配規格'))
 match.get_by_label('相位匹配起點 GHz').fill('80');match.get_by_label('相位匹配終點 GHz').fill('100');match.get_by_label('相位差容許度（度）').fill('30')
 match.get_by_role('button',name='分析相位匹配').click()
 result=match.locator('output p').inner_text();assert '覆蓋 100.00%' in result and 'FAIL' in result,result
 assert match.locator('output svg').count()>=1
 with page.expect_download() as e:match.get_by_role('button',name='匯出相位差曲線 CSV').click()
 matched=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(matched)>100 and float(matched[0][0])==80 and float(matched[-1][0])==100
 assert all(0<=float(row[1])<=180 for row in matched)
 # The same two raw SnP inputs, but compare complex S21 without interpolation.
 cm=new_ops.locator('fieldset').filter(has=page.locator('legend',has_text='複數 S 參數匹配規格'))
 cm.get_by_label('複數匹配起點 GHz').fill('80');cm.get_by_label('複數匹配終點 GHz').fill('100')
 cm.get_by_role('button',name='分析複數 S 參數匹配').click()
 assert 'FAIL' in cm.locator('output p').inner_text(),cm.locator('output').inner_text()
 assert cm.locator('output svg').count()>=1
 with page.expect_download() as e: cm.get_by_role('button',name='匯出複數匹配 CSV').click()
 cmrows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(cmrows)>100 and all(0<=float(row[5]) and abs(float(row[7]))<=180 for row in cmrows)
 cm.get_by_role('button',name='分析完整 S 矩陣').click()
 assert '4 個 S 參數' in cm.locator('output p').inner_text() and 'FAIL' in cm.locator('output p').inner_text()
 assert cm.locator('output tbody tr').count()==4 and cm.locator('output svg').count()>=1
 with page.expect_download() as e:cm.get_by_role('button',name='匯出複數匹配 CSV').click()
 matrixrows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(matrixrows)==4*len(cmrows)
 assert set((r[0],r[1]) for r in matrixrows)=={('1','1'),('1','2'),('2','1'),('2','2')}

 # Actual measured S21 dB, frequency-weighted mean linear power.
 page.locator('#mode').select_option('db');page.locator('#addPlot').click()
 power_chart=page.locator('.plot-card').last;add_curve(power_chart)
 power_ops=power_chart.locator('details').filter(has=page.locator('summary',has_text='數據操作與匯出'));power_ops.locator('summary').click()
 power=power_ops.locator('fieldset').filter(has=page.locator('legend',has_text='頻帶平均傳輸功率'))
 power.get_by_label('功率平均起點 GHz').fill('80');power.get_by_label('功率平均終點 GHz').fill('100')
 power.get_by_role('button',name='計算頻帶平均功率').click()
 assert '覆蓋 100.00%' in power.locator('output').inner_text()
 with page.expect_download() as e:power.get_by_role('button',name='匯出頻帶平均功率 CSV').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(rows)>100 and float(rows[0][0])==80 and float(rows[-1][1])==100
 assert all(math.isfinite(float(v)) for row in rows for v in row)
 # Welch median multi-column worksheet; published NIST Misra1a observations
 # (record index, not physical time) and independent SciPy numerical reference.
 volumes=[10.07,14.73,17.94,23.93,29.61,35.18,40.02,44.82,50.76,55.05,61.01,66.40,75.47,81.78]
 raw='record,volumeA,volumeB\n'+'\n'.join(f'{i},{v},{v}' for i,v in enumerate(volumes))+'\n'
 page.locator('#file').set_input_files(dict(name='nist-misra1a-repeat.csv',mimeType='text/csv',buffer=raw.encode()))
 page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 page.get_by_role('link',name='資料與專案',exact=True).click()
 welch=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='Welch 平均功率頻譜'))
 welch.locator('summary').click()
 welch.get_by_label('Welch Y 欄').select_option(['1','2'])
 welch.get_by_label('Welch 平均方式').select_option('median')
 welch.get_by_label('Welch 區段樣本數').fill('6')
 welch.get_by_label('Welch 重疊樣本數').fill('3')
 welch.get_by_role('button',name='預覽 Welch PSD').click()
 assert '2 欄' in welch.inner_text() and welch.locator('svg').count()==1
 welch.get_by_role('button',name='建立 Welch PSD 工作表').click()
 page.wait_for_function("document.querySelector('#status').textContent.includes('已建立 Welch PSD 工作表') && !document.querySelector('main > .bar').inert")
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))
 assert len(rows)==5 and len(rows[0])==3 and 'volumeA' in rows[0][1] and 'volumeB' in rows[0][2],rows
 expected=[31.23240333333356,150.3357266666668,4.830726666666662,0.29601333333333646]
 for i,row in enumerate(rows[1:]):
  assert abs(float(row[0])-i/6)<1e-10 and all(abs(float(v)-expected[i])<1e-8 for v in row[1:]),row
 print('Welch multi-column median preview and CSV independent numerical parity PASS')
 # Cross spectral density/coherence UI and CSV on genuine W-band measured
 # pairs from the existing reference fixture, indexed by record (not seconds).
 ref=json.loads((root/'tests/fixtures/worksheet-cross-spectrum-reference.json').read_text())
 source=(root/'tests/fixtures'/ref['source']).read_text().splitlines()
 measured=[l.split() for l in source if l.strip() and l.lstrip()[0].isdigit()][:ref['recordCount']]
 data='record,reS11,reS21\n'+'\n'.join(f'{i},{r[1]},{r[3]}' for i,r in enumerate(measured))+'\n'
 page.locator('#file').set_input_files(dict(name='wband-cross-spectrum.csv',mimeType='text/csv',buffer=data.encode()))
 page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 page.get_by_role('link',name='資料與專案',exact=True).click()
 cross=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='互功率頻譜／相干性'));cross.locator('summary').click()
 cross.get_by_label('互頻譜區段樣本數').fill('31');cross.get_by_label('互頻譜重疊樣本數').fill('15')
 cross.get_by_role('button',name='預覽互頻譜').click()
 assert '7 完整區段' in cross.inner_text() and cross.locator('svg').count()==1
 cross.get_by_role('button',name='建立互頻譜工作表').click()
 page.wait_for_function("document.querySelector('#status').textContent.includes('已建立互頻譜工作表') && !document.querySelector('main > .bar').inert")
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))
 expected=ref['cases'][0]['rows'];assert len(rows)==len(expected)+1 and len(rows[0])==7
 for got,want in zip(rows[1:],expected):
  assert all(abs(float(g)-v)<max(1e-10,abs(v)*1e-8) for g,v in zip(got[:6],want)),(got,want)
 print('Cross spectrum and coherence preview/CSV measured-record parity PASS')
 # Restore the original measured worksheet; exercise both H1/H2 output modes.
 page.locator('#sourceManager .source-item').filter(has_text='wband-cross-spectrum.csv').click()
 cross=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='互功率頻譜／相干性'));cross.locator('summary').click()
 cross.get_by_label('互頻譜區段樣本數').fill('31');cross.get_by_label('互頻譜重疊樣本數').fill('15')
 cross.get_by_role('button',name='預覽 H1/H2').click()
 assert 'H1/H2 至少一項無定義 0/' in cross.inner_text() and cross.locator('svg').count()==1
 cross.get_by_label('傳遞函數預覽指標').select_option('5')
 cross.get_by_role('button',name='預覽 H1/H2').click()
 assert cross.locator('svg').count()==1
 cross.get_by_role('button',name='建立 H1/H2 工作表').click()
 page.wait_for_function("document.querySelector('#status').textContent.includes('已建立傳遞函數估計工作表') && !document.querySelector('main > .bar').inert")
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))
 expected=ref['cases'][0]['transferRows'];assert len(rows)==len(expected)+1 and len(rows[0])==10
 for got,want in zip(rows[1:],expected):
  for k,(g,v) in enumerate(zip(got,want)):
   assert v is not None
   delta=float(g)-v
   if k in (5,9):delta=(delta+180)%360-180
   assert abs(delta)<max(1e-8,abs(v)*1e-8),(k,g,v)
 print('H1/H2 preview and CSV measured-record SciPy parity PASS')
 page.locator('#sourceManager .source-item').filter(has_text='wband-cross-spectrum.csv').click()
 corr=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='互相關／延遲分析'));corr.locator('summary').click()
 corr.get_by_label('最大延遲樣本數').fill('32');corr.get_by_role('button',name='預覽互相關').click()
 assert '65 個延遲點' in corr.inner_text() and corr.locator('svg').count()==1
 corr.get_by_role('button',name='建立互相關工作表').click()
 page.wait_for_function("document.querySelector('#status').textContent.includes('已建立互相關工作表') && !document.querySelector('main > .bar').inert")
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))
 expected=ref['correlationCases'][0]['rows'];assert len(rows)==len(expected)+1 and len(rows[0])==5
 for got,want in zip(rows[1:],expected):
  assert all(abs(float(g)-v)<max(1e-10,abs(v)*1e-8) for g,v in zip(got,want)),(got,want)
 print('Signed-lag correlation preview/CSV SciPy direct parity PASS')
 page.locator('#sourceManager .source-item').filter(has_text='wband-cross-spectrum.csv').click()
 fft=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='FFT 頻譜分析'));fft.locator('summary').click()
 fft.get_by_label('FFT Y 欄').select_option(['1','2'])
 fft.get_by_role('button',name='預覽 FFT 頻譜').click()
 assert '2 欄' in fft.inner_text() and fft.locator('svg').count()==1
 fft.get_by_role('button',name='建立 FFT 頻譜工作表').click()
 page.wait_for_function("(document.querySelector('#status').textContent.includes('已建立獨立 FFT 工作表') || document.querySelector('#status').textContent.includes('匯入失敗')) && !document.querySelector('main > .bar').inert")
 assert '已建立獨立 FFT 工作表' in page.locator('#status').inner_text(),page.locator('#status').inner_text()
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))
 expected=ref['fftCases'][1]['rows'];assert len(rows)==len(expected)+1 and len(rows[0])==11
 for got,want in zip(rows[1:],expected):
  for k,(g,v) in enumerate(zip(got,want)):
   if v is None:continue
   delta=float(g)-v
   if k in (4,9):delta=(delta+180)%360-180
   assert abs(delta)<max(1e-8,abs(v)*1e-8),(k,g,v)
 print('Multi-column FFT preview/CSV independent SciPy measured-record parity PASS')
 # Measured physical X knots, not record-index or synthetic time data.
 data='GHz,reS11,reS21\n'+'\n'.join(f'{r[0]},{r[1]},{r[3]}' for r in measured)+'\n'
 page.locator('#file').set_input_files(dict(name='wband-peaks-ghz.csv',mimeType='text/csv',buffer=data.encode()))
 page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 p=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='峰值分析'));p.locator('summary').click()
 p.get_by_label('峰值 Y 欄').select_option(['1','2']);p.get_by_label('最小突出度').fill('0.1')
 p.get_by_role('button',name='分析峰值',exact=True).click();assert '2 欄' in p.inner_text() and p.locator('table').count()==2
 p.get_by_role('button',name='建立峰值結果工作表').click()
 page.wait_for_function("(document.querySelector('#status').textContent.includes('已建立峰值結果工作表') || document.querySelector('#status').textContent.includes('匯入失敗')) && !document.querySelector('main > .bar').inert")
 assert '已建立峰值結果工作表' in page.locator('#status').inner_text(),page.locator('#status').inner_text()
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))));expected=ref['peakCase']['channels']
 assert len(rows)==1+max(map(len,expected)) and len(rows[0])==12
 for i,ch in enumerate(expected):
  for k,row in enumerate(ch):assert all(abs(float(g)-v)<1e-10 for g,v in zip(rows[k+1][6*i:6*i+6],row))
  for k in range(len(ch),len(rows)-1):assert rows[k+1][6*i:6*i+6]==['']*6
 print('Multi-channel measured GHz peak widths and CSV SciPy parity PASS')
 page.locator('#sourceManager .source-item').filter(has_text='wband-peaks-ghz.csv').click()
 smooth=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='局部二次平滑與微分'));smooth.locator('summary').click()
 smooth.get_by_label('平滑 Y 欄').select_option(['1','2']);smooth.get_by_label('平滑視窗點數').fill('7')
 smooth.get_by_role('button',name='預覽平滑').click();assert '2 欄' in smooth.inner_text() and smooth.locator('svg').count()==5
 smooth.get_by_role('button',name='建立平滑及微分工作表').click()
 page.wait_for_function("(document.querySelector('#status').textContent.includes('已建立平滑及微分工作表') || document.querySelector('#status').textContent.includes('匯入失敗')) && !document.querySelector('main > .bar').inert")
 assert '已建立平滑及微分工作表' in page.locator('#status').inner_text(),page.locator('#status').inner_text()
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))));expected=ref['smoothCase']['rows']
 assert len(rows)==1+len(expected) and len(rows[0])==11
 for actual,want in zip(rows[1:],expected):assert all(abs(float(g)-v)<max(1e-9,abs(v)*1e-10) for g,v in zip(actual,want))
 print('Multi-channel local quadratic smooth and derivatives on original GHz knots PASS')
 page.locator('#sourceManager .source-item').filter(has_text='wband-peaks-ghz.csv').click()
 integral=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='多欄累積積分'));integral.locator('summary').click()
 integral.get_by_label('積分 Y 欄').select_option(['1','2']);integral.get_by_role('button',name='預覽累積積分').click()
 assert '2 欄；128 筆' in integral.inner_text() and integral.locator('svg').count()==2,integral.inner_text()
 integral.get_by_role('button',name='建立多欄累積積分工作表').click()
 page.wait_for_function("(document.querySelector('#status').textContent.includes('已建立多欄累積積分工作表') || document.querySelector('#status').textContent.includes('匯入失敗')) && !document.querySelector('main > .bar').inert")
 assert '已建立多欄累積積分工作表' in page.locator('#status').inner_text()
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))));expected=json.loads((root/'tests/fixtures/worksheet-integral-reference.json').read_text())['rows']
 assert len(rows)==1+len(expected) and len(rows[0])==7
 for actual,want in zip(rows[1:],expected):assert all(abs(float(actual[k])-v)<1e-11 for k,v in zip([0,1,2,4,5],want))
 print('Multi-channel measured cumulative integral SciPy parity PASS')
 page.locator('#sourceManager .source-item').filter(has_text='wband-peaks-ghz.csv').click()
 baseline=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='多欄基線校正／去趨勢'));baseline.locator('summary').click()
 br=json.loads((root/'tests/fixtures/worksheet-baseline-reference.json').read_text())
 baseline.get_by_label('基線 Y 欄').select_option(['1','2']);baseline.get_by_label('基線模型').select_option('1')
 baseline.get_by_label('參考頻段（每行起點,終點）').fill('\n'.join(','.join(map(str,b)) for b in br['bands']))
 baseline.get_by_role('button',name='預覽基線校正').click();assert '2 欄；128 筆' in baseline.inner_text() and baseline.locator('svg').count()==2,baseline.inner_text()
 baseline.get_by_role('button',name='建立多欄基線校正工作表').click()
 page.wait_for_function("(document.querySelector('#status').textContent.includes('已建立多欄基線校正工作表') || document.querySelector('#status').textContent.includes('匯入失敗')) && !document.querySelector('main > .bar').inert")
 assert '已建立多欄基線校正工作表' in page.locator('#status').inner_text()
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))));expected=br['cases']['1']['rows']
 assert len(rows)==len(expected)+1 and len(rows[0])==9
 for actual,want in zip(rows[1:],expected):assert all(abs(float(g)-v)<1e-10 for g,v in zip(actual,want))
 print('Multi-channel measured disjoint-reference baseline correction SciPy parity PASS')
 page.locator('#sourceManager .source-item').filter(has_text='wband-peaks-ghz.csv').click()
 st=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='多欄頻段加權統計'));st.locator('summary').click()
 refStats=json.loads((root/'tests/fixtures/worksheet-band-stats-reference.json').read_text())
 st.get_by_label('頻段統計 Y 欄').select_option(['1','2']);st.get_by_label('統計頻段（每行起點,終點）').fill('\n'.join(','.join(map(str,b)) for b in refStats['bands']))
 st.get_by_role('button',name='預覽頻段統計').click();assert '2 欄；3 頻段' in st.inner_text() and st.locator('tbody tr').count()==6,st.inner_text()
 st.get_by_role('button',name='建立多欄頻段統計工作表').click()
 page.wait_for_function("(document.querySelector('#status').textContent.includes('已建立多欄頻段統計工作表') || document.querySelector('#status').textContent.includes('匯入失敗')) && !document.querySelector('main > .bar').inert")
 assert '已建立多欄頻段統計工作表' in page.locator('#status').inner_text()
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 rows=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))));expected=refStats['regular']
 assert len(rows)==len(expected)+1 and len(rows[0])==18
 for actual,want in zip(rows[1:],expected):assert all(abs(float(g)-v)<1e-10 for g,v in zip(actual,want))
 print('Measured multichannel clipped-band weighted statistics SciPy quadrature parity PASS')



 page.locator('#sourceManager .source-item').filter(has_text='wband-peaks-ghz.csv').click()
 rs=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='多欄等距重採樣'));rs.locator('summary').click()
 rs.get_by_label('重採樣 Y 欄').select_option(['1','2']);rs.get_by_label('重採樣點數').fill('201')
 rs.get_by_role('button',name='建立等距重採樣工作表').click()
 page.wait_for_function("document.querySelector('#status').textContent.includes('已建立等距重採樣工作表') && !document.querySelector('main > .bar').inert")
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 out=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(out)==201
 import bisect
 measured=[list(map(float,r[:4])) for r in measured]
 knots=[r[0] for r in measured]
 for i,row in enumerate(out):
  x,y,z=map(float,row);assert abs(x-(knots[0]+(knots[-1]-knots[0])*i/200))<1e-11
  j=max(1,bisect.bisect_left(knots,x))
  for k,val in [(1,y),(3,z)]:
   a,b=measured[j-1],measured[j]
   assert abs(val-(a[k]+(b[k]-a[k])*(x-a[0])/(b[0]-a[0])))<1e-10
 page.locator('#sourceManager .source-item').filter(has_text='wband-peaks-ghz.csv').click()
 rs.locator('summary').click()
 rs.get_by_label('重採樣 Y 欄').select_option(['1','2'])
 rs.get_by_label('重採樣起點').fill(str(knots[5]));rs.get_by_label('重採樣終點').fill(str(knots[90]))
 rs.get_by_label('重採樣步進').fill('0.33')
 rs.get_by_role('button',name='預覽重採樣').click();assert '整除所選' in rs.inner_text()
 rs.get_by_label('重採樣步進').fill(str((knots[90]-knots[5])/160))
 rs.get_by_label('附加狀態欄').check()
 rs.get_by_role('button',name='預覽重採樣').click()
 assert '161 點' in rs.inner_text() and rs.locator('svg').count()==2,rs.inner_text()
 rs.get_by_role('button',name='建立等距重採樣工作表').click()
 page.wait_for_function("document.querySelector('#status').textContent.includes('161 點') && !document.querySelector('main > .bar').inert")
 with page.expect_download() as e:page.locator('#sourceManager').get_by_role('button',name='下載原始檔').click()
 out=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(out)==161
 for i,row in enumerate(out):
  x,y,z,fy,fz=map(float,row)
  assert abs(x-(knots[5]+(knots[90]-knots[5])*i/160))<1e-11 and fy==fz==(1 if x in knots else 2)
  j=bisect.bisect_left(knots,x)
  for k,val in [(1,y),(3,z)]:
   a,b=measured[j-1],measured[j]
   assert abs(val-(a[k]+(b[k]-a[k])*(x-a[0])/(b[0]-a[0])))<1e-10
 # Same public acquisition on two different grids. The difference is
 # interpolation loss, not a calibration or independent measurement error.
 sparse=measured[4:125:2]
 text='GHz,reS11,reS21\n'+'\n'.join(f'{r[0]},{r[1]},{r[3]}' for r in sparse)+'\n'
 page.locator('#file').set_input_files(dict(name='wband-grid-b.csv',mimeType='text/csv',buffer=text.encode()))
 page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
 page.locator('#sourceManager .source-item').filter(has_text='wband-peaks-ghz.csv').click()
 dif=page.locator('#sourceManager details').filter(has=page.locator('summary',has_text='跨工作表差值比對'));dif.locator('summary').click()
 sel=dif.get_by_label('差值 B 來源')
 sel.select_option(sel.locator('option').filter(has_text='wband-grid-b.csv').get_attribute('value'))
 dif.get_by_role('button',name='預覽跨表差值').click()
 assert '原值 61、內插 0、缺值 60' in dif.inner_text(),dif.inner_text()
 dif.get_by_label('差值對齊方式').select_option('linear')
 dif.get_by_role('button',name='預覽跨表差值').click()
 assert '原值 61、內插 60、缺值 0' in dif.inner_text() and dif.locator('svg').count()==2,dif.inner_text()
 with page.expect_download() as e:dif.get_by_role('button',name='下載跨表差值 CSV').click()
 out=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(out)==121
 for i,r in enumerate(out):
  x,a,b,delta,flag=map(float,r)
  assert x==knots[i+4] and a==measured[i+4][1] and flag==1+i%2
  lo,hi=measured[i+4-i%2],measured[i+4+i%2]
  expected=lo[1] if i%2==0 else lo[1]+(hi[1]-lo[1])*(x-lo[0])/(hi[0]-lo[0])
  assert abs(b-expected)<1e-12 and abs(delta-(a-expected))<1e-12
 dif.get_by_label('差值 A Y').select_option(['1','2'])
 dif.get_by_label('差值 B Y').select_option(['1','2'])
 dif.get_by_label('配對絕對容差').fill('0.02')
 dif.get_by_role('button',name='預覽跨表差值').click()
 assert dif.locator('svg').count()==2 and dif.locator('table').count()==2,dif.inner_text()
 with page.expect_download() as e:dif.get_by_role('button',name='下載跨表差值 CSV').click()
 paired=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(paired)==121
 for i,r in enumerate(paired):
  assert len(r)==11
  for j,k in [(1,1),(6,3)]:
   x=float(r[0]);a,b,delta,flag,failed=map(float,r[j:j+5])
   lo,hi=measured[i+4-i%2],measured[i+4+i%2]
   expected=lo[k] if i%2==0 else lo[k]+(hi[k]-lo[k])*(x-lo[0])/(hi[0]-lo[0])
   assert a==measured[i+4][k] and abs(b-expected)<1e-12 and abs(delta-(a-expected))<1e-12
   assert failed==int(abs(a-expected)>0.02) and flag==1+i%2
 spec=dif.get_by_label('分頻段容差規則')
 spec.fill('1,75,78,-0.01,0.03\n1,78,79,-0.02,0.02')
 dif.get_by_role('button',name='預覽跨表差值').click()
 assert '不可重疊' in dif.inner_text()
 spec.fill('1,75,78,-0.01,0.03\n2,78,82,-0.025,0.012')
 dif.get_by_role('button',name='預覽跨表差值').click()
 assert dif.locator('svg').count()==2
 with page.expect_download() as e:dif.get_by_role('button',name='下載跨表差值 CSV').click()
 custom=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert len(custom)==121
 expected_runs=[]
 for pair,offset in [(1,1),(2,8)]:
  for r in custom:
   x=float(r[0]);v=float(r[offset+2])
   lo,hi=(-.01,.03) if pair==1 and x<=78 else (-.025,.012) if pair==2 and x>=78 else (-.02,.02)
   assert list(map(float,r[offset+4:offset+7]))==[int(v<lo or v>hi),lo,hi]
   if v<lo or v>hi:expected_runs.append([pair,x,x,1,lo,hi,1 if v>hi else -1,x,v])
 with page.expect_download() as e:dif.get_by_role('button',name='下載超限區段 CSV').click()
 runs=list(csv.reader(io.StringIO(Path(e.value.path()).read_text(encoding='utf-8-sig'))))[1:]
 assert [[float(r[0]),*map(float,r[3:11])] for r in runs]==expected_runs
 browser.close()
 print('Curve mask browser: exact classified spans and margin worksheet PASS')





