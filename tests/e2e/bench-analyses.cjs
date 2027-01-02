// Analyses of S-parameter files on the delivered product file, against answers worked out here. Run after `npm run build`.
process.env.RF_BENCH_HTML ??= require('node:path').resolve(__dirname, '../../build/RF_Studio_analysis.html'); // The tools are not in the delivered file.
const assert = require('node:assert/strict');
const path = require('node:path');
const { PAGE, analysis } = require('./product.cjs');
const { engine } = require('../support/browser.cjs');

const pass = n => console.log('PASS', n), near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
const freq = Array.from({ length: 200 }, (_, k) => (k + 1) * 5e7);
/** A file whose matrix, rows of [re, im], is given for every frequency; two-port files list S21 before S12. */
const file = (name, matrix, f = freq, ohms = 50) => { const p = matrix(f[0]).length; return { name, mimeType: 'text/plain', buffer: Buffer.from(`# Hz S RI R ${ohms}\n` + f.map(x => { const m = matrix(x); return [x, ...(p === 2 ? [m[0][0], m[1][0], m[0][1], m[1][1]] : m.flat()).flat()].join(' '); }).join('\n')) }; };
const re = m => () => m.map(r => r.map(v => [v, 0])), wait = (deg, a = 1) => [a * Math.cos(deg), a * Math.sin(deg)];
/** A lossless 75 ohm section of 0.2 ns between 50 ohm lines, 0.1 ns away. */
const step = f => { const g = .2, w = 2 * Math.PI * f, e = t => wait(-w * t), mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div = (a, b) => { const d = b[0] ** 2 + b[1] ** 2; return mul(a, [b[0] / d, -b[1] / d]); }, r = e(4e-10), den = [1 - g * g * r[0], -g * g * r[1]], s11 = mul(e(2e-10), div([g * (1 - r[0]), -g * r[1]], den)), s21 = mul(e(2e-10), div(mul([1 - g * g, 0], e(2e-10)), den)); return [[s11, s21], [s21, s11]]; };
const pad = re([[0, .5], [.5, 0]]), hot = re([[.6, .1], [5, .5]]), calm = re([[.3, .02], [4, .2]]);
/** Two lines that do not see each other, 0.1 ns long: port 1 to 3 and 2 to 4 or, for the other numbering, 1 to 2 and 3 to 4. */
const pair = other => f => { const t = wait(-2 * Math.PI * f * 1e-10), to = other ? [1, 0, 3, 2] : [2, 3, 0, 1]; return to.map(j => [0, 1, 2, 3].map(k => k === j ? t : [0, 0])); };
/** K, delta, mu and the highest gain of a real matrix. */
const know = ([[a, b], [c, d]]) => { const D = a * d - b * c, K = (1 - a * a - d * d + D * D) / (2 * Math.abs(b * c)); return { K, D: Math.abs(D), mu: (1 - a * a) / (Math.abs(d - D * a) + Math.abs(b * c)), max: K > 1 ? 10 * Math.log10(Math.abs(c / b) * (K - Math.sqrt(K * K - 1))) : 10 * Math.log10(Math.abs(c / b)) }; };

(async () => {
  const b = await engine.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.goto(PAGE); await p.locator('#bench').waitFor();
  for (const n of ['時域 TDR', '檔案比對', '傳輸線', '差動 S 參數']) assert.match(await (await analysis(p, n)).title(), /^放.*進來$/, n);
  { // Numbers of one's own are enough: a transistor that is typed in, then changed, gives the closed formulas.
    let t = await analysis(p, '穩定度'); assert.equal(await t.title(), '2 GHz 無條件穩定'); for (const [n, v] of [['S11', '0.6'], ['S12', '0.1'], ['S21', '5'], ['S22', '0.5']]) await t.fill(n, v);
    const q = know([[.6, .1], [5, .5]]); assert.equal(await t.title(), '2 GHz 有條件穩定'); near(+await t.value('K'), q.K, 1e-3, 'K'); near(+await t.value('μ'), q.mu, 1e-3, 'mu'); await t.fill('S21', 'abc'); assert.match(await t.own.locator('.b-own .bad').innerText(), /看不懂「abc」/); await t.fill('S21', '5 ∠ 0');
    t = await analysis(p, '最大增益'); assert.match(await t.title(), new RegExp(q.max.toFixed(1)), 'the same numbers serve the other tools'); t = await analysis(p, '低雜訊匹配'); await t.fill('最低雜訊', '1.25'); assert.match(await t.title(), /^最低雜訊 1\.25 dB/); await t.own.getByLabel('源阻抗', { exact: true }).click(); await p.locator('.b-choice-menu').getByText('指定增益', { exact: true }).click(); await t.fill('要的增益', '20'); assert.match(await t.value('輸入回波損耗'), /反射大於 1|^[\d.]+$/); await t.fill('要的增益', '60'); await t.own.getByLabel('源阻抗', { exact: true }).click(); await p.locator('.b-choice-menu').getByText('最低雜訊', { exact: true }).click(); t = await analysis(p, '參數轉換'); await t.button('ABCD').click(); near(parseFloat(await t.own.locator('.b-matrix-cell b').first().innerText()), ((1 + .6) * (1 - .5) + .5) / 10, 1e-4, 'A');
    // A table copied from a sheet, with words above it and no unit line.
    t = await analysis(p, '濾波器'); await t.button('貼上資料').click(); const box = p.locator('.b-paste'); await box.locator('textarea').fill('1 2 3 4'); await box.getByRole('button', { name: '使用' }).click(); assert.match(await box.locator('[role=status]').innerText(), /4 個數字/);
    await box.locator('textarea').fill(['Freq\tS11\t\tS21\t\tS12\t\tS22'].concat(Array.from({ length: 81 }, (_, i) => { const f = 1 + i * .1, l = -10 * Math.log10(1 + ((f - 5) / 1) ** 6); return [f, -20, 0, l, 0, l, 0, -20, 0].join('\t'); })).join('\n')); await box.getByRole('button', { name: '使用' }).click(); assert.match(await t.title(), /^帶通 5 GHz，帶寬 (1\.99|2)/);
    assert.equal(await p.locator('.b-pick').count(), 0); await t.own.locator('.b-own-foot').getByRole('button', { name: '移除這組數值' }).click(); await t.button('貼上資料').waitFor(); await (await analysis(p, '穩定度')).own.locator('.b-own-foot').getByRole('button', { name: '移除這組數值' }).click();
  }
  await p.locator('#file').setInputFiles([file('pad.s2p', pad), file('hot.s2p', hot), file('calm.s2p', calm), file('step.s2p', step), file('pair.s4p', pair(false)), file('other.s4p', pair(true)), file('antenna.s1p', f => [[[.4 * (f - 5e7) / (199 * 5e7), 0]]]), file('few.s2p', pad, freq.slice(0, 9)), file('three.s2p', pad, [1e9, 2e9, 5e9]), file('uneven.s2p', step, freq.map((f, k) => f + (k % 3 - 1) * 1e7)), file('high.s2p', step, freq.slice(60))]);
  await p.waitForFunction(() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert);
  // Files of the project wait until they are chosen; a file that was asked for in a tool is used there at once, and nowhere else.
  const heads0 = {}; for (const n of ['曲線處理', '公式擬合', '規格檢查', '批次統計', '檔案比對', 'S 參數串接', '差動 S 參數', '時域 TDR', '濾波器', '電容與電感', '傳輸線']) { const t = await analysis(p, n); assert.match(heads0[n] = await t.title(), /進來$/, n); assert.equal(await t.button('選檔案').first().isVisible(), true, n); }
  for (const n of ['參數轉換', '穩定度', '最大增益', '低雜訊匹配']) { const t = await analysis(p, n); assert.equal(await t.own.locator('.b-field').first().innerText().then(s => s.trim()), '輸入的數值', n); }
  for (const n of ['曲線處理', '濾波器', '批次統計']) {
    const t = await analysis(p, n), name = { 曲線處理: 'mine', 濾波器: 'band', 批次統計: 'third' }[n]; await t.button('選檔案').first().click();
    const [ask] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.b-pick-head').getByRole('button', { name: '匯入檔案' }).click()]);
    const own = f => { const v = 1 / Math.sqrt(1 + ((f - 5e9) / 1e9) ** 6); return [[[.1, 0], [v, 0]], [[v, 0], [.1, 0]]]; }; await ask.setFiles(n === '批次統計' ? [file('third1.s2p', pad), file('third2.s2p', calm)] : file(name + '.s2p', n === '曲線處理' ? f => { const m = own(f); m[0][0] = [.2, 0]; return m; } : own));
    await p.waitForFunction(s => !document.querySelector('.b-tool-own h1').textContent.endsWith('進來') && document.querySelector('.b-tool-own').innerText.includes(s), name === 'third' ? '2 個檔案' : name);
    assert.equal(await (await analysis(p, '電容與電感')).title(), heads0.電容與電感, 'another tool is left alone');
  }
  pass('every analysis works on typed or pasted numbers, or says what it needs; no file is taken by itself');

  let t = await analysis(p, '穩定度'), q = know([[.6, .1], [5, .5]]);
  await t.pick('hot.s2p'); assert.equal(await t.title(), '整段都是有條件穩定'); assert.match(await t.value('不會振盪的 VSWR'), /^≤ [\d.]+$/); if (process.env.RF_SHOTS) await p.screenshot({ path: require('path').join(process.env.RF_SHOTS, 'stability.png') }); near(+await t.value('K'), q.K, 1e-3, 'K'); near(+await t.value('μ'), q.mu, 1e-3, 'mu'); near(+await t.value('|Δ|'), q.D, 1e-3, 'delta');
  await t.button('穩定圓').click(); near(+await t.value('源端圓半徑'), .1 * 5 / Math.abs(.36 - q.D ** 2), 1e-2, 'source circle'); near(+await t.value('負載圓半徑'), .1 * 5 / Math.abs(.25 - q.D ** 2), 1e-2, 'load circle');
  await t.pick('calm.s2p'); assert.match(await t.title(), /無條件穩定/); assert.equal(await t.value('不會振盪的 VSWR'), '任何'); q = know([[.3, .02], [4, .2]]); near(+await t.value('K'), q.K, 1e-3 * q.K, 'K');
  t = await analysis(p, '最大增益'); await t.pick('calm.s2p'); assert.ok((await t.title()).includes(q.max.toFixed(1)), await t.title());
  await t.button('設計負載端匹配電路').click(); assert.equal(await p.locator('.w-rib [aria-pressed=true]').innerText(), '阻抗匹配'); assert.match(await t.title(), /匹配到 50 Ω/);
  await (t = await analysis(p, '最大增益')).pick('hot.s2p'); assert.match(await t.title(), new RegExp(know([[.6, .1], [5, .5]]).max.toFixed(1)));
  pass('stability, its circles and gain agree with the closed formulas; gain leads to a matching circuit');

  t = await analysis(p, '阻抗匹配'); await t.fill('負載 R', 200); await t.fill('負載 X', -300); await t.fill('頻率', 2.4); await t.select('電路', '2'); await t.fill('開始', 2.1); await t.fill('結束', 2.7);
  const worst = async () => Number(/最差 [−-]([\d.]+) dB/.exec(await t.note())[1]), whole = await worst(); await t.fill('中間阻抗', 100); const centre = await worst(); assert.ok(centre < whole, `set for the band ${whole}, perfect at the centre ${centre}`); await t.fill('中間阻抗', ''); assert.equal(await worst(), whole);
  await t.fill('S11 要低於', -80); assert.match(await t.note(), /^這個頻帶不管用多少元件，S11 都不能全部低於/); assert.ok(-await t.value('無損耗電路的極限').then(v => parseFloat(v)) > whole); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'match2.png') }); await t.fill('S11 要低於', -10); await t.fill('開始', ''); await t.fill('結束', ''); await t.select('電路', '1');
  pass('two sections are set for the whole band, and a demand that no circuit can meet is named');
  t = await analysis(p, '阻抗匹配'); await t.fill('負載 R', 25); await t.fill('負載 X', 0); await t.fill('頻率', 2.4); assert.match(await t.title(), /用 2 個元件/);
  // Q = 1: a shunt 50 ohm and a series 25 ohm reactance.
  near(+await t.own.getByLabel('並聯電容', { exact: true }).inputValue(), 1e12 / (2 * Math.PI * 2.4e9 * 50), 1e-3, 'C'); near(+await t.own.getByLabel('串聯電感', { exact: true }).inputValue(), 1e9 * 25 / (2 * Math.PI * 2.4e9), 1e-3, 'L');
  const depth = async () => +(await t.note()).replace('−', '-').match(/最差 (\S+) dB/)[1], one = await depth(); await t.select('電路', '2'); assert.ok(await depth() < one - 10, 'two sections are wider');
  pass('a matching circuit has the values of the hand calculation');

  { // The same circuit with a measured inductor: 1.6 nH and 2.5 ohm across the two ports, and the file again as an instrument writes it, against 1 ohm.
    const coil = f => { const z = [2.5, 2 * Math.PI * f * 1.6e-9], d = (z[0] + 100) ** 2 + z[1] ** 2, r = [(z[0] * (z[0] + 100) + z[1] ** 2) / d, 100 * z[1] / d], t = [100 * (z[0] + 100) / d, -100 * z[1] / d]; return [[r, t], [t, r]]; }, plain = file('coil.s2p', coil);
    await p.locator('#file').setInputFiles([plain, { ...plain, name: 'coil1.s2p', buffer: Buffer.from(plain.buffer.toString().replace('R 50', 'R 1')) }]); await p.waitForFunction(() => /已匯入/.test(document.querySelector('#status').textContent) && !document.querySelector('#bench').inert);
    t = await analysis(p, '阻抗匹配'); await t.select('電路', '1'); const l = await t.own.locator('.b-answer').evaluateAll(n => n.findIndex(x => /並 \S+ pF → 串 \S+ nH|串 \S+ nH → 並 \S+ pF/.test(x.innerText))); await t.own.locator('.b-answer').nth(l).click();
    const use = async name => { await t.own.locator('.b-opt-file').filter({ hasText: '串聯電感' }).locator('button').click(); await p.locator('.b-pick').filter({ has: p.getByText(name, { exact: true }) }).click(); };
    await use('coil.s2p'); assert.equal(await t.value('2.4 GHz 實測'), '1.6 nH'); near(+await t.value('實測 Q'), 2 * Math.PI * 2.4 * 1.6 / 2.5, .06, 'Q');
    // 25 ohm load in series with the coil, then the shunt capacitor of 50 ohm reactance.
    const X = 2 * Math.PI * 2.4 * 1.6, g = 27.5 / (27.5 ** 2 + X * X), b = .02 - X / (27.5 ** 2 + X * X), share = 4 * .02 * g / ((.02 + g) ** 2 + b * b) * 25 / 27.5, said = async () => +(await t.note()).match(/有 ([\d.]+)% 功率/)[1];
    near(await said(), share * 100, .06, 'power to the load'); await use('coil1.s2p'); near(await said(), share * 100, .06, 'a file against 1 ohm'); assert.match(await t.note(), /當作 50 Ω/);
    await t.fill('頻率', 30); assert.match(await t.note(), /沒有結果/, 'nothing outside the file'); await t.fill('頻率', 2.4); await use('coil1.s2p').catch(() => {}); await p.keyboard.press('Escape');
  }
  pass('a measured part in the matching circuit loses what it loses in the hand calculation');

  t = await analysis(p, '時域 TDR'); await t.pick('step.s2p'); let z = (await t.title()).match(/([\d.]+) 到 ([\d.]+) Ω/).slice(1).map(Number); near(z[1], 75, 3, 'highest impedance'); near(z[0], 50, 3, 'lowest impedance');
  assert.match(await t.note(), /直流值由其他頻率推算/);
  await t.pick('uneven.s2p'); z = (await t.title()).match(/([\d.]+) 到 ([\d.]+) Ω/).slice(1).map(Number); near(z[1], 75, 3, 'uneven frequencies, highest'); near(z[0], 50, 3, 'uneven frequencies, lowest'); assert.match(await t.note(), /不是等間隔，已用曲線補成等間隔；[\d.]+ ns 以後不可信/);
  await t.pick('high.s2p'); assert.match(await t.title(), /主要路徑/, 'without the low frequencies only the envelope is left'); assert.match(await t.note(), /從 3050 MHz 開始，離 0 Hz 太遠/);
  await t.own.locator('.b-field').first().click(); assert.equal(await p.locator('.b-pick').filter({ hasText: 'three.s2p' }).getAttribute('aria-disabled'), 'true', 'three points are too few'); await p.keyboard.press('Escape'); await t.pick('step.s2p');
  { // The second end of the 75 ohm section, alone: behind the first one it reads too small by 1 − .2², which can be given back.
    await t.select('看什麼', 'envelope'); near(+(await t.title()).match(/強度 ([\d.]+)/)[1], .2, .01, 'height of a path'); await t.select('看什麼', 'gate'); await t.fill('保留從', .4); await t.fill('保留到', .8); await t.fill('邊緣漸變', .1);
    const size = async () => { const r = (await t.export('輸出數值')).toString('utf8').split(/\r?\n/).slice(51, 151).map(l => Math.hypot(...l.split(',').slice(3).map(Number))); assert.equal(r.length, 100); return r.reduce((a, b) => a + b) / r.length; };
    near(await size(), .2 * .96, .002, 'as measured'); await t.select('前面的反射', 'no'); near(await size(), .2, .002, 'with what the first one kept back'); await t.select('前面的反射', 'yes');
  }
  await t.select('看什麼', 'gate'); await t.fill('保留從', -1); await t.fill('保留到', 5); assert.match(await t.title(), /只保留 −1 到 5 ns/); await t.fill('保留到', -2); assert.match(await t.title(), /只保留 −2 到 −1 ns/, 'the two ends may be typed in any order'); await t.select('看什麼', 'ohms');
  pass('the impedance along the line shows the 75 ohm section');

  t = await analysis(p, 'S 參數串接'); await t.pick('pad.s2p'); await t.pick('pad.s2p', 1); const rows = b => b.toString('utf8').split(/\r?\n/).filter(l => /^\s*[-\d.]/.test(l)).map(l => l.trim().split(/\s+/).map(Number));
  let out = rows(await t.export('輸出 S2P')); assert.equal(out.length, freq.length); near(out[7][3], .25, 1e-9, 'two pads'); await t.button('加一段').click(); assert.match(await t.title(), /還差 1 個檔案/); await t.pick('pad.s2p', 2); near(rows(await t.export('輸出 S2P'))[7][3], .125, 1e-9, 'three pads');
  t = await analysis(p, '檔案比對'); await t.pick('pad.s2p'); await t.pick('calm.s2p', 1); assert.match(await t.title(), /^最多差 3\.5，超過允許範圍$/); await t.fill('允許差異', 4); assert.match(await t.title(), /在允許範圍內/);
  // The same pad written at 75 ohm, and one with half of the frequencies: converted and cut to what both have, and said.
  const at75 = z => (z - 75) / (z + 75), [even, odd] = [at75(150), at75(50 / 3)]; await p.locator('#file').setInputFiles([file('pad75.s2p', re([[(even + odd) / 2, (even - odd) / 2], [(even - odd) / 2, (even + odd) / 2]]), freq, 75), file('half.s2p', pad, freq.filter((_, k) => k % 2))]);
  t = await analysis(p, '檔案比對'); await t.pick('pad.s2p'); await t.pick('pad75.s2p', 1); await t.fill('允許差異', 1e-6); assert.match(await t.title(), /在允許範圍內/, 'the same part at another impedance is the same part');
  t = await analysis(p, 'S 參數串接'); await t.pick('pad.s2p'); await t.pick('pad75.s2p', 1); await t.pick('half.s2p', 2); out = rows(await t.export('輸出 S2P')); assert.equal(out.length, freq.length / 2); near(out[3][3], .125, 1e-9, 'three pads in two impedances'); assert.match(await t.own.innerText(), /由 75 Ω 換成 50 Ω/); assert.match(await t.own.innerText(), new RegExp(`只用共同的 ${freq.length / 2} 個頻率`));
  t = await analysis(p, '參數轉換'); await t.button('S').click(); await t.pick('pad.s2p'); await t.fill('換成', 75); out = rows(await t.export('輸出 S2P'))[0]; { const [a, c] = [1.5, .5].map(s => 50 * s / (2 - s)), g = x => (x - 75) / (x + 75); near(out[1], (g(a) + g(c)) / 2, 1e-9, 'S11 at 75 ohm'); near(out[3], (g(a) - g(c)) / 2, 1e-9, 'S21 at 75 ohm');
    await t.fill('換成', '62,5'); assert.equal(await t.own.getByLabel('換成', { exact: true }).inputValue(), '62.5', 'a decimal comma is a point'); await t.fill('換成', '1,250'); assert.match(await p.locator('#status').innerText(), /可以讀成 1\.250，也可以讀成 1250/); assert.equal(await t.own.getByLabel('換成', { exact: true }).inputValue(), '62.5', 'what has two readings is not taken'); }
  t = await analysis(p, '參數轉換'); await t.pick('pad.s2p'); await t.button('Z').click(); const cells = (await t.own.locator('.b-matrix-cell b').allInnerTexts()).map(parseFloat); near(cells[0], 50 * 1.25 / .75, 1e-3, 'Z11'); near(cells[1], 50 / .75, 1e-3, 'Z12'); assert.equal(await t.own.getByLabel('換成', { exact: true }).count(), 0, 'Z does not depend on the reference');
  { const z = [30, 40], C = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], D = (a, b) => { const d = b[0] ** 2 + b[1] ** 2; return C(a, [b[0] / d, -b[1] / d]); };
    // A pad is two reflections, even and odd: each one is an impedance seen from 30 + j40 ohm in power waves.
    const wave = r => { const x = 50 * (1 + r) / (1 - r); return D([x - z[0], z[1]], [x + z[0], z[1]]); }, e = wave(.5), o = wave(-.5);
    t = await analysis(p, '參數轉換'); await t.button('S').click(); await t.pick('pad.s2p'); await t.fill('換成', z[0]); await t.fill('電抗', z[1]); assert.match(await t.own.innerText(), /換成 30 \+ j40 Ω/); assert.equal(await t.button('輸出 S2P').count(), 0, 'a file holds real references only'); const csv = (await t.export('輸出全部頻率')).toString('utf8').trim().split(/\r?\n/)[1].split(',').map(Number); near(csv[1], (e[0] + o[0]) / 2, 1e-9, 'S11 at 30 + j40 ohm'); near(csv[4], (e[1] - o[1]) / 2, 1e-9, 'S12 at 30 + j40 ohm'); await t.fill('電抗', 0);
    t = await analysis(p, '最大增益'); await t.pick('hot.s2p'); await t.select('源與負載', 'files'); near(+(await t.value('輸入反射')).replace('−', '-'), 20 * Math.log10(.6), .06, 'no file is 50 ohm');
    await t.pick('antenna.s1p', 2); const head = (await t.export('輸出數值')).toString('utf8').replace('\ufeff', '').trim().split(/\r?\n/).map(l => l.split(',')), col = n => head[0].indexOf(n); // Every frequency has its own load: 0 at the low end, 0.4 at the high end.
    for (const k of [1, 100, 200]) { const L = .4 * (k - 1) / 199, r = head[k]; near(+r[col('所選阻抗的增益 (dB)')], 10 * Math.log10(25 * (1 - L * L) / (1 - .5 * L) ** 2), 1e-6, 'gain'); near(+r[col('所選負載的輸入反射 (dB)')], 20 * Math.log10(.6 + .5 * L / (1 - .5 * L)), 1e-6, 'input reflection'); }
  }
  pass('cascade, comparison, reference impedance and matrix values are exact');

  t = await analysis(p, '差動 S 參數'); await t.pick('pair.s4p'); assert.equal(await t.own.getByLabel('左 +').or(t.own.getByLabel('左 ＋')).inputValue(), '0'); const heads = async () => { const [h, ...r] = (await t.export('輸出數值')).toString('utf8').replace('\ufeff', '').trim().split(/\r?\n/).map(l => l.split(',')); return Object.fromEntries(h.map((k, i) => [k, Number(r[3][i])])); };
  const has = async () => { const v = await heads(), k = Object.keys(v).filter(n => /^Sdd21/.test(n)); return Math.hypot(...k.map(n => v[n])); }; assert.ok(['0', '1'].includes(String(Math.round(await has())))); const before = await has();
  await t.pick('other.s4p'); assert.notEqual(Math.round(await has()), Math.round(before), 'the wiring decides');
  pass('differential transmission follows the wiring');

  assert.equal(await p.locator('.w-rib button').filter({ hasText: '去嵌入' }).count(), 0, 'de-embedding has one home');
  await p.keyboard.press('Control+k'); await p.locator('.b-search input').fill('2xthru'); await p.keyboard.press('Enter'); assert.match(await p.locator('.b-embed').innerText(), /直通板/); assert.equal(await p.locator('.b-nav [aria-current]').innerText(), '校正');
  for (const [w, h] of [[1920, 1080], [1366, 768], [390, 844]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const n of ['最大增益', '阻抗匹配', '時域 TDR', '差動 S 參數', '參數轉換']) { t = await analysis(p, n); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} ${w}x${h} overflows`); assert.ok(await t.own.locator('.b-canvas svg').isVisible(), `${n} ${w}x${h}: no drawing`); }
  }
  pass('de-embedding opens on the calibration page; the pages fit three screen sizes');

  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench analyses');
})().catch(e => { console.error(e); process.exit(1); });
