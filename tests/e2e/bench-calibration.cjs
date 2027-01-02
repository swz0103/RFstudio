// Calibration page acceptance, on the delivered product file. Run after `npm run build`: node tests/e2e/bench-calibration.cjs
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..');
const { TOOLS } = require('./product.cjs');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const data = path.join(root, 'tests/fixtures/measured/pcb-sma-multiline');
const pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const go = async name => { await p.locator('.b-nav').getByText(name, { exact: true }).click(); await p.locator('.b-nav [aria-current]').getByText(name, { exact: true }).waitFor(); };
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true });
  const shot = async (q, n) => { if (process.env.RF_SHOTS) await q.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  // Calibration, with data whose answer is known from an independent program (scikit-rf).
  const fx = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/multiport-skrf/four-port.json')));
  const snp = (name, rows, keep = () => true) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + rows.map((r, k) => keep(k) ? [fx.hz[k], ...(r.length === 8 ? [0, 1, 4, 5, 2, 3, 6, 7].map(i => r[i]) : r)].join(' ') + '\n' : '').join('')) });
  const heading = () => p.locator('.b-cal h1:visible').first().innerText(), field = name => p.locator('.b-cal').getByRole('button', { name, exact: false }).first();
  const open = async files => { await p.goto(url); await p.locator('#bench').waitFor(); await go('校正'); if (files) { await p.locator('#file').setInputFiles(files); await p.waitForFunction(() => document.querySelectorAll('.b-field:not(.empty)').length > 0); } };
  const four = [...['short', 'open', 'load'].flatMap(k => fx.reflect[k].map((r, i) => snp(`${k}_p${i + 1}.s1p`, r))), ...fx.line['0'].map((r, i) => snp(`thru_1${i + 2}.s2p`, r)), snp('board.s4p', fx.measured)];
  await open(four); await button('4 埠').click(); assert.equal(await heading(), '16 個檔案都對上了');
  await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); assert.equal(await heading(), '校正完成，9 點都有結果');
  const wait = p.waitForEvent('download'); await button('輸出 S4P').click();
  const saved = fs.readFileSync(await (await wait).path(), 'utf8').split('\n').filter(l => /^\d/.test(l.trim()) || /^-?\d/.test(l.trim())).join(' ').trim().split(/\s+/).map(Number), width = 33;
  assert.equal(saved.length, 9 * width); assert.ok(Math.max(...fx.corrected.flatMap((r, k) => r.map((v, i) => Math.abs(v - saved[k * width + 1 + i])))) < 1e-9, 'exported S4P equals the scikit-rf result');
  { // The known answer at 75 ohm is brought to 50 ohm first, and then the two agree.
    const { renormalizeRealScattering } = require('../../build/packages/rf-core/network-matrix'), rows = fx.corrected.map((r, k) => { const m = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => ({ re: r[8 * i + 2 * j], im: r[8 * i + 2 * j + 1] }))); return fx.hz[k] + ' ' + renormalizeRealScattering(m, 50, 75).value.flat().map(c => c.re + ' ' + c.im).join(' '); });
    await p.locator('#file').setInputFiles([{ name: 'answer_75.s4p', mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 75\n' + rows.join('\n') + '\n') }]); await p.waitForFunction(() => !document.querySelector('#bench').inert);
    await button('和已知答案比較').click(); await p.locator('.b-pick').filter({ hasText: 'answer_75' }).click(); const say = p.locator('.b-result-params').getByText('對照檔案已從 75 Ω 換算到 50 Ω'); await say.waitFor(); assert.match(await say.innerText(), /最大 \d(\.\d+)?e-1\d/);
  }
  await button('畫成曲線圖').click(); await p.locator('.w-win .b-canvas > svg').waitFor(); assert.ok((await p.locator('.b-chart .b-file-name').allTextContents()).includes('board_校正'), 'the result is a project file');
  pass('four-port SOLT: files find their boards and the exported result equals scikit-rf');

  await open([snp('short_p1.s1p', fx.reflect.short[0]), snp('short_p2.s1p', fx.reflect.short[1]), snp('open_p1.s1p', fx.reflect.open[0]), snp('open_p2.s1p', fx.reflect.open[1]), snp('load_p1.s1p', fx.reflect.load[0]), snp('thru_12.s2p', fx.line['0'][0], k => k % 2 === 0), snp('board.s2p', fx.line['4'][0])]);
  assert.equal(await heading(), '還差 1 個檔案'); assert.ok(await button('開始校正').isDisabled());
  await field('埠 2：選檔案').click(); await p.locator('.b-pick').filter({ hasText: 'load_p1' }).hover(); assert.match(await p.locator('.b-pick-side').innerText(), /load_p1[\s\S]*1 埠[\s\S]*1 – 9 GHz[\s\S]*9 點[\s\S]*匹配 埠 1/); await p.keyboard.press('Escape'); assert.equal(await p.locator('.b-picker').count(), 0);
  await field('直通：thru_12').click(); assert.match(await p.locator('.b-pick').first().innerText(), /thru_12[\s\S]*建議/); const bad = p.locator('.b-pick').last(); assert.equal(await bad.getAttribute('aria-disabled'), 'true'); await bad.hover(); assert.match(await p.locator('.b-pick-side').innerText(), /一埠檔，這裡要二埠/); await bad.click({ force: true }); assert.equal(await p.locator('.b-picker').count(), 1, 'an unusable file cannot be picked'); await p.keyboard.press('Escape');
  await p.locator('#file').setInputFiles([snp('load_p2.s1p', fx.reflect.load[1])]); await p.getByRole('heading', { name: '8 個檔案都對上了' }).waitFor();
  await button('開始校正').click(); assert.match(await heading(), /頻率點不一樣/); assert.match(await p.locator('.b-fail-table .odd').innerText(), /5 點/);
  await button('只用共同的 5 點').click(); await p.locator('.b-cal-result h1').waitFor(); assert.equal(await heading(), '校正完成，5 點都有結果');
  pass('file menu explains each file; different frequency points need an explicit yes');

  { // A measured line behind a contact that is off up to 8 GHz: the result says which one it is and where. With sound lines it says nothing of the kind.
    const B = '../../build/packages/', { parseTouchstone } = require(B + 'parsers/touchstone'), { sampleScattering } = require(B + 'rf-core/network-matrix'), { cascadeScattering } = require(B + 'rf-core/two-port'), c = re => ({ re, im: 0 }), name = 'line_10_0mm.s2p', n = parseTouchstone(name, fs.readFileSync(path.join(data, name), 'utf8'), name), across = [[c(-1 / 3), c(2 / 3)], [c(2 / 3), c(-1 / 3)]];
    const off = Array.from(n.freqHz, (f, i) => { const m = sampleScattering(n, i).value, [[a, b], [d, e]] = f <= 8e9 ? cascadeScattering(across, m) : m; return [f, ...[a, d, b, e].flatMap(z => [z.re, z.im])].join(' '); }), others = ['line_0_0mm', 'line_2_5mm', 'line_15_0mm', 'short_0_0mm', 'step_line'].map(f => path.join(data, f + '.s2p')).concat(['Gamma_12.s1p', 'Gamma_21.s1p'].map(f => path.join(data, f)));
    const notes = async file => { await open(others); await p.locator('#file').setInputFiles(file); await p.waitForFunction(() => !document.querySelector('#bench').inert); await button('多線 TRL').click(); await p.waitForFunction(() => document.querySelectorAll('.b-board-late').length === 3); await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor({ timeout: 20000 }); return (await p.locator('.b-cal-result').innerText()).match(/.*和其他線合不來.*/g) ?? []; };
    const said = await notes({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + off.join('\n')) }); await shot(p, 'multiline-bad-contact'); assert.equal(said.length, 1, said.join()); assert.match(said[0], /傳輸線 2 在 \S+ – 8 GHz 和其他線合不來，計算時少用它；請檢查它的接觸/);
    assert.deepEqual(await notes(path.join(data, name)), []);
    pass('a line with a bad contact is named with its part of the band'); }
  await open(['line_0_0mm', 'line_2_5mm', 'line_10_0mm', 'line_15_0mm', 'short_0_0mm', 'step_line'].map(f => path.join(data, f + '.s2p')).concat(['Gamma_12.s1p', 'Gamma_21.s1p'].map(f => path.join(data, f))));
  await button('多線 TRL').click(); assert.equal(await p.locator('.b-length').count(), 0, 'nobody has to type a length'); assert.deepEqual(await p.locator('.b-board-late').allInnerTexts(), ['比直通長 16.3 ps', '比直通長 65.6 ps', '比直通長 99.4 ps']);
  await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor({ timeout: 20000 }); assert.match(await heading(), /^校正完成，3\d\d 點有結果（\d+ 點誤差較大）、\d+ 點沒有結果$/); assert.match(await p.locator('.b-result-foot').innerText(), /校正後的標準件和它該有的值，一般差 0\.\d+，最大 [\d.]+（[\d.]+ GHz）；這只表示標準件之間合不合，差得小不代表校正對/); assert.ok(!/不可信/.test(await p.locator('.b-cal-result').innerText()));
  { // What is not to be trusted stays marked in the file, in the chart, and in every verdict read from it.
    const wait = p.waitForEvent('download'); await button('輸出 S2P').click(); const text = fs.readFileSync(await (await wait).path(), 'utf8'); assert.match(text, /^! RF-Studio weak Hz: 100000000\.\.\d+$/m); assert.doesNotMatch(text, /unreliable/); assert.match(text, /^! 校正後的標準件和它該有的值，一般差 0\.\d+，最大 [\d.]+（/m);
    // The numbers that prove which files were used stand at the end, all of them and in full.
    const [head, tail] = text.split('! 使用的檔案（SHA-256）\n'); assert.doesNotMatch(head, /[0-9a-f]{8}\]/); assert.deepEqual(tail.trim().split('\n').sort(), [...['line_0_0mm', 'line_2_5mm', 'line_10_0mm', 'line_15_0mm', 'short_0_0mm', 'step_line'].map(n => n + '.s2p'), 'Gamma_12.s1p', 'Gamma_21.s1p'].map(n => `! ${n}　${crypto.createHash('sha256').update(fs.readFileSync(path.join(data, n))).digest('hex')}`).sort());
    // Colours are for the parts that ask for attention.
    assert.deepEqual(await p.locator('.b-cal-result .b-strip span').evaluateAll(a => [...new Set(a.map(e => e.title + (e.style.background ? ' coloured' : '')))].sort()), ['沒有結果 coloured', '誤差較大 coloured', '線長差合適'].sort());
    { // The picture can be looked at closely and made as large as the window; nothing but the picture changes.
      const seen = p.locator('.b-figure:visible'), art = seen.locator('.b-canvas>svg'), back = button('回到放大前'), wide = button('放大到整個視窗'), saved = async () => { const w = p.waitForEvent('download'); await button('輸出 S2P').click(); return fs.readFileSync(await (await w).path(), 'utf8'); };
      // Where the numbers under the plot stand tells which frequency a place on the screen is.
      const scale = async () => { const t = await art.locator('text').evaluateAll(a => a.map(e => { const r = e.getBoundingClientRect(); return { v: Number(e.textContent.replace('−', '-')), x: r.x + r.width / 2, y: Math.round(r.y) }; }).filter(q => Number.isFinite(q.v))), low = Math.max(...t.map(q => q.y)), row = t.filter(q => q.y === low).sort((a, b) => a.x - b.x), a = row[0], z = row.at(-1); assert.ok(row.length > 2); return { ghz: x => a.v + (x - a.x) * (z.v - a.v) / (z.x - a.x), px: v => a.x + (v - a.v) * (z.x - a.x) / (z.v - a.v), span: z.v - a.v }; };
      const edges = async () => { const s = await scale(); return seen.locator('.b-strip span').evaluateAll(a => a.map(e => { const r = e.getBoundingClientRect(); return [e.title, r.x, r.right]; })).then(a => a.map(([t, x, z]) => [t, s.ghz(x), s.ghz(z)])); };
      const before = await saved(), whole = await scale(), first = await edges(), [, from, to] = first.find(e => e[0] === '線長差合適' && e[2] - e[1] > 1), pull = async (a, z) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...z, { steps: 4 }); await p.mouse.up(); await settle(); };
      assert.equal(await back.isVisible(), false); let r = await art.boundingBox(); const mid = r.y + r.height / 2, at = whole.px(to);
      await p.mouse.move(at, mid); await p.mouse.wheel(0, -500); await back.waitFor(); await settle(); assert.ok((await scale()).span < whole.span * .7, 'the wheel zooms in');
      { const now = await edges(), same = now.find(e => e[0] === '線長差合適' && Math.abs(e[2] - to) < .1); assert.ok(same, 'the strip follows the axis: ' + JSON.stringify([from, to, now])); assert.ok(now.every(e => e[2] > e[1])); }
      assert.equal(await saved(), before, 'the file keeps every point'); await back.click(); await settle(); assert.equal(await back.isVisible(), false); assert.ok(Math.abs((await scale()).span - whole.span) < 1e-9);
      await pull([whole.px(from + (to - from) * .2), mid - 60], [whole.px(from + (to - from) * .7), mid + 40]); { const s = await scale(), l = s.ghz(whole.px(from)); assert.ok(s.span < (to - from) * .6 && l > from, 'a pull with the left button zooms into its box'); } await back.click();
      await button('放大', seen).focus(); await p.keyboard.press('Enter'); await back.waitFor(); const near = await scale(); await button('縮小', seen).click(); await settle(); assert.ok((await scale()).span >= near.span); await back.click(); await settle();
      const small = await seen.locator('.b-canvas').boundingBox(); await wide.click(); await settle(); await settle(); const large = await seen.locator('.b-canvas').boundingBox(); assert.ok(large.width * large.height > small.width * small.height * 1.2 && large.height > 700, JSON.stringify([small, large]));
      assert.equal(await p.locator('.b-cal-result .b-result-head').isVisible(), false); assert.ok(await p.locator('.b-nav').evaluate(n => !!n.closest('[inert]'))); assert.equal(await p.locator('.w-stat').evaluate(n => !!n.closest('[inert]')), false);
      { const m = await scale(), y = large.y + large.height / 2; await pull([m.px(from + 1), y - 40], [m.px(from + 3), y + 40]); await back.waitFor(); await p.locator('.b-cal-result .b-param').nth(1).click(); await settle(); assert.equal(await seen.count(), 1); }
      await p.keyboard.press('Escape'); await settle(); assert.ok(await p.locator('.b-cal-result .b-result-head').isVisible()); assert.equal(await p.locator('[inert]').count(), 0); assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), '放大到整個視窗');
      await wide.click(); await button('回到原本大小').click(); assert.equal(await p.locator('[inert]').count(), 0); if (await back.isVisible()) await back.click(); await p.locator('.b-cal-result .b-param').nth(1).click(); await settle(); assert.equal(await saved(), before);
    }
    const pale = p.locator('.b-stage path[data-doubtful]'); await button('畫成曲線圖').click(); await p.locator('.b-stage svg path').first().waitFor(); assert.equal(await pale.count(), 0, 'nothing of a calibration is drawn as unreliable'); await p.locator('.b-nav').getByText('校正').click();
  }
  pass('measured PCB lines calibrate, and how far the boards disagree is told without a verdict');
  { // These files say 1 ohm, which is how some analysers write "normalised": the values are compared as they are. Planes at the ends of a long thru are pointed out.
    const result = p.locator('.b-cal-result'), compared = result.locator('.b-result-params'), z = name => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 75\n' + fs.readFileSync(path.join(data, 'line_0_0mm.s2p'), 'utf8').split('\n').filter(l => /^\s*\d/.test(l)).map(l => l.trim().split(/\s+/)[0] + ' 0 0 1 0 1 0 0 0').join('\n') + '\n') });
    await p.locator('#file').setInputFiles([z('known_75ohm.s2p')]); await p.waitForFunction(() => !document.querySelector('#bench').inert);
    await button('和已知答案比較').click(); await p.locator('.b-pick').filter({ hasText: 'known_75ohm' }).click(); await compared.getByText('是正規化的寫法，直接比較').waitFor();
    await button('改設定').click(); await button('標準件與選項').click(); await p.getByLabel('參考面', { exact: true }).click(); await p.locator('.b-choice-menu').getByText('直通的兩端').click(); assert.match(await p.locator('.b-cal-options').innerText(), /參考面在直通的兩端時，線長要自己填/); assert.deepEqual(await p.locator('.b-length').evaluateAll(v => v.map(i => i.value)), ['0', '2.5', '10', '15'], 'the names of the files are where it starts');
    for (const [i, mm] of ['60', '62.5', '70', '75'].entries()) { const f = p.locator('.b-length').nth(i); await f.fill(mm); await p.keyboard.press('Tab'); }
    await button('開始校正').click(); await result.getByText('會放大約 4.0 倍').waitFor({ timeout: 20000 }); assert.equal(await result.getByText('設定改過了').count(), 0, 'a fresh result is not called outdated'); await button('改用正中央再算').click(); await result.getByText('會放大約').waitFor({ state: 'detached', timeout: 20000 });
  }
  pass('a normalised file is compared as it is; the reach of a line difference is pointed out');

  { // Switch terms: without them the lines are only measured; with them the lines show that the two files are the wrong way round.
    const as = (from, name) => ({ name, mimeType: 'text/plain', buffer: fs.readFileSync(path.join(data, from)) }), lines = [as('line_0_0mm.s2p', 'thru_0mm.s2p'), as('line_2_5mm.s2p', 'line_2.5mm.s2p'), as('line_10_0mm.s2p', 'board.s2p'), as('short_0_0mm.s2p', 'short.s2p')], head = p.locator('.b-cal-result .b-result-head');
    const run = async more => { await open([...lines, ...more]); await button('單線 TRL').click(); await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor({ timeout: 20000 }); return head.innerText(); };
    assert.doesNotMatch(await run([]), /少了切換項|放反/); await p.locator('.b-cal-result').getByText(/沒有放切換項（儀器自己處理過就不用）；直通和線的兩個方向差 [\d.]+%/).waitFor(); assert.match(await run([as('Gamma_12.s1p', 'switch_forward.s1p'), as('Gamma_21.s1p', 'switch_reverse.s1p')]), /看起來放反了/);
    await button('對調再算').click(); await head.getByText('放反').waitFor({ state: 'detached', timeout: 20000 }); assert.match(await heading(), /^校正完成，3\d\d 點都有結果（\d+ 點誤差較大）$/, 'every point has an answer');
    { // Two lines cannot tell how good they are: nothing is counted until it is stated, and the range says what it comes from.
      const result = p.locator('.b-cal-result'), usual = async () => Number((await result.innerText()).match(/一般 ±([\d.]+)/)[1]), fill = async (label, v) => { const was = await usual(); await p.getByLabel(label).fill(v); await p.keyboard.press('Enter'); await p.waitForFunction(w => { const m = document.querySelector('.b-cal-result').innerText.match(/一般 ±([\d.]+)/); return m && Number(m[1]) !== w; }, was, { timeout: 60000 }); return usual(); };
      await button('顯示誤差範圍').click(); await result.getByText(/一般 ±/).waitFor({ timeout: 60000 }); assert.equal(await p.getByLabel('線的阻抗的公差').getAttribute('placeholder'), '不計'); assert.match(await result.innerText(), /主要來自.+ \d+%、.+ \d+%/);
      const bare = await usual(), wrong = await fill('線的阻抗的公差', '10'), more = await fill('標準件多出來的反射', '-25'); assert.ok(wrong > bare && more > wrong, `${bare} ${wrong} ${more}`); const wait = p.waitForEvent('download'); await button('輸出 S2P').click(); assert.match(fs.readFileSync(await (await wait).path(), 'utf8'), /線的阻抗 ±10%，標準件反射 -25 dB，儀器的雜訊.+，主要來自/); await button('隱藏誤差').click();
    }
    await button('改設定').click(); await button('標準件與選項').click(); assert.match(await field('正向').innerText(), /switch_reverse/);
  }
  pass('swapped switch terms are noticed, and one press puts them right');

  await button('線長設計').click(); assert.equal(await heading(), '需要 2 條線');
  { // One line more than the fewest: what it is worth stands beside the choice, and the table of the boards follows it.
    const grows = await p.locator('.b-steps-note', { hasText: '接頭誤差' }).innerText(), [few, more] = [...grows.matchAll(/([\d.]+) 倍，/g)].map(m => Number(m[1])).concat(Number(grows.match(/多一條 ([\d.]+) 倍/)[1])); assert.ok(more < few && more > 1, grows); assert.equal(await button('最少').getAttribute('aria-pressed'), 'true');
    const boards = () => p.locator('.b-design-boards>div').count(), three = await boards(); await button('多一條').click(); assert.equal(await heading(), '多做一條，共 3 條線'); assert.equal(await boards(), three + 1); await shot(p, 'line-design-more'); assert.equal(await p.locator('.b-steps-note', { hasText: '接頭誤差' }).innerText(), grows); await button('最少').click(); assert.equal(await heading(), '需要 2 條線'); await shot(p, 'line-design'); }
  { const body = p.locator('.b-figure:visible .b-canvas'), h = (await body.boundingBox()).height; await button('放大到整個視窗').click(); await settle(); assert.ok((await body.boundingBox()).height > h * 1.1); await p.keyboard.press('Escape'); await settle(); assert.equal(Math.round((await body.boundingBox()).height), Math.round(h)); } await p.getByLabel('最高頻率').fill('6'); await p.keyboard.press('Enter'); assert.equal(await heading(), '需要 1 條線'); await button('回到校正').click();
  const w = f => 2 * Math.PI * f, openRow = f => { const c = 5e-14 * w(f) * 50, a = [1 - c * c, -2 * c].map(v => v / (1 + c * c)), t = -2 * w(f) * 30e-12; return [a[0] * Math.cos(t) - a[1] * Math.sin(t), a[0] * Math.sin(t) + a[1] * Math.cos(t)]; };
  await p.locator('#file').setInputFiles([{ name: 'open_known.s1p', mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + Array.from({ length: 60 }, (_, i) => (i + 1) * 3e8).map(f => f + ' ' + openRow(f).join(' ')).join('\n')) }]);
  await button('參數萃取').click(); await button('開路').click(); await button('照檔名放好：開路').click(); await p.getByRole('heading', { name: '開路的參數' }).waitFor({ timeout: 20000 });
  { const kept = await p.locator('.b-value').allInnerTexts(); await button('放大').click(); await button('回到放大前').waitFor(); await button('放大到整個視窗').click(); await settle(); assert.equal(await p.locator('.b-cal-design .b-form:visible').count(), 0); await button('回到原本大小').click(); await button('回到放大前').click(); assert.deepEqual(await p.locator('.b-value').allInnerTexts(), kept, 'looking closely does not fit again');
    // Zoomed into the phase of one standard, past a standard without a file, to all of them in dB: the frequencies stay, the other axis shows everything.
    await button('放大').click(); await button('回到放大前').waitFor(); await button('匹配').click(); await p.locator('.b-cal-design .b-figure-tools').last().waitFor({ state: 'hidden' }); await button('整組').click(); await p.locator('.b-kit').waitFor(); /* One standard is worked out after the other, and the picture grows with them. */ await p.locator('.b-cal-design h1').filter({ hasText: '計算中' }).first().waitFor({ state: 'detached', timeout: 20000 }); await settle(); await button('回到放大前').waitFor(); const marks = () => p.locator('.b-figure:visible .b-canvas>svg text').allTextContents().then(a => a.map(v => Number(v.replace('−', '-'))).filter(Number.isFinite)), low = v => v.filter(n => n < 0), close = await marks(); assert.ok(low(close).length > 1, close.join()); await button('回到放大前').click(); await settle(); const all = await marks(); assert.deepEqual(low(close), low(all)); assert.notDeepEqual(close, all); await button('開路').click(); await p.getByRole('heading', { name: '開路的參數' }).waitFor({ timeout: 20000 }); }
  const kit = Object.fromEntries((await p.locator('.b-value').allInnerTexts()).map(t => t.split(/\n+/)).map(([k, v]) => [k, Number(v.replace('−', '-'))]));
  assert.ok(Math.abs(kit.C0 - 50) < 1 && Math.abs(kit['延遲'] - 30) < .1, JSON.stringify(kit));
  { // The same standard measured once more: one that agrees, one that does not.
    const again = (name, off) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + Array.from({ length: 60 }, (_, i) => (i + 1) * 3e8).map(f => { const [re, im] = openRow(f); return [f, re + off, im].join(' '); }).join('\n')) });
    await p.locator('#file').setInputFiles([again('open_again.s1p', .01), again('open_moved.s1p', .2)]); await p.waitForFunction(() => !document.querySelector('#bench').inert);
    const say = async (n, words) => { await p.locator('.b-cal-design .b-field').nth(1).click(); await p.locator('.b-pick').filter({ hasText: n }).click(); await p.locator('.b-cal-design .b-note').getByText(words).or(p.locator('.b-cal-design p.b-note', { hasText: words })).first().waitFor(); };
    await say('open_again', /^和同一組數值最多差 0\.010（[\d.]+ GHz），第一份是 [\d.e-]+$/); await say('open_moved', /^和同一組數值最多差 0\.20（/); assert.equal(await p.locator('.b-note.b-bad').count(), 0, 'the numbers, no verdict');
  }
  { // The form is redrawn when the fit ends; what is being typed at that moment stays, and still counts.
    const field = name => p.locator('.b-cal').getByRole('textbox', { name, exact: true }), low = field('最低頻率'), high = field('最高頻率');
    await low.fill('0.6'); const old = await p.evaluateHandle(() => { // Both in one step, so that the typing is always under way when the fit ends.
      const at = name => [...document.querySelectorAll(`.b-cal input[aria-label=${name}]`)].find(e => e.offsetParent);
      at('最低頻率').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      const f = at('最高頻率'); f.focus(); f.select(); document.execCommand('insertText', false, '15'); return f;
    });
    await p.waitForFunction(e => !e.isConnected, old);
    assert.equal(await high.inputValue(), '15'); assert.ok(await high.evaluate(e => e === document.activeElement)); await high.press('Enter');
    // The same for a field that was entered and not yet typed in.
    await low.fill('0.9'); const entered = await p.evaluateHandle(() => {
      const at = name => [...document.querySelectorAll(`.b-cal input[aria-label=${name}]`)].find(e => e.offsetParent);
      at('最低頻率').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); const f = at('最高頻率'); f.focus(); f.select(); return f;
    });
    await p.waitForFunction(e => !e.isConnected, entered); await p.keyboard.insertText('14'); assert.equal(await high.inputValue(), '14');
    await p.waitForFunction(() => document.activeElement?.value === undefined || ![...document.querySelectorAll('.b-cal h1')].some(h => h.textContent === '計算中'));
    assert.equal(await high.inputValue(), '14'); await low.fill(''); await low.press('Enter'); await high.fill(''); await high.press('Enter');
    await p.waitForTimeout(100); await p.getByRole('heading', { name: '開路的參數' }).waitFor();
  }
  await button('用在校正').click(); assert.equal(await p.getByLabel('開路的定義').inputValue(), 'model'); assert.ok(Math.abs(Number(await p.getByLabel('開路 C0').inputValue()) - 50) < 1);
  for (const m of ['SOLT', '單線 TRL', '多線 TRL', 'SOL', '去嵌入']) { await button(m).click(); assert.ok(await p.locator('.b-boards').isVisible()); }
  await button('多線 TRL').click(); const plane = p.getByLabel('參考面', { exact: true }), menu = p.locator('.b-choice-menu');
  await plane.click(); assert.deepEqual(await menu.locator('.b-pick').evaluateAll(a => a.map(e => e.innerText.trim())), ['直通的正中央', '直通的兩端']); await menu.getByText('直通的兩端').click(); assert.equal(await plane.inputValue(), 'thru-ends'); assert.equal(await menu.count(), 0);
  await plane.focus(); await p.keyboard.press('Enter'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); assert.equal(await plane.inputValue(), 'thru-midpoint'); await plane.click(); await p.keyboard.press('Escape'); assert.equal(await menu.count(), 0); await button('去嵌入').click();
  await button('只有直通板也可以').click(); assert.match(await p.locator('.b-embed').innerText(), /直通板/);
  pass('line design, extraction into a calibration, and every method');

  { // A whole kit at once: standards with known values, found by their names, and one that is something else.
    // The delay of a reflect is one way; the wave runs through it twice.
    const J = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], turn = (f, ps) => [Math.cos(2 * Math.PI * f * ps * 1e-12), -Math.sin(2 * Math.PI * f * ps * 1e-12)], w = f => 2 * Math.PI * f;
    const open1 = f => { const c = w(f) * 6e-14 * 50; return J([(1 - c * c) / (1 + c * c), -2 * c / (1 + c * c)], turn(f, 40)); }, short1 = f => { const l = w(f) * 2e-11 / 50; return J([(l * l - 1) / (1 + l * l), 2 * l / (1 + l * l)], turn(f, 50)); };
    const file = (name, row, type = 'RI') => ({ name, mimeType: 'text/plain', buffer: Buffer.from(`# Hz S ${type} R 50\n` + Array.from({ length: 60 }, (_, i) => (i + 1) * 2e8).map(f => [f, ...row(f)].join(' ')).join('\n')) });
    const kit = [file('open.s1p', open1), file('short.s1p', short1), file('load.s1p', () => [2 / 102, 0]), file('thru.s2p', f => [0, 0, ...turn(f, 30), ...turn(f, 30), 0, 0])], ready = n => p.getByRole('heading', { name: n, exact: true }).waitFor();
    await open(); await button('參數萃取').click(); await ready('選校正件的量測檔'); assert.ok(await button('用在校正').isDisabled());
    await p.locator('#file').setInputFiles([...kit, file('odd.s1p', f => [.5 * Math.cos(f / 3e8), .3])]); await ready('4 個校正件的參數');
    const table = (await p.locator('.b-kit tr').allInnerTexts()).slice(1).map(t => t.split(/[\t\n]+/).map(v => v.trim()));
    assert.deepEqual(table.map(r => r.slice(0, 3)), [['開路', 'C0　60 fF', '20'], ['短路', 'L0　20 pH', '25'], ['匹配', '52 Ω', table[2][2]], ['直通', '損耗　0 GΩ/s', '30']]);
    const zip = p.waitForEvent('download'); await button('輸出模型檔').click(); const saved = await zip; assert.equal(saved.suggestedFilename(), '校正件模型.zip'); const bytes = fs.readFileSync(await saved.path()); for (const n of ['開路_模型.s1p', '短路_模型.s1p', '匹配_模型.s1p', '直通_模型.s2p']) assert.ok(bytes.includes(Buffer.from(n)), n);
    await button('短路').click(); await ready('短路的參數'); assert.match(await p.locator('.b-value').first().innerText(), /L0\s+20\s/); await button('整組').click(); await ready('4 個校正件的參數');
    const choose = async (k, n) => { await field(k + '：').click(); await p.locator('.b-pick').filter({ hasText: n }).click(); };
    await choose('匹配', 'odd'); await ready('3 個符合，匹配不合'); assert.equal(await p.locator('.b-kit .odd').count(), 1);
    await field('直通：').click(); await button('清除').click(); await ready('2 個符合，匹配不合');
    await button('匹配直接用量測檔').click(); for (const [k, v] of [['短路', 'model'], ['開路', 'model'], ['匹配', 'file'], ['直通', 'ideal']]) assert.equal(await p.getByLabel(k + '的定義').inputValue(), v, k); assert.equal(await p.locator('.b-opt-fields .b-bad').count(), 0, 'a file has no model that it could miss'); assert.match(await field('廠商或已知值的檔案：').innerText(), /odd/);
    await button('參數萃取').click(); await ready('2 個符合，匹配不合');
    await button('用在校正').click(); for (const [k, v] of [['短路', 'model'], ['開路', 'model'], ['匹配', 'model'], ['直通', 'ideal']]) assert.equal(await p.getByLabel(k + '的定義').inputValue(), v, k);
    assert.deepEqual([await p.getByLabel('開路 C0').inputValue(), await p.getByLabel('短路 L0').inputValue(), await p.getByLabel('短路 延遲').inputValue()].map(v => Math.round(Number(v) * 100) / 100), [60, 20, 25]);
    pass('a whole kit is extracted at once and used in the calibration');

    // One that does not fit still has its closest values: plain, marked, and used with the warning beside them.
    const poor = p.locator('.b-kit .b-poor'), look = (l, k) => l.evaluate((e, k) => getComputedStyle(e)[k], k), take = async press => { const wait = p.waitForEvent('download'); await press(); const d = await wait; return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };
    await button('SOL').click(); await button('參數萃取').click(); await ready('2 個符合，匹配不合'); const [who, value, delay, far] = (await poor.innerText()).split(/[\t\n]+/).map(v => v.trim());
    assert.equal(who, '匹配'); assert.match(value, /^[\d.]+ Ω$/); assert.match(delay, /^[\d.]+$/); assert.ok(Number(far) > .01); assert.equal(await look(poor.locator('td').nth(1), 'fontWeight'), '400', 'not the look of a result'); assert.equal(await look(poor.locator('td').last(), 'color'), 'rgb(189, 36, 36)');
    await button('匹配').click(); await ready('這個檔案和匹配的模型不合'); assert.equal(await p.locator('.b-value.b-poor').count(), 5); assert.match(await p.locator('.b-cal-design .b-result-head:visible').innerText(), new RegExp(`最多差 ${far}（[\\d.]+ GHz），數值可能不準`)); assert.ok(await button('用在校正').isEnabled());
    const model = await take(() => button('輸出模型檔').click()); assert.equal(model.name, '匹配_模型_不合.s1p'); assert.match(model.text, new RegExp(`^! 和量測最多差 ${far}，超過 0\\.01`, 'm'));
    await button('整組').click(); await button('用在校正').click(); await p.waitForFunction(() => /其中匹配不合模型$/.test(document.querySelector('#status').textContent)); const warning = p.locator('.b-opt-fields .b-bad'); assert.equal(await warning.count(), 1); assert.equal(await p.getByLabel('匹配的定義').inputValue(), 'model');
    assert.equal(Number(JSON.parse((await take(() => button('儲存校正件').click())).text).standards.load.values.misfit), Number(far));
    await p.locator('#file').setInputFiles([file('board.s1p', f => turn(f, 10))]); await p.waitForFunction(() => /^已匯入/.test(document.querySelector('#status').textContent)); await choose('待測件　埠 1', 'board'); await button('開始校正').click(); const top = p.locator('.b-cal-result .b-result-head'), said = `匹配的參數和量測最多差 ${Number(far)}，結果可能不準`; await top.getByText(said).waitFor();
    assert.match((await take(() => button('輸出 S1P').click())).text, /^! 標準件：.*匹配 電阻=.*（和量測最多差 [\d.]+，不合模型）/m);
    await p.evaluate(() => { delete window.showSaveFilePicker; }); const project = p.waitForEvent('download'); await p.keyboard.press('Control+s'); const bytesOf = fs.readFileSync(await (await project).path()); await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: bytesOf }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent));
    await go('校正'); await top.getByText(said).waitFor(); await button('改設定').click(); await button('標準件與選項').click(); assert.equal(await warning.count(), 1);
    await p.getByLabel('匹配 電阻').fill('50'); await p.keyboard.press('Enter'); await warning.waitFor({ state: 'detached' }); await button('開始校正').click(); await top.waitFor(); assert.equal(await top.getByText('結果可能不準').count(), 0, 'a value typed by hand is no longer the extracted one');
    pass('a standard that does not fit still shows its closest values, and carries the warning along when it is used');

    // A load that reflects everything used to be tens of thousands of ohms that "fit". It is on the other port, or it is no load.
    const small = f => turn(f, 5).map(v => v * .02), full = f => turn(f, 3).map(v => v * .998), none = [0, 0], fresh = async files => { await open(); await button('參數萃取').click(); await p.locator('#file').setInputFiles(files); }, rows = p.locator('.b-kit tr'), notes = p.locator('.b-kit-say');
    await fresh([file('load.s2p', f => [...full(f), ...none, ...none, ...small(f)])]); await ready('1 個校正件的參數'); const ohms = Number(/([\d.]+) Ω/.exec(await rows.nth(1).innerText())[1]); assert.ok(ohms > 45 && ohms < 55, String(ohms)); assert.deepEqual(await notes.allInnerTexts(), ['匹配用埠 2（S22）']);
    await button('匹配').click(); await ready('匹配的參數'); assert.equal(await button('埠 2').getAttribute('aria-pressed'), 'true'); await button('埠 1').click(); await ready('解不出參數'); await p.getByText('反射平均 1.00，匹配應該接近 0。可能選錯檔案、沒接好，或量在另一埠').waitFor(); assert.ok(await button('用在校正').isDisabled()); await button('埠 2').click(); await ready('匹配的參數');
    await fresh([file('load.s1p', full), file('open.s1p', open1)]); await ready('1 個符合，匹配解不出'); assert.doesNotMatch(await p.locator('.b-kit').innerText(), /Ω/); await button('用在校正').click(); assert.equal(await p.getByLabel('匹配的定義').inputValue(), 'ideal', 'the ideal load stays');
    await fresh([file('load.s1p', f => turn(f, 88).map(v => v * .6))]); await ready('1 個校正件的參數'); await p.getByText('匹配：電阻離 50 Ω 很遠，不像匹配，請檢查檔案').waitFor(); assert.equal(await poor.count(), 1);
    pass('a load that reflects everything is said to be none, and the port it is on can be chosen');
  }

  // SOLR: a 4 mm line whose length nobody tells the program, and the definitions kept in a file.
  const two = [...['short', 'open', 'load'].flatMap(k => [0, 1].map(i => snp(`${k}_p${i + 1}.s1p`, fx.reflect[k][i]))), snp('thru.s2p', fx.line['4'][0]), snp('board.s2p', fx.line['11'][0]), snp('switch_1.s1p', fx.switch[0]), snp('switch_2.s1p', fx.switch[1])];
  await open(two); await button('標準件與選項').click(); await p.getByLabel('直通的定義').selectOption('unknown'); await p.getByLabel('開路的定義').selectOption('model'); await p.getByLabel('開路 C0').fill('0'); await p.keyboard.press('Enter');
  const kitFile = p.waitForEvent('download'); await button('儲存校正件').click(); const kept = fs.readFileSync(await (await kitFile).path());
  await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); assert.match(await p.locator('.b-cal-result .b-result-head').innerText(), /9 點都有結果[\s\S]*SOLR/); await p.locator('.b-cal-result').getByText(/算出來的直通反射最大 \S+；/).waitFor();
  const solr = p.waitForEvent('download'); await button('輸出 S2P').click(); const lineRows = fs.readFileSync(await (await solr).path(), 'utf8').split('\n').filter(l => /^\s*\d/.test(l)).map(l => l.trim().split(/\s+/).map(Number));
  lineRows.forEach(r => { const want = -2 * Math.PI * r[0] * 11e-3 / 1.55e8; assert.ok(Math.hypot(r[1], r[2]) < 1e-8 && Math.abs(Math.sin((Math.atan2(r[4], r[3]) - want) / 2)) < 1e-6, 'an 11 mm line comes back with the right sign'); }); assert.equal(lineRows.length, 9);
  await open(two); await button('標準件與選項').click(); await p.getByLabel('校正件檔').setInputFiles({ name: 'a.rfkit', mimeType: 'application/json', buffer: kept }); await p.waitForFunction(() => document.querySelector('[aria-label="直通的定義"]')?.value === 'unknown'); assert.equal(await p.getByLabel('開路的定義').inputValue(), 'model');
  await p.getByLabel('校正件檔').setInputFiles({ name: 'b.rfkit', mimeType: 'application/json', buffer: Buffer.from('{"format":"rf-studio-kit","version":1,"standards":{}}') }); await p.waitForFunction(() => document.querySelector('#status').textContent === '這不是校正件檔'); assert.equal(await p.getByLabel('開路的定義').inputValue(), 'model', 'a bad file changes nothing');
  // The device, a line, tells that the two files are the wrong way round; without them it says how far apart its two directions are.
  const turned = [...two.slice(0, -2), { ...two.at(-2), buffer: two.at(-1).buffer }, { ...two.at(-1), buffer: two.at(-2).buffer }], solrOf = async files => { await open(files); await button('標準件與選項').click(); await p.getByLabel('直通的定義').selectOption('unknown'); await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); };
  await solrOf(turned); await p.locator('.b-result-head').getByText('正向和反向的切換項看起來放反了').waitFor(); await button('對調再算').click(); await p.locator('.b-result-head').getByText('放反').waitFor({ state: 'detached' });
  await solrOf(two.slice(0, -2)); await p.locator('.b-cal-result').getByText(/沒有放切換項（儀器自己處理過就不用）；待測件的 S21 和 S12 差 [\d.]+%，沒有放大器或隔離器時應該接近 0/).waitFor();
  // Four ports: a delay for each of the three thrus. The one that is filled in belongs to its own thru.
  await open([...four, ...fx.switch.map((r, i) => snp(`switch_${i + 1}.s1p`, r))]); await button('4 埠').click(); await button('標準件與選項').click(); await p.getByLabel('直通的定義').selectOption('unknown'); await p.locator('.b-cal-options .b-more summary').click(); const late = [2, 3, 4].map(k => p.getByLabel(`直通 1–${k} 的大約延遲`));
  await late[2].fill('3'); await p.keyboard.press('Enter'); assert.deepEqual(await Promise.all(late.map(q => q.inputValue())), ['', '', '3']); await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); assert.match(await p.locator('.b-cal-result .b-result-head').innerText(), /9 點都有結果[\s\S]*SOLR 四埠/);
  { // Thrus 1-2, 3-4 and 1-3 are told by their names. Only the last one is unknown, and there is no file of the switch terms.
    const sim = require('../support/analyser.cjs'), text = (ports, S) => { const rows = sim.hz.map(f => sim.reading(S(f), ports, f)), n = ports.length, order = n === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : rows[0].flatMap((r, i) => r.map((_, j) => [i, j])); return Buffer.from('# Hz S RI R 50\n' + rows.map((m, k) => sim.hz[k] + ' ' + order.map(([i, j]) => `${m[i][j].re} ${m[i][j].im}`).join(' ')).join('\n') + '\n') };
    const one = (name, ports, S) => ({ name, mimeType: 'text/plain', buffer: text(ports, S) }), files = last => [...Object.entries({ short: -1, open: 1, load: 0 }).flatMap(([k, g]) => [0, 1, 2, 3].map(q => one(`${k}_p${q + 1}.s1p`, [q], () => [[sim.c(g)]]))), one('thru_12.s2p', [0, 1], sim.flush), one('thru_34.s2p', [2, 3], sim.flush), one('thru_13.s2p', [0, 2], last), one('board.s4p', [0, 1, 2, 3], sim.device)];
    const head = p.locator('.b-cal-result .b-result-head'), run = async () => { await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); return p.locator('.b-cal-result').innerText() };
    await open(files(sim.bent)); await button('4 埠').click(); assert.equal(await heading(), '16 個檔案都對上了'); for (const t of ['埠 1 接埠 2', '埠 3 接埠 4', '埠 1 接埠 3']) await field(t).waitFor();
    await button('標準件與選項').click(); const way = p.getByLabel('直通的接法'); assert.equal(await way.inputValue(), '12,34,13'); await shot(p, 'four-joins');
    await way.selectOption('12,34,13?'); const said = await run(); assert.match(said, /切換項由已知的直通算出，最大 19 %/); assert.match(said, /未知的直通 1–3 約 31 ps/); assert.match(said, /每條已知的直通多出一條式子可以檢查：/); assert.ok(!/沒有放切換項/.test(said)); await shot(p, 'four-mixed');
    const got = p.waitForEvent('download'); await button('輸出 S4P').click(); const v = fs.readFileSync(await (await got).path(), 'utf8').split('\n').filter(l => /^\s*-?\d/.test(l)).join(' ').trim().split(/\s+/).map(Number), want = sim.hz.map(f => sim.device(f).flat().flatMap(z => [z.re, z.im]));
    assert.equal(v.length, sim.hz.length * 33); assert.ok(Math.max(...want.flatMap((r, k) => r.map((x, i) => Math.abs(x - v[k * 33 + 1 + i])))) < 1e-9, 'the device comes back');
    // Taken for a known one it does not fit, and the result says which it is.
    await button('改設定').click(); await p.getByLabel('直通的接法').selectOption('12,34,13'); assert.match(await run(), /每條已知的直通多出一條式子可以檢查：1–3 最多差/); assert.match(await head.innerText(), /點都有結果/);
    await button('改設定').click(); await p.getByLabel('直通的接法').selectOption('12,13,14'); await field('埠 1 接埠 4').waitFor(); assert.notEqual(await heading(), '16 個檔案都對上了');
    pass('four ports with thrus 1-2, 3-4 and an unknown 1-3: the switch terms come out of the known ones');
    await open(four); await button('4 埠').click(); await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor();
  }
  await button('改設定').click(); await button('2 埠').click();
  pass('an unknown thru (SOLR), and a kit that is saved and opened again; switch terms the wrong way round are noticed with one thru too');

  // Small screens: every method keeps the primary button and the boards reachable.
  await go('校正');
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720], [390, 844]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const m of ['SOLT', '多線 TRL', '去嵌入']) { await button(m).click(); await settle(); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${m} ${w}x${h} overflows`); if (w > 900) assert.ok(await p.evaluate(() => { const r = document.querySelector('.w-rib .pri').getBoundingClientRect(), s = document.querySelector('.b-cal-side').getBoundingClientRect(); return r.right < innerWidth && s.bottom < innerHeight && s.height > 80; }), `${m} ${w}x${h}: button out of view`); }
  }
  pass('the page fits four screen sizes');

  { // One thru board whose sides differ, split in time as scikit-rf does (IEEE 370), and how far the result can move.
    const refs = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/multiport-skrf/references.json'))).split.even;
    const s2p = (name, rows) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('! ' + name + '\n# Hz S RI R 50\n' + refs.hz.map((f, k) => [f, ...rows[k][0][0], ...rows[k][1][0], ...rows[k][0][1], ...rows[k][1][1]].join(' ')).join('\n')) });
    const q = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); q.setDefaultTimeout(10000); q.on('pageerror', e => errors.push(String(e))); await q.goto(url);
    await q.locator('#file').setInputFiles([s2p('board_2xthru.s2p', refs.thru), s2p('board_dut.s2p', refs.thru)]); await q.waitForFunction(() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert);
    await q.locator('.b-nav').getByText('校正', { exact: true }).click(); await button('去嵌入', q).click(); await button('只有直通板也可以', q).click(); await button('開始扣除', q).click(); await q.locator('.b-cal-result').waitFor();
    assert.match(await q.locator('.b-cal-result').innerText(), /扣除完成，120 點都有結果/); assert.ok(!/頻率間隔太大/.test(await q.locator('.b-cal-result').innerText()));
    const saved = async () => { const w = q.waitForEvent('download'); await button('輸出 S2P', q).click(); return fs.readFileSync(await (await w).path(), 'utf8'); }, rows = t => t.split('\n').filter(l => /^\s*\d/.test(l)).map(l => l.trim().split(/\s+/).map(Number));
    let text = await saved(); assert.equal(rows(text).length, 120); for (const r of rows(text)) assert.ok(Math.hypot(r[1], r[2]) < 1e-9 && Math.hypot(r[3] - 1, r[4]) < 1e-9, 'nothing is left between the halves'); assert.ok(!/95%/.test(text));
    await button('顯示誤差範圍', q).click(); const reach = async () => Number((await q.locator('.b-cal-result').innerText()).match(/一般 ±([\d.]+)/)[1]); await q.getByText('隱藏誤差').waitFor(); const at40 = await reach();
    await q.getByLabel('每次量測重複到').fill('-60'); await q.keyboard.press('Enter'); await q.waitForFunction(v => Number(document.querySelector('.b-cal-result').innerText.match(/一般 ±([\d.]+)/)?.[1]) < v / 5, at40); assert.ok(Math.abs(await reach() / at40 - .1) < .01, 'twenty decibels are a factor of ten');
    text = await saved(); assert.match(text, /! 95% 誤差.*−?-60 dB/);
    // Small ones are in proportion; for a large one the calibration is solved again with noise, and again on the way back.
    await q.evaluate(() => { window.again = 0; new MutationObserver(() => { if (/計算中/.test(document.querySelector('.b-cal-result')?.innerText ?? '')) window.again++; }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
    const type = async v => { await q.evaluate(() => { window.again = 0; }); await q.getByLabel('每次量測重複到').fill(v); await q.keyboard.press('Enter'); await q.waitForFunction(() => /一般 ±/.test(document.querySelector('.b-cal-result').innerText), undefined, { timeout: 60000 }); return [await q.evaluate(() => window.again > 0), await reach() / at40]; };
    const [once, large] = await type('-30'); assert.ok(once && large > 2.2 && large < 5, 'worked out for -30 dB: ' + large); const [back, small] = await type('-60'); assert.ok(back && Math.abs(small - .1) < .01, 'and for small ones again: ' + small); assert.equal((await type('-50'))[0], false);
    assert.match(await q.locator('.b-cal-result').innerText(), /治具兩半的被動性 99\.99% 以上（好）；反射的誤差在治具內側最多放大 [\d.]+ 倍/);
    await shot(q, 'split');
    // The same board taken as two equal halves: some frequencies have no answer, and the way back is offered.
    await button('改設定', q).click(); if (!await q.getByLabel('左右治具', { exact: true }).isVisible()) await q.getByText('標準件與選項').click(); await q.getByLabel('左右治具', { exact: true }).selectOption('equal'); await button('開始扣除', q).click(); await q.locator('.b-cal-result').waitFor(); await shot(q, 'equal');
    const poor = await q.locator('.b-cal-result').innerText(); assert.match(poor, /\d+ 點沒有結果/); assert.match(poor, /當作左右一樣時，分出來的治具會放大訊號，被動性只有 7\d\.\d+%（差），左右多半不一樣/); await button('當作左右不一樣再算', q).click(); await q.getByText('扣除完成，120 點都有結果').waitFor(); await q.close();
    assert.match(poor, /直通板全長延遲 [\d.]+ (ps|ns)/);
    // Every third point of the same board: step times delay is 0.24, above the 1/5 that is told.
    const third = { hz: refs.hz.filter((_, k) => k % 3 === 2), thru: refs.thru.filter((_, k) => k % 3 === 2) }, thin = name => ({ name, mimeType: 'text/plain', buffer: Buffer.from('! ' + name + '\n# Hz S RI R 50\n' + third.hz.map((f, k) => [f, ...third.thru[k][0][0], ...third.thru[k][1][0], ...third.thru[k][0][1], ...third.thru[k][1][1]].join(' ')).join('\n')) });
    const r = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); r.setDefaultTimeout(10000); r.on('pageerror', e => errors.push(String(e))); await r.goto(url);
    await r.locator('#file').setInputFiles([thin('board_2xthru.s2p'), thin('board_dut.s2p')]); await r.waitForFunction(() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert);
    await r.locator('.b-nav').getByText('校正', { exact: true }).click(); await button('去嵌入', r).click(); await button('只有直通板也可以', r).click(); await button('開始扣除', r).click(); await r.getByText('頻率間隔太大，左右兩半會混在一起。間隔要小到現在的 82% 以下，請重新量直通板').waitFor(); await r.close();
  }
  pass('a thru board with unlike sides is split in time, and the result shows how far it can move');

  { // How well the standards are known goes into the range, the thru checks itself, and repeats of one piece say how well it connects.
    const q = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); q.setDefaultTimeout(10000); q.on('pageerror', e => errors.push(String(e))); await q.goto(url);
    const hz = Array.from({ length: 60 }, (_, i) => 2e9 + i * 3e8), late = h => 2 * Math.PI * h * 2e-13, t = h => [Math.cos(late(h)), -Math.sin(late(h))], row = ([name, f]) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map(h => [h, ...f(h)].join(' ')).join('\n')) }), flat = v => h => [v + h * 1e-17, 0];
    // The thru is 0.2 ps long and is taken to be flush.
    const files = [1, 2].flatMap(k => [[`short_p${k}.s1p`, flat(-1 + k * 1e-6)], [`open_p${k}.s1p`, flat(1 - k * 1e-6)], [`load_p${k}.s1p`, flat(k * 1e-6)]]).concat([['thru.s2p', h => [0, 0, ...t(h), ...t(h), 0, 0]], ['part.s2p', () => [.3, 0, .6, 0, .6, 0, .3, 0]], ['again_1.s1p', flat(.1)], ['again_2.s1p', flat(.104)]]);
    await q.locator('#file').setInputFiles(files.map(row)); await q.waitForFunction(() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert); await q.locator('.b-nav').getByText('校正', { exact: true }).click(); await button('開始校正', q).click(); await q.locator('.b-cal-result h1').waitFor();
    const text = () => q.locator('.b-cal-result').innerText(), until = re => q.waitForFunction(s => new RegExp(s).test(document.querySelector('.b-cal-result').innerText), re.source); assert.match(await text(), /直通多出一條式子可以檢查：最多差 5 %，像是直通的定義短了 0\.2 ps，或短路、開路長了這麼多/);
    await button('顯示誤差範圍', q).click(); await until(/95% 誤差/); assert.ok(!/直通檢查/.test(await text()), 'without a tolerance nothing can be said'); const reach = async () => Number((await text()).match(/最大 ±([\d.]+)/)[1]), bare = await reach();
    const fill = async (name, v) => { await q.getByLabel(name).fill(v); await q.keyboard.press('Enter'); }; await fill('每次量測重複到', '-80'); await fill('標準件的長度公差', '0.2'); await until(/直通檢查：差是公差允許的 0\.\d+ 倍，沒有發現問題/); await shot(q, 'range');
    await fill('標準件的長度公差', '0.01'); await until(/直通檢查：差是公差允許的 [\d.]+ 倍，可能有檔案放錯或定義不對/); await fill('匹配的反射公差', '-30'); await until(/匹配的反射公差|95% 誤差/); await q.waitForFunction(v => Number(document.querySelector('.b-cal-result').innerText.match(/最大 ±([\d.]+)/)?.[1]) > v, .02);
    await fill('匹配的反射公差', ''); await button('由檔案算', q).click(); for (const n of ['again_1', 'again_2']) await q.locator('.b-pick').filter({ hasText: n }).click(); await q.keyboard.press('Escape'); await until(/由 2 個檔案算出/); assert.equal(await q.getByLabel('每次量測重複到').inputValue(), '-51'); await until(/95% 誤差/); assert.ok(bare > 0);
    const w = q.waitForEvent('download'); await button('輸出 S2P', q).click(); const head = fs.readFileSync(await (await w).path(), 'utf8'); assert.match(head, /每次量測重複到 -51 dB，由 2 個檔案算出，檔案少所以放寬，標準件長度 ±0.01 mm，匹配當作正確/); await q.close();
  }
  pass('tolerances of the standards widen the range, the thru checks itself, repeats tell the repeatability');

  { // A capacitor behind ideal standards: its value without saving a file first, and a file menu that can be read and tidied.
    await p.setViewportSize({ width: 1440, height: 900 }); const hz = Array.from({ length: 120 }, (_, i) => 1e8 + i * 5e7), row = f => ({ name: f[0], mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + hz.map(h => [h, ...f[1](h)].join(' ')).join('\n')) });
    const part = (c, l, r) => h => { const w = 2 * Math.PI * h, x = w * l - 1 / (w * c), d = (r + 100) ** 2 + x * x, s = [(r * (r + 100) + x * x) / d, 100 * x / d], t = [100 * (r + 100) / d, -100 * x / d]; return [...s, ...t, ...t, ...s]; }, flat = v => h => [v + h * 1e-16, 0];
    const long = 'CAP0402C0G5R7_BIAS0V_25degC_series_measured_again.s2p'; await open([1, 2].flatMap(k => [[`short_p${k}.s1p`, flat(-1 + k * 1e-5)], [`open_p${k}.s1p`, flat(1 - k * 1e-5)], [`load_p${k}.s1p`, flat(k * 1e-5)]]).concat([['thru.s2p', h => [h * 1e-16, 0, 1, 0, 1, 0, h * 1e-16, 0]], ['part.s2p', part(5.7e-12, 4e-10, .2)]]).map(row));
    await button('開始校正').click(); await p.locator('.b-cal-result h1').waitFor(); await p.locator('#file').setInputFiles([[long, part(5.6e-12, 4e-10, .2)], ['line_15mm.s2p', part(5.5e-12, 4e-10, .2)], ['line_8mm.s2p', part(5.4e-12, 4e-10, .2)], ['spare.s2p', part(5.3e-12, 4e-10, .2)]].map(row)); await p.waitForFunction(() => /已匯入 4/.test(document.getElementById('status').textContent) && !document.querySelector('#bench').inert);
    const compare = p.locator('[data-place="compare"]'), rows = p.locator('.b-pick'), names = () => rows.evaluateAll(a => a.map(e => e.querySelector('.b-pick-name').textContent)), files = async () => { await go('曲線圖'); await p.locator('.b-file').first().waitFor(); const n = await p.locator('.b-file').count(); await go('校正'); return n; };
    const total = await files(); await compare.click(); assert.deepEqual((await names()).slice(0, 6), [long, 'line_8mm.s2p', 'line_15mm.s2p', 'spare.s2p', 'part.s2p', 'thru.s2p'], 'by name, and what the calibration used after them'); assert.match(await p.locator('.b-pick-group').first().innerText(), /已用在其他位置/);
    const boxes = await rows.evaluateAll(a => a.map(e => { const r = e.getBoundingClientRect(), n = e.querySelector('.b-pick-name').getBoundingClientRect(); return [r.top, r.bottom, n.top, n.bottom]; })); boxes.forEach(([a, z, na, nz], i) => { assert.ok(na >= a && nz <= z, 'a name stays in its row'); if (i) assert.ok(a >= boxes[i - 1][1] - .5, 'rows do not lie on each other'); }); assert.ok(boxes[0][1] - boxes[0][0] > 40, 'the long name takes two lines');
    const line = n => p.locator('.b-pick-line').filter({ hasText: n }); await line('line_15mm').hover(); await line('line_15mm').getByRole('button', { name: '移除 line_15mm.s2p' }).click(); assert.ok(!(await names()).includes('line_15mm.s2p')); assert.equal(await p.evaluate(() => document.activeElement.dataset.id === [...document.querySelectorAll('.b-pick')].find(e => /spare/.test(e.textContent)).dataset.id), true, 'the next row is in hand');
    await p.keyboard.press('Delete'); assert.deepEqual((await names()).slice(0, 3), [long, 'line_8mm.s2p', 'part.s2p']); await rows.filter({ hasText: 'line_8mm' }).click(); assert.equal(await compare.innerText(), '對照 line_8mm'); await compare.click(); await rows.filter({ hasText: 'line_8mm' }).focus(); await p.keyboard.press('Delete'); assert.equal(await compare.innerText(), '和已知答案比較'); assert.ok(!(await names()).includes('line_8mm.s2p')); await p.keyboard.press('Escape'); assert.equal(await p.locator('.b-picker').count(), 0);
    assert.equal(await files(), total - 3); await p.keyboard.press('Control+z'); await settle(); assert.equal(await files(), total - 2, 'undo brings a file back');
    { // The ranges of the axes are typed, and stay until they are changed.
      const range = button('圖的範圍'), box = n => p.getByRole('textbox', { name: n, exact: true }), art = p.locator('.b-cal-result .b-canvas>svg'), ends = async () => { await settle(); return (await Promise.all(['x', 'left'].map(k => art.locator('text').evaluateAll((a, k) => { const own = a.filter(t => /^[-−\d.]+$/.test(t.textContent)).map(t => ({ v: Number(t.textContent.replace('−', '-')), r: t.getBoundingClientRect() })), low = Math.max(...own.map(o => o.r.bottom)), v = own.filter(o => (low - o.r.bottom < 4) === (k === 'x')).map(o => o.v); return [Math.min(...v), Math.max(...v)]; }, k)))).flat(); };
      const said = t => p.waitForFunction(t => document.getElementById('status').textContent === t, t), holds = (n, v) => p.waitForFunction(([n, v]) => document.querySelector(`[aria-label="${n}"]`)?.value === v, [n, v]), whole = await ends(); await range.click(); assert.equal(await box('X 軸下限').inputValue(), ''); assert.equal(await box('X 軸上限').getAttribute('placeholder'), '6.05', 'an empty field shows the end in use'); assert.equal(await button('全部自動').count(), 0);
      await p.keyboard.type('1'); await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'X 軸上限'); await settle(); assert.deepEqual((await ends()).slice(0, 2), [1, whole[1]], 'the other end stays where it was'); await p.keyboard.type('4'); await p.keyboard.press('Enter'); await settle(); await box('Y 軸下限').fill('-40'); await settle(); await box('Y 軸上限').fill('10'); await p.mouse.click(8, 890); assert.equal(await p.locator('.b-picker').count(), 0); assert.deepEqual(await ends(), [1, 4, -40, 10], 'typed text counts when the box is left');
      // Typed faster than the picture is drawn: both ends in one go, before anything is shown anew.
      await range.click(); await p.evaluate(() => { const at = n => document.querySelector(`#bench .b-picker [aria-label="${n}"]`); for (const [a, b, lo, hi] of [['X 軸下限', 'X 軸上限', '2', '5'], ['Y 軸下限', 'Y 軸上限', '-30', '0']]) { const low = at(a), high = at(b); low.focus(); low.value = lo; high.focus(); high.value = hi; high.blur(); } }); assert.deepEqual(await ends(), [2, 5, -30, 0], 'neither end is lost');
      await box('X 軸下限').fill('1'); await box('X 軸上限').fill('4'); await box('Y 軸下限').fill('-40'); await box('Y 軸上限').fill('10'); await p.keyboard.press('Enter'); await settle(); await p.keyboard.press('Escape'); assert.deepEqual(await ends(), [1, 4, -40, 10]);
      const other = p.locator('.b-cal-result .b-param').getByText('S21', { exact: true }); await other.click(); assert.deepEqual(await ends(), [1, 4, -40, 10], 'another parameter'); await other.click(); await button('開始校正').click(); await settle(); await p.locator('.b-cal-result h1').waitFor(); assert.deepEqual(await ends(), [1, 4, -40, 10], 'another run');
      const c = await p.locator('.b-cal-result .b-canvas').boundingBox(); await p.mouse.click(c.x + 22, c.y + c.height / 2); await box('Y 軸下限').waitFor(); assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Y 軸下限', 'a press on the numbers of an axis asks for its range');
      await p.keyboard.type('200'); await p.keyboard.press('Enter'); await said('這個範圍裡沒有曲線，沒有套用'); await holds('Y 軸下限', '-40'); await p.keyboard.type('x'); await p.keyboard.press('Enter'); await said('請輸入數字'); await holds('Y 軸下限', '-40'); assert.deepEqual(await ends(), [1, 4, -40, 10]); await p.keyboard.press('Escape');
      await button('放大').click(); const near = await ends(); assert.ok(near[0] > 1 && near[1] < 4); await button('回到放大前').click(); assert.deepEqual(await ends(), [1, 4, -40, 10], 'back to the typed range');
      await button('放大到整個視窗').click(); for (const f of [range, compare]) { await f.click(); assert.ok(await p.locator('.b-picker').evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 12)); }), 'a box opens above the large picture'); await p.keyboard.press('Escape'); } await button('回到原本大小').click();
      await button('畫成曲線圖').click(); await p.locator('.b-stage svg').first().waitFor(); await settle(); const drawn = await p.locator('.b-stage svg text').allTextContents(); assert.ok(drawn[0] === '1' && drawn.includes('3.5') && drawn.some(v => /^[-−]40$/.test(v)) && drawn.includes('10') && !drawn.includes('6') && !drawn.some(v => /^[-−]50$/.test(v)), 'the chart begins with the same ranges: ' + drawn); await go('校正'); await range.click(); await button('全部自動').click(); assert.deepEqual(await ends(), whole); assert.equal(await p.locator('.b-picker').count(), 0);
    }
    const analyse = p.locator('.b-cal-result').getByRole('button', { name: '計算', exact: true }); assert.equal(await analyse.count(), TOOLS ? 1 : 0);
    if (TOOLS) {
    const item = n => p.getByRole('menuitem', { name: n, exact: true }), own = p.locator('.b-tool-own'), value = async n => Number((await own.locator('.b-value').filter({ has: p.getByText(n, { exact: true }) }).locator('b').innerText()));
    await analyse.click(); await item('元件值（電容、電感、Q）').click(); await own.locator('h1').getByText(/^電容 5\.7\d* pF$/).waitFor(); assert.ok(Math.abs(await value('電容 C') - 5.7) < .01 && Math.abs(await value('串聯電感') - 400) < 2); assert.match(await own.locator('.b-canvas svg').innerHTML(), /電容 \(pF\)/);
    { const w = p.waitForEvent('download'); await button('輸出數值').click(); const t = fs.readFileSync(await (await w).path(), 'utf8').trim().split('\r\n').map(l => l.split(',')); assert.equal(t[0].at(-1), '量測 C (pF)'); assert.equal(t.at(-1).at(-1), '', 'no capacitance beyond the resonance'); const f = Number(t[10][0]) * 1e9, x = 2 * Math.PI * f * 4e-10 - 1 / (2 * Math.PI * f * 5.7e-12); assert.ok(Math.abs(Number(t[10].at(-1)) + 1e12 / (2 * Math.PI * f * x)) < 2e-3); }
    { // Each quantity keeps the range that was typed for it.
      const range = own.getByRole('button', { name: '圖的範圍', exact: true }), low = p.getByRole('textbox', { name: 'Y 軸下限', exact: true }), art = () => own.locator('.b-canvas svg').textContent(); await range.click(); await low.fill('5'); await p.getByRole('textbox', { name: 'Y 軸上限', exact: true }).fill('8'); await p.keyboard.press('Enter'); await settle(); await p.keyboard.press('Escape'); assert.match(await art(), /7\.5/); await button('電抗').click(); await range.click(); assert.equal(await low.inputValue(), '', 'ohms have a range of their own'); await p.keyboard.press('Escape'); await button('電容值').click(); assert.match(await art(), /7\.5/);
    }
    await go('校正'); assert.match(await heading(), /^校正完成/); const kept = await files(); for (const [n, head] of [['時域（沿線阻抗、時間閘）', '時域 TDR'], ['濾波器', '濾波器'], ['元件值（電容、電感、Q）', '電容與電感']]) { await go('校正'); await analyse.click(); await item(n).click(); await p.locator('.w-rib [aria-pressed="true"]').getByText(head, { exact: true }).waitFor(); await own.locator('.b-field').getByText('part_校正').first().waitFor(); } assert.equal(await files(), kept, 'the same result is one file');
    }
    // A standard is taken out on the page of the boards.
    await button('改設定').click(); await field('直通：thru').click(); await line('thru').hover(); await line('thru').getByRole('button', { name: '移除 thru.s2p' }).click(); await field('直通：選檔案').waitFor(); assert.equal(await p.locator('.b-picker').count(), 1); await p.keyboard.press('Escape'); assert.equal(await heading(), '還差 1 個檔案');
  }
  pass('a result is analysed without saving it first; the file menu can be read, and files can be taken out there; ranges are typed and stay');

  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench calibration');
})().catch(e => { console.error(e); process.exit(1); });
