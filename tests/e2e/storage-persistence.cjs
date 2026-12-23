// P0 acceptance: IndexedDB persistence on a real http origin with a real browser restart.
// Run after `npm run build`: node tests/e2e/storage-persistence.cjs
// Env: RF_PLAYWRIGHT (module path), RF_CHROMIUM (browser executable), RF_RELEASE (release dir).
const {openStorage} = require('./panes.cjs');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');

const release = process.env.RF_RELEASE || path.resolve(__dirname, '../../release');
const pageName = 'RF_Studio_R2_M1_preview.html';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const s1p = rows => Buffer.from('! persistence\r\n# MHz S RI R 50\r\n' + rows);
const A = { name: 'alpha.s1p', bytes: s1p('1 .3 .4\r\n2 .1 0\r\n') };
const B = { name: 'beta.s1p', bytes: s1p('1 .5 .1\r\n2 .2 -.2\r\n3 .1 .1\r\n') };
const C = { name: 'gamma.s1p', bytes: s1p('1 .6 0\r\n2 .5 0\r\n') };
const D = { name: 'delta.s1p', bytes: s1p('1 .7 0\r\n2 .4 0\r\n') };

function serve() {
  const server = http.createServer(async (req, res) => {
    try {
      const file = path.join(release, path.basename(new URL(req.url, 'http://x').pathname));
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}

const status = (page, text) => page.waitForFunction(t => document.querySelector('#status').textContent.includes(t), text);
const idle = page => page.waitForFunction(() => !document.querySelector('main > .bar').inert);
async function upload(page, files) {
  await page.locator('#file').setInputFiles(files.map(f => ({ name: f.name, mimeType: 'application/octet-stream', buffer: f.bytes })));
}
async function savedList(page) {
  await page.click('#saved');
  await status(page, '已讀取清單');
  await idle(page);
  return page.$$eval('#savedList option', o => o.map(x => ({ id: x.value, name: x.textContent })));
}
// Raw IndexedDB inspection, independent of the application's storage module.
const dbRecords = page => page.evaluate(() => new Promise((ok, fail) => {
  const r = indexedDB.open('rf-studio-r2');
  r.onerror = () => fail(r.error);
  r.onsuccess = () => {
    const db = r.result;
    if (!db.objectStoreNames.contains('rawSources')) { db.close(); return ok([]); }
    const g = db.transaction('rawSources').objectStore('rawSources').getAll();
    g.onsuccess = () => { db.close(); ok(g.result.map(s => ({ id: s.id, name: s.name, bytes: [...new Uint8Array(s.bytes)] }))); };
    g.onerror = () => fail(g.error);
  };
}));
async function restoreAndDownload(page, id) {
  await page.selectOption('#savedList', id);
  await page.click('#restore');
  await status(page, '已解析');
  await idle(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#sourceDetail').getByRole('button', { name: '下載原始檔' }).click()]);
  return readFile(await dl.path());
}

async function launch(userDataDir) {
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    executablePath: process.env.RF_CHROMIUM || undefined, acceptDownloads: true, viewport: { width: 1366, height: 800 }
  });
  const page = ctx.pages()[0] || await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}

(async () => {
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/${pageName}`;
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), 'rf-idb-'));
  const results = [];
  const pass = name => { results.push(name); console.log('PASS', name); };
  try {
    // 1. Save a batch on a real origin.
    let s = await launch(userDataDir);
    await s.page.goto(url); await openStorage(s.page);
    assert.equal(await s.page.evaluate(() => isSecureContext && typeof indexedDB === 'object'), true);
    await upload(s.page, [A, B]);
    await status(s.page, '已解析並保存原始檔');
    await idle(s.page);
    let recs = await dbRecords(s.page);
    assert.deepEqual(recs.map(r => r.id).sort(), [sha(A.bytes), sha(B.bytes)].sort());
    pass('batch save on http://127.0.0.1 origin (2 records, keyed by byte SHA-256)');

    // 2. Duplicate import is idempotent (no second record, no failure).
    await upload(s.page, [A]);
    await status(s.page, '已解析並保存原始檔');
    await idle(s.page);
    assert.equal((await dbRecords(s.page)).length, 2);
    pass('re-import of identical bytes is idempotent');
    assert.deepEqual(s.errors, []);
    await s.ctx.close();

    // 3. Full browser process restart with the same profile, then list/restore/verify bytes.
    s = await launch(userDataDir);
    await s.page.goto(url); await openStorage(s.page);
    const list = await savedList(s.page);
    assert.deepEqual(list.map(x => x.id).sort(), [sha(A.bytes), sha(B.bytes)].sort());
    assert.deepEqual(Object.fromEntries(list.map(x => [x.id, x.name])), { [sha(A.bytes)]: A.name, [sha(B.bytes)]: B.name });
    for (const f of [A, B]) {
      const out = await restoreAndDownload(s.page, sha(f.bytes));
      assert.ok(out.equals(f.bytes), `${f.name} bytes differ after restart`);
      assert.equal(sha(out), sha(f.bytes));
    }
    assert.ok((await s.page.locator('#info').innerText()).length > 0);
    assert.equal(await s.page.locator('#chart svg').count(), 1);
    pass('browser restart: list, names, restore and byte-exact download (SHA-256 match)');

    // 4. Mid-transaction failure: abort on second add; batch must be atomic, workspace unaffected.
    await s.page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      let n = 0;
      window.__restoreAdd = () => { IDBObjectStore.prototype.add = add; };
      IDBObjectStore.prototype.add = function (...a) { const req = add.apply(this, a); if (++n === 2) this.transaction.abort(); return req; };
    });
    await upload(s.page, [C, D]);
    await status(s.page, '永久儲存失敗');
    await idle(s.page);
    await s.page.evaluate(() => window.__restoreAdd());
    recs = await dbRecords(s.page);
    assert.deepEqual(recs.map(r => r.id).sort(), [sha(A.bytes), sha(B.bytes)].sort(), 'partial batch was committed');
    const sources = await s.page.locator('#sourceList').innerText();
    assert.ok(sources.includes(C.name) && sources.includes(D.name), 'in-memory workspace lost imported sources');
    pass('mid-transaction abort: nothing from the failed batch persisted; UI warns and keeps in-memory data');

    // 5. Retry after failure succeeds.
    await upload(s.page, [C, D]);
    await status(s.page, '已解析並保存原始檔');
    await idle(s.page);
    assert.equal((await dbRecords(s.page)).length, 4);
    pass('retry after failure persists the batch');

    // 6. Tampered record is rejected on restore.
    await s.page.evaluate(id => new Promise((ok, fail) => {
      const r = indexedDB.open('rf-studio-r2');
      r.onsuccess = () => {
        const tx = r.result.transaction('rawSources', 'readwrite'); const st = tx.objectStore('rawSources');
        const g = st.get(id);
        g.onsuccess = () => { const v = g.result; const b = new Uint8Array(v.bytes.slice(0)); b[b.length - 2] ^= 1; v.bytes = b.buffer; st.put(v); };
        tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = () => fail(tx.error);
      };
    }), sha(C.bytes));
    await savedList(s.page);
    await s.page.selectOption('#savedList', sha(C.bytes));
    const before = await s.page.locator('#sourceDetail').innerText();
    await s.page.click('#restore');
    await status(s.page, '完整性錯誤');
    await idle(s.page);
    assert.equal(await s.page.locator('#sourceDetail').innerText(), before, 'tampered restore changed the active source');
    pass('tampered bytes detected on restore (SHA-256 integrity), workspace untouched');
    assert.deepEqual(s.errors, []);
    await s.ctx.close();

    // 7. Survives a second restart; other records unaffected by the tampered one.
    s = await launch(userDataDir);
    await s.page.goto(url); await openStorage(s.page);
    assert.equal((await savedList(s.page)).length, 4);
    const outD = await restoreAndDownload(s.page, sha(D.bytes));
    assert.ok(outD.equals(D.bytes));
    pass('second restart: 4 records listed, untampered record restores byte-exact');
    assert.deepEqual(s.errors, []);
    await s.ctx.close();

    console.log(`\n${results.length} storage persistence checks passed`);
  } finally {
    server.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
