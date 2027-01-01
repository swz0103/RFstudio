// What is left after the worst moments: the browser's storage is really full, and the browser is killed in the middle of a write.
// Served from http://127.0.0.1, because the private file system that stands in for the pickers does not exist on file://.
// Run after `npm run build`: node tests/e2e/bench-safety.cjs
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { readdirSync, readFileSync } = require('node:fs');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { engine, kind } = require('../support/browser.cjs');

const html = process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html'), pass = n => console.log('PASS', n), wait = ms => new Promise(ok => setTimeout(ok, ms));
const FILE = 'RF_Studio.rfproject', ROUNDS = 6;
/** A measurement of about `mb` megabytes that does not compress. */
const sweep = (name, mb, seed) => { let x = seed, text = '# MHz S RI R 50\n'; const n = () => { x = (x * 48271) % 2147483647; return (x / 2147483647 - .5).toFixed(12); }; for (let f = 1; text.length < mb * 1e6; f++) text += `${f} ${n()} ${n()}\n`; return { name, mimeType: 'text/plain', buffer: Buffer.from(text) }; };
const pickers = file => { window.showSaveFilePicker = window.showOpenFilePicker = undefined; const pick = async () => (await navigator.storage.getDirectory()).getFileHandle(file, { create: true }); window.showSaveFilePicker = pick; window.showOpenFilePicker = async () => [await pick()]; };
/** Firefox has no pickers: there a project is saved as a download, and the test does the same. Its private file system would be no fair stand-in, either: killed
 * while a write is closed, Firefox can leave an empty file there. The program never keeps anything in it. */
/** Ends every process that works on this profile, without a chance to finish anything. */
const kill = dir => { let n = 0; for (const pid of readdirSync('/proc').filter(v => /^\d+$/.test(v))) try { if (Number(pid) !== process.pid && readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes(dir)) { process.kill(Number(pid), 'SIGKILL'); n++; } } catch { /* already gone */ } return n; };

(async () => {
  const body = await readFile(html), errors = [], dirs = [];
  const server = http.createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body)); await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`, profile = async () => { const d = await mkdtemp(path.join(os.tmpdir(), 'rf-safety-')); dirs.push(d); return d; };
  const open = async dir => {
    const ctx = await engine.launchPersistentContext(dir, { acceptDownloads: true, viewport: { width: 1366, height: 900 } }); if (kind !== 'firefox') await ctx.addInitScript(pickers, FILE); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.on('pageerror', e => errors.push(String(e))); await p.goto(url); await p.locator('#bench').waitFor();
    const status = () => p.locator('#status').textContent(), idle = () => p.waitForFunction(() => !document.querySelector('#bench').inert);
    const said = async t => { await p.waitForFunction(v => document.getElementById('status').textContent.includes(v), t).catch(async e => { throw new Error(`waited for 「${t}」, the page says 「${await status()}」`, { cause: e }); }); await idle(); };
    const menu = async n => { await p.evaluate(() => { document.getElementById('status').textContent = ''; }); if (!await p.locator('.b-name').isVisible()) await p.locator('.b-nav').getByText('曲線圖', { exact: true }).click(); await p.locator('.b-name').click(); await p.locator('.b-menu').getByText(n, { exact: true }).click(); };
    const go = n => p.locator('.b-nav').getByText(n, { exact: true }).click();
    return { ctx, p, status, said, menu, go, state: () => p.locator('.b-saved').textContent(),
      add: async () => { await go('曲線圖'); await p.getByRole('button', { name: '新增曲線圖或表格', exact: true }).click(); await p.getByRole('menuitem', { name: '直角座標圖' }).click(); await idle(); },
      charts: async () => { await go('曲線圖'); await idle(); return (await p.locator('.w-stat .b-tab[data-k^="p:"]').evaluateAll(a => a.map(e => e.textContent))).length; },
      recents: async () => { await go('首頁'); return p.locator('.w-item b').allTextContents(); } };
  };
  try {
    if (kind === 'chromium') { // Only Chromium lets a test set how much room there is. It remembers the room for a while, so the limit comes first.
      const w = await open(await profile()), p = w.p, cdp = await w.ctx.newCDPSession(p); await cdp.send('Storage.overrideQuotaForOrigin', { origin: url.slice(0, -1), quotaSize: 5500000 });
      await p.locator('#file').setInputFiles(sweep('first.s1p', 1, 7)); await w.said('已匯入'); await p.waitForFunction(() => document.querySelector('.w-item b')?.textContent === 'first');
      await w.menu('存一份在瀏覽器'); await w.said('讀回確認'); await w.menu('儲存'); await w.said('已儲存到');
      // The automatic copy follows and takes the name of the file.
      await p.waitForFunction(() => document.querySelector('.w-item b')?.textContent === 'RF_Studio');
      const disk = () => p.evaluate(async f => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await (await (await navigator.storage.getDirectory()).getFileHandle(f)).getFile()).arrayBuffer()))].join(), FILE), written = await disk();
      await p.locator('#file').setInputFiles(sweep('second.s1p', 4, 11)); await w.said('已匯入'); await w.said('瀏覽器空間不足，無法自動備份；請按 Ctrl+S 存成檔案'); pass('a full browser is said at once, with what to do');
      await w.menu('存一份在瀏覽器'); await w.said('瀏覽器儲存失敗：儲存空間不足'); assert.equal(await w.state(), '存檔失敗');
      await w.menu('儲存'); await w.said('儲存失敗，原檔未變更'); assert.match(await w.status(), /：(儲存空間不足|請確認磁碟空間與檔案權限)$/, 'Chromium does not always tell why'); assert.equal(await w.state(), '存檔失敗'); assert.equal(await disk(), written); pass('a full disk leaves the file and says so; the work stays open');
      assert.deepEqual(await w.recents(), ['RF_Studio']); p.once('dialog', d => d.accept()); await w.menu('還原瀏覽器裡的那份'); await w.said('已還原'); assert.equal(await w.charts(), 1); pass('what was kept before the browser was full still opens'); await w.ctx.close();
    }
    const dir = await profile(); let w = await open(dir); const crash = async () => { assert.ok(kill(dir)); await wait(300); w = await open(dir); };
    await w.p.locator('#file').setInputFiles(sweep('lost.s1p', 1, 3)); await w.said('已匯入'); await w.add(); const had = await w.charts(); await wait(2500); await crash();
    assert.deepEqual(await w.recents(), ['lost']); await w.p.locator('.w-open').filter({ hasText: 'lost' }).click(); await w.said('已打開 lost'); assert.equal(await w.charts(), had); assert.notEqual(await w.state(), '已存檔'); pass('work that was never saved comes back after a crash');
    for (const [name, done, back, opened] of [['存一份在瀏覽器', '讀回確認', '還原瀏覽器裡的那份', '已還原'], ...(kind === 'firefox' ? [] : [['儲存', '已儲存到', '開啟專案', '已開啟']])]) {
      await w.menu(name); await w.said(done); const seen = [];
      for (let i = 0; i < ROUNDS; i++) {
        const before = await w.charts(); await w.add(); await w.menu(name); await wait(i * 30); await crash(); await w.menu(back); await w.said(opened);
        const now = await w.charts(); assert.ok(now === before || now === before + 1, `${name}: ${before} charts before, ${now} after`); seen.push(now - before);
      }
      pass(`${name}, killed in the middle ${ROUNDS} times: always a whole copy, the old or the new (${seen.join(' ')})`);
    }
    if (kind === 'firefox') { // The file downloaded before stays whole, and the work itself comes back.
      const file = path.join(await profile(), FILE), save = async () => { const d = w.p.waitForEvent('download'); await w.menu('儲存'); await (await d).saveAs(file); await w.said('已下載專案檔'); }; await save(); const seen = [];
      for (let i = 0; i < ROUNDS; i++) {
        const before = await w.charts(), bytes = await readFile(file); await w.add(); await wait(2500); await w.menu('儲存'); await wait(i * 30); await crash();
        assert.ok(bytes.equals(await readFile(file))); await w.p.locator('#file').setInputFiles(file); await w.said('已開啟'); assert.equal(await w.charts(), before, 'the file downloaded before is whole');
        const [name] = await w.recents(); w.p.once('dialog', d => d.accept()); await w.p.locator('.w-open').filter({ has: w.p.locator('b').getByText(name, { exact: true }) }).first().click(); await w.said(`已打開 ${name}`); const now = await w.charts(); assert.equal(now, before + 1, 'the chart added since is there'); seen.push(now - before); await save();
      }
      pass(`儲存 as a download, killed in the middle ${ROUNDS} times: the earlier file is whole and the work comes back (${seen.join(' ')})`);
    }
    await w.ctx.close();
    assert.deepEqual(errors, []);
  } finally { for (const d of dirs) { kill(d); await rm(d, { recursive: true, force: true }).catch(() => undefined); } server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
