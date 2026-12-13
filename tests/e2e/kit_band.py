"""Synthetic UI contract only: per-component source coverage and coefficient metadata."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('RF_CHROMIUM','/usr/bin/chromium'))
    page=browser.new_page(accept_downloads=True)
    page.goto((root/'release/RF_Studio_R2_M1_preview.html').as_uri())
    files=[dict(name=name,mimeType='text/plain',buffer=text.encode()) for name,text in [
        ('open-a.s1p','# GHz S RI R 50\n1 1 0\n2 1 0\n3 1 0\n4 1 0\n5 1 0\n6 1 0\n'),
        ('open-b.s1p','# GHz S RI R 50\n2 1 0\n3 1 0\n4 1 0\n5 1 0\n6 1 0\n7 1 0\n')]]
    page.locator('#file').set_input_files(files)
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('已解析') && !document.querySelector('main > .bar').inert")
    page.get_by_role('link',name='RF 分析',exact=True).click()
    source=page.locator('#kitSource')
    ids=source.locator('option').evaluate_all('(items)=>items.map(o=>o.value).filter(Boolean)')
    source.select_option(ids[0]);assert page.locator('#kitMin').input_value()=='1'
    assert page.locator('#kitMax').input_value()=='6'
    page.locator('#kitMin').fill('2');page.locator('#kitMin').dispatch_event('change')
    source.select_option(ids[1]);assert page.locator('#kitMin').input_value()=='2'
    assert page.locator('#kitMax').input_value()=='7'
    page.locator('#kitMin').fill('3');page.locator('#kitMin').dispatch_event('change')
    source.select_option(ids[0]);assert page.locator('#kitMin').input_value()=='2'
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
    page.locator('#kitMax').fill('8');page.locator('#kitMax').dispatch_event('change')
    page.locator('#kitFit').click()
    page.wait_for_function("document.querySelector('#kitStatus').textContent.includes('original SnP')")
    assert page.locator('#kitExport').is_disabled()
    browser.close()
print('PASS: SnP coverage, per-component bands, coefficient validation metadata, and out-of-range refusal')
