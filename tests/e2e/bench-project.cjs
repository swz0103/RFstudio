// Saving and opening in the product: project files on disk, copies in this browser, and what happens when a write fails.
// Served from http://127.0.0.1, because the private file system that stands in for the pickers does not exist on file://.
// Every write goes through the production createWritable/close path. Run after `npm run build`: node tests/e2e/bench-project.cjs
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { engine, kind } = require('../support/browser.cjs');

const html = process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html'), pass = n => console.log('PASS', n);
const DATA = { name: 'reference.s1p', mimeType: 'text/plain', buffer: Buffer.from('# GHz S MA R 50\n1 1 179\n2 .5 0\n3 1 -179\n') }, FILE = 'RF_Studio.rfproject';
const pickers = () => {
  const root = () => navigator.storage.getDirectory(); window.__picks = { save: 0, open: 0 };
  window.showSaveFilePicker = async ({ suggestedName }) => { window.__picks.save++; return (await root()).getFileHandle(window.__saveAs || suggestedName, { create: true }); };
  window.showOpenFilePicker = async () => { window.__picks.open++; return [await (await root()).getFileHandle(window.__openName)]; };
};

(async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rf-project-')), body = await readFile(html), errors = [];
  const server = http.createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(req.url === '/blank' ? '<p>' : body)); await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/RF_Studio.html`;
  const launch = async () => { const ctx = await engine.launchPersistentContext(dir, { acceptDownloads: true, viewport: { width: 1366, height: 900 } }); await ctx.addInitScript(pickers); return ctx; };
  /** One window of the product, with the steps a user takes. */
  const open = async (ctx, reuse) => {
    const p = reuse ?? await ctx.newPage(); p.setDefaultTimeout(10000); if (!reuse) p.on('pageerror', e => errors.push(String(e))); await p.goto(url); await p.locator('#bench').waitFor();
    const idle = () => p.waitForFunction(() => !document.querySelector('#bench').inert), said = async t => { await p.waitForFunction(v => document.getElementById('status').textContent.includes(v), t).catch(async e => { throw new Error(`waited for 「${t}」, the page says 「${await p.locator('#status').textContent()}」, ${await p.locator('.b-saved').textContent()}`, { cause: e }); }); await idle(); }, forget = () => p.evaluate(() => { document.getElementById('status').textContent = ''; });
    const menu = async n => { await forget(); if (!await p.locator('.b-name').isVisible()) await chart(); await p.locator('.b-name').click(); await p.locator('.b-menu').getByText(n, { exact: true }).click(); }, chart = () => p.locator('.b-nav').getByText('曲線圖', { exact: true }).click();
    return {
      p, idle, said, menu, state: () => p.locator('.b-saved').textContent(), name: () => p.locator('.b-name').textContent(), key: async k => { await forget(); await p.keyboard.press(k); },
      add: async () => { await chart(); await p.getByRole('button', { name: '新增曲線圖或表格', exact: true }).click(); await p.getByRole('menuitem', { name: '直角座標圖' }).click(); await idle(); },
      undo: async () => { await chart(); await p.getByRole('button', { name: '復原' }).click(); await idle(); },
      charts: async () => { await chart(); await idle(); return p.locator('.w-stat .b-tab[data-k^="p:"]').evaluateAll(a => a.map(e => e.textContent)); },
      disk: n => p.evaluate(async v => [...new Uint8Array(await (await (await (await navigator.storage.getDirectory()).getFileHandle(v)).getFile()).arrayBuffer())], n),
      picks: () => p.evaluate(() => window.__picks), yes: () => p.once('dialog', d => d.accept()), blocked: () => p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; }),
      answer: a => p.locator(`#unsavedWorkspaceDialog [data-action=${a}]`).click(),
    };
  };
  try {
    // Files kept by an early version (database 2) while another window of that version is still open.
    const early = await engine.launch(), both = await early.newContext(), holder = await both.newPage(); await holder.goto(url.replace('RF_Studio.html', 'blank'));
    await holder.evaluate(() => new Promise((ok, fail) => { const r = indexedDB.open('rf-studio-r2', 2); r.onupgradeneeded = () => r.result.createObjectStore('rawSources', { keyPath: 'id' }).put({ id: 'a', bytes: new ArrayBuffer(1000) }); r.onsuccess = () => { window.held = r.result; ok(); }; r.onerror = () => fail(r.error); }));
    const late = await open(both); await late.p.locator('#file').setInputFiles(DATA); await late.said('已匯入'); await late.menu('存一份在瀏覽器'); await late.said('瀏覽器儲存失敗'); assert.equal((await late.charts()).length, 1, 'the work itself goes on');
    await holder.evaluate(() => window.held.close()); await late.menu('存一份在瀏覽器'); await late.said('讀回確認');
    assert.deepEqual(await late.p.evaluate(() => new Promise(ok => { const r = indexedDB.open('rf-studio-r2'); r.onsuccess = () => { const db = r.result, n = db.transaction('rawSources').objectStore('rawSources').count(); n.onsuccess = () => { ok([db.version, [...db.objectStoreNames].includes('workspaceSnapshots'), n.result]); db.close(); }; }; })), [3, true, 0], 'files no version reads are let go');
    await early.close(); pass('a database of an early version is brought up to date once the other window lets go');

    // A project opens on the page it was left on; one that was never open here goes to the page of its content.
    { const b = await engine.launch(), c = await b.newContext({ acceptDownloads: true }); await c.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
      const at = v => v.p.locator('#bench').getAttribute('data-page'), go = (v, n) => v.p.locator('.b-nav').getByText(n, { exact: true }).click(), listed = (v, n) => v.p.waitForFunction(k => document.querySelectorAll('.w-item').length === k, n), card = (v, n) => v.p.locator('.w-item', { hasText: n }).locator('.w-open').click();
      const drawn = await open(c); await go(drawn, '方塊圖'); await drawn.p.locator('.bd-library [data-kind=amplifier]').first().click(); const wait = drawn.p.waitForEvent('download'); await drawn.key('Control+s'); const file = path.join(dir, 'drawing.rfproject'); await (await wait).saveAs(file); await go(drawn, '首頁'); await listed(drawn, 1); await drawn.p.close();
      const table = await open(c); await table.p.locator('#file').setInputFiles({ ...DATA, name: 'values.s1p' }); await table.said('已匯入'); await go(table, '曲線圖'); await go(table, '首頁'); await listed(table, 2); await card(table, 'values'); assert.equal(await at(table), 'chart', 'the open project goes back to its page'); await table.p.close();
      const v = await open(c); await card(v, 'RF_Studio'); await v.said('已打開'); assert.equal(await at(v), 'diagram'); await go(v, '首頁'); await card(v, 'values'); await v.answer('discard'); await v.said('已打開 values'); assert.equal(await at(v), 'chart'); await v.p.close();
      const other = await b.newContext(); await other.addInitScript(() => { delete window.showOpenFilePicker; }); const w = await open(other); assert.equal(await at(w), 'desk'); await w.p.locator('#project').setInputFiles(file); await w.said('已開啟'); assert.equal(await at(w), 'diagram', 'a project file leaves the desk'); await b.close(); }
    pass('a project opens where it was left, or where its content is');

    const probe = await engine.launch(), q = await probe.newPage(); await q.goto(pathToFileURL(html).href);
    assert.deepEqual(await q.evaluate(() => [isSecureContext, typeof showSaveFilePicker, typeof showOpenFilePicker, typeof FileSystemWritableFileStream]), [true, ...kind === 'chromium' ? ['function', 'function'] : ['undefined', 'undefined'], 'function']); await probe.close(); pass('opened by double-click, Chromium has the real file dialogs and the others download');

    let ctx = await launch(), w = await open(ctx), p = w.p; assert.equal(await w.state(), ''); assert.equal(await w.blocked(), false);
    await p.locator('#file').setInputFiles(DATA); await w.said('已匯入'); assert.equal(await w.state(), '未存檔'); assert.match(await p.title(), /\* — RF Studio$/); assert.ok(await w.blocked());
    await w.key('Control+s'); await w.said('已儲存到 ' + FILE); assert.equal(await w.state(), '已存檔'); assert.equal(await w.name(), 'RF_Studio'); assert.doesNotMatch(await p.title(), /\*/); assert.equal(await w.blocked(), false);
    const first = await w.disk(FILE); assert.equal(Buffer.from(first.slice(0, 8)).toString(), 'RFSBIN01'); await w.add(); assert.equal(await w.state(), '未存檔'); await w.key('Control+s'); await w.said('已儲存到');
    assert.equal((await w.picks()).save, 1, 'the place is asked for once'); const saved = await w.disk(FILE); assert.ok(saved.length > first.length); pass('Ctrl+S writes a project file and then the same file again');

    await w.add(); await p.evaluate(() => { const f = FileSystemWritableFileStream.prototype, old = f.write; f.write = async function () { f.write = old; throw new DOMException('disk full', 'QuotaExceededError'); }; });
    await w.menu('儲存'); await w.said('原檔未變更'); assert.deepEqual(await w.disk(FILE), saved); assert.equal(await w.state(), '存檔失敗'); assert.ok(await w.blocked()); await w.undo(); pass('a failed write leaves the file as it was and says so');
    await w.add(); await p.evaluate(() => { const f = FileSystemWritableFileStream.prototype, old = f.close; f.close = async function () { f.close = old; await old.call(this); throw new DOMException('close result lost', 'UnknownError'); }; });
    await w.menu('儲存'); await w.said('無法確認寫入結果'); assert.equal(await w.state(), '存檔失敗'); assert.ok((await w.disk(FILE)).length > saved.length);
    for (const mode of ['reject', 'wrong-size', 'wrong-byte']) {
      await w.add(); await p.evaluate(m => { const f = FileSystemFileHandle.prototype, old = f.getFile; f.getFile = async function () { f.getFile = old; if (m === 'reject') throw new DOMException('readback failed', 'NotReadableError'); if (m === 'wrong-size') return new File([], this.name); const bytes = new Uint8Array(await (await old.call(this)).arrayBuffer()); bytes[bytes.length - 1] ^= 1; return new File([bytes], this.name); }; }, mode);
      await w.menu('儲存'); await w.said('已寫入但無法驗證'); assert.equal(await w.state(), '存檔失敗'); assert.doesNotMatch(await p.locator('#status').textContent(), /原檔未變更/);
    }
    for (let i = 0; i < 4; i++) await w.undo(); assert.ok(await w.blocked(), 'going back does not make an unverified file count as saved'); await w.menu('儲存'); await w.said('已儲存到'); assert.equal(await w.state(), '已存檔'); assert.equal((await w.charts()).length, 2); pass('a write that cannot be confirmed is never shown as saved');

    await w.add(); await w.menu('存一份在瀏覽器'); await w.said('讀回確認'); assert.equal(await w.state(), '已存在這台電腦的瀏覽器'); assert.match(await p.title(), /\* — RF Studio$/, 'the file on disk is still behind'); await w.key('Control+s'); await w.said('已儲存到'); assert.equal((await w.charts()).length, 3);
    await p.evaluate(() => { window.__saveAs = '天線比較.rfproject'; }); await w.key('Control+Shift+S'); await w.said('已儲存到 天線比較.rfproject'); assert.equal(await w.name(), '天線比較'); pass('a copy in the browser, the file, and another file are kept apart'); await ctx.close();

    ctx = await launch(); w = await open(ctx); p = w.p; await p.evaluate(n => { window.__openName = n; }, FILE); await w.key('Control+o'); await w.said('已開啟 ' + FILE); assert.equal(await w.name(), 'RF_Studio'); assert.equal(await w.state(), '已存檔'); assert.equal((await w.charts()).length, 3);
    await w.add(); await w.menu('開啟專案'); await w.answer('cancel'); await w.said('已取消開啟專案'); assert.equal((await w.charts()).length, 4); assert.equal((await w.picks()).open, 2);
    let warned = false; p.on('dialog', d => { warned ||= d.type() === 'beforeunload'; void d.accept(); }); await p.close({ runBeforeUnload: true }); await new Promise(r => setTimeout(r, 500)); assert.ok(warned); pass('opening and closing ask before unsaved work is lost'); await ctx.close();

    ctx = await launch(); w = await open(ctx); p = w.p; await p.evaluate(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; }); const [d] = await Promise.all([p.waitForEvent('download'), w.menu('儲存')]); assert.equal(d.suggestedFilename(), FILE); await w.said('已下載專案檔'); assert.notEqual(await w.state(), '已存檔'); pass('other browsers download the project instead');

    // Copies in the browser: two windows, failing writes, damage, and the copy before.
    const restore = async v => { await v.menu('還原瀏覽器裡的那份'); await v.said('已還原瀏覽器裡的那份'); }, two = await open(ctx); await restore(w); await restore(two); assert.equal(await two.state(), '已存在這台電腦的瀏覽器'); const old = await w.charts();
    await w.add(); await w.menu('存一份在瀏覽器'); await w.said('讀回確認'); const latest = await w.charts(); await two.add(); await two.add(); await two.menu('存一份在瀏覽器'); await two.said('其他視窗或工作階段變更'); assert.equal(await two.state(), '存檔失敗'); two.yes(); await restore(two); assert.deepEqual(await two.charts(), latest); pass('a window that is behind cannot overwrite a newer copy');
    for (const kind of ['abort', 'quota']) {
      await w.add(); await p.evaluate(k => { const f = IDBObjectStore.prototype, put = window.__put = f.put; f.put = function (...a) { if (this.name !== 'workspaceSnapshots') return put.apply(this, a); if (k === 'quota' && a[0].id === 'current') throw new DOMException('injected quota failure', 'QuotaExceededError'); const r = put.apply(this, a); if (k === 'abort') this.transaction.abort(); return r; }; }, kind);
      await w.menu('存一份在瀏覽器'); await w.said('瀏覽器儲存失敗'); await p.evaluate(() => { IDBObjectStore.prototype.put = window.__put; }); assert.equal(await w.state(), '存檔失敗'); await two.p.reload(); await two.p.locator('#bench').waitFor(); await restore(two); assert.deepEqual(await two.charts(), latest);
    }
    pass('a failed browser write keeps the copy that was there');
    const store = make => two.p.evaluate(code => new Promise((ok, fail) => { const r = indexedDB.open('rf-studio-r2'); r.onerror = () => fail(r.error); r.onsuccess = () => { const db = r.result, tx = db.transaction('workspaceSnapshots', 'readwrite'), s = tx.objectStore('workspaceSnapshots'), g = s.get('current'); g.onsuccess = () => { s.put({ ...g.result, archive: code === 'blob' ? new Blob([g.result.archive]) : new TextEncoder().encode('damaged').buffer }); }; tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = () => fail(tx.error); }; }), make);
    await store('blob'); await restore(two); assert.deepEqual(await two.charts(), latest); pass('a copy written by an earlier version, kept as a Blob, still opens'); await store('damaged');
    await two.menu('還原瀏覽器裡的那份'); await two.said('還原失敗'); assert.deepEqual(await two.charts(), latest, 'the open project stays'); two.yes(); await two.menu('還原更早的一份'); await two.said('已還原更早的一份'); assert.deepEqual(await two.charts(), old); assert.equal(await two.state(), '未存檔');
    await two.menu('存一份在瀏覽器'); await two.said('讀回確認'); await two.p.reload(); await two.p.locator('#bench').waitFor(); await restore(two); assert.deepEqual(await two.charts(), old); pass('a damaged copy is refused and the one before brings the work back');

    // Opening a file over unsaved work: save first, and only then replace.
    const other = { name: 'other.rfproject', mimeType: 'application/octet-stream', buffer: Buffer.from(saved) }; await two.add(); const mine = await two.charts(), offer = async a => { await two.p.locator('#project').setInputFiles(other); await two.answer(a); };
    await two.p.evaluate(() => { const f = IDBObjectStore.prototype, put = window.__put = f.put; f.put = function (...a) { if (this.name === 'workspaceSnapshots') throw new DOMException('injected save failure', 'QuotaExceededError'); return put.apply(this, a); }; });
    await offer('save'); await two.said('失敗'); await two.p.evaluate(() => { IDBObjectStore.prototype.put = window.__put; }); assert.deepEqual(await two.charts(), mine, 'nothing is replaced when saving failed'); await offer('save'); await two.said('已開啟 other.rfproject'); assert.equal((await two.charts()).length, 2); assert.equal(await two.blocked(), false, 'nothing is lost: the project is still what the file holds'); assert.equal(await two.state(), '已存檔'); await two.add(); assert.equal(await two.state(), '未存檔'); assert.ok(await two.blocked(), 'a change after that is not in the file'); two.yes(); await restore(two); assert.deepEqual(await two.charts(), mine);
    await two.p.locator('#project').setInputFiles({ ...other, buffer: Buffer.from(saved.map((v, i) => i === saved.length - 40 ? v ^ 255 : v)) }); await two.said('失敗'); assert.deepEqual(await two.charts(), mine); pass('another project replaces unsaved work only after it is safe, and a damaged file never does');
    assert.deepEqual(errors, []); await ctx.close();
  } finally { server.close(); await rm(dir, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exit(1); });
