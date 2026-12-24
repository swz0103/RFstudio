"""How the suites drive the product page: open it, bring files in, show the full calibration and analysis panels."""
import hashlib
import json
import struct
from pathlib import Path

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


def original(page):
    """Download the newest file exactly as it is kept."""
    go(page, '資料表')
    page.locator('.b-data').get_by_role('button', name='檔案動作：').last.click()
    with page.expect_download() as info:
        page.get_by_role('menuitem', name='下載原始檔', exact=True).click()
    return Path(info.value.path()).read_bytes()


def saved(page):
    """Save the project; returns the file and its description, read here without the product."""
    page.evaluate('()=>{delete window.showSaveFilePicker;delete window.showOpenFilePicker}')
    with page.expect_download() as info:
        page.keyboard.press('Control+s')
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
