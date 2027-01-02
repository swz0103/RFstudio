// Standards of waveguide: typed with a cut-off frequency, kept in the kit file and in the project, and not mixed with coaxial ones.
// Run after `npm run build`: node tests/e2e/bench-cal-waveguide.cjs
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
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), status = re => p.waitForFunction(s => new RegExp(s).test(document.querySelector('#status').textContent), re);
  const open = async (files = []) => { await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); if (files.length) { await p.locator('#file').setInputFiles(files); await status('^已匯入'); } };
  const take = async press => { const w = p.waitForEvent('download'); await press(); return fs.readFileSync(await (await w).path()); }, fill = async (name, v) => { await p.getByLabel(name, { exact: true }).fill(v); await p.keyboard.press('Enter'); };

  // WR-15, 3.7592 mm wide: a shim of 0.7 mm and one of 2 mm behind a short, a thru of 1.1 mm and one of 13 mm, seen through an analyser with errors.
  const C = 299792458, a = 3.7592e-3, beta = f => Math.sqrt((2 * Math.PI * f / C) ** 2 - (Math.PI / a) ** 2), hz = Array.from({ length: 26 }, (_, k) => 50e9 + k * 1e9), ps = mm => String(Number((mm / 1e3 / C * 1e12).toPrecision(9)));
  const add = (x, y) => [x[0] + y[0], x[1] + y[1]], mul = (x, y) => [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]], div = (x, y) => { const d = y[0] ** 2 + y[1] ** 2; return [(x[0] * y[0] + x[1] * y[1]) / d, (x[1] * y[0] - x[0] * y[1]) / d]; }, neg = x => [-x[0], -x[1]], turn = (r, t) => [r * Math.cos(t), r * Math.sin(t)];
  const box = (k, f) => k ? [turn(.08, f / 4e9), turn(.12, 1 + f / 7e9), turn(.8, -f / 2e9)] : [turn(.05, f / 9e9), turn(.2, f / 5e9), turn(.9, 2 - f / 3e9)]; // what is read without any device, the reflection seen looking back, one way through
  const raw = (g, k) => f => { const [d, s, t] = box(k, f), v = g(f); return add(d, div(mul(mul(t, t), v), add([1, 0], neg(mul(s, v))))); };
  const through = s => f => { const [d1, s1, t1] = box(0, f), [d2, s2, t2] = box(1, f), [[a, b], [c, d]] = s(f), q = add(mul(add([1, 0], neg(mul(s1, a))), add([1, 0], neg(mul(s2, d)))), neg(mul(mul(s1, s2), mul(b, c)))), det = add(mul(a, d), neg(mul(b, c)));
    return [add(d1, div(mul(mul(t1, t1), add(a, neg(mul(s2, det)))), q)), div(mul(mul(t1, t2), c), q), div(mul(mul(t1, t2), b), q), add(d2, div(mul(mul(t2, t2), add(d, neg(mul(s1, det)))), q))]; };
  const file = (name, row) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map(f => [f, ...row(f)].flat().join(' ')).join('\n')) }), line = mm => f => [[[0, 0], turn(1, -beta(f) * mm / 1e3)], [turn(1, -beta(f) * mm / 1e3), [0, 0]]];
  const part = f => [[[.2, 0], turn(.9, -2)], [turn(.9, -2), [-.1, .1]]], known = { short: f => turn(-1, -2 * beta(f) * .7e-3), open: f => turn(-1, -2 * beta(f) * 2e-3), load: () => [0, 0] };
  const reflects = Object.entries(known).flatMap(([k, g]) => [0, 1].map(i => file(`${k}_p${i + 1}.s1p`, raw(g, i)))), files = [...reflects, file('thru.s2p', f => through(line(1.1))(f)), file('board.s2p', f => through(part)(f))];
  const right = text => { const rows = text.split('\n').filter(l => /^\s*\d/.test(l)).map(l => l.trim().split(/\s+/).map(Number)); assert.equal(rows.length, hz.length); for (const r of rows) { const [[x, y], [z, w]] = part(r[0]); [x, z, y, w].forEach((v, k) => assert.ok(Math.hypot(r[1 + 2 * k] - v[0], r[2 + 2 * k] - v[1]) < 1e-5, `${r[0]}: ${r}`)); } };
  const options = p.locator('.b-cal-options'), define = async (k, v) => p.getByLabel(k + '的定義').selectOption(v), cut = p.getByLabel('波導的截止頻率', { exact: true }), go = async () => { await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); };

  await open(files); await button('標準件與選項').click(); assert.equal(await cut.count(), 0, 'ideal standards need no cut-off');
  await define('短路', 'model'); assert.equal(await cut.inputValue(), ''); assert.equal(await cut.getAttribute('placeholder'), '同軸'); assert.equal(await p.getByLabel('短路 L0').count(), 1);
  await fill('波導的截止頻率', '39.8745'); assert.equal(await p.getByLabel('短路 L0').count(), 0); assert.equal(await p.getByLabel('短路 線阻抗').count(), 0, 'impedances are relative to the guide'); await fill('短路 延遲', ps(.7));
  await options.locator('.b-bad').getByText(/波導沒有開路/).waitFor(); await button('開始校正').click(); await status('^不能校正：波導沒有開路');
  for (const k of ['開路', '匹配', '直通']) await define(k, 'model'); assert.equal(await options.locator('.b-bad').count(), 0); await fill('開路 延遲', ps(2)); await fill('直通 延遲', ps(1.1)); assert.equal(await p.getByLabel('匹配 電阻').count(), 0); await options.getByText('在波導裡，匹配就是阻抗的基準').waitFor();
  assert.equal(await p.getByLabel('波導的高寬比').count(), 0, 'only the loss depends on it'); await fill('短路 損耗', '21'); assert.equal(await p.getByLabel('波導的高寬比').getAttribute('placeholder'), '0.5'); await fill('短路 損耗', '0');
  await fill('波導的截止頻率', '76'); await button('開始校正').click(); await status('^不能校正：波導的截止頻率 76 GHz 比量測的最高頻率還高'); await fill('波導的截止頻率', '-3'); await button('開始校正').click(); await status('^不能校正：波導的截止頻率要大於 0'); await fill('波導的截止頻率', '39.87450359');
  await go(); const head = p.locator('.b-cal-result'); await head.getByText(/波導，截止頻率 39\.8745 GHz/).waitFor();
  const text = (await take(() => button('輸出 S2P').click())).toString('utf8'); right(text); assert.match(text, /^! 波導：截止頻率 39\.8745 GHz，高寬比 0\.5/m); assert.match(text, /^! 標準件：短路 延遲=2\.33\S+ ps 損耗=0 GΩ\/s；開路 偏移短路 延遲=6\.67\S+ ps 損耗=0 GΩ\/s；匹配 波導的基準，沒有反射；直通 延遲=3\.66\S+ ps/m);
  pass('a kit of waveguide is typed in with one cut-off frequency and corrects the device');

  await button('改設定').click(); const kit = await take(() => button('儲存校正件').click()), json = JSON.parse(kit); assert.deepEqual([json.version, json.cutoffGHz, Object.keys(json.standards.short.values), json.standards.load.values], [2, '39.87450359', ['delayPs', 'lossGohmPerS'], {}]);
  await p.keyboard.press('Escape'); const project = await take(() => p.keyboard.press('Control+s'));
  await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: project }); await p.waitForFunction(() => !document.querySelector('#bench').inert && /開啟/.test(document.querySelector('#status').textContent)); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); await p.locator('.b-cal-result h1').waitFor();
  right((await take(() => button('輸出 S2P').click())).toString('utf8')); await button('改設定').click(); if (!await cut.count()) await button('標準件與選項').click(); assert.equal(await cut.inputValue(), '39.87450359'); pass('the project brings the cut-off and the result back');

  const given = (name, buffer) => p.getByLabel('校正件檔').setInputFiles({ name, mimeType: 'application/json', buffer }); await open(files); await button('標準件與選項').click(); await given('a.rfkit', kit); await status('^已開啟校正件$'); assert.equal(await cut.inputValue(), '39.87450359'); assert.equal(await p.getByLabel('開路 延遲').inputValue(), ps(2)); await go(); right((await take(() => button('輸出 S2P').click())).toString('utf8'));
  await button('改設定').click(); await fill('波導的截止頻率', ''); const coax = JSON.parse(await take(() => button('儲存校正件').click())); assert.equal(coax.version, 1); assert.ok(!('cutoffGHz' in coax)); await fill('波導的截止頻率', '30'); await given('b.rfkit', Buffer.from(JSON.stringify(coax))); await status('^已開啟校正件$'); assert.equal(await cut.inputValue(), '', 'a coaxial kit takes the cut-off away');
  for (const bad of [{ ...json, cutoffGHz: undefined }, { ...json, cutoffGHz: '0' }, { ...json, aspect: 'x' }, { ...json, version: 3 }]) { await given('c.rfkit', Buffer.from(JSON.stringify(bad))); await status('^這不是校正件檔$'); await given('b.rfkit', Buffer.from(JSON.stringify(coax))); await status('^已開啟校正件$'); } pass('the kit file says that it is waveguide');

  // A thru that nobody knows: 13 mm, whose phase continued to 0 Hz would point at the other sign.
  await open([...reflects, file('thru.s2p', f => through(line(13))(f)), file('board.s2p', f => through(part)(f))]); await button('標準件與選項').click(); await given('a.rfkit', kit); await status('^已開啟校正件$'); await define('直通', 'unknown'); await go(); right((await take(() => button('輸出 S2P').click())).toString('utf8')); await head.getByText(/直通約 43\.4 ps.*延伸到截止頻率剩 0°/).waitFor();
  pass('the sign of an unknown thru is followed to the cut-off');

  // The extraction has the coaxial model only.
  await button('改設定').click(); await button('參數萃取').click(); await p.getByText(/波導的標準件不能在這裡萃取/).filter({ visible: true }).waitFor(); await p.locator('#file').setInputFiles([file('short.s1p', f => turn(-1, -2 * 2 * Math.PI * f * 2e-12))]); await p.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === '用在校正' && b.offsetParent && !b.disabled), undefined, { timeout: 30000 }); await button('用在校正').click(); await status('波導的截止頻率已清掉'); assert.equal(await cut.inputValue(), ''); pass('extracted numbers are those of coaxial standards');

  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
