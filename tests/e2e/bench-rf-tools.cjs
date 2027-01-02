// RF tools acceptance, on the delivered product file. Run after `npm run build`: node tests/e2e/bench-rf-tools.cjs
process.env.RF_BENCH_HTML ??= require('node:path').resolve(__dirname, '../../build/RF_Studio_analysis.html'); // The tools are not in the delivered file.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..'), url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const ref = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/rf-tools/reference.json'))), pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), own = p.locator('.b-tool-own'), title = () => own.locator('h1').innerText(), note = () => own.locator('.b-result-head .b-note').innerText();
  const analysis = () => p.locator('.b-nav').getByText('計算', { exact: true }).click(), tool = n => button(n, p.locator('.w-rib')).click();
  const value = async n => (await own.locator('.b-value').filter({ has: p.getByText(n, { exact: true }) }).locator('b').innerText()).replace('−', '-');
  const type = async (label, v) => { await own.getByLabel(label, { exact: true }).fill(v); await p.keyboard.press('Enter'); };
  const pick = async n => { await own.locator('.b-field, .b-primary[aria-haspopup]').click(); await p.locator('.b-pick').filter({ hasText: n }).click(); };
  const s2p = (name, rows, extra = '') => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + rows.map(([f, a, b, c, d, e, g, h, i]) => [f, a, b, e, g, c, d, h, i].join(' ')).join('\n') + extra) });
  await p.goto(url); await p.locator('#bench').waitFor(); await analysis();

  // Without a file, a tool that needs one says so; the two calculators work at once.
  await tool('規格檢查'); assert.match(await title(), /^放.*進來$/);
  await tool('線寬計算'); assert.match(await title(), /^50 Ω 要畫 0\.52\d mm 寬$/);
  const m = ref.micro[1]; for (const [k, v] of [['介電常數', m.er], ['板厚', m.h], ['銅厚', m.t], ['線寬', m.w]]) await type(k, String(v));
  assert.ok(Math.abs(Number(await own.getByLabel('阻抗', { exact: true }).inputValue()) - m.z0) < .01, 'width gives the impedance of scikit-rf'); assert.ok(Math.abs(Number(await value('低頻時')) - m.eeff) < .001); assert.ok(Number(await value('等效介電常數')) > m.eeff, 'at 10 GHz more of the field is in the board');
  await type('阻抗', '900'); assert.equal(await title(), '這組數值算不出來'); assert.match(await note(), /做不出這個阻抗/); await type('阻抗', '50');
  for (const [i, k] of ['微帶線', '帶線', '共面波導（有底層地）'].entries()) { if (i) { await own.getByLabel('種類').click(); await p.locator('.b-choice-menu').getByText(k, { exact: true }).click(); } assert.match(await title(), /^50 Ω 要畫 [\d.]+ mm 寬$/); assert.ok(await own.locator('.b-section svg').isVisible()); }
  // Copper of the coplanar line counts; a gap wider than the board is thick is pointed out. A stripline need not be in the middle.
  const ohms = async () => Number(await own.getByLabel('阻抗', { exact: true }).inputValue()), sort = async k => { await own.getByLabel('種類').click(); await p.locator('.b-choice-menu').getByText(k, { exact: true }).click(); };
  for (const [k, v] of [['介電常數', 3.66], ['板厚', .254], ['間隙', .2], ['銅厚', 0], ['線寬', .50378]]) await type(k, String(v)); assert.ok(Math.abs(await ohms() - 50) < .01); await type('銅厚', '0.035'); await type('線寬', '0.50379'); assert.ok(Math.abs(await ohms() - 47.24) < .02); assert.doesNotMatch(await note(), /間隙比板子厚/);
  await type('間隙', '0.6'); assert.match(await note(), /間隙比板子厚，這個公式會偏高；當作微帶線是 [\d.]+ Ω/); await type('間隙', '0.2');
  await sort('帶線'); for (const [k, v] of [['地到地', .335], ['線寬', .2]]) await type(k, String(v)); const middle = await ohms(), shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); }; await type('離較近的地', '0.1'); await type('線寬', '0.2001'); assert.ok(await ohms() < middle * .93); await shot('offset'); await type('離較近的地', '0.05'); assert.match(await note(), /離中央很遠/); await type('離較近的地', '0.2'); assert.equal(await title(), '這組數值算不出來'); assert.match(await note(), /不超過一半/); await type('離較近的地', '');
  await tool('系統增益與雜訊'); assert.equal(await title(), '總增益 24.5 dB，雜訊 3.16 dB'); await type('第 2 級增益', '10'); assert.match(await title(), /^總增益 14\.5 dB/); await type('第 2 級雜訊', '-1'); assert.equal(await title(), '這組數值算不出來'); assert.ok(await button('輸出數值').isDisabled()); await type('第 2 級雜訊', '1.2');
  await button('刪除第 1 級').click(); assert.equal(await own.getByLabel('第 1 級', { exact: true }).inputValue(), '低雜訊放大器'); assert.match(await title(), /^總增益 16\.0 dB/); assert.match(await note(), /各級之間當作完全匹配/);
  { // What each stage adds, and what reflecting ports do to the sum.
    const parts = async k => (await own.locator('.b-chain-grid').innerText()).split(k)[1].match(/[\d.]+%/g).slice(0, 4).map(parseFloat), noise = await parts('佔雜訊'); assert.ok(noise.length === 4 && Math.abs(noise.reduce((a, b) => a + b) - 100) < .3, noise.join());
    await type('各埠回波損耗', '15'); assert.match(await note(), /各埠回波損耗 15 dB 時，總增益會差 −1\.\d 到 \+1\.\d dB/); await type('各埠回波損耗', '0'); assert.match(await note(), /回波損耗要大於 0/); await type('各埠回波損耗', ''); assert.match(await note(), /完全匹配/); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'budget.png') });
  }
  pass('line sizes equal scikit-rf; the budget follows every edit and refuses impossible numbers');

  // Files made from parts whose values are known.
  const coil = Array.from({ length: 150 }, (_, i) => { const f = (i + 1) * 4e7, w = 2 * Math.PI * f, a = 1 - w * w * 8.2e-9 * 9e-14, c = w * 9e-14 * 1.2, q = a * a + c * c, r = 1.2 / q, x = (w * 8.2e-9 * a - 1.2 * c) / q, d = (r + 100) ** 2 + x * x, t = [100 * (r + 100) / d, -100 * x / d]; return [f, 1 - t[0], -t[1], ...t, ...t, 1 - t[0], -t[1]]; });
  const amp = ref.amps[0], flat = f => [f, ...amp.s.flat(2)], polar = [Math.hypot(...amp.gopt), Math.atan2(amp.gopt[1], amp.gopt[0]) * 180 / Math.PI];
  await p.locator('#file').setInputFiles([s2p('filter.s2p', ref.filter.rows), s2p('coil.s2p', coil), s2p('amp.s2p', [1e9, 2e9].map(flat), '\n! noise\n' + [1e9, 2e9].map(f => [f, amp.fmin, ...polar, amp.rn].join(' ')).join('\n'))]);
  await p.waitForFunction(() => /已匯入/.test(document.getElementById('status')?.textContent ?? ''));
  await tool('濾波器'); await pick('filter'); assert.match(await title(), /^帶通 2\.00\d GHz，帶寬 23\d(\.\d)? MHz$/); assert.ok(Math.abs(Number(await value('−3 dB 下緣')) - ref.filter.low / 1e9) < .002); assert.ok(Math.abs(Number(await value('通帶漣波')) - .5) < .02);
  { // The ripple is read over the band that is typed; one resonance gives its Q from all its complex points.
    const choose = async (label, text) => { await own.getByLabel(label, { exact: true }).click(); await p.locator('.b-choice-menu').getByText(text, { exact: true }).click(); };
    assert.match(await note(), /取 [\d.]+ 到 [\d.]+ GHz（通帶中間 80%，可以自己填）/); const whole = Number(await value('通帶漣波'));
    await type('漣波範圍 從', '1.97'); await type('漣波範圍 到', '2.03'); assert.match(await note(), /取 1\.97 到 2\.03 GHz$/); assert.ok(Number(await value('通帶漣波')) <= whole + 1e-9); await type('漣波範圍 從', '2.5'); assert.match(await note(), /下限要小於上限，改用通帶中間 80%/); await type('漣波範圍 從', ''); await type('漣波範圍 到', '');
    // A resonator between two sides that couple unlike, and one at the end of a line, both with a little of something that is no resonance.
    const F = 2e9, QL = 400, G = .01, g1 = .004, g2 = .001, sum = G + g1 + g2, hz = Array.from({ length: 201 }, (_, k) => F * (1 + (k / 200 - .5) * 3 / QL)), y = f => { const u = QL * (f / F - F / f), d = 1 + u * u; return [1 / d, -u / d]; }, rough = k => 2e-4 * Math.sin(12.9898 * (k + 1)) * Math.cos(78.233 * (k + 1));
    const ring = s2p('ring.s2p', hz.map((f, k) => { const [a, b] = y(f), t = 2 * Math.sqrt(g1 * g2) / sum; return [f, 2 * g1 / sum * a - 1, 2 * g1 / sum * b, t * a + rough(k), t * b + rough(k + 7), t * a + rough(k), t * b + rough(k + 7), 2 * g2 / sum * a - 1, 2 * g2 / sum * b]; }));
    const end = { name: 'end.s1p', mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map((f, k) => { const [a, b] = y(f), re = 1.2 * b, im = 1 - 1.2 * a, w = -2 * Math.PI * (f - F) * 5e-9; return [f, re * Math.cos(w) - im * Math.sin(w) + rough(k), re * Math.sin(w) + im * Math.cos(w) + rough(k + 3)].join(' '); }).join('\n')) };
    await p.locator('#file').setInputFiles([ring, end]); await p.waitForFunction(() => /已匯入/.test(document.getElementById('status').textContent)); await tool('濾波器'); await pick('ring'); await choose('讀法', '單一共振器');
    assert.match(await title(), /^共振 2 GHz，QL (399|400)\.\d+ ± 0\.\d+$/); assert.equal(await value('看到的是'), '穿透的峰'); assert.equal(await value('兩側的耦合'), '由兩邊的反射量得'); assert.ok(Math.abs(parseFloat(await value('無載 Q（Q0）')) - QL * sum / G) < 3, await value('無載 Q（Q0）')); assert.equal(await value('一起擬合的'), '只有共振');
    assert.ok(Math.abs(Number(await value('用到的點')) - 134) <= 3, 'one width on either side'); await type('擬合範圍 從', '1.998'); await type('擬合範圍 到', '2.002'); assert.ok(Math.abs(Number(await value('用到的點')) - 54) <= 1); await type('擬合範圍 從', '2.01'); assert.equal(await title(), '讀不出共振'); assert.match(await note(), /下限要小於上限/); await type('擬合範圍 從', ''); await type('擬合範圍 到', '');
    assert.equal(await own.locator('.b-canvas svg path').count() >= 2, true, 'the measured curve and the fit');
    await pick('end'); assert.equal(await own.getByLabel('讀法', { exact: true }).count(), 0, 'a one-port file is no filter'); assert.equal(await value('看到的是'), '反射'); assert.equal(await value('一起擬合的'), '一段量測線'); assert.ok(Math.abs(parseFloat(await value('有載 Q（QL）')) - QL) < 2); assert.ok(Math.abs(parseFloat(await value('無載 Q（Q0）')) - QL / .4) < 10);
    await choose('一起擬合', '只有共振'); assert.ok(Math.abs(parseFloat(await value('有載 Q（QL）')) - QL) > 2, 'told to leave the line out, the answer is another'); await choose('一起擬合', '自動');
    const saved = p.waitForEvent('download'); await button('輸出數值', own).click(); const sheet = fs.readFileSync(await (await saved).path(), 'utf8'); assert.match(sheet, /有載 Q（QL）,4\d\d\.\d+ ± \d/); assert.match(sheet, /擬合範圍,[\d.]+ 到 [\d.]+,GHz/);
    await pick('ring'); await choose('讀法', '濾波器'); await pick('filter'); assert.match(await title(), /^帶通 2\.00\d GHz/);
    pass('a filter reads its ripple over a typed band, a resonator its Q');
  }
  await tool('電容與電感'); await pick('coil'); assert.equal(await title(), '電感 8.2 nH'); assert.match(await note(), /自振 5\.8\d* GHz，/); assert.equal(await value('並聯電容'), '90'); assert.equal(await value('直流電阻'), '1.2'); assert.equal(await own.getByText('再隨頻率增加', { exact: true }).count(), 0, 'this coil loses the same at every frequency'); assert.equal(await own.locator('.b-result-head .b-bad').count(), 0); await button('Q 值').click(); assert.equal(await title(), '電感 8.2 nH');
  await tool('低雜訊匹配'); assert.match(await title(), /^最低雜訊 0\.80/, 'its own numbers, not the imported file'); await pick('amp'); assert.match(await title(), /^最低雜訊 0\.90 dB/); assert.ok(Math.abs(Number(await value('最大穩定增益')) - amp.msg) < .051); assert.ok(Math.abs(Number(await value('穩定度 K')) - amp.k) < .001); assert.match(await note(), /內插|GHz/);
  { const choose = async k => { await own.getByLabel('源阻抗', { exact: true }).click(); await p.locator('.b-choice-menu').getByText(k, { exact: true }).click(); }, quiet = Number(await value('可用增益')); await choose('指定增益'); await type('要的增益', String(quiet + .5)); assert.equal(Number(await value('可用增益')), Math.round((quiet + .5) * 10) / 10); assert.ok(Number(await value('雜訊指數')) >= .9 && Number(await value('輸入回波損耗')) > 0); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'noise.png') }); await type('要的增益', '60'); assert.equal(await value('輸入回波損耗'), '反射大於 1'); assert.match(await own.innerText(), /增益不要超過 [\d.]+ dB/); await type('要的增益', ''); await choose('最低雜訊'); }
  await own.locator('.b-field, .b-primary[aria-haspopup]').click(); await p.locator('.b-pick').filter({ hasText: 'coil' }).hover(); assert.match(await p.locator('.b-pick-side').innerText(), /沒有雜訊資料/); await p.keyboard.press('Escape');
  pass('filter, component and noise numbers equal the known answers; a file without noise data says why');

  await tool('規格檢查'); await pick('filter'); assert.match(await title(), /^加一條規格/); assert.doesNotMatch(await own.innerText(), /不合格/, 'nothing is judged before there is a specification'); await button('加一條規格').click(); assert.match(await own.locator('.b-limit').innerText(), /請填數字/); assert.equal(await title(), '填好規格的數值，就會判定', 'no verdict before there is a number'); await type('第 1 條開始', '1.95'); await type('第 1 條結束', '2.05'); await type('第 1 條數值', '-9'); assert.match(await title(), /^合格，最少餘 0\.\d dB$/);
  await button('加一條').click(); await own.getByLabel('第 2 條參數').selectOption('1,0'); await own.getByLabel('第 2 條方向').selectOption('min'); await type('第 2 條數值', '-0.2'); assert.equal(await title(), '1 條不合格，1 條合格');
  await button('加一條').click(); await type('第 3 條結束', '9'); await type('第 3 條數值', '-90'); assert.match(await note(), /1 條資料不足/, 'a range outside the sweep is not called a pass');
  await button('輸出報告').click(); const wait = p.waitForEvent('download'); await button('輸出數值', p.locator('.w-report')).click(); const csv = fs.readFileSync(await (await wait).path(), 'utf8'); assert.match(csv, /S11,低於,-9,1\.95,2\.05,合格/); assert.match(csv, /S21,高於,-0\.2,1\.95,2\.05,不合格/); assert.match(csv, /資料不足/);
  await p.keyboard.press('Escape'); await type('第 3 條結束', '1'); assert.ok(!await button('輸出報告').isDisabled(), 'the two ends may be typed in any order'); assert.match(await own.locator('.b-limit').nth(2).innerText(), /資料不足|合格/); await button('刪除第 3 條').click();
  // Within the uncertainty neither answer is sure; without it the reading decides again.
  { const sure = await title(), rows = () => own.locator('.b-limit b').allInnerTexts(), before = await rows(); await type('量測不確定度', '50'); const near = await rows(); assert.ok(near.every(t => /^有條件(不)?合格 /.test(t)), near.join()); assert.equal(await title(), '2 條有條件'); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'unsure.png') });
    await button('輸出報告').click(); assert.match(await p.locator('.w-report').innerText(), /U = 50 dB，由測試者填寫/); await p.keyboard.press('Escape'); await type('量測不確定度', '-1'); assert.match((await rows())[0], /不確定度要是 0 以上/); await type('量測不確定度', ''); assert.equal(await title(), sure); assert.deepEqual(await rows(), before); }
  await p.reload(); await p.locator('#bench').waitFor(); await p.locator('#file').setInputFiles(s2p('filter.s2p', ref.filter.rows)); await analysis(); await tool('規格檢查'); await pick('filter'); assert.match(await title(), /^加一條規格/, 'the specification of other work does not judge by itself'); await button('用上次的 2 條規格').click(); await p.waitForFunction(() => /不合格/.test(document.querySelector('.b-tool-own h1')?.textContent ?? '')); assert.equal(await own.locator('.b-limit').count(), 2, 'the specification is still there');
  pass('a specification is judged, reported and remembered');

  await p.locator('#file').setInputFiles(path.join(root, 'tests/fixtures/measured/pcb-sma-multiline/short_0_0mm.s2p')); await p.waitForFunction(() => /short_0_0mm/.test(document.getElementById('status').textContent)); await tool('電容與電感'); await pick('short_0_0mm'); assert.match(await title(), /^量測不像一個電[感容]$/, 'a value that does not fit is no headline'); assert.match(await own.locator('.b-result-head .b-bad').innerText(), /和量測差 \d/); await pick('filter');
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720], [390, 844]]) { await p.setViewportSize({ width: w, height: h }); for (const t of ['規格檢查', '濾波器', '電容與電感', '系統增益與雜訊', '線寬計算']) { await tool(t); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${t} ${w}x${h} overflows`); assert.ok(await own.locator('svg').evaluateAll(a => a.some(e => { const r = e.getBoundingClientRect(); return r.width > 100 && r.height > 30; })) || await own.locator('.b-ready-file').count() > 0 || /^解不出/.test(await title()), `${t} ${w}x${h} shows a picture, offers the files, or says why there is none`); } }
  pass('the tools fit four screen sizes');
  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench RF tools');
})().catch(e => { console.error(e); process.exit(1); });
