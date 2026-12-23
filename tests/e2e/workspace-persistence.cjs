// Workspace autosave/restore acceptance on a real http origin with real browser restarts.
// Run after `npm run build`: node tests/e2e/workspace-persistence.cjs
// Env: RF_PLAYWRIGHT (module path), RF_CHROMIUM (browser executable), RF_RELEASE (release dir).
const {openStorage} = require('./panes.cjs');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');

const release = process.env.RF_RELEASE || path.resolve(__dirname, '../../release');
const pageName = 'RF_Studio_R2_M1_preview.html';
const s1p = rows => Buffer.from('# GHz S MA R 50\n' + rows);
const REF = { name: 'reference.s1p', bytes: s1p('1 1 179\n3 1 -179\n') };
const ZERO = { name: 'zero-phase.s1p', bytes: s1p('1 1 0\n2 1 0\n3 1 0\n') };
const LEGACY = Buffer.from('# GHz S RI R 50\n1 .25 .5\n');

function serve() {
  const server = http.createServer(async (req, res) => {
    try {
      const name = path.basename(new URL(req.url, 'http://x').pathname);
      if (name !== pageName) return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>blank</title>');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(await readFile(path.join(release, name)));
    } catch { res.writeHead(404).end(); }
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}
const status = (page, text) => page.waitForFunction(t => document.querySelector('#status').textContent.includes(t), text);
const autosave = (page, text) => page.waitForFunction(t => document.querySelector('#autosave').textContent.includes(t), text);
const idle = page => page.waitForFunction(() => !document.querySelector('main > .bar').inert);
const upload = (page, f) => page.locator('#file').setInputFiles({ name: f.name, mimeType: 'application/octet-stream', buffer: f.bytes });
// Everything a restored workspace must reproduce: chart DOM, plot titles, source list and active source.
const fingerprint = page => page.evaluate(() => ({
  plots: [...document.querySelectorAll('.plot-card')].map(c => ({ title: c.querySelector('h3')?.textContent, svg: c.querySelector('svg')?.outerHTML })),
  sources: [...document.querySelectorAll('#current option')].map(o => o.textContent),
  active: document.querySelector('#current').value
}));
const snapshot = page => page.evaluate(() => new Promise((ok, fail) => {
  const r = indexedDB.open('rf-studio-r2');
  r.onerror = () => fail(r.error);
  r.onsuccess = () => {
    const db = r.result;
    if (!db.objectStoreNames.contains('workspace')) { db.close(); return ok(null); }
    const g = db.transaction('workspace').objectStore('workspace').get('current');
    g.onsuccess = () => { db.close(); ok(g.result ?? null); };
  };
}));
async function launch(dir) {
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.RF_CHROMIUM || undefined, acceptDownloads: true, viewport: { width: 1366, height: 900 } });
  const page = ctx.pages()[0] || await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
async function open(s, url) { await s.page.goto(url); await openStorage(s.page); await s.page.waitForFunction(() => document.querySelector('#autosave').textContent !== ''); await idle(s.page); }
async function stop(s) { assert.deepEqual(s.errors, []); await s.ctx.close(); }

(async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`, url = `${origin}/${pageName}`;
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rf-ws-'));
  const pass = name => console.log('PASS', name);
  try {
    // 0. A profile written by the previous schema (v2, raw sources only) upgrades without loss.
    let s = await launch(dir);
    await s.page.goto(`${origin}/blank`);
    await s.page.evaluate(async bytes => {
      const buf = new Uint8Array(bytes).buffer, id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(x => x.toString(16).padStart(2, '0')).join('');
      await new Promise((ok, fail) => {
        const r = indexedDB.open('rf-studio-r2', 2);
        r.onupgradeneeded = () => r.result.createObjectStore('rawSources', { keyPath: 'id' });
        r.onsuccess = () => { const tx = r.result.transaction('rawSources', 'readwrite'); tx.objectStore('rawSources').add({ id, name: 'legacy.s1p', bytes: buf }); tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = () => fail(tx.error); };
        r.onerror = () => fail(r.error);
      });
    }, [...LEGACY]);
    await open(s, url);
    assert.match(await s.page.locator('#autosave').textContent(), /工作區會自動保存/);
    await s.page.click('#saved');
    await status(s.page, '已讀取清單');
    assert.deepEqual(await s.page.$$eval('#savedList option', o => o.map(x => x.textContent)), ['legacy.s1p']);
    assert.equal(await snapshot(s.page), null);
    pass('schema v2 → v3 upgrade keeps existing raw sources; no snapshot yet');

    // 1. Build a workspace with a derived curve; it autosaves.
    await upload(s.page, REF); await status(s.page, '已解析'); await idle(s.page);
    await s.page.selectOption('#mode', 'phase');
    await s.page.click('#addPlot');
    const chart = s.page.locator('.plot-card');
    await chart.getByRole('button', { name: '加入曲線' }).click();
    await upload(s.page, ZERO); await status(s.page, '已解析'); await idle(s.page);
    await chart.getByRole('button', { name: '加入曲線' }).click();
    const ops = chart.locator('details').filter({ has: s.page.locator('summary', { hasText: '數據操作與匯出' }) });
    await ops.locator('summary').click();
    await ops.getByLabel('曲線運算').selectOption('sub');
    await ops.getByRole('button', { name: '建立衍生曲線' }).click();
    await status(s.page, '已建立衍生曲線');
    await autosave(s.page, '已自動保存');
    const saved = await snapshot(s.page);
    assert.equal(saved.manifest.version, 3);
    assert.equal(saved.manifest.plots[0].traces.length, 3);
    assert.ok(saved.manifest.plots[0].traces.some(t => t.derivation?.op === 'sub'));
    const before = await fingerprint(s.page);
    assert.equal(before.plots.length, 1);
    assert.ok(before.plots[0].svg);
    pass('workspace with derived curve autosaved (manifest v3, 3 traces, raw bytes referenced by SHA-256)');
    await stop(s);

    // 2. Restart: workspace restored identically.
    s = await launch(dir);
    await open(s, url);
    await status(s.page, '已恢復上次工作區（2 個來源、1 張圖表');
    assert.deepEqual(await fingerprint(s.page), before);
    pass('browser restart restores sources, charts, derived curve and active source identically');

    // 3. Autosave transaction fails: the previous snapshot is kept intact.
    await s.page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.__restorePut = () => { IDBObjectStore.prototype.put = put; };
      IDBObjectStore.prototype.put = function (...a) { const r = put.apply(this, a); if (this.name === 'workspace') this.transaction.abort(); return r; };
    });
    await s.page.click('#addPlot');
    await autosave(s.page, '工作區自動保存失敗');
    await s.page.evaluate(() => window.__restorePut());
    assert.deepEqual((await snapshot(s.page)).manifest, saved.manifest);
    pass('failed autosave transaction leaves the previous snapshot unchanged and warns the user');
    await stop(s);

    s = await launch(dir);
    await open(s, url);
    await status(s.page, '已恢復上次工作區（2 個來源、1 張圖表');
    assert.deepEqual(await fingerprint(s.page), before);
    pass('restart after failed autosave restores the last committed workspace');

    // 4. A later change commits; restart reflects it.
    await s.page.click('#addPlot');
    await autosave(s.page, '已自動保存');
    const twoPlots = (await snapshot(s.page)).manifest.plots.length;
    assert.equal(twoPlots, 2);
    await stop(s);
    s = await launch(dir);
    await open(s, url);
    await status(s.page, '已恢復上次工作區（2 個來源、2 張圖表');
    pass('subsequent change autosaved and restored after restart (2 charts)');

    // 5. Tampered raw source: restore is refused, nothing half-applied, raw list still usable.
    await s.page.evaluate(() => new Promise(ok => {
      const r = indexedDB.open('rf-studio-r2');
      r.onsuccess = () => {
        const db = r.result, tx = db.transaction(['workspace', 'rawSources'], 'readwrite');
        const w = tx.objectStore('workspace').get('current');
        w.onsuccess = () => {
          const id = w.result.manifest.sources[1].id, raw = tx.objectStore('rawSources'), g = raw.get(id);
          g.onsuccess = () => { const v = g.result, b = new Uint8Array(v.bytes.slice(0)); b[b.length - 2] ^= 1; v.bytes = b.buffer; raw.put(v); };
        };
        tx.oncomplete = () => { db.close(); ok(); };
      };
    }));
    await stop(s);
    s = await launch(dir);
    await open(s, url);
    await status(s.page, '上次工作區無法恢復');
    assert.match(await s.page.locator('#status').textContent(), /完整性錯誤：zero-phase\.s1p/);
    assert.equal(await s.page.locator('.plot-card').count(), 0);
    assert.equal(await s.page.locator('#current option').count(), 0);
    await s.page.click('#saved');
    await status(s.page, '已讀取清單');
    assert.equal(await s.page.locator('#savedList option').count(), 3);
    pass('tampered referenced source: restore refused, workspace left empty, raw source list still available');

    // 6. Clear autosave: next restart starts empty, raw sources kept.
    await upload(s.page, REF); await status(s.page, '已解析'); await idle(s.page);
    await autosave(s.page, '已自動保存');
    await s.page.click('#clearAutosave');
    await status(s.page, '已清除自動保存的工作區');
    await idle(s.page);
    assert.equal(await snapshot(s.page), null);
    await stop(s);
    s = await launch(dir);
    await open(s, url);
    assert.match(await s.page.locator('#autosave').textContent(), /工作區會自動保存/);
    assert.equal(await s.page.locator('#current option').count(), 0);
    await s.page.click('#saved');
    await status(s.page, '已讀取清單');
    assert.equal(await s.page.locator('#savedList option').count(), 3);
    pass('clear autosave: restart starts empty, raw sources retained');

    // 7. Input during startup is never dropped or overwritten by a restore.
    await upload(s.page, ZERO); await status(s.page, '已解析'); await idle(s.page);
    await autosave(s.page, '已自動保存');
    await stop(s);
    s = await launch(dir);
    await s.page.goto(url); await openStorage(s.page);
    await upload(s.page, REF);
    await status(s.page, '已解析');
    await idle(s.page);
    const names = await s.page.$$eval('#current option', o => o.map(x => x.textContent));
    assert.ok(names.includes(REF.name));
    pass(`import issued during startup is kept (${names.join(', ')})`);
    await stop(s);
    console.log('\n9 workspace persistence checks passed');
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
