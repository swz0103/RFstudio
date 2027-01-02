// LRM and LRRM when the matches of the two ports are not alike: one more line tells what each of them is, and so do files.
// Made-up boards whose answer is known. Run after `npm run build`: node tests/e2e/bench-cal-match.cjs
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs'), { c, times, series, shunt, line, rlc, y, boards, device, grid, net, add, sub, mul, div } = require('../support/boards.cjs');
const { parseTouchstone } = require('../../build/packages/parsers/touchstone'), { packBinary, unpackProject } = require('../../build/packages/project/binary');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html')).href, pass = n => console.log('PASS', n);

const hz = grid(1e8, 2e10, 200), jw = (w, v) => c(0, w * v), b0 = boards(hz, line(47, 95, .01), line(52, 88, .012)), part = w => times(shunt(jw(w, 7e-14)), series(rlc(.3, 4e-10, 3e-12)(w)), shunt(jw(w, 9e-14)));
// 51 ohm with 60 pH on port 1, with 20 pH and a capacitance of 50 fF across it on port 2.
const load = [y(rlc(51, 6e-11)), w => add(y(rlc(51, 2e-11))(w), jw(w, 5e-14))];
const file = (name, n) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + Array.from(n.freqHz, (f, k) => [f, ...(n.ports === 1 ? [0, 1] : [0, 1, 4, 5, 2, 3, 6, 7]).map(i => n.data[2 * n.ports ** 2 * k + i])].join(' ')).join('\n') + '\n') });
const two = (kind, f) => b0.behind(f).map((p, i) => file(`${kind}_p${i + 1}.s1p`, p.network)), one = (name, f) => file(name, b0.through(f).network), known = f => net(hz, 1, w => { const v = mul(f(w), c(50)); return [[div(sub(c(1), v), add(c(1), v))]]; });
const files = [...two('short', y(rlc(0, 7e-11))), ...two('open', w => c(0, w * 4e-14)), ...load.map((f, p) => file(`load_p${p + 1}.s1p`, b0.behind(f)[p].network)), one('thru.s2p'), one('part_dut.s2p', part)], far = one('line_6mm.s2p', line(44, 36)), near = one('line_short.s2p', line(44, 1.5)), told = load.map((f, p) => file(`value_${'ab'[p]}.s1p`, known(f)));

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), heading = () => p.locator('.b-cal h1:visible').first().innerText(), take = async press => { const w = p.waitForEvent('download'); await press(); return fs.readFileSync(await (await w).path()); };
  const open = async () => { await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); }, add1 = async (list, count) => { await p.locator('#file').setInputFiles(list); await p.waitForFunction(n => document.querySelectorAll('.b-field:not(.empty)').length >= n, count); };
  const side = () => p.locator('.b-cal-options').innerText(), foot = () => p.locator('.b-result-foot').innerText(), place = key => p.locator(`.b-field[data-place="${key}"]`), put = async (key, name) => { await place(key).click(); await p.locator(`.b-pick[title="${name}"]`).click(); }, clear = async key => { await place(key).click(); await button('清除').click(); };
  const run = async () => { await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); const text = (await take(() => button('輸出 S2P').click())).toString('utf8'), n = parseTouchstone('a.s2p', text, 'a'), want = device(hz, part); return { text, off: Math.max(...n.data.map((v, i) => Math.abs(v - want.data[i]))) }; }, back = () => button('改設定').click();

  await open(); await add1(files, 8);
  for (const name of ['LRM', 'LRRM']) {
    await button(name).click(); if (!await p.locator('.b-cal-options').count()) await button('標準件與選項').click(); const dc = p.getByLabel('匹配的直流電阻', { exact: true }); if (!await dc.inputValue()) { await dc.fill('51'); await p.keyboard.press('Enter'); }
    assert.deepEqual((await p.locator('.b-boards [role=img]').evaluateAll(l => l.map(e => e.getAttribute('aria-label')))).slice(-2), ['直通電路板', '傳輸線電路板']); assert.ok(await place('match-line').evaluate(e => e.classList.contains('empty')), 'there is no line yet'); assert.match(await side(), /匹配的電感/); assert.match(await side(), /放進一條比直通長的傳輸線，就能算出兩埠的匹配各是多少/);
    const without = await run(); assert.ok(without.off > .03, `${name}: matches taken for the same ${without.off}`); assert.match(without.text, /^! 匹配：51\.0 Ω 串聯 .*當作它沒有損耗、兩埠的匹配相同$/m);
    if (name === 'LRRM') assert.match(await foot(), /左右兩埠的板子最多差：短路 0\.\d+（[\d.]+ GHz）、開路 0\.\d+（[\d.]+ GHz）、匹配 0\.\d+（[\d.]+ GHz）；0 是完全一樣/); else assert.doesNotMatch(await foot(), /左右兩埠的板子/); await back();
  }
  await add1([far], 9);
  for (const name of ['LRM', 'LRRM']) {
    await button(name).click(); assert.match(await place('match-line').innerText(), /line_6mm/); assert.match(await side(), /埠 1：51\.0 Ω 串聯 60(\.\d)? pH/); assert.match(await side(), /埠 2：51\.0 Ω 串聯 (19|20)(\.\d+)? pH、並聯 (49|50)(\.\d+)? fF/); assert.match(await side(), /由傳輸線在 .* 算出兩埠各自的值/); assert.doesNotMatch(await side(), /匹配的電感|偏短/);
    const q = await run(); assert.ok(q.off < 2e-3, `${name} with a line: ${q.off}`); assert.match(q.text, /^! 匹配：埠 1 是 51\.0 Ω 串聯 60.* pH.*；埠 2 是 51\.0 Ω 串聯 .* fF；直流電阻是填的，其餘由傳輸線在 .* 算出，和電路模型平均差 .*$/m); assert.match(q.text, /^! 傳輸線：line_6mm\.s2p$/m);
    if (name === 'LRRM') assert.match(await foot(), /左右兩埠的板子最多差：短路 (小於 0\.0001|0\.00\d+)/);
    // The project keeps the line, and an older program must not open it.
    if (name === 'LRRM') {
      const kept = await take(() => p.keyboard.press('Control+s')); assert.match(kept.toString('latin1'), /"version":13\b/);
      const again = async bytes => { await open(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: bytes }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); await p.locator('.b-cal-result h1').waitFor(); return (await take(() => button('輸出 S2P').click())).toString('utf8'); };
      assert.equal(await again(kept), q.text); assert.ok(!/不一樣/.test(await p.locator('.b-cal-result .b-result-head').innerText()));
      // One from before had no place for a line. It is worked out as it was, although a line lies there.
      const old = await unpackProject(new Blob([kept])); await back(); await button('標準件與選項').click(); await clear('match-line'); const plain = await run(); assert.ok(plain.off > .03); const before = await unpackProject(new Blob([await take(() => p.keyboard.press('Control+s'))])); for (const k of ['match-line', 'match-value0', 'match-value1']) { assert.equal(before.calibration.chosen[2][k], ''); delete before.calibration.chosen[2][k]; } assert.ok(old.calibration.chosen[2]['match-line']);
      assert.equal(await again(Buffer.from(await (await packBinary(before.sources, before.plots, before.view, before.plotView, before.overviewColumns, before.diagram, before.calibration, before.tools)).arrayBuffer())), plain.text); assert.ok(!/不一樣/.test(await p.locator('.b-cal-result .b-result-head').innerText())); await back(); await button('標準件與選項').click(); await put('match-line', 'line_6mm.s2p');
    } else await back();
  }
  pass('one more line tells what the match of either port is, older projects keep their result');

  // Lines that say little or nothing.
  await add1([near], 9); await put('match-line', 'line_short.s2p'); assert.match(await side(), /傳輸線偏短：在最高頻只比直通多 11°（建議 20° 以上）/); await run(); assert.match(await foot(), /傳輸線偏短：在最高頻只比直通多 11°/); await back();
  await put('match-line', 'thru.s2p'); assert.match(await side(), /傳輸線用不上：.*。先當作兩埠的匹配一樣。/); const lost = await run(); assert.ok(lost.off > .03); assert.match(await foot(), /傳輸線用不上：/); assert.match(lost.text, /；傳輸線用不上：/); await back();
  // Files that say what the matches are go before everything else.
  await add1(told, 9); assert.ok(await place('match-value0').evaluate(e => e.classList.contains('empty')), 'never guessed'); await p.locator('.b-cal-options .b-more summary').click(); await put('match-value0', 'value_a.s1p'); assert.match(await side(), /只選一個時兩埠都用它/); assert.equal(await p.getByLabel('匹配的直流電阻', { exact: true }).count(), 0); const half = await run(); await back(); await put('match-value1', 'value_b.s1p'); const all = await run(); assert.ok(all.off < 1e-5 && half.off > .03, `${all.off} ${half.off}`); assert.match(all.text, /^! 匹配：照選的檔案，兩埠各用各的$/m); assert.match(all.text, /^! 匹配的已知值 埠 2：value_b\.s1p$/m); assert.match(await foot(), /匹配照檔案的值/);
  pass('a line that is too short or as long as the thru is named, and files of the matches go first');

  // Side by side: what has to be believed, and the value of the match.
  await back(); for (const k of ['match-value0', 'match-value1']) await clear(k); await put('match-line', 'line_6mm.s2p'); await button('方法比較').click(); await p.locator('.b-cal-compare .b-methods').waitFor({ timeout: 60000 }); const rows = await p.locator('.b-cal-compare .b-methods tbody tr').evaluateAll(r => r.map(e => Array.from(e.children, x => x.textContent)));
  assert.match(rows.find(r => r[0].startsWith('LRRM')).join('|'), /匹配的直流電阻是 51\.0 Ω，兩埠的其餘部分由一條傳輸線算出/); assert.match(await p.locator('.b-cal-compare').innerText(), /匹配的值\s*埠 1 是 51\.0 Ω/); assert.equal(await heading().then(t => /最接近的是 LRR?M/.test(t)), true, await heading());
  pass('the comparison says what the match was taken for');
  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
