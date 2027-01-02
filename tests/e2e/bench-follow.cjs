// Results that follow their data, and a range chosen on the picture, on the delivered product file.
// Run after `npm run build`: node tests/e2e/bench-follow.cjs
process.env.RF_BENCH_HTML ??= require('node:path').resolve(__dirname, '../../build/RF_Studio_analysis.html'); // The tools are not in the delivered file.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PAGE, analysis, table, tool, go } = require('./product.cjs');
const { boxOf, engine } = require('../support/browser.cjs');

const pass = n => console.log('PASS', n), near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m ?? ''} ${a} ≠ ${b}`);

(async () => {
  const b = await engine.launch(), errors = [], p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(String(e)));
  const shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); }, item = name => p.getByRole('menuitem', { name, exact: true }), settle = (ms = 120) => p.waitForTimeout(ms), win = p.locator('.w-win.on'), cell = (r, c) => win.locator(`td[data-r="${r}"][data-c="${c}"]`), num = async (r, c) => { const t = (await cell(r, c).innerText()).replace('−', '-'); return t.trim() ? Number(t) : NaN; }, row = name => p.locator('.b-chart .b-file').filter({ hasText: name }).first();
  const put = async (r, c, v) => { await cell(r, c).click(); await p.keyboard.type(String(v)); await p.keyboard.press('Enter'); await settle(); };
  await p.goto(PAGE); await p.locator('#bench').waitFor();
  const csv = (name, f) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(['t,v', ...Array.from({ length: 41 }, (_, i) => `${i},${f(i)}`)].join('\n') + '\n') });
  await p.locator('#file').setInputFiles([csv('raw.csv', i => 2 * i + 1), csv('raw2.csv', i => 3 * i)]); await row('raw2').waitFor();

  // ---- the range is pulled out on the picture
  let t = await analysis(p, '公式擬合'); await t.own.locator('.b-ready-file').filter({ has: p.getByText('raw', { exact: true }) }).click(); const layer = t.own.locator('.b-reach'), at = async f => { const r = await boxOf(layer); return [r.x + r.width * f, r.y + r.height / 2]; }, range = async () => [Number(await t.own.getByLabel('範圍起點', { exact: true }).inputValue()), Number(await t.own.getByLabel('範圍終點', { exact: true }).inputValue())];
  const pull = async (a, z, hold) => { await p.mouse.move(...await at(a)); await p.mouse.down(); await p.mouse.move(...await at((a + z) / 2), { steps: 3 }); await p.mouse.move(...await at(z), { steps: 3 }); if (hold) await hold(); await p.mouse.up(); await settle(); };
  await pull(.25, .75, () => shot('f_pull')); const [lo, hi] = await range(); near(lo, 10, 1.6, 'from'); near(hi, 30, 1.6, 'to'); await shot('f_range');
  await p.mouse.move(...await at(.75)); { const e = await boxOf(layer.locator('b').nth(1)); const from = [e.x + e.width / 2, e.y + e.height / 2], to = await at(.5); await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move(...to, { steps: 5 }); await p.mouse.up(); await settle(); } { const [a, z] = await range(); assert.equal(a, lo, 'the other end stays'); near(z, 20, 1.6, 'edge'); }
  await p.mouse.dblclick(...await at(.3)); await settle(); assert.equal(await t.own.getByLabel('範圍起點', { exact: true }).inputValue(), ''); assert.equal(await layer.locator('b:visible').count(), 0); pass('the range of an analysis is pulled out on its picture');

  // ---- a fit follows the numbers
  await t.button('加到曲線圖').click(); await p.locator('.w-win.on .b-stage svg').first().waitFor(); await go(p, '曲線圖'); await table(p, 'raw 擬合'); near(await num(0, 2), 1, 1e-6); await shot('f_fit');
  // ---- smoothing follows them too, as a table and on its chart
  t = await analysis(p, '曲線處理'); await t.own.locator('.b-ready-file').filter({ has: p.getByText('raw', { exact: true }) }).click(); await t.select('要做什麼', 'smooth'); await t.button('加到曲線圖').click(); await settle(300); await go(p, '曲線圖');
  await table(p, 'raw 平滑'); const old = await num(10, 1); near(old, 21, 1e-6);
  const drawn = () => p.evaluate(() => [...document.querySelectorAll('.b-stage svg')].map(s => [...s.querySelectorAll('path,polyline')].map(n => n.getAttribute('d') ?? n.getAttribute('points')).join()).join('|')); const before = await drawn();
  const all = p.locator('.w-win').filter({ has: p.locator('.b-table') }); assert.ok(await all.count() > 0);
  await table(p, 'raw'); await p.locator('.b-chart .b-file').filter({ has: p.getByText('raw', { exact: true }) }).dblclick(); await settle(); await put(10, 1, 121); await settle(200); await shot('f_after'); assert.notEqual(await drawn(), before, 'the chart is drawn again');
  await table(p, 'raw 平滑'); assert.ok(await num(10, 1) > old + 5, 'smoothed again'); await table(p, 'raw 擬合'); near(await num(10, 1), 121, 1e-9); assert.ok(Math.abs(await num(0, 2) - 1) > .01, 'fitted again');
  await p.keyboard.press('Control+z'); await settle(200); near(await num(10, 1), 21, 1e-9, 'undone'); await p.keyboard.press('Control+y'); await settle(200); near(await num(10, 1), 121, 1e-9, 'done again'); pass('results are worked out again when their data change');

  // ---- the data cannot be taken away under them; and a result can be let go
  const menu = async (name, what) => { await p.locator('.b-chart .b-file').filter({ has: p.getByText(name, { exact: true }) }).click({ button: 'right' }); await item(what).click(); await settle(200); };
  assert.match(await p.locator('.b-chart .b-file').filter({ has: p.getByText('raw 平滑', { exact: true }) }).innerText().then(async s => s + await win.innerText()), /raw/); await menu('raw', '移除 Del'); assert.equal(await row('raw 平滑').count(), 1); assert.equal(await p.locator('.b-chart .b-file').filter({ has: p.getByText('raw', { exact: true }) }).count(), 1, 'still there');
  await menu('raw 平滑', '不再跟著原始數據更新'); await table(p, 'raw 平滑'); const held = await num(10, 1); await p.locator('.b-chart .b-file').filter({ has: p.getByText('raw', { exact: true }) }).dblclick(); await put(10, 1, 500); await table(p, 'raw 平滑'); near(await num(10, 1), held, 1e-9, 'held'); await menu('raw 平滑', '跟著原始數據更新'); assert.ok(await num(10, 1) > held + 5, 'follows again'); pass('a result can be let go and made to follow again');

  // ---- through a saved project
  await p.evaluate(() => { delete window.showSaveFilePicker; }); await shot('f_facts'); const now = await num(10, 1), [d] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+s')]), file = await d.path(); assert.equal(fs.readFileSync(file).subarray(0, 8).toString(), 'RFSBIN01'); const q = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); q.on('pageerror', e => errors.push(String(e))); q.setDefaultTimeout(8000); await q.goto(PAGE); await q.locator('#bench').waitFor(); await q.locator('#project').setInputFiles({ name: 'p.rfproject', mimeType: 'application/octet-stream', buffer: fs.readFileSync(file) }); await go(q, '曲線圖'); await q.locator('.b-chart .b-file').first().waitFor({ state: 'attached' }); await table(q, 'raw 平滑');
  const other = (r, c) => q.locator('.w-win.on').locator(`td[data-r="${r}"][data-c="${c}"]`); near(Number(await other(10, 1).innerText()), now, 1e-6); await q.locator('.b-chart .b-file').filter({ has: q.getByText('raw', { exact: true }) }).dblclick(); await q.waitForTimeout(150); await other(10, 1).click(); await q.keyboard.type('21'); await q.keyboard.press('Enter'); await q.waitForTimeout(200); await table(q, 'raw 平滑'); near(Number(await other(10, 1).innerText()), 21, 1e-6, 'follows after opening'); pass('results go on following in an opened project');

  assert.deepEqual(errors, []); await b.close(); pass('no page errors');
})().catch(e => { console.error(e); process.exit(1); });
