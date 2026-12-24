"""How the suites drive the product page: open it, bring files in, show the full calibration and analysis panels."""
import csv
import hashlib
import io
import json
import struct
from pathlib import Path

from playwright.sync_api import TimeoutError

PAGE = (Path(__file__).resolve().parents[2] / 'release/RF_Studio.html').as_uri()


def go(page, name):
    """Open a part of the program from the bar at the bottom."""
    page.locator('.b-nav').get_by_text(name, exact=True).click()


def panels(page, tool=-1):
    """Show one of the full panels by its number, or all of them, as 校正板 > 進階工具 does."""
    if not page.locator('#rfAnalysisPanel').is_visible():
        go(page, '校正板')
        page.get_by_role('button', name='進階工具', exact=True).click()
    page.locator(f'.analysis-launch [data-tool="{tool}"]').evaluate('b=>b.click()')


class Analysis:
    """One tool of the 分析 page: choose files, set values, take the exported file."""

    def __init__(self, page, name):
        self.page, self.own = page, page.locator('.b-tool-own')
        go(page, '分析')
        back = page.get_by_role('button', name='全部分析', exact=True)
        if back.is_visible():
            back.click()
        page.locator('.b-home').get_by_role('button', name=name, exact=True).click()

    def pick(self, name, slot=0):
        self.own.locator('.b-field').nth(slot).click()
        self.page.locator('.b-pick').filter(has=self.page.get_by_text(name, exact=True)).first.click()

    def fill(self, label, value):
        self.own.get_by_label(label, exact=True).fill(str(value))
        self.page.keyboard.press('Enter')

    def select(self, label, value):
        self.own.get_by_label(label, exact=True).select_option(value)

    def title(self):
        return self.own.locator('h1').inner_text()

    def export(self, button):
        with self.page.expect_download(timeout=60000) as info:
            self.own.get_by_role('button', name=button, exact=True).click()
        return Path(info.value.path()).read_bytes()

    def table(self, button='輸出數值'):
        """The exported numbers: names of the columns, then the rows as text."""
        rows = list(csv.reader(io.StringIO(self.export(button).decode('utf-8-sig'))))
        return rows[0], rows[1:]


def original(page):
    """Download the newest file exactly as it is kept."""
    go(page, '資料表')
    page.locator('.b-data').get_by_role('button', name='檔案動作：').last.click()
    with page.expect_download() as info:
        page.get_by_role('menuitem', name='下載原始檔', exact=True).click()
    return Path(info.value.path()).read_bytes()


def saved(page):
    """Save the project; returns the file and its description, read here without the product."""
    page.evaluate('''()=>{delete window.showSaveFilePicker;delete window.showOpenFilePicker;
        if(!window.saveLog){const note=(...a)=>window.saveLog.push([Math.round(performance.now()),...a]);
            addEventListener('keydown',e=>note('key',e.key,e.ctrlKey,document.activeElement?.tagName),true);
            addEventListener('click',e=>{if(e.target.download!==undefined)note('download',e.target.download)},true)}
        window.saveLog=[[Math.round(performance.now()),'start',document.querySelector('#status').textContent,document.hasFocus()]]}''')
    try:
        with page.expect_download() as info:
            page.keyboard.press('Control+s')
    except TimeoutError as error:
        # Tells a key that never arrived from a refused save and from a file the browser did not hand over.
        state = page.evaluate('''()=>({log:window.saveLog,now:performance.now(),status:document.querySelector('#status').textContent,
            closed:document.querySelector('#bench').inert,project:window.rfPreviewReloadState?.()})''')
        raise AssertionError(f'no project file after Ctrl+S: {state}') from error
    data = Path(info.value.path()).read_bytes()
    assert data[:8] == b'RFSBIN01'
    manifest = data[76:76 + struct.unpack_from('<I', data, 8)[0]]
    assert hashlib.sha256(manifest).hexdigest().encode() == data[12:76]
    page.wait_for_function("!document.querySelector('#bench').inert")
    return data, json.loads(manifest)


def resize(page, size):
    """Change the window size and wait for the page to react."""
    page.set_viewport_size(size)
    page.wait_for_function('w => innerWidth === w', arg=size['width'])
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
