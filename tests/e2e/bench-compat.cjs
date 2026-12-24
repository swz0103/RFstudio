// Work saved by earlier versions still opens, and the live preview used while developing keeps unsaved work.
// The files in tests/fixtures/projects were written by Alpha 0.30 itself. Run after `npm run build`: node tests/e2e/bench-compat.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');
const { startPreview } = require('../../scripts/preview.cjs');

const root = path.resolve(__dirname, '../..'), html = process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html'), old = f => fs.readFileSync(path.join(root, 'tests/fixtures/projects', f)), pass = n => console.log('PASS', n);
const numbers = b => b.toString('utf8').replace('\ufeff', '').trim().split(/\r?\n/).slice(1).map(l => l.split(',').map(v => v.replace(/^"|"$/g, '')).filter(v => v !== '' && Number.isFinite(Number(v))).map(Number));

(async () => {
  const b = await chromium.launch({ executablePath: process.env.RF_CHROMIUM || undefined }), errors = [];
  const said = (p, t) => p.waitForFunction(t => document.getElementById('status').textContent.includes(t) && !document.getElementById('bench').inert, t);
  const nav = (p, n) => p.locator('.b-nav').getByText(n, { exact: true }).click(), button = (p, n, scope = p) => scope.getByRole('button', { name: n, exact: true });
  const plain = p => p.evaluate(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const down = async (p, act) => { const [d] = await Promise.all([p.waitForEvent('download'), act()]); return fs.readFileSync(await d.path()); };
  const project = async p => { const f = await down(p, () => p.keyboard.press('Control+s')); return JSON.parse(f.subarray(76, 76 + f.readUInt32LE(8))); };
  const before = JSON.parse(old('alpha30.json')), results = [];
  for (const name of ['alpha30.json', 'alpha30.rfproject']) {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(String(e)));
    await p.goto('file://' + path.resolve(html)); await plain(p); const open = (n, buffer, t) => p.locator('#project').setInputFiles({ name: n, mimeType: 'application/octet-stream', buffer }).then(() => said(p, t));
    await open('old.rfproject', old(name), '專案完整性驗證通過');
    const now = await project(p); assert.deepEqual(now.plots, before.plots, 'charts, line styles and markers are kept as they were'); assert.equal(now.sources[0].id, before.sources[0].id);
    await nav(p, '圖表'); await button(p, '樣式').click(); const props = p.locator('.b-chart .b-props'), tab = n => props.locator('.b-props-head').getByText(n, { exact: true }).click(), csv = {};
    for (const [i, kind] of ['xy', 'smith'].entries()) {
      await p.locator('.b-chart .b-tabs').getByText(before.plots[i].title, { exact: true }).click();
      await tab('檔案'); csv[kind] = numbers(await down(p, () => button(p, 'CSV 數據', props).click())); assert.deepEqual(csv[kind], numbers(old(`alpha30-${kind}-curve.csv`)), 'the same curve');
      await tab('標記'); const mark = numbers(await down(p, () => button(p, 'CSV 數據', props).click()))[0], was = numbers(old(`alpha30-${kind}-markers.csv`))[0];
      if (kind === 'xy') assert.deepEqual(mark, was); else assert.deepEqual(mark, was.filter((_, k) => k !== 4 && k !== 7), 'frequency, reflection, level, angle and impedance');
      assert.doesNotMatch(await p.locator('#plots .b-canvas > svg').evaluate(e => e.outerHTML), /NaN|Infinity/);
    }
    results.push(csv); const broken = structuredClone(before); broken.plots[0].markers[0].index = 9999;
    await open('broken.rfproject', Buffer.from(JSON.stringify(broken)), '失敗'); assert.deepEqual((await project(p)).plots, before.plots); await p.close();
  }
  assert.deepEqual(results[0], results[1]); pass('projects of Alpha 0.30 open in both formats with the same charts and numbers');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rf-live-')); let server;
  try {
    fs.mkdirSync(path.join(dir, 'apps')); fs.mkdirSync(path.join(dir, 'packages')); const file = path.join(dir, 'apps', 'revision.txt'), page = fs.readFileSync(html, 'utf8'); fs.writeFileSync(file, 'one');
    server = startPreview({ root: dir, port: 0, log: () => {}, build: async () => { const v = fs.readFileSync(file, 'utf8'); if (v === 'broken') throw Error('deliberate'); return page + `<p id="version">${v}</p>`; } }); await once(server, 'listening');
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.setDefaultTimeout(10000); await p.goto(`http://127.0.0.1:${server.address().port}/`);
    const version = () => p.locator('#version').textContent(), becomes = v => p.waitForFunction(v => document.querySelector('#version')?.textContent === v, v), charts = async () => { await nav(p, '圖表'); return p.locator('#plots .b-canvas > svg').count(); };
    await becomes('one'); await button(p, '示範資料').first().click(); await said(p, '已'); assert.equal(await charts(), 1);
    fs.writeFileSync(file, 'two'); await p.locator('#rf-preview-pending').waitFor(); assert.equal(await version(), 'one', 'unsaved work holds the new page back');
    p.once('dialog', d => d.dismiss()); await p.locator('#rf-preview-reload').click(); assert.equal(await version(), 'one'); assert.equal(await charts(), 1);
    p.once('dialog', d => d.accept()); await p.locator('#rf-preview-reload').click(); await becomes('two');
    fs.writeFileSync(file, 'broken'); await p.waitForTimeout(1200); assert.equal(await version(), 'two', 'a failed build changes nothing');
  } finally { if (server) { server.closeAllConnections(); await new Promise(r => server.close(r)); } fs.rmSync(dir, { recursive: true, force: true }); }
  pass('the live preview never throws unsaved work away by itself');
  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
