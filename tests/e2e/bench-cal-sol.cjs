// SOL on both ports: one S1P for each port, or one S2P for both; every port is corrected by itself.
// Run after `npm run build`: node tests/e2e/bench-cal-sol.cjs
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
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), heading = () => p.locator('.b-cal h1:visible').first().innerText(), note = () => p.locator('.b-cal-state .b-note').innerText();
  const place = async k => (await p.locator(`.b-field[data-place="${k}"]`).innerText()).trim(), places = async () => Object.fromEntries(await Promise.all(['short0', 'short1', 'open0', 'open1', 'load0', 'load1', 'dut', 'dut1'].map(async k => [k, await place(k)])));
  const imported = () => p.waitForFunction(() => /^已匯入/.test(document.querySelector('#status').textContent) && !document.querySelector('#bench').inert);
  const open = async files => { await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); await button('SOL').click(); await p.locator('#file').setInputFiles(files); await imported(); };
  const take = async press => { const w = p.waitForEvent('download'); await press(); const d = await w; return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) }; };

  // Two ports whose errors differ, so that a file on the wrong port, or a port with the terms of the other, shows at once.
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div = (a, b) => { const d = b[0] ** 2 + b[1] ** 2; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; }, turn = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  const hz = Array.from({ length: 21 }, (_, i) => 1e9 + i * 1e8), error = (port, f) => port ? [turn(.08, f / 4e8), turn(.12, 1 + f / 7e8), turn(.8, -f / 2e8)] : [turn(.05, f / 9e8), turn(.2, f / 5e8), turn(.9, 2 - f / 3e8)];
  const truth = [f => turn(.4, -f / 6e8), f => turn(.7, 1 - f / 8e8)], known = { short: () => [-1, 0], open: () => [1, 0], load: () => [0, 0] };
  const raw = (g, port) => f => { const [d, s, t] = error(port, f), v = g(f); return add(d, div(mul(t, v), add([1, 0], mul([-1, 0], mul(s, v))))); };
  const s1p = (name, g, port) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map(f => [f, ...raw(g, port)(f)].join(' ')).join('\n')) });
  const s2p = (name, g) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map(f => [f, ...raw(g[0], 0)(f), .01, 0, .01, 0, ...raw(g[1], 1)(f)].join(' ')).join('\n')) });
  const right = (text, port) => { const rows = text.split('\n').filter(l => /^\s*\d/.test(l)).map(l => l.trim().split(/\s+/).map(Number)); assert.equal(rows.length, hz.length); for (const [f, re, im] of rows) { const w = truth[port](f); assert.ok(Math.hypot(re - w[0], im - w[1]) < 1e-9, `port ${port + 1} at ${f}`); } };
  const list = p.locator('.b-result-list .b-tab'), names = async () => (await list.locator('span:first-child').allInnerTexts()).slice(1);

  // One S1P for each port.
  const singles = Object.entries(known).flatMap(([k, g]) => [0, 1].map(i => s1p(`${k}_p${i + 1}.s1p`, g, i)));
  await open([...singles, s1p('part_p1.s1p', truth[0], 0), s1p('part_p2.s1p', truth[1], 1)]);
  assert.deepEqual(await places(), { short0: 'short_p1', short1: 'short_p2', open0: 'open_p1', open1: 'open_p2', load0: 'load_p1', load1: 'load_p2', dut: 'part_p1', dut1: 'part_p2' }); assert.equal(await heading(), '8 個檔案都對上了');
  await button('開始校正').click(); await list.first().waitFor(); assert.equal(await heading(), '校正完成，2 個結果'); assert.deepEqual(await names(), ['part_p1 埠 1', 'part_p2 埠 2']);
  for (const [k, s] of [[1, 'S11'], [2, 'S22']]) { await list.nth(k).click(); assert.match(await heading(), /21 點都有結果/); assert.equal(await p.locator('.b-result-params .b-param').innerText(), s); const out = await take(() => button('輸出 S1P').click()), text = out.bytes.toString('utf8'); right(text, k - 1); assert.equal(out.name, `part_p${k} 埠 ${k}_校正.s1p`); assert.match(text, new RegExp(`^! 待測件 埠 ${k}：part_p${k}\\.s1p$`, 'm')); assert.doesNotMatch(text, new RegExp(`_p${3 - k}\\.s1p`), 'only the files of this port'); }
  pass('two S1P files for each standard: both ports are corrected, each with its own errors');

  // One S2P for both; saved and opened again.
  await open([...Object.entries(known).map(([k, g]) => s2p(k + '.s2p', [g, g])), s2p('board.s2p', truth)]);
  assert.deepEqual(await places(), { short0: 'short', short1: 'short', open0: 'open', open1: 'open', load0: 'load', load1: 'load', dut: 'board', dut1: 'board' });
  await button('開始校正').click(); await list.first().waitFor(); assert.deepEqual(await names(), ['board 埠 1', 'board 埠 2']);
  const zip = await take(() => button('全部輸出').click()); for (const n of ['board 埠 1_校正.s1p', 'board 埠 2_校正.s1p']) assert.ok(zip.bytes.includes(Buffer.from(n)), n);
  const each = async () => { const all = []; for (const k of [1, 2]) { await list.nth(k).click(); const t = (await take(() => button('輸出 S1P').click())).bytes.toString('utf8'); right(t, k - 1); all.push(t); } return all; }, before = await each(); assert.match(await p.locator('.b-result-foot').innerText(), /SOL 只修正這一埠的反射/);
  // The answer of port 2 is S22 of a two-port file.
  await p.locator('#file').setInputFiles({ name: 'answer.s2p', mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map(f => [f, ...truth[0](f), 0, 0, 0, 0, ...truth[1](f)].join(' ')).join('\n')) }); await imported();
  await button('和已知答案比較').click(); await p.locator('.b-pick').filter({ hasText: 'answer' }).click(); assert.match(await p.locator('.b-result-params').innerText(), /複數差異：一般 \d(\.\d+)?e-1\d/);
  const saved = (await take(() => p.keyboard.press('Control+s'))).bytes; await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: saved }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent));
  await p.locator('.b-nav').getByText('校正', { exact: true }).click(); await list.first().waitFor(); assert.deepEqual(await each(), before, 'every number is the same'); assert.equal(await p.getByText('和存檔時不一樣').count(), 0);
  pass('one S2P fills both places; the result is saved with the project');

  { // A standard and the device written at other impedances are brought to the one of the other files, and the result says so.
    const at = (f, ohms) => ({ ...f, buffer: Buffer.from(`# Hz S RI R ${ohms}\n` + f.buffer.toString().split('\n').slice(1).map(l => { const [hz, re, im] = l.split(' ').map(Number), k = (ohms - 50) / (ohms + 50), g = div([re - k, im], [1 - k * re, -k * im]); return [hz, ...g].join(' '); }).join('\n')) });
    await open([...singles.map(f => f.name === 'load_p1.s1p' ? at(f, 75) : f), at(s1p('part_p1.s1p', truth[0], 0), 25), s1p('part_p2.s1p', truth[1], 1)]); await button('開始校正').click(); await list.first().waitFor(); const [one] = await each();
    for (const line of [/參考阻抗 50 Ω/, /匹配 埠 1的檔案是 75 Ω，已換成 50 Ω/, /待測件 埠 1的檔案是 25 Ω，已換成 50 Ω/]) assert.match(one, line); await list.nth(1).click(); assert.match(await p.locator('.b-result-foot').innerText(), /匹配 埠 1的檔案是 75 Ω，已換成 50 Ω/);
    await list.nth(2).click(); assert.doesNotMatch(await p.locator('.b-result-foot').innerText(), /已換成/); pass('files of another reference impedance are converted exactly, and the result says which');
  }

  // Files named .s2p that hold one port: written as a one-port table, or as a two-port table with zeros for the rest.
  const table = (f, name) => ({ ...f, name }), zeros = (name, g, port) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map(f => [f, ...raw(g, port)(f), 0, 0, 0, 0, 0, 0].join(' ')).join('\n')) });
  await open([...Object.entries(known).flatMap(([k, g]) => [table(s1p('', g, 0), k + '_p1.s2p'), zeros(k + '_p2.s2p', g, 1)]), table(s1p('', truth[0], 0), 'part_p1.s2p'), zeros('part_p2.s2p', truth[1], 1)]);
  assert.deepEqual(await places(), { short0: 'short_p1', short1: 'short_p2', open0: 'open_p1', open1: 'open_p2', load0: 'load_p1', load1: 'load_p2', dut: 'part_p1', dut1: 'part_p2' }); await button('開始校正').click(); await list.first().waitFor(); assert.deepEqual(await names(), ['part_p1 埠 1', 'part_p2 埠 2']); await each();
  // One S2P for a standard and two S1P for the next.
  await open([s2p('short.s2p', [known.short, known.short]), ...singles.filter(f => !/short/.test(f.name)), s2p('board.s2p', truth)]); await button('開始校正').click(); await list.first().waitFor(); await each();
  pass('a two-port file that holds one port counts as one port; both kinds can be mixed');

  // One port alone still works, and an incomplete second port is said, not demanded.
  const first = singles.filter(f => /_p1/.test(f.name)).map(f => ({ ...f, name: f.name.replace('_p1', '') }));
  await open([...first, s1p('part.s1p', truth[0], 0)]); assert.equal(await heading(), '4 個檔案都對上了'); assert.equal((await places()).short1, '選檔案'); assert.doesNotMatch(await note(), /埠 2/);
  await p.locator('#file').setInputFiles(singles.filter(f => f.name === 'short_p2.s1p')); await imported(); assert.equal(await place('short1'), 'short_p2'); assert.equal(await note(), '埠 2 還差 3 個檔案，先只算埠 1');
  await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); assert.equal(await heading(), '校正完成，21 點都有結果'); assert.equal(await list.count(), 0); const alone = await take(() => button('輸出 S1P').click()); assert.equal(alone.name, 'part_校正.s1p'); right(alone.bytes.toString('utf8'), 0);
  pass('one port alone works as before');

  // Several devices: a two-port file gives both ports, a one-port file goes where its name says.
  await open([...singles, s2p('filter.s2p', truth), s1p('coupler_port2.s1p', truth[1], 1)]); const pick = async (k, n) => { await p.locator(`.b-field[data-place="${k}"]`).click(); await p.locator('.b-pick').filter({ hasText: n }).click(); }; await pick('dut', 'filter'); assert.equal(await place('dut1'), 'filter', 'the same file serves port 2');
  await button('一次校多顆').click(); await p.locator('.b-pick').filter({ hasText: 'coupler_port2' }).click(); await p.keyboard.press('Escape'); await button('開始校正').click(); await list.first().waitFor(); assert.deepEqual(await names(), ['filter 埠 1', 'filter 埠 2', 'coupler_port2 埠 2']);
  await list.nth(3).click(); right((await take(() => button('輸出 S1P').click())).bytes.toString('utf8'), 1);
  pass('several devices, each on the port it was measured at');

  { // A capacitor to ground on a pad, which is a short line here: the same pad empty and shorted to ground leave the capacitor alone.
    const of = z => { const d = add(z, [50, 0]); return div(add(z, [-50, 0]), d); }, cap = f => [2, -1 / (2 * Math.PI * f * 1.5e-12)];
    const pad = z => f => { const t = 2 * Math.PI * f * 8e-12, a = [Math.cos(t), 0], up = z ? add(mul(a, z(f)), [0, 40 * Math.sin(t)]) : a, down = z ? add(mul([0, Math.sin(t) / 40], z(f)), a) : [0, Math.sin(t) / 40]; return of(div(up, down)); }, boards = p => [s1p(`empty_pad_p${p + 1}.s1p`, pad(), p), s1p(`shorted_pad_p${p + 1}.s1p`, pad(() => [0, 0]), p)];
    await open([...singles, s1p('chip_p1.s1p', pad(cap), 0), s1p('chip_p2.s1p', pad(cap), 1), ...boards(0)]); assert.equal((await places()).open0, 'open_p1', 'an empty pad is no open standard'); await button('開始校正').click(); await list.first().waitFor(); await list.nth(1).click(); await button('扣焊墊').last().click();
    const pads = p.locator('.b-cal-pads'), table = name => pads.getByRole('table', { name }).innerText(); await button('輸出（扣掉焊墊）').waitFor(); assert.equal(await heading(), '焊墊的電容和電感都是量測值'); assert.deepEqual(await pads.locator('.b-opt-files .b-field').allInnerTexts().then(v => v.map(s => s.trim().split('\n').pop())), ['empty_pad_p1', 'shorted_pad_p1']);
    const seen = await table('焊墊的數值'); assert.match(seen, /電容\s+200 fF\s+量測\s+空焊墊板/); assert.match(seen, /電感\s+320 pH\s+量測\s+接地焊墊板/); assert.match(seen, /讀值的誤差放大幾倍/); assert.match(seen, /焊墊形狀的不確定/); assert.doesNotMatch(seen, /不能用的頻率點/); assert.match(await table('扣掉焊墊前後的待測件'), /扣掉焊墊\s+1\.5 pF\s+\S+ \S*H\s+2\.00 Ω/);
    if (process.env.RF_SHOT) await p.screenshot({ path: process.env.RF_SHOT });
    const bare = text => { const rows = text.split('\n').filter(l => /^\s*\d/.test(l)).map(l => l.trim().split(/\s+/).map(Number)); assert.equal(rows.length, hz.length); for (const [f, re, im] of rows) { const w = of(cap(f)); assert.ok(Math.hypot(re - w[0], im - w[1]) < 1e-9, 'without the pad at ' + f); } }, save = () => take(() => button('輸出（扣掉焊墊）').click());
    const file = await save(), text = file.bytes.toString('utf8'); assert.equal(file.name, 'chip_p1 埠 1_扣焊墊.s1p'); bare(text); assert.match(text, /已扣掉 焊墊，由空焊墊和接地焊墊兩塊板算出：到地 200 fF、串聯電感 320 pH（量測，含短路自己的電感）/); assert.match(text, /假設三塊板的焊墊相同/); assert.match(text, /驗證中/);
    // The boards of port 1 say nothing about port 2, whose errors are others.
    await button('回到結果').click(); await list.nth(2).click(); await button('扣焊墊').last().click(); await p.waitForFunction(() => /還差空焊墊和接地焊墊/.test(document.querySelector('.b-cal-pads .b-bad')?.textContent ?? '')); assert.equal(await heading(), '扣不掉焊墊'); await p.locator('#file').setInputFiles(boards(1)); await imported(); await button('輸出（扣掉焊墊）').waitFor(); bare((await save()).bytes.toString('utf8'));
    // The wrong way round it is refused, and the choice is saved with the project.
    const choose = async (k, name) => { await pads.locator('.b-opt-files .b-field').nth(k).click(); await p.locator('.b-pick').filter({ hasText: name }).click(); }; await choose(0, 'shorted_pad_p2'); await choose(1, 'empty_pad_p2'); await p.waitForFunction(() => /是不是放反了/.test(document.querySelector('.b-cal-pads .b-bad')?.textContent ?? ''));
    const kept = (await take(() => p.keyboard.press('Control+s'))).bytes; await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: kept }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await p.locator('.b-nav').getByText('校正', { exact: true }).click(); await list.first().waitFor(); assert.equal(await p.getByText('設定改過了').count(), 0, 'pads are no part of the calibration');
    await list.nth(2).click(); await button('扣焊墊').last().click(); await p.waitForFunction(() => /是不是放反了/.test(document.querySelector('.b-cal-pads .b-bad')?.textContent ?? '')); await choose(0, 'empty_pad_p2'); await choose(1, 'shorted_pad_p2'); await button('輸出（扣掉焊墊）').waitFor(); bare((await save()).bytes.toString('utf8'));
    // What was chosen at port 2 is that of port 2: port 1 still takes its own boards.
    await button('回到結果').click(); await list.nth(1).click(); await button('扣焊墊').last().click(); await button('輸出（扣掉焊墊）').waitFor(); assert.deepEqual(await pads.locator('.b-opt-files .b-field').allInnerTexts().then(v => v.map(s => s.trim().split('\n').pop())), ['empty_pad_p1', 'shorted_pad_p1']); bare((await save()).bytes.toString('utf8'));
    pass('a part on one port loses its pad, by an empty and a shorted one at the same port');
  }

  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench SOL on two ports');
})().catch(e => { console.error(e); process.exit(1); });
