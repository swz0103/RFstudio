"""How the suites drive the product page: open it, bring files in, calibrate, extract and analyse."""
import csv
import hashlib
import io
import json
import re
import struct
from pathlib import Path

from playwright.sync_api import TimeoutError

PAGE = (Path(__file__).resolve().parents[2] / 'release/RF_Studio.html').as_uri()
# The same program with the page 計算, which the delivered file does not have. `npm run build` makes both.
ANALYSIS_PAGE = (Path(__file__).resolve().parents[2] / 'build/RF_Studio_analysis.html').as_uri()


def go(page, name):
    """Open a part of the program from the row of pages at the top."""
    page.locator('.b-nav').get_by_text(name, exact=True).click()


class Analysis:
    """One tool of the 計算 page: choose files, set values, take the exported file."""

    def __init__(self, page, name):
        self.page, self.own = page, page.locator('.b-tool-own')
        go(page, '計算')
        page.locator('.w-rib').get_by_role('button', name=name, exact=True).click()

    def pick(self, name, slot=0):
        self.own.locator('.b-field, .b-primary[aria-haspopup]').nth(slot).click()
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

def bring(page, files):
    """Bring files into the project."""
    page.locator('#file').set_input_files([str(f) for f in files] if isinstance(files, (list, tuple)) else str(files))
    page.wait_for_function("() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert")


def pick_file(page, field, name):
    """Choose a file by its name in the menu of a field."""
    field.click()
    page.locator('.b-picker .b-pick').filter(has=page.locator('.b-pick-name').get_by_text(name, exact=True)).first.click()


class Calibration:
    """The 校正 page: method, files on the boards, options, then the corrected file."""

    BOARD = {'short': '短路', 'open': '開路', 'load': '匹配', 'thru': '直通', 'reflect': '反射（短路或開路）', 'dut': '待測件'}

    def __init__(self, page, method):
        self.page, self.root = page, page.locator('.b-cal')
        go(page, '校正')
        back = page.get_by_role('button', name='改設定', exact=True)
        if back.is_visible():
            back.click()
        self.root.locator('.b-method').and_(page.get_by_role('button', name=method, exact=True)).click()

    def _board(self, board):
        name = self.BOARD.get(board, board) + '電路板'
        return self.root.locator('.b-board-row').filter(has=self.page.get_by_role('img', name=name, exact=True))

    def pick(self, board, name, port=0):
        """The file of a board; port 1 or 2 for a reflection read at each port on its own."""
        fields = self._board(board).locator('.b-field')
        pick_file(self.page, fields.nth(port - 1) if port else fields.last, name)

    def files(self, **boards):
        """Boards and their files; two names are the readings at port 1 and port 2."""
        for board, names in boards.items():
            for port, name in enumerate(names if isinstance(names, (list, tuple)) else [names]):
                self.pick(board, name, port + 1 if isinstance(names, (list, tuple)) else 0)

    def lines(self, lines, thru):
        """(file, length in mm) of every line after the thru."""
        if not self.root.locator('.b-length').count():
            self.select('線長', 'typed')
        rows = self.page.locator('.w-rib')
        while rows.get_by_role('button', name='加一條線', exact=True).count() and self.root.locator('.b-length').count() - 1 != len(lines):
            more = self.root.locator('.b-length').count() - 1 < len(lines)
            rows.get_by_role('button', name='加一條線' if more else '少一條線', exact=True).click()
        boards = [('thru', *thru), *(('傳輸線' + (f' {k + 1}' if len(lines) > 1 else ''), *v) for k, v in enumerate(lines))]
        for board, name, _ in boards:
            self.pick(board, name)
        for board, _, length in boards:
            field = self._board(board).locator('.b-length')
            field.fill(repr(float(length)))
            field.press('Enter')

    def options(self):
        """Show the definitions of the standards and the reference plane."""
        button = self.page.get_by_role('button', name='標準件與選項', exact=True)
        if button.get_attribute('aria-pressed') != 'true':
            button.click()

    def select(self, label, value):
        self.options()
        self.root.get_by_label(label, exact=True).select_option(value)

    def fill(self, label, value):
        self.options()
        field = self.root.get_by_label(label, exact=True)
        more = self.root.locator('.b-cal-options .b-more:not([open])', has=self.page.get_by_label(label, exact=True))
        if more.count():
            more.locator('summary').click()
        field.fill(str(value))
        field.press('Enter')

    def known(self, kind, name):
        """A standard described by a file."""
        self.select(self.BOARD[kind] + '的定義', 'file')
        row = self.root.locator('.b-opt').filter(has=self.page.get_by_label(self.BOARD[kind] + '的定義', exact=True))
        pick_file(self.page, row.locator('xpath=following-sibling::*[1]').locator('.b-field'), name)

    def switches(self, forward, reverse):
        """Switch terms, one file for each port."""
        self.options()
        for start, name in (('正向', forward), ('反向', reverse)):
            pick_file(self.page, self.root.locator('.b-opt-files .b-slot').filter(has_text=start).locator('.b-field'), name)

    def run(self, common=0):
        """Calibrate; common is the number of shared frequencies to agree to. Returns the title of the result."""
        self.page.get_by_role('button', name='開始校正', exact=True).click()
        if common:
            self.page.get_by_role('button', name=f'只用共同的 {common} 點', exact=True).click()
        title = self.root.locator('.b-cal-result h1')
        try:
            title.wait_for(timeout=120000)
        except TimeoutError as error:
            raise AssertionError('no result: ' + self.page.locator('#status').inner_text()) from error
        return title.inner_text()

    def export(self, result=None):
        """The corrected file as the user gets it; with several results, the one of that name."""
        if result:
            self.root.locator('.b-result-list .b-tab').filter(has=self.page.get_by_text(result, exact=True)).click()
        with self.page.expect_download(timeout=60000) as info:
            self.root.get_by_role('button', name=re.compile(r'^輸出 S\dP$')).click()
        return Path(info.value.path()).read_bytes()


class Extraction:
    """The 參數萃取 view: the coefficients of one standard from its measured file."""

    def __init__(self, page):
        self.page, self.root = page, page.locator('.b-cal')
        go(page, '校正')
        for name in ('改設定', '回到校正'):
            back = page.get_by_role('button', name=name, exact=True)
            if back.is_visible():
                back.click()
        page.get_by_role('button', name='參數萃取', exact=True).click()

    def solve(self, kind, name, low, high):
        """Fit a standard over a range in GHz; returns the title."""
        self.kind = Calibration.BOARD[kind]
        self.root.locator('.b-form').get_by_role('button', name=self.kind, exact=True).click()
        pick_file(self.page, self.root.locator('.b-form .b-field').first, name)
        for label, value in (('最低頻率', low), ('最高頻率', high)):
            field = self.root.get_by_label(label, exact=True)
            field.fill(str(value))
            field.press('Enter')
        self.page.wait_for_function('''() => new Promise(done => setTimeout(() => done([...document.querySelectorAll('.b-cal h1')]
            .some(h => h.offsetParent && !/^(計算中|選)/.test(h.textContent))), 60))''')
        return self.root.locator('h1:visible').first.inner_text()

    def export(self):
        with self.page.expect_download(timeout=60000) as info:
            self.page.get_by_role('button', name='輸出模型檔', exact=True).click()
        return Path(info.value.path()).read_bytes()

    def use(self):
        """Take the coefficients into the calibration; returns them as the page shows them."""
        self.page.get_by_role('button', name='用在校正', exact=True).click()
        prefix = self.kind + ' '
        return {field.get_attribute('aria-label')[len(prefix):]: float(field.input_value())
                for field in self.root.locator(f'.b-opt-fields input[aria-label^="{prefix}"]').all()}


def original(page):
    """Download the newest file exactly as it is kept."""
    go(page, '曲線圖')
    page.locator('.b-chart').get_by_role('button', name='檔案動作：').last.click()
    with page.expect_download() as info:
        page.get_by_role('menuitem', name='下載原始檔', exact=True).click()
    return Path(info.value.path()).read_bytes()


def sheet(page):
    """Every value of the newest S-parameter file, through 轉成表格: names of the columns, then the rows."""
    go(page, '曲線圖')
    page.locator('.b-chart .b-file').last.dblclick()
    page.locator('.w-win.on .b-table').wait_for()
    page.locator('.w-rib').get_by_label('數值格式', exact=True).select_option('complex')
    files = page.locator('.b-file-name').count()
    page.locator('.w-rib').get_by_role('button', name='轉成表格', exact=True).click()
    page.wait_for_function('n => document.querySelectorAll(".b-file-name").length > n', arg=files)
    rows = list(csv.reader(io.StringIO(original(page).decode('utf-8-sig'))))
    return rows[0], rows[1:]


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
    page.wait_for_function("() => !document.querySelector('#bench').inert")
    return data, json.loads(manifest)


def resize(page, size):
    """Change the window size and wait for the page to react."""
    page.set_viewport_size(size)
    page.wait_for_function('w => innerWidth === w', arg=size['width'])
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
