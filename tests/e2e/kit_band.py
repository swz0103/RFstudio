"""Synthetic UI contract only: per-component source coverage and coefficient metadata."""
import hashlib,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'))
    page=browser.new_page(accept_downloads=True)
    page.goto((root/'release/RF_Studio_R2_M1_preview.html').as_uri())
    files=[dict(name=name,mimeType='text/plain',buffer=text.encode()) for name,text in [
        ('open-a.s1p','# GHz S RI R 50\n1 1 0\n2 1 0\n3 1 0\n4 1 0\n5 1 0\n6 1 0\n'),
        ('open-b.s1p','# GHz S RI R 50\n2 1 0\n3 1 0\n4 1 0\n5 1 0\n6 1 0\n7 1 0\n'),
        ('open-c.s1p','# GHz S RI R 50\n2 1 0\n3 1 0\n5 1 0\n6 1 0\n')]]
    page.locator('#file').set_input_files(files)
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    page.get_by_role('link',name='RF 分析',exact=True).click()
    page.locator('.analysis-launch [data-tool="5"]').click()
    page.locator('.guided .cal-switch').click()
    source=page.locator('#kitSource')
    ids=source.locator('option').evaluate_all('(items)=>items.map(o=>o.value).filter(Boolean)')
    source.select_option(ids[0]);assert page.locator('#kitMin').input_value()=='1'
    assert page.locator('#kitMax').input_value()=='6'
    page.locator('#kitMin').fill('2');page.locator('#kitMin').dispatch_event('change')
    source.select_option(ids[1]);assert page.locator('#kitMin').input_value()=='2'
    assert page.locator('#kitMax').input_value()=='7'
    page.locator('#kitMin').fill('3');page.locator('#kitMin').dispatch_event('change')
    source.select_option(ids[0]);assert page.locator('#kitMin').input_value()=='2'
    # Direct candidate calculations are accessible without attestation;
    # assignment remains prohibited. This is a synthetic UI contract only.
    assert not page.locator('#kitKnown').is_checked()
    assert page.locator('#kitDirectFit').is_enabled()
    assert page.locator('#kitFit').is_disabled()
    assert page.locator('#kitAssign').is_disabled()
    page.locator('#kitDirectFit').click()
    page.wait_for_function("document.querySelector('#kitStatus').textContent.includes('瀏覽器候選模型')")
    assert page.locator('#kitAssign').is_disabled()
    with page.expect_download() as downloaded:page.locator('#kitExport').click()
    candidate=json.loads(Path(downloaded.value.path()).read_text(encoding='utf-8'))
    assert candidate['bandValidation']['characterizedStandardConfirmed'] is False
    assert candidate['bandValidation']['modelValidBandHz'] is None
    assert candidate['bandValidation']['independentPhysicalValidation']=='NOT_ESTABLISHED'
    assert candidate['bandValidation']['requestedFitBandHz']==dict(minHz=2e9,maxHz=6e9)
    page.locator('#kitKnown').check()
    for key,value in [('kitDelay','0'),('kitLoss','0'),('kitZ0','50'),('kitOrder','0')]:page.locator('#'+key).fill(value)
    page.locator('#kitFit').click()
    page.wait_for_function("!document.querySelector('#kitExport').disabled")
    with page.expect_download() as download:page.locator('#kitExport').click()
    report=json.loads(Path(download.value.path()).read_text(encoding='utf-8'))
    band=report['bandValidation']
    assert band['sourceCoverage']==dict(minHz=1e9,maxHz=6e9,points=6)
    assert band['modelValidBandHz']==dict(minHz=2e9,maxHz=6e9)
    assert band['fitAccepted'] and not band['extrapolationAllowed']
    # Batch repeat UI: complete and sparse independent knots are distinguished.
    page.locator('#kitRepeatSources').select_option([ids[1],ids[2]])
    page.locator('#kitRepeatEvidence').fill('UI test repeat contract')
    page.locator('#kitRepeatRun').click()
    page.wait_for_function("document.querySelector('#kitRepeatOutput').textContent.includes('1/2 份通過')")
    with page.expect_download() as repeat:page.get_by_role('button',name='匯出獨立驗證 CSV').click()
    import csv
    rows=list(csv.DictReader(Path(repeat.value.path()).read_text(encoding='utf-8').splitlines()))
    assert {r['status'] for r in rows}=={'pass','incomplete'} and {r['reference_source'] for r in rows}=={ids[1],ids[2]}
    # Synthetic fixture verifies interaction only, never physical accuracy.
    assert page.locator('#kitEntryJob').count()==0
    assert page.locator('[data-kit-tune]').count()==7
    delay=page.locator('[data-kit-tune="Offset Delay"]')
    initial=delay.input_value()
    before=page.locator('#kitPlot').inner_html()
    delay.fill('25')
    page.wait_for_function("document.querySelector('#kitTuneStatus').textContent.includes('手動模型')")
    assert 'Tuned Model' in page.locator('#kitPlot').inner_html()
    assert 'Initial Model' in page.locator('#kitPlot').inner_html()
    assert page.locator('#kitPlot').inner_html()!=before
    page.locator('#kitPlotMode').select_option('phase')
    assert 'Phase' in page.locator('#kitPlot').inner_html()
    delay.fill('-1')
    assert '手動模型' not in page.locator('#kitTuneStatus').inner_text()
    delay.fill('25')
    page.locator('#kitTuneStore').click()
    page.locator('#kitTuneOverlay').click()
    assert '模型 1' in page.locator('#kitPlot').inner_html()
    delay.fill('35')
    page.locator('#kitTuneStore').click()
    page.locator('#kitTuneOverlay').click()
    assert '模型 1' in page.locator('#kitPlot').inner_html()
    assert '模型 2' in page.locator('#kitPlot').inner_html()
    candidates=page.locator('#kitCandidateComparison')
    assert candidates.locator('tbody tr').count()==4
    assert '模型 1' in candidates.inner_text() and '模型 2' in candidates.inner_text()
    with page.expect_download() as downloaded:page.locator('#kitCandidateExport').click()
    import csv
    rows=list(csv.DictReader(Path(downloaded.value.path()).read_text(encoding='utf-8').splitlines()))
    assert [r['model'] for r in rows]==['初始模型','手動模型','模型 1','模型 2']
    assert all(r['physical_qualification']=='NOT_ESTABLISHED' for r in rows)
    assert rows[2]['Offset Delay']=='25' and rows[3]['Offset Delay']=='35'
    # Fixed saved candidates use the same repeat set. Sparse coverage prevents ranking.
    page.locator('#kitRepeatSources').select_option([ids[1],ids[2]])
    page.locator('#kitRepeatCompareModels').click()
    assert '暫不排名' in page.locator('#kitRepeatOutput').inner_text()
    with page.expect_download() as compared:page.get_by_role('button',name='匯出候選重測比較 CSV').click()
    repeat_rows=list(csv.DictReader(Path(compared.value.path()).read_text(encoding='utf-8').splitlines()))
    assert len(repeat_rows)==8 and all(r['qualification']=='NOT_ESTABLISHED' for r in repeat_rows)
    assert {r['model'] for r in repeat_rows}=={'初始模型','目前手動模型','保留模型 1','保留模型 2'}
    page.locator('#kitRepeatSources').select_option([ids[1]])
    page.locator('#kitRepeatCompareModels').click()
    assert '同批重測數值排名' in page.locator('#kitRepeatOutput').inner_text()
    page.get_by_role('button',name='清除疊圖',exact=True).click()
    assert '模型 1' not in page.locator('#kitPlot').inner_html()
    assert candidates.locator('tbody tr').count()==2
    page.locator('#kitTuneReset').click()
    assert delay.input_value()==initial
    assert 'Tuned Model' not in page.locator('#kitPlot').inner_html()
    assert candidates.locator('tbody tr').count()==1
    page.locator('#kitPlotMode').select_option('db')
    assert page.locator('#kitPlot').inner_html()==before
    page.locator('#kitMax').fill('8');page.locator('#kitMax').dispatch_event('change')
    page.locator('#kitFit').click()
    page.wait_for_function("document.querySelector('#kitStatus').textContent.includes('original SnP')")
    assert page.locator('#kitExport').is_disabled()
    # Synthetic data exercises browser manifest wiring only, not calibration accuracy.
    raw=('# GHz S RI R 50\\n'+'\\n'.join(f'{i} 1 0' for i in range(1,13))+'\\n').encode()
    page.locator('#file').set_input_files(dict(name='auto-open.s1p',mimeType='text/plain',buffer=raw))
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    sha=hashlib.sha256(raw).hexdigest()
    source.select_option(sha)
    page.locator('#kitKnown').check()
    # Numeric fields must not affect the automatic job.
    page.locator('#kitDelay').fill('')
    with page.expect_download() as downloaded:page.locator('#kitAutomaticJob').click()
    job=json.loads(Path(downloaded.value.path()).read_text(encoding='utf-8'))
    assert job==dict(automatic_kit=True,kind='open',source=dict(path='auto-open.s1p',sha256=sha))
    page.locator('#kitAutomaticSelectedBand').check()
    page.locator('#kitMin').fill('1');page.locator('#kitMax').fill('12')
    with page.expect_download() as downloaded:page.locator('#kitAutomaticJob').click()
    band_job=json.loads(Path(downloaded.value.path()).read_text(encoding='utf-8'))
    assert band_job==dict(job,band_hz=[1e9,12e9])
    page.locator("#kitAutomaticMinimax").check()
    with page.expect_download() as downloaded:page.locator("#kitAutomaticJob").click()
    refined=json.loads(Path(downloaded.value.path()).read_text(encoding="utf-8"))
    assert refined==dict(band_job,reflection_minimax=True)
    page.locator('#kitKnown').uncheck()
    assert page.locator('#kitAutomaticJob').is_disabled()
    # Synthetic standard roles test only the batch manifest UI, not calibration accuracy.
    inputs={}
    for role,ri in [('open','1 0'),('short','-1 0'),('load','0 0')]:
        data=('# GHz S RI R 50\\n'+'\\n'.join(f'{i} {ri}' for i in range(1,13))+'\\n').encode()
        inputs[role]=dict(name=f'batch-{role}.s1p',mimeType='text/plain',buffer=data)
    page.locator('#file').set_input_files(list(inputs.values()))
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    expected={}
    for role,entry in inputs.items():
        sha=hashlib.sha256(entry['buffer']).hexdigest()
        page.locator('#kitBatch'+role).select_option(sha)
        expected[role]=dict(path=entry['name'],sha256=sha)
    page.locator('#kitBatchKnown').check()
    with page.expect_download() as downloaded:page.locator('#kitBatchJob').click()
    actual=json.loads(Path(downloaded.value.path()).read_text(encoding='utf-8'))
    assert actual==dict(automatic_kit_batch=True,standards=expected)
    page.locator("#kitBatchMinimax").check()
    with page.expect_download() as downloaded:page.locator("#kitBatchJob").click()
    refined=json.loads(Path(downloaded.value.path()).read_text(encoding="utf-8"))
    assert refined==dict(actual,reflection_minimax=True)
    page.locator('#kitBatchshort').select_option(expected['open']['sha256'])
    page.locator('#kitBatchKnown').check();page.locator('#kitBatchJob').click()
    assert '不同' in page.locator('#kitBatchStatus').inner_text()
    browser.close()
print('PASS: SnP coverage, per-component bands, coefficient validation metadata, and out-of-range refusal')
