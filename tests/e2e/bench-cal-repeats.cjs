// The same standard taken off and put on again, every reading in a file of its own: the page averages them and says how far apart they are.
// Run after `npm run build`: node tests/e2e/bench-cal-repeats.cjs
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs'), { c, times, series, shunt, line, rlc, boards, device, grid } = require('../support/boards.cjs');
const { parseTouchstone } = require('../../build/packages/parsers/touchstone');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html')).href, pass = n => console.log('PASS', n);

const hz = grid(1e8, 2e10, 200), jw = (w, v) => c(0, w * v), b0 = boards(hz, line(47, 95, .01), line(52, 88, .012)), part = w => times(shunt(jw(w, 7e-14)), series(rlc(.3, 4e-10, 3e-12)(w)), shunt(jw(w, 9e-14)));
/** A Touchstone file, its first reading moved by a complex number. */
const file = (name, n, move = c(0), at = () => true) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + Array.from(n.freqHz, (f, k) => [f, ...(n.ports === 1 ? [0, 1] : [0, 1, 4, 5, 2, 3, 6, 7]).map(i => n.data[2 * n.ports ** 2 * k + i] + (i === 0 ? move.re : i === 1 ? move.im : 0))]).filter((_, k) => at(k)).map(r => r.join(' ')).join('\n') + '\n') });
const two = (kind, f) => b0.behind(f).map((p, i) => file(`${kind}_p${i + 1}.s1p`, p.network)), one = (name, f) => file(name, b0.through(f).network), open = b0.behind(() => c(0))[0].network;
// Four readings of the open on port 1 that are right on average, and one with every second frequency only.
const moves = [c(.03), c(-.01, .02), c(-.01, -.03), c(-.01, .01)], again = moves.map((m, i) => file(`open_p1_${i + 1}.s1p`, open, m)), sparse = file('open_p1_sparse.s1p', open, c(0), k => k % 2 === 0);
const files = [...two('short', () => c(1e9)), two('open', () => c(0))[1], ...two('load', () => c(1 / 50)), one('thru.s2p'), one('part_dut.s2p', part)];

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), take = async press => { const w = p.waitForEvent('download'); await press(); return fs.readFileSync(await (await w).path()); }, place = key => p.locator(`.b-field[data-place="${key}"]`), foot = () => p.locator('.b-result-foot').innerText(), shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  const start = async () => { await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); }, want = device(hz, part);
  const run = async () => { await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); const text = (await take(() => button('輸出 S2P').click())).toString('utf8'), n = parseTouchstone('a.s2p', text, 'a'); return { text, off: Math.max(...n.data.map((v, i) => Math.abs(v - want.data[i]))) }; }, back = () => button('改設定').click();

  await start(); await button('SOLT').click(); await p.locator('#file').setInputFiles([...files, ...again, sparse]); await p.waitForFunction(() => document.querySelectorAll('.b-field:not(.empty)').length >= 8);
  await place('open0').click(); await p.locator('.b-pick[title="open_p1_1.s1p"]').click(); const single = await run(); assert.ok(single.off > .01, `one reading ${single.off}`); assert.doesNotMatch(await foot(), /次的平均/); await back();

  // The menu of a place leads to the list of readings; files of other frequencies or ports cannot be averaged and say why.
  await place('open0').click(); await button('同一件量了好幾次').click(); const menu = p.locator('.b-picker'); assert.match(await menu.innerText(), /^開路 埠 1：同一件拆下再接上的檔案，取平均/); assert.equal(await menu.locator('[aria-selected=true]').count(), 1);
  assert.equal(await menu.locator('.b-pick[title="open_p1_sparse.s1p"]').getAttribute('aria-disabled'), 'true'); await menu.locator('.b-pick[title="open_p1_sparse.s1p"]').hover(); assert.match(await menu.innerText(), /同一件重複量測的檔案，頻率要相同/);
  for (const i of [2, 3, 4]) await menu.locator(`.b-pick[title="open_p1_${i}.s1p"]`).click(); assert.equal(await menu.locator('[aria-selected=true]').count(), 4); await shot('repeats-menu'); await p.keyboard.press('Escape');
  assert.match(await place('open0').innerText(), /^open_p1_1　共 4 次，取平均$/); await shot('repeats-setup');
  const all = await run(); assert.ok(all.off < 1e-6, `four readings ${all.off}`);
  // Each reading differs from the mean by 30, 22, 32 and 14 thousandths: 28.9 thousandths for one reading, with three degrees of freedom.
  assert.match(await foot(), /開路 埠 1：4 次的平均，每次相差約 -31 dB/); for (const i of [1, 2, 3, 4]) assert.match(all.text, new RegExp(`^! .*open_p1_${i}\\.s1p`, 'm')); assert.match(all.text, /^! 開路 埠 1：4 次的平均，每次相差約 -31 dB$/m); await shot('repeats-result');
  pass('readings of one piece are averaged, named in the result, and only where they fit');

  // The range takes that scatter: wider where the open counts than with a stated value alone.
  await button('顯示誤差範圍').click(); await p.getByText('95% 誤差：').first().waitFor({ timeout: 60000 }); await shot('repeats-range'); const ranged = (await take(() => button('輸出 S2P').click())).toString('utf8'); assert.match(ranged, /95% 誤差：.*重複量測過的件用它自己的散佈/);
  pass('the range rests on the scatter of the files');

  const kept = await take(() => p.keyboard.press('Control+s')); assert.match(kept.toString('latin1'), /"version":13\b/); await start(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: kept }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); await p.locator('.b-cal-result h1').waitFor();
  assert.equal((await take(() => button('輸出 S2P').click())).toString('utf8'), all.text); await back();
  // Another file in that place is another piece: the readings go with the old one. A reading that is taken out counts no more.
  await place('open0').click(); await button('共 4 次').click(); await menu.locator('.b-pick[title="open_p1_4.s1p"]').click(); await p.keyboard.press('Escape'); assert.match(await place('open0').innerText(), /共 3 次，取平均$/); await place('open0').click(); await p.locator('.b-pick[title="open_p1_2.s1p"]').click(); assert.equal(await place('open0').innerText(), 'open_p1_2'); const other = await run(); assert.ok(other.off > .01); assert.doesNotMatch(await foot(), /次的平均/);
  pass('the project keeps the readings, and another file starts anew');
  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
