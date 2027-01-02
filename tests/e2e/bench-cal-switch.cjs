// SOLR without files of the switch terms: they come out of the state file of the analyzer, or out of a thru that reflects nothing. Made-up readings.
// Run after `npm run build`: node tests/e2e/bench-cal-switch.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');
const { c, series, line, rlc, device, grid } = require('../support/boards.cjs');
const { analyzer, ends, adapter, forgot, stateFile } = require('../support/state-file.cjs');
const { embedTwelveTerm } = require('../../build/packages/calibration/twelve-term');
const { add, div, mul, sub } = require('../../build/packages/rf-core/complex');
const { parseTouchstone } = require('../../build/packages/parsers/touchstone');

const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const pass = n => console.log('PASS', n);

const hz = grid(1e8, 7e9, 139), terms = hz.map(analyzer), part = w => series(rlc(.12, 3.6e-10, 4.7e-12)(w)), one = c(1);
const text = (name, ports, row) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map((f, k) => [f, ...row(k)].join(' ')).join('\n') + '\n') });
/** What the analyzer reads by itself, without any calibration. */
const two = (name, f) => { const n = device(hz, f); return text(name, 2, k => { const at = i => c(n.data[8 * k + i], n.data[8 * k + i + 1]), m = embedTwelveTerm([[at(0), at(2)], [at(4), at(6)]], terms[k]); return [m[0][0], m[1][0], m[0][1], m[1][1]].flatMap(z => [z.re, z.im]); }); };
const reflect = (kind, g) => ['forward', 'reverse'].map((way, p) => text(`${kind}_p${p + 1}.s1p`, 1, k => { const e = terms[k][way], m = add(e.directivity, div(mul(e.reflectionTracking, c(g)), sub(one, mul(e.sourceMatch, c(g))))); return [m.re, m.im]; }));
const gammas = ['reverse', 'forward'].map(way => text(`switch_${way}.s1p`, 1, k => { const g = ends(hz[k])[way]; return [g.re, g.im]; }));
const state = (name, t) => ({ name, mimeType: 'application/octet-stream', buffer: stateFile(hz, t) }), base = ohms => [...reflect('short', -1), ...reflect('open', 1), ...reflect('load', 0), two('thru.s2p', line(ohms, 24, .002)), two('part_dut.s2p', part)];

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(String(e)));
  const button = name => p.getByRole('button', { name, exact: true }), nav = name => p.locator('.b-nav').getByText(name, { exact: true }).click(), shot = async name => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, name + '.png') }); };
  const take = async press => { const w = p.waitForEvent('download'); await press(); return fs.readFileSync(await (await w).path()); }, off = bytes => { const n = parseTouchstone('a.s2p', bytes.toString('utf8'), 'a'), want = device(hz, part); assert.equal(n.data.length, want.data.length); return Math.max(...n.data.map((v, i) => Math.abs(v - want.data[i]))); };
  const options = () => p.locator('.b-options:visible, .b-cal-options:visible').first(), choose = async (label, value) => { await p.getByLabel(label, { exact: true }).selectOption(value); };
  const place = key => p.locator(`.b-field[data-place="${key}"]`), pick = async (key, name) => { await place(key).click(); await p.locator(`.b-pick[title="${name}"]`).click(); }, foot = () => p.locator('.b-cal-result').innerText();
  const start = async list => { await p.goto(url); await p.locator('#bench').waitFor(); await nav('校正'); await p.locator('#file').setInputFiles(list); await p.waitForFunction(() => document.querySelectorAll('.b-field:not(.empty)').length > 7); await button('標準件與選項').click(); await choose('直通的定義', 'unknown'); };
  const solve = async () => { await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); return take(() => button('輸出 S2P').click()); }, back = () => button('改設定').click();

  // Nothing said, then the thru, then files: the same device each time.
  await start(base(50)); await shot('switch-options'); const none = off(await solve()); assert.ok(none > .02, `${none}`); assert.match(await foot(), /沒有放切換項/); await back();
  await choose('直通的反射', '1'); const said = await solve(), matched = off(said); assert.ok(matched < 1e-6, `${matched}`); assert.match(await foot(), /切換項由直通算出，最大 11 %；直通實際反射多少，結果大約就差多少/); assert.doesNotMatch(await foot(), /沒有放切換項/); await shot('switch-thru');
  assert.match(said.toString('utf8'), /^! 切換項：由直通算出$/m); assert.match(said.toString('utf8'), /直通 未知，只假設兩個方向相同、沒有反射/); await back();
  pass('a thru that reflects nothing gives the switch terms');

  // It stays with the project and with the kit.
  const kit = JSON.parse((await take(() => button('儲存校正件').click())).toString('utf8')); assert.equal(kit.version, 2); assert.deepEqual(kit.standards.thru, { kind: 'unknown', values: { matched: '1' } });
  await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); const saved = await take(() => p.keyboard.press('Control+s')); await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: saved });
  await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await nav('校正'); await p.locator('.b-cal-result h1').waitFor(); assert.ok(off(await take(() => button('輸出 S2P').click())) < 1e-6); assert.doesNotMatch(await foot(), /不一樣/);
  await start(base(50)); await p.getByLabel('校正件檔').setInputFiles({ name: 'a.rfkit', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(kit)) }); await p.waitForFunction(() => /已開啟校正件/.test(document.querySelector('#status').textContent)); assert.equal(await p.getByLabel('直通的反射', { exact: true }).inputValue(), '1');
  pass('saved with the project and with the kit');

  // A thru that does reflect: the device shows it, and one press goes back.
  await start(base(85)); await choose('直通的反射', '1'); const wrong = off(await solve()); assert.ok(wrong > .05, `${wrong}`); await p.locator('.b-result-head').getByText(/把直通當作沒有反射，待測件的兩個方向反而更對不上/).waitFor(); await shot('switch-wrong'); await button('改成不知道再算').click(); await p.locator('.b-result-head').getByText('把直通當作沒有反射').waitFor({ state: 'detached' }); assert.match(await foot(), /沒有放切換項/); await back(); assert.equal(await p.getByLabel('直通的反射', { exact: true }).inputValue(), '');

  // The state file of the analyzer, also when its calibration had forgotten an adapter. It is never taken by itself, and one pick serves both directions.
  for (const [name, t] of [['good.csa', terms], ['Cal.csa', terms.map((e, k) => forgot(e, adapter(61.2, .002)(hz[k])))]]) {
    await start([...base(85), state(name, t)]); assert.ok(await place('switch0').evaluate(e => e.classList.contains('empty'))); await place('switch0').click(); await shot('switch-pick'); await p.locator(`.b-pick[title="${name}"]`).click(); assert.ok(!await place('switch1').evaluate(e => e.classList.contains('empty')));
    assert.equal(await p.getByLabel('直通的反射', { exact: true }).count(), 0); const t1 = await solve(), d = off(t1); assert.ok(d < 1e-5, `${name} ${d}`); assert.match(await foot(), /切換項由儀器校正檔算出/); assert.match(t1.toString('utf8'), /^! 切換項：由儀器校正檔算出$/m); assert.match(t1.toString('utf8'), new RegExp(`^! ${name.replace('.', '\\.')}　[0-9a-f]{64}$`, 'm')); await shot('switch-state');
  }
  const kept = await take(() => p.keyboard.press('Control+s')); await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'b.rfproject', mimeType: 'application/octet-stream', buffer: kept }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await nav('校正'); await p.locator('.b-cal-result h1').waitFor(); assert.ok(off(await take(() => button('輸出 S2P').click())) < 1e-5); assert.doesNotMatch(await foot(), /不一樣/);
  pass('the state file of the analyzer gives them too, and the project keeps it');

  // Files give the same, the wrong way round they are noticed.
  await start([...base(85), ...gammas]); assert.ok(off(await solve()) < 1e-6); await back(); await pick('switch0', 'switch_forward.s1p'); await pick('switch1', 'switch_reverse.s1p'); await solve(); await p.locator('.b-result-head').getByText('正向和反向的切換項看起來放反了').waitFor();
  pass('files of the switch terms give the same');

  assert.deepEqual(errors, []); await b.close(); console.log('All switch term checks passed');
})().catch(e => { console.error(e); process.exit(1); });
