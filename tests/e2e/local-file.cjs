// Local project files (Open / Save / Save As) acceptance.
// The flow runs on http://127.0.0.1 because the origin-private file system used as a picker stand-in is
// unavailable on file://; a separate probe checks the real pickers are exposed when opened from file://.
// Native pickers cannot be driven headlessly, so they are replaced by real FileSystemFileHandles from the
// origin-private file system: every write goes through the production createWritable/close path.
// Run after `npm run build`: node tests/e2e/local-file.cjs
const {openStorage} = require('./panes.cjs');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { mkdtemp, rm } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const http = require('node:http');
const { readFile: readDisk } = require('node:fs/promises');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');

const html = process.env.RF_HTML || path.resolve(__dirname, '../../release/RF_Studio_R2_M1_preview.html');
const fileUrl = pathToFileURL(html).href;
let url;
const REF = { name: 'reference.s1p', buffer: Buffer.from('# GHz S MA R 50\n1 1 179\n3 1 -179\n') };

const pickers = () => {
  const root = () => navigator.storage.getDirectory();
  window.__picks = { save: 0, open: 0 };
  window.showSaveFilePicker = async ({ suggestedName }) => { window.__picks.save++; return (await root()).getFileHandle(window.__saveAs || suggestedName, { create: true }); };
  window.showOpenFilePicker = async () => { window.__picks.open++; return [await (await root()).getFileHandle(window.__openName)]; };
};
const status = (page, text) => page.waitForFunction(t => document.querySelector('#status').textContent.includes(t), text);
const fileState = page => page.locator('#fileState').textContent();
const idle = page => page.waitForFunction(() => !document.querySelector('main > .bar').inert);
const autosaved = page => page.waitForFunction(() => document.querySelector('#autosave').textContent.includes('已自動保存'));
const readFile = (page, name) => page.evaluate(async n => {
  const f = await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile();
  return [...new Uint8Array(await f.arrayBuffer())];
}, name);
// Clear the autosave label first so the wait below can only be satisfied by a save made after this edit.
const edit = async page => { await page.evaluate(() => { document.querySelector('#autosave').textContent = '·'; }); await page.click('#addPlot'); await idle(page); await autosaved(page); };
const picks = page => page.evaluate(() => window.__picks);
const plots = page => page.evaluate(() => [...document.querySelectorAll('.plot-card')].map(c => c.querySelector('svg')?.outerHTML ?? c.textContent));
const key = (page, combo) => page.keyboard.press(combo);

async function launch(dir) {
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.RF_CHROMIUM || undefined, acceptDownloads: true, viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript(pickers);
  const page = ctx.pages()[0] || await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url); await openStorage(page);
  await page.waitForFunction(() => document.querySelector('#autosave').textContent !== '');
  await idle(page);
  return { ctx, page, errors };
}
async function stop(s) { assert.deepEqual(s.errors, []); await s.ctx.close(); }
const pass = n => console.log('PASS', n);

(async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rf-file-'));
  const body = await readDisk(html);
  const server = http.createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body));
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${server.address().port}/RF_Studio.html`;
  try {
    // 0. Opened by double-click (file://), Chromium exposes the real save/open dialogs to the page.
    const probe = await chromium.launch({ executablePath: process.env.RF_CHROMIUM || undefined });
    const pp = await probe.newPage();
    await pp.goto(fileUrl); await openStorage(pp);
    assert.deepEqual(await pp.evaluate(() => [isSecureContext, typeof showSaveFilePicker, typeof showOpenFilePicker, typeof FileSystemWritableFileStream]), [true, 'function', 'function', 'function']);
    await probe.close();
    pass('file:// page is a secure context with showSaveFilePicker / showOpenFilePicker available');

    let s = await launch(dir);
    let p = s.page;
    assert.equal(await fileState(p), '未命名專案');

    // 1. New work is marked unsaved.
    await p.locator('#file').setInputFiles({ ...REF, mimeType: 'application/octet-stream' });
    await status(p, '已解析'); await idle(p);
    await edit(p);
    assert.match(await fileState(p), /未命名專案 ● 尚未儲存/);
    assert.match(await p.title(), /^● 未命名專案/);
    pass('new workspace shows 未命名專案 ● 尚未儲存 in panel and window title');

    // 2. Ctrl+S on an unnamed project asks for a location, writes a binary project, clears the mark.
    await key(p, 'Control+s');
    await status(p, '已儲存到 RF_Studio.rfproject'); await idle(p);
    assert.equal(await fileState(p), '檔案：RF_Studio.rfproject');
    assert.equal((await picks(p)).save, 1);
    let bytes = await readFile(p, 'RF_Studio.rfproject');
    assert.equal(Buffer.from(bytes.slice(0, 8)).toString(), 'RFSBIN01');
    pass('Ctrl+S → save dialog → RFSBIN01 file written to disk, unsaved mark cleared');

    // 3. Further edits: Ctrl+S writes to the same file without asking again.
    await edit(p);
    assert.match(await fileState(p), /● 尚未儲存/);
    await key(p, 'Control+s');
    await status(p, '已儲存到 RF_Studio.rfproject'); await idle(p);
    assert.equal((await picks(p)).save, 1);
    const saved = await readFile(p, 'RF_Studio.rfproject');
    assert.ok(saved.length > bytes.length, 'second save should contain the added chart');
    const savedPlots = await plots(p);
    assert.equal(savedPlots.length, 2);
    pass('subsequent Ctrl+S overwrites the same file silently');

    // 4. Failed write keeps the previous file intact.
    await p.click('#addPlot'); await idle(p);
    await p.evaluate(() => {
      const write = FileSystemWritableFileStream.prototype.write;
      FileSystemWritableFileStream.prototype.write = async function () { FileSystemWritableFileStream.prototype.write = write; throw new DOMException('disk full', 'QuotaExceededError'); };
    });
    await p.click('#saveFile');
    await status(p, '原檔未變更'); await idle(p);
    assert.deepEqual(await readFile(p, 'RF_Studio.rfproject'), saved);
    assert.match(await fileState(p), /● 尚未儲存/);
    await p.evaluate(() => { document.querySelector('#autosave').textContent = '·'; }); await p.click('#undoPlot'); await idle(p); await autosaved(p);
    assert.equal(await fileState(p), '檔案：RF_Studio.rfproject');
    pass('write failure: file on disk unchanged, still marked unsaved; undo back to saved state clears the mark');

    // Exercise the real writable stream, but inject failures around close and read-back.
    await edit(p);
    await p.evaluate(() => {
      const proto = FileSystemWritableFileStream.prototype;
      const close = proto.close;
      proto.close = async function () {
        proto.close = close;
        await close.call(this);
        throw new DOMException('close result lost', 'UnknownError');
      };
    });
    await p.click('#saveFile');
    await status(p, '無法確認寫入結果'); await idle(p);
    const afterClose = await readFile(p, 'RF_Studio.rfproject');
    assert.ok(afterClose.length > saved.length);
    assert.match(await fileState(p), /● 尚未儲存/);
    assert.doesNotMatch(await p.locator('#status').textContent(), /原檔未變更/);
    pass('ambiguous close reports uncertainty even if disk bytes changed');

    for (const failure of ['reject', 'wrong-size']) {
      await edit(p);
      const oldBytes = await readFile(p, 'RF_Studio.rfproject');
      await p.evaluate(mode => {
        const proto = FileSystemFileHandle.prototype;
        const getFile = proto.getFile;
        proto.getFile = async function () {
          proto.getFile = getFile;
          if (mode === 'reject') throw new DOMException('readback failed', 'NotReadableError');
          return new File([], this.name);
        };
      }, failure);
      // The previous iteration left the same message; clear it so we wait for this save, not the last one.
      await p.evaluate(() => { document.querySelector('#status').textContent = ''; });
      await p.click('#saveFile');
      await status(p, '已寫入但無法驗證'); await idle(p);
      assert.ok((await readFile(p, 'RF_Studio.rfproject')).length > oldBytes.length);
      assert.match(await fileState(p), /● 尚未儲存/);
      assert.doesNotMatch(await p.locator('#status').textContent(), /原檔未變更/);
      pass(`post-close readback failure (${failure}) reports changed but unverified file`);
    }
    await p.click('#undoPlot'); await idle(p);
    await p.click('#undoPlot'); await idle(p);
    await p.click('#undoPlot'); await idle(p);
    assert.match(await fileState(p), /● 尚未儲存/, 'undo cannot mark an unverified on-disk file clean');
    await p.click('#saveFile');
    await status(p, '已儲存到 RF_Studio.rfproject'); await idle(p);
    assert.deepEqual(await readFile(p, 'RF_Studio.rfproject'), saved);

    // 5. Browser restart: linked file and clean state come back; Ctrl+S still targets it.
    await stop(s);
    s = await launch(dir); p = s.page;
    await status(p, '已恢復上次工作區「RF_Studio.rfproject」');
    // Let the restore-triggered clean autosave settle before observing the next edit's save.
    await autosaved(p);
    assert.equal(await fileState(p), '檔案：RF_Studio.rfproject');
    await edit(p);
    await stop(s);
    s = await launch(dir); p = s.page;
    await status(p, '含尚未儲存的變更');
    assert.match(await fileState(p), /RF_Studio\.rfproject ● 尚未儲存/);
    await key(p, 'Control+s');
    await status(p, '已儲存到 RF_Studio.rfproject'); await idle(p);
    assert.equal((await picks(p)).save, 0, 'restart must not ask for a location again');
    assert.equal((await plots(p)).length, 3);
    pass('restart keeps the linked file and its unsaved state; Ctrl+S saves to it without a dialog');

    // 6. Save As switches the linked file.
    await p.evaluate(() => { window.__saveAs = '天線比較.rfproject'; });
    await key(p, 'Control+Shift+s');
    await status(p, '已儲存到 天線比較.rfproject'); await idle(p);
    assert.equal(await fileState(p), '檔案：天線比較.rfproject');
    pass('Ctrl+Shift+S → Save As to a new name; it becomes the linked file');

    // 7. Ctrl+O opens a file from disk into a cleared session; content matches what was saved.
    await p.click('#clearAutosave'); await idle(p);
    await stop(s);
    s = await launch(dir); p = s.page;
    assert.equal(await fileState(p), '未命名專案');
    await p.evaluate(() => { window.__openName = 'RF_Studio.rfproject'; });
    await key(p, 'Control+o');
    await status(p, '已開啟 RF_Studio.rfproject'); await idle(p);
    assert.equal(await fileState(p), '檔案：RF_Studio.rfproject');
    assert.equal((await plots(p)).length, 3);
    pass('Ctrl+O opens the project file from disk with integrity check');

    // 8. Opening another project with unsaved changes asks first; declining keeps the work.
    await edit(p);
    let asked = 0;
    p.once('dialog', d => { asked++; d.dismiss(); });
    await p.click('#openFile');
    await p.waitForTimeout(300);
    assert.equal(asked, 1);
    assert.equal((await plots(p)).length, 4);
    assert.equal((await picks(p)).open, 1);
    pass('open with unsaved changes asks for confirmation; cancel keeps the workspace');

    // 9. Closing with unsaved changes triggers the browser's leave-page warning.
    let warned = false;
    p.on('dialog', d => { if (d.type() === 'beforeunload') warned = true; d.accept(); });
    await p.close({ runBeforeUnload: true });
    await new Promise(r => setTimeout(r, 500));
    assert.ok(warned);
    pass('closing with unsaved changes shows the leave-page warning');
    await s.ctx.close();

    // 10. Browsers without the File System Access API fall back to a download.
    s = await launch(dir); p = s.page;
    await p.evaluate(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#saveFile')]);
    assert.equal(dl.suggestedFilename(), 'RF_Studio.rfproject');
    await status(p, '已下載專案檔'); await idle(p);
    pass('fallback: Save downloads RF_Studio.rfproject when direct file access is unavailable');
    await stop(s);

    console.log('\n14 local project file checks passed');
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
