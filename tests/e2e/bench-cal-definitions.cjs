// What the page says of a definition: a load taken as ideal, and files with points of their own.
// Run after `npm run build`: node tests/e2e/bench-cal-definitions.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), result = p.locator('.b-cal-result'), options = p.locator('.b-cal-options'), shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  const turn = (r, turns) => [r * Math.cos(2 * Math.PI * turns), r * Math.sin(2 * Math.PI * turns)], hz = Array.from({ length: 91 }, (_, i) => 1e9 + i * 1e8), file = (name, g, list = hz) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + list.map(f => [f, ...g(f)].join(' ')).join('\n')) });
  // A short that turns by 0.3 of a turn in every GHz, and the same one with 0.7; the analyser has no errors, and the load reflects 0.02 where it is what the test is about.
  const short = t => f => turn(-.99, -t * f / 1e9), device = f => turn(.5, .1 - f / 2e10), coarse = Array.from({ length: 10 }, (_, i) => 1e9 + i * 1e9), known = t => file('short_known.s1p', short(t), coarse);
  const open = async (t, more = [], load = .02) => { await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); await button('SOL').click(); await p.locator('#file').setInputFiles([file('short.s1p', short(t)), file('open.s1p', () => [1, 0]), file('load.s1p', () => [load, 0]), file('part.s1p', device), ...more]); await p.waitForFunction(() => /^已匯入/.test(document.querySelector('#status').textContent) && !document.querySelector('#bench').inert); await button('標準件與選項').click(); };
  const define = async t => { await open(t, [known(t)], 0); await p.getByLabel('短路的定義').selectOption('file'); await options.locator('.b-opt-files').getByRole('button').first().click(); await p.locator('.b-pick').filter({ hasText: 'short_known' }).click(); await button('開始校正').click(); await result.waitFor(); };
  const take = async () => { const w = p.waitForEvent('download'); await button('輸出 S1P').click(); return fs.readFileSync(await (await w).path(), 'utf8').split('\n').filter(l => /^\s*\d/.test(l)).map(l => l.trim().split(/\s+/).map(Number)); };
  const right = (rows, limit = .025) => { for (const [f, x, y] of rows) { const [u, v] = device(f); assert.ok(Math.hypot(x - u, y - v) < limit, `${f}: ${Math.hypot(x - u, y - v)}`); } };

  await open(0); await options.getByText(/^當作完全沒有反射。它其實反射多少，結果就差多少/).waitFor(); await shot('load-setup'); await p.getByLabel('匹配的定義').selectOption('model'); assert.equal(await options.getByText(/^當作完全沒有反射/).count(), 0);
  await p.getByLabel('匹配的定義').selectOption('ideal'); await button('開始校正').click(); await result.getByText(/匹配當作理想標準件；匹配的反射會留在結果裡，差多少看「顯示誤差範圍」的「匹配公差」/).waitFor();
  const largest = async () => { await result.getByText(/95% 誤差/).waitFor(); return Number(/最大 ±([\d.]+)/.exec(await result.locator('div.b-range').innerText())[1]); }; await button('顯示誤差範圍').click(); const bare = await largest(); await p.getByLabel('匹配的反射公差').fill('-34'); await p.keyboard.press('Enter');
  await p.waitForFunction(v => { const m = /最大 ±([\d.]+)/.exec(document.querySelector('div.b-range')?.textContent ?? ''); return m && Number(m[1]) > v; }, bare); assert.ok(await largest() > .02, 'the load of this kit puts 0.02 into the result'); await shot('load-range'); right(await take());
  pass('a load taken as ideal: the page says what that does, and its reflection goes into the range');

  await define(.3); await result.getByText(/已知值的檔案在 81 個頻率沒有值，由前後兩點補上（量測檔不補點）；兩點之間相位轉不到半圈才對，反射標準的單程延遲要小於 250\.0 ps/).waitFor(); await shot('points-filled'); let rows = await take(); assert.equal(rows.length, 91); right(rows, 1e-6);
  pass('points between those of a definition are filled in, and the page names the delay up to which that is right');

  await define(.7); await shot('points-refused'); rows = await take(); assert.deepEqual(rows.map(r => r[0]), coarse); right(rows, 1e-6); await result.getByText(/已知值的檔案點太疏，相位轉了幾圈分不出來/).first().waitFor(); assert.equal(await result.getByText(/由前後兩點補上/).count(), 0);
  pass('where the phase turns by half a turn or more there is no result, and the reason is on the page');

  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
