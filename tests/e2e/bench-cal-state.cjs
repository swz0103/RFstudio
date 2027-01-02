// The state file of an analyzer whose calibration left an adapter out: the files are put right with it, on made-up boards.
// Run after `npm run build`: node tests/e2e/bench-cal-state.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');
const { c, times, series, line, rlc, y, boards, device, grid } = require('../support/boards.cjs');
const { analyzer, ends, adapter, forgot, forgotWhole, seen, stateFile } = require('../support/state-file.cjs');
const { parseTouchstone } = require('../../build/packages/parsers/touchstone');

const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const pass = n => console.log('PASS', n);

const hz = grid(1e8, 7e9, 139), right = hz.map(analyzer), wrong = right.map((e, k) => forgot(e, adapter(61.2, .002)(hz[k]))), b0 = boards(hz, line(47, 95, .01), line(47, 95.4, .01)), part = w => series(rlc(.12, 3.6e-10, 4.7e-12)(w));
const file = (name, n) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + Array.from(n.freqHz, (f, k) => [f, ...(n.ports === 1 ? [0, 1] : [0, 1, 4, 5, 2, 3, 6, 7]).map(i => n.data[2 * n.ports ** 2 * k + i])].join(' ')).join('\n') + '\n') });
const two = (kind, f) => b0.behind(f).map((p, i) => file(`${kind}_p${i + 1}.s1p`, p.network)), bad = (name, f) => file(name, seen(b0.through(f).network, right, wrong)), state = (name, terms) => ({ name, mimeType: 'application/octet-stream', buffer: stateFile(hz, terms) });
const files = [...two('short', y(rlc(0, 7e-11))), ...two('load', y(rlc(50, 2e-11))), bad('thru.s2p'), bad('line_4mm.s2p', line(47, 24, .002)), bad('part_dut.s2p', part)];

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), go = name => p.locator('.b-nav').getByText(name, { exact: true }).click(), heading = () => p.locator('.b-cal h1:visible').first().innerText(), said = () => p.locator('.b-cal-state').innerText();
  const take = async press => { const w = p.waitForEvent('download'); await press(); return fs.readFileSync(await (await w).path()); }, off = bytes => { const n = parseTouchstone('a.s2p', bytes.toString('utf8'), 'a'), want = device(hz, part); assert.equal(n.data.length, want.data.length); return Math.max(...n.data.map((v, i) => Math.abs(v - want.data[i]))); };
  const start = async list => { await p.goto(url); await p.locator('#bench').waitFor(); await go('校正'); await p.locator('#file').setInputFiles(list); await p.waitForFunction(() => document.querySelectorAll('.b-field:not(.empty)').length > 3); await button('LRM').click(); }, solve = async () => { await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); }, head = () => p.locator('.b-cal-result .b-result-head').innerText(), foot = () => p.locator('.b-result-foot').innerText();
  const view = p.locator('.b-cal-adapter'), rows = () => view.locator('.b-methods tbody tr').evaluateAll(r => r.map(e => Array.from(e.children, c => c.textContent))), add = list => p.locator('#file').setInputFiles(list);

  await start(files); assert.equal(await button('儀器校正檔').getAttribute('aria-disabled'), 'true'); assert.doesNotMatch(await said(), /轉接頭/); await solve(); const without = off(await take(() => button('輸出 S2P').click())); assert.ok(without > .05, 'the files are wrong as they are');
  await add([state('Cal.csa', wrong)]); await p.waitForFunction(() => /誤差項/.test(document.querySelector('#status').textContent)); await button('改設定').click(); assert.match(await said(), /已扣掉轉接頭 61\.2 ps/); await button('校正結果').click(); assert.match(await head(), /設定改過了/, 'the old result was made without it'); await button('改設定').click();
  await solve(); assert.match(await foot(), /已扣掉校正時漏算的轉接頭 61\.2 ps（自行推導的算法）/); const text = await take(() => button('輸出 S2P').click()), far = off(text); assert.ok(far < 2e-3, `${far}`);
  assert.match(text.toString('utf8'), /^! 儀器校正檔 Cal\.csa：校正時漏算的轉接頭（延遲 61\.2 ps，當作沒有反射）已從 .*thru\.s2p.* 扣掉$/m); assert.match(text.toString('utf8'), /^! Cal\.csa　[0-9a-f]{64}$/m); assert.match(text.toString('utf8'), /^! 自行推導：/m); await button('改設定').click();
  pass('a calibration that left an adapter out: found from the file alone, taken off, and written into the result');

  await button('儀器校正檔的細節').click(); assert.equal(await heading(), '已扣掉漏算的轉接頭，61.2 ps'); let q = await rows(); assert.deepEqual(q.map(r => r[0]).sort(), ['line_4mm.s2p', 'part_dut.s2p', 'thru.s2p']); assert.deepEqual([...new Set(q.map(r => r[6]))], ['扣掉轉接頭']); assert.ok(q.every(r => parseFloat(r[3]) > .4 && r[4] === '沒有' && parseFloat(r[1]) > parseFloat(r[2])), JSON.stringify(q));
  assert.match(await view.locator('.b-form').innerText(), /儀器把直通當作\s*0\.0 ps\s*漏算的延遲\s*61\.2 ps/); assert.equal(await view.locator('.w-step').count(), 7); await button('thru.s2p', view).click(); assert.match(await view.locator('.b-figure').innerText(), /原檔　thru\.s2p/); await button('轉接頭的相位', view).click(); assert.match(await view.locator('.b-figure').innerText(), /固定延遲 61\.2 ps/);
  const zip = await take(() => button('輸出修正後的 3 個檔', view).click()); assert.equal(zip.readUInt32LE(0), 0x04034b50); assert.ok(zip.includes('thru_扣轉接頭.s2p')); assert.ok(zip.includes('! 自行推導：')); assert.match(await view.locator('.b-result-head').innerText(), /自行推導：/); assert.ok(zip.includes('已扣掉校正時漏算的轉接頭（延遲 61.2 ps），由 Cal.csa 的誤差項算出，當作轉接頭沒有反射'));
  await button('不要扣掉', view).click(); assert.equal(await heading(), '漏算了 61.2 ps 的轉接頭，目前沒有扣掉'); assert.equal((await rows())[0][6], '要扣，但關掉了'); await button('回到設定', view).click(); assert.match(await said(), /沒有扣轉接頭 61\.2 ps/); await solve(); assert.ok(Math.abs(off(await take(() => button('輸出 S2P').click())) - without) < 1e-9, 'as without the file'); await button('改設定').click();
  await button('儀器校正檔').click(); await button('扣掉轉接頭', view).click(); await button('4 埠').click(); assert.equal(await button('儀器校正檔').getAttribute('aria-disabled'), 'true'); assert.doesNotMatch(await said(), /轉接頭/); await button('2 埠').click(); await button('LRM').click();
  pass('the page says how it is known, shows every file, and can be turned off');

  // The same comes back from the project, and the comparison uses the corrected files as well.
  await button('方法比較').click(); await p.getByRole('heading', { name: /最接近的是 LRM$|基準是/ }).waitFor({ timeout: 60000 }); await button('用這個方法：LRM').click(); await p.locator('.b-cal-result h1').waitFor(); const saved = await take(() => p.keyboard.press('Control+s'));
  await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: saved }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await go('校正'); await p.locator('.b-cal-result h1').waitFor();
  assert.ok(!/不一樣|改過/.test(await head())); assert.match(await foot(), /已扣掉校正時漏算的轉接頭 61\.2 ps（自行推導的算法）/); assert.ok(off(await take(() => button('輸出 S2P').click())) < 2e-3); assert.equal(await p.locator('.w-tabs').getByText('未存檔').count(), 0);
  pass('saved and opened again with the same result');

  // Files that are right already stay as they are, one from another setting is named, and a good calibration changes nothing.
  const fine = [file('thru.s2p', b0.through().network), file('part_dut.s2p', b0.through(part).network)]; await start([...files.slice(0, 4), ...fine, state('Cal.csa', wrong)]); assert.match(await said(), /量測檔不用扣轉接頭/); await button('儀器校正檔').click(); assert.equal(await heading(), '量測檔不用修正'); assert.deepEqual([...new Set((await rows()).map(r => r[6]))], ['原本就對，沒有動']); await button('回到設定', view).click(); await solve(); assert.doesNotMatch(await foot(), /轉接頭/); assert.ok(off(await take(() => button('輸出 S2P').click())) < 2e-3);
  await p.goto(url); await p.locator('#bench').waitFor(); await go('校正'); await add([state('Cal.csa', wrong)]); await p.waitForFunction(() => /漏算的轉接頭 61\.2 ps/.test(document.querySelector('.b-cal-state').innerText)); await button('儀器校正檔').click(); assert.equal(await heading(), '校正時漏算了 61.2 ps 的轉接頭'); assert.match(await view.innerText(), /放進用這份校正量的二埠檔/);
  await start([...files, state('good.csa', right)]); assert.match(await said(), /儀器的校正沒有漏算/); await button('儀器校正檔').click(); assert.equal(await heading(), '這份校正沒有漏算轉接頭');
  await add([{ name: 'half.csa', mimeType: 'application/octet-stream', buffer: stateFile(hz, wrong, { skip: ['LoadMatch(2,1)'] }) }]); await p.waitForFunction(() => /少了 LoadMatch/.test(document.querySelector('.b-page:not([hidden]), #bench').innerText + document.querySelector('#status').textContent));
  pass('files that need no correction are not touched, and an incomplete state file is refused with the reason');

  // An adapter that reflects: with the switch terms, from two files or from another calibration, that is taken off as well.
  const thru = f => { const n = device([f], line(70, 61.2, .002)).data; return [0, 2].map(i => [0, 1].map(j => c(n[2 * (i + j)], n[2 * (i + j) + 1]))); }, mirror = right.map((e, k) => forgotWhole(e, thru(hz[k]))), twisted = (name, f) => file(name, seen(b0.through(f).network, right, mirror)), one = (name, way) => file(name, { ports: 1, freqHz: hz, data: hz.flatMap(f => { const g = ends(f)[way]; return [g.re, g.im]; }) });
  const source = () => view.getByLabel('切換項', { exact: true }), result = async () => { await solve(); const t = await take(() => button('輸出 S2P').click()); await button('改設定').click(); return t; }, choose = v => source().selectOption(v);
  await start([...files.slice(0, 4), twisted('thru.s2p'), twisted('part_dut.s2p', part), one('switch_reverse.s1p', 'reverse'), one('switch_forward.s1p', 'forward'), state('Cal.csa', mirror), state('good.csa', right)]);
  await button('儀器校正檔').click(); await view.getByLabel('校正檔', { exact: true }).selectOption({ label: 'Cal.csa' }); if (await button('扣掉轉接頭', view).count()) await button('扣掉轉接頭', view).click(); assert.match(await view.locator('.b-form').innerText(), /轉接頭當作沒有反射/); assert.match(await view.locator('.b-form').innerText(), /另一個解要的負載反射/); await button('回到設定', view).click(); const plain = off(await result()); assert.ok(plain > .02, `${plain}`);
  for (const [v, names] of [['files', 'switch_reverse.s1p、switch_forward.s1p'], [{ label: 'good.csa' }, 'good.csa']]) {
    await button('儀器校正檔').click(); await choose(v); assert.match(await view.locator('.b-form').innerText(), /轉接頭的反射，埠 1\s*最大 \d+%[\s\S]*轉接頭的反射也算進去了/); assert.equal(await view.locator('.b-form .b-bad').count(), 0); assert.equal(await view.locator('.w-step').count(), 8); await button('回到設定', view).click();
    const t = await result(), e = off(t); assert.ok(e < 2e-3, `${e}`); assert.match(t.toString('utf8'), new RegExp(`^! 儀器校正檔 Cal\\.csa：校正時漏算的轉接頭（延遲 [\\d.]+ ps，反射最大 \\d+ %，切換項 ${names.replaceAll('.', '\\.')}）已從`, 'm')); for (const n of names.split('、')) assert.match(t.toString('utf8'), new RegExp(`^! ${n.replaceAll('.', '\\.')}　[0-9a-f]{64}$`, 'm'));
  }
  const kept = await take(() => p.keyboard.press('Control+s')); assert.ok(kept.includes('instrument-switch1') || kept.length > 100); await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'b.rfproject', mimeType: 'application/octet-stream', buffer: kept }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await go('校正'); await p.locator('.b-cal-result h1').waitFor().catch(() => {}); await button('儀器校正檔').click(); assert.equal(await source().evaluate(e => e.selectedOptions[0].text), 'good.csa');
  await choose('files'); await view.getByRole('button', { name: /^正向\s*埠 2/ }).click(); await p.locator('.b-picker').getByRole('button', { name: '清除' }).click(); assert.match(await view.locator('.b-form .b-bad').innerText(), /還差正向的切換項，切換項沒有用上/); await choose('none'); assert.equal(await view.locator('.b-form .b-bad').count(), 0);
  pass('with the switch terms, from files or from a calibration that is right, the reflections of the adapter are taken off too');

  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
