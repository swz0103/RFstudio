// LRM and LRRM, all methods side by side, and the pads, on made-up boards whose answer is known.
// Run after `npm run build`: node tests/e2e/bench-cal-compare.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');
const { c, times, series, shunt, line, rlc, y, boards, device, grid, inv, add } = require('../support/boards.cjs');
const { parseTouchstone } = require('../../build/packages/parsers/touchstone'), { seriesPart } = require('../../build/packages/calibration/series-part'), { packBinary, unpackProject } = require('../../build/packages/project/binary');

const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const pass = n => console.log('PASS', n);

// Boards: halves of a thru that differ a little, a load of 51 ohm with 60 fF, reflects that are not ideal, lines of 42 ohm.
const hz = grid(1e8, 7e9, 185), jw = (w, v) => c(0, w * v), b0 = boards(hz, line(47, 95, .01), line(47, 95.4, .01)), load = w => c(1 / 51, w * 6e-14), own = 1.2e-10;
const pads = (z, more = 0) => w => times(shunt(jw(w, 7e-14)), series(jw(w, 4e-11)), shunt(jw(w, 7e-14 + more / 2)), series(inv(add(z ? inv(z(w)) : c(0), jw(w, 1.5e-14)))), shunt(jw(w, 6.5e-14 + more / 2)), series(jw(w, 4e-11)), shunt(jw(w, 6.5e-14))), part = pads(rlc(.12, 3.6e-10, 4.7e-12));
const file = (name, n) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + Array.from(n.freqHz, (f, k) => [f, ...(n.ports === 1 ? [0, 1] : [0, 1, 4, 5, 2, 3, 6, 7]).map(i => n.data[2 * n.ports ** 2 * k + i])].join(' ')).join('\n') + '\n') });
const two = (kind, f) => b0.behind(f).map((p, i) => file(`${kind}_p${i + 1}.s1p`, p.network)), one = (name, f) => file(name, b0.through(f).network);
const standards = [...two('short', y(rlc(.05, 7e-11))), ...two('open', w => c(1e-6, w * 5e-14)), ...two('load', load), one('thru.s2p')], lines = [one('line_4mm.s2p', line(42, 24)), one('line_8mm.s2p', line(42, 48))], dut = one('part_dut.s2p', part), boardsOfPads = [one('empty_pad.s2p', pads()), one('bridged_pad.s2p', pads(w => c(.01, w * own), own / 42 ** 2))];

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), go = name => p.locator('.b-nav').getByText(name, { exact: true }).click(), heading = () => p.locator('.b-cal h1:visible').first().innerText();
  const take = async press => { const w = p.waitForEvent('download'); await press(); return fs.readFileSync(await (await w).path()); }, network = bytes => parseTouchstone('a.s2p', bytes.toString('utf8'), 'a');
  const worst = (n, want) => { assert.equal(n.data.length, want.data.length); return Math.max(...n.data.map((v, i) => Math.abs(v - want.data[i]))); }, near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by * Math.abs(b), `${what}: ${a} is not ${b}`);
  const start = async files => { await p.goto(url); await p.locator('#bench').waitFor(); await go('校正'); await p.locator('#file').setInputFiles(files); await p.waitForFunction(() => document.querySelectorAll('.b-field:not(.empty)').length > 3); }, solved = () => p.locator('.b-cal-result h1').waitFor(), compared = () => p.locator('.b-cal-compare .b-methods').waitFor({ timeout: 60000 });
  const table = () => p.locator('.b-cal-compare .b-methods tbody tr').evaluateAll(rows => rows.map(r => Array.from(r.children, c => c.textContent)));

  await start([...standards, dut]);
  for (const [name, boards] of [['LRM', ['待測件電路板', '短路電路板', '匹配電路板', '直通電路板']], ['LRRM', ['待測件電路板', '短路電路板', '開路電路板', '匹配電路板', '直通電路板']]]) {
    await button(name).click(); assert.deepEqual(await p.locator('.b-boards [role=img]').evaluateAll(l => l.map(e => e.getAttribute('aria-label'))), boards); assert.equal(await heading(), name === 'LRM' ? '6 個檔案都對上了' : '8 個檔案都對上了'); await button('計算過程').click(); assert.equal(await p.locator('.b-cal-process .w-step').count(), 4); await button('量測檔案').click();
    await button('標準件與選項').click(); const side = await p.locator('.b-cal-options').innerText(); assert.match(side, /匹配的值\s*51\.0 Ω 並聯 60\.?\d* fF/); assert.match(side, /由匹配和直通的檔案，在 100 – 437\.5 MHz 算出，不用填/); await button('標準件與選項').click();
    await button('開始校正').click(); await solved(); assert.equal(await heading(), '校正完成，185 點都正常'); assert.match(await p.locator('.b-result-foot').innerText(), /匹配 51\.0 Ω 並聯 60\.?\d* fF，由匹配和直通的檔案算出/);
    const text = await take(() => button('輸出 S2P').click()), far = worst(network(text), device(hz, part)); assert.ok(far < 2e-3, `${name} ${far}`); assert.match(text.toString('utf8'), /^! 匹配：51\.0 Ω 並聯 .* fF，由匹配和直通的檔案在 .* 算出$/m); assert.match(text.toString('utf8'), new RegExp(`^! ${name === 'LRM' ? '短路' : '短路、開路'}：不需要已知值，只假設兩埠相同$`, 'm')); await button('改設定').click();
  }
  await button('4 埠').click(); assert.equal(await button('SOLT').getAttribute('aria-pressed'), 'true', 'both are for two ports'); assert.equal(await button('方法比較').getAttribute('aria-disabled'), 'true'); await button('LRM').click(); assert.equal(await button('2 埠').getAttribute('aria-pressed'), 'true');
  pass('LRM and LRRM: nothing is typed in, the load value and its source are shown, and the device comes out');

  await button('方法比較').click(); await compared(); assert.equal(await heading(), '沒有線可以驗證'); assert.equal((await table()).find(r => r[0].startsWith('LRM'))[6], '沒有線'); assert.match(await p.locator('.b-cal-compare .b-note').allInnerTexts().then(t => t.join('\n')), /沒有比較：單線 TRL（還差傳輸線）/);
  assert.equal(await p.locator('.b-cal-compare').getByRole('button', { name: '驗證誤差' }).count(), 0, 'there is no error to draw'); await button('改設定').click();
  await p.locator('#file').setInputFiles(lines); await p.waitForFunction(() => /9 個|11 個|2 個/.test(document.querySelector('#status').textContent)); await button('方法比較').click(); await p.getByRole('heading', { name: /^建議用 LRM，/ }).waitFor({ timeout: 60000 });
  assert.equal(await heading(), '建議用 LRM，整段到 7 GHz 都通過驗證'); const rows = await table(); assert.deepEqual(rows.map(r => r[0]), ['LRM建議', 'LRRM', 'SOLT', 'SOLR', '多線 TRL', '單線 TRL　4 mm', '單線 TRL　8 mm']);
  assert.deepEqual(rows[4].slice(5, 7), ['不能驗證', '線都用掉了']); assert.match(rows[0][1], /^4\.7\d* pF$/); for (const r of rows.slice(4)) { assert.equal(r[1], rows[0][1], 'TRL finds the lines to be 42 ohm by itself'); assert.equal(r[7], '匹配在低頻是固定的電阻，由它算出線是 42.0 Ω'); }
  const said = await p.locator('.b-cal-compare').innerText(); assert.match(said, /沒用到的線 1\s*42\.0 Ω，24\.0 ps/); assert.match(said, /匹配改由線算出\s*S 參數差/);
  await p.locator('.b-cal-compare').getByRole('button', { name: 'S11', exact: true }).click(); assert.equal(await p.locator('.b-cal-compare').getByRole('button', { name: 'S11', exact: true }).getAttribute('aria-pressed'), 'true');
  // A row leads to the ordinary result of that method, and the choice of line goes with it.
  await button('用這個方法：單線 TRL　8 mm').click(); await solved(); assert.equal(await p.locator('.w-rib').getByLabel('校正方法', { exact: true }).last().getAttribute('title'), '校正方法：單線 TRL'); assert.match(await p.locator('.b-result-foot').innerText(), /通過驗證/); assert.match(await p.locator('.b-result-foot').innerText(), /線的阻抗 42\.0 Ω，由匹配算出（驗證中）/); await button('改設定').click(); assert.ok(await p.getByRole('button', { name: '傳輸線：line_8mm' }).isVisible()); assert.equal(await p.locator('.b-length').count(), 0); assert.deepEqual(await p.locator('.b-board-late').allInnerTexts(), ['比直通長 48.0 ps']);
  await button('方法比較').click(); assert.ok(!/改過了/.test(await p.locator('.b-cal-compare').innerText()), 'using a row is no change of the files'); await button('用 LRM 看結果').click(); await solved(); assert.match(await p.locator('.b-result-foot').innerText(), /整段到 7 GHz 都通過驗證/);
  pass('all methods side by side: tested on lines they have not used, and a row leads to its result');

  // The impedance of the lines: from the load, typed in, or taken to be that of the files when there is neither.
  const open = async bytes => { await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: bytes }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await go('校正'); }, options = () => p.locator('.b-cal-options'), zc = () => p.getByLabel('線的阻抗', { exact: true }), farads = text => seriesPart(network(text)).farads * 1e12, typeZ = async v => { await zc().fill(v); await p.keyboard.press('Enter'); }, run = async () => { await button('開始校正').click(); await solved(); return take(() => button('輸出 S2P').click()); }, loads = () => p.locator('.b-field[data-place^="line-load"]'), foot = () => p.locator('.b-result-foot').innerText();
  await button('改設定').click(); await button('單線 TRL').click(); await button('標準件與選項').click(); assert.ok(await p.locator('.b-boards').getByRole('img', { name: '匹配電路板' }).isVisible()); assert.equal(await loads().count(), 2); assert.equal(await zc().getAttribute('placeholder'), '42.0'); assert.match(await options().innerText(), /由匹配算出：埠 1 是 42\.0 Ω，埠 2 是 42\.0 Ω/); assert.match(await p.locator('.b-page.b-cal').innerText(), /線的阻抗\s*42\.0 Ω\s*直通、傳輸線、反射、匹配/);
  const auto = await run(); near(farads(auto), 4.7, .01, 'with the impedance from the load'); assert.match(auto.toString('utf8'), /^! 長度：.*；線的阻抗：42\.0 Ω，由匹配在 .*GHz 算出（匹配：埠 1 51\.0 Ω，埠 2 51\.0 Ω）$/m);
  const kept = await take(() => p.keyboard.press('Control+s')); assert.match(kept.toString('latin1'), /"version":12\b/); await open(kept); await solved(); assert.ok((await take(() => button('輸出 S2P').click())).equals(auto), 'the same numbers after the project is opened again'); assert.ok(!/不一樣/.test(await p.locator('.b-cal-result .b-result-head').innerText()));
  await button('改設定').click(); await button('標準件與選項').click(); await typeZ('50'); assert.equal(await loads().count(), 0, 'nothing is left for the load to tell'); const fifty = await run(); near(farads(fifty), 4.7 * 42 / 50, .03, 'a line of 42 ohm that is taken as 50'); assert.match(await foot(), /線的阻抗當作 50 Ω/);
  await button('改設定').click(); await typeZ(''); for (const k of [0, 1]) { await loads().nth(k).click(); await button('清除').click(); } assert.equal(await zc().getAttribute('placeholder'), '和檔案相同'); assert.match(await options().innerText(), /放進兩埠的匹配就會自動算/); const none = await run(); near(farads(none), farads(fifty), 1e-6, 'neither typed nor found'); assert.match(none.toString('utf8'), /線的阻抗：當作和參考阻抗相同$/m);
  await button('方法比較').click(); await compared(); const lost = (await table())[5]; assert.match(lost[7], /線的阻抗是 50 Ω/); near(parseFloat(lost[1]), 4.7 * 42 / 50, .03, 'and so in the comparison'); assert.match(await heading(), /^建議用 LRM，/);
  // A short in place of the load: the page says why there is no value, and goes on with that of the files.
  await button('改設定').click(); for (const k of [0, 1]) { await loads().nth(k).click(); await p.locator('.b-pick[title="short_p' + (k + 1) + '.s1p"]').click(); } assert.match(await options().innerText(), /由匹配算不出來：.*。先當作和檔案相同。/); const wrong = await run(); near(farads(wrong), farads(fifty), 1e-6, 'a load that is none'); assert.match(await p.locator('.b-cal-result .b-result-head').innerText(), /線的阻抗由匹配算不出來：.*先當作 50 Ω/); await button('改設定').click(); for (const k of [0, 1]) { await loads().nth(k).click(); await button('清除').click(); } await run();
  // A project from before a load could tell it has no places for one. Its result stays what it was.
  const old = await unpackProject(new Blob([await take(() => p.keyboard.press('Control+s'))])); for (const k of ['line-load0', 'line-load1']) { assert.equal(old.calibration.chosen[2][k], ''); delete old.calibration.chosen[2][k]; } old.calibration.lengths = { thru12: '0', 'line1:12': '8' };
  await open(Buffer.from(await (await packBinary(old.sources, old.plots, old.view, old.plotView, old.overviewColumns, old.diagram, old.calibration, old.tools)).arrayBuffer())); await solved(); assert.ok(!/不一樣/.test(await p.locator('.b-cal-result .b-result-head').innerText())); const before = await take(() => button('輸出 S2P').click()); near(farads(before), farads(none), 1e-6, 'an older project'); assert.match(before.toString('utf8'), /^! 長度：0 mm、8 mm；.*等效介電常數：從線算出$/m);
  // The same with the lengths: typed in there, and from the files again.
  await button('改設定').click(); await button('標準件與選項').click(); const how = async t => { await p.getByLabel('線長', { exact: true }).click(); await p.locator('.b-choice-menu').getByText(t).click(); }; assert.deepEqual(await p.locator('.b-length').evaluateAll(v => v.map(i => i.value)), ['0', '8']); assert.equal(await p.getByLabel('等效介電常數', { exact: true }).count(), 1);
  await how('從檔案算'); assert.equal(await p.locator('.b-length').count(), 0); assert.equal(await p.getByLabel('等效介電常數', { exact: true }).count(), 0); assert.match((await run()).toString('utf8'), /^! 長度：由檔案算出，比直通長 48\.0 ps；/m); assert.match(await foot(), /線比直通長 48\.0 ps（從檔案算出）/);
  await button('改設定').click(); await how('自己填'); await p.locator('.b-length').nth(1).fill('6'); await p.keyboard.press('Enter'); assert.match((await run()).toString('utf8'), /^! 長度：0 mm、6 mm；/m); await button('改設定').click(); await how('從檔案算'); const place = p.locator('.b-field[data-place="line1:12"]'); await place.click(); await p.locator('.b-pick[title="thru.s2p"]').click(); assert.equal(await heading(), '直通和傳輸線一樣長'); await place.click(); await p.locator('.b-pick[title="line_8mm.s2p"]').click(); assert.match(await heading(), /個檔案都對上了/); await run();
  pass('the impedance of the lines comes from the load, so do their lengths, a typed value goes first, and older projects keep their result');

  await button('改設定').click(); await button('LRM').click(); await button('方法比較').click(); await compared(); await button('用 LRM 看結果').click(); await solved();

  await button('扣焊墊', p.locator('.b-cal-result .b-result-head')).click(); const view = p.locator('.b-cal-pads'), cells = k => view.locator('.b-methods').nth(k).locator('tbody tr').evaluateAll(r => r.map(e => Array.from(e.children, c => c.textContent))); await view.locator('.b-methods').first().waitFor();
  assert.equal(await heading(), '焊墊電容是推算值，電感量不到'); let q = await cells(0); assert.deepEqual(q.map(r => r[2]), ['推算', '推算', '量不到']); near(parseFloat(q[0][1]), 140, .03, 'pad at port 1'); near(parseFloat(q[1][1]), 130, .03, 'pad at port 2'); assert.equal((await cells(1)).length, 2); assert.equal(await view.getByRole('button', { name: /電感）$/ }).count(), 0, 'nothing to export with an inductance');
  const bare = await take(() => button('輸出（只扣電容）').click()); assert.match(bare.toString('utf8'), /^! 已扣掉 焊墊電容 .*（推算，由待測件板的低頻算出）$/m); assert.match(bare.toString('utf8'), /^! 焊墊電感量不到，仍留在結果裡$/m); assert.match(bare.toString('utf8'), /^! 驗證中：/m, 'not yet proven with boards, and the file says so'); assert.match(await view.locator('.b-result-head').innerText(), /驗證中：/); near(seriesPart(network(bare)).henries, 4.4e-10, .02, 'inductance with that of the pads');
  const typed = view.getByLabel('估計的焊墊電感'); assert.equal(await typed.inputValue(), ''); await typed.fill('80'); await p.keyboard.press('Enter'); await p.getByRole('heading', { name: '焊墊電容是推算值，電感是估計值' }).waitFor();
  const less = await take(() => button('輸出（再扣估計的電感）').click()); assert.match(less.toString('utf8'), /^! 已扣掉 焊墊電感 80 pH（估計，使用者填的數字，不是量測）$/m); near(seriesPart(network(less)).henries, 3.6e-10, .02, 'without what was typed'); assert.match((await take(() => button('輸出（只扣電容）').click())).toString('utf8'), /^! 沒有扣焊墊電感$/m);
  await typed.fill('很多'); await p.keyboard.press('Enter'); await p.getByRole('heading', { name: '扣不掉焊墊' }).waitFor(); assert.match(await view.innerText(), /焊墊電感要在 0 到 100000 pH 之間/); await typed.fill('80'); await p.keyboard.press('Enter');
  await p.locator('#file').setInputFiles(boardsOfPads); await p.getByRole('heading', { name: '焊墊的電容和電感都是量測值' }).waitFor(); q = await cells(0); assert.deepEqual(q.map(r => r[2]), ['量測', '量測', '量測']); near(parseFloat(q[0][1]), 140, .03, 'pad at port 1'); near(parseFloat(q[2][1]), 80, .12, 'inductance of the pads'); assert.match((await view.locator('.b-steps').innerText()).replace(/\s/g, ''), /jω\(L焊墊\+L短接\)=1\/\(y短−y空\).*−jωL焊墊/); assert.match(q[2][3], /線 42\.\d Ω，由沒用到的線算出/); assert.ok(await typed.isDisabled());
  near(seriesPart(network(await take(() => button('輸出（再扣電感）').click()))).henries, 3.6e-10, .03, 'the part by itself'); await button('回到結果').click(); assert.ok(!/設定改過/.test(await p.locator('.b-cal-result .b-result-head').innerText()), 'the pads are no part of the calibration');
  pass('pads: worked out, measured, estimated or not measurable, and exported with and without the inductance');

  // The project holds it all, and says so by its format only when it has to.
  const saved = await take(() => p.keyboard.press('Control+s')); await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: saved }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await go('校正'); await solved();
  assert.match(await p.locator('.b-cal-result .b-result-head').innerText(), /part_dut　LRM/); assert.ok(!/不一樣/.test(await p.locator('.b-cal-result .b-result-head').innerText())); assert.equal(await p.locator('.w-tabs').getByText('未存檔').count(), 0); await button('扣焊墊', p.locator('.b-cal-result .b-result-head')).click(); await p.getByRole('heading', { name: '焊墊的電容和電感都是量測值' }).waitFor(); assert.equal(await p.getByLabel('估計的焊墊電感').inputValue(), '80');
  pass('saved and opened again with the same result and the same pads');

  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
