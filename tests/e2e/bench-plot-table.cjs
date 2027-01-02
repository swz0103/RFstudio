// Chart, table and several files agree on which value is which. Run after `npm run build`: node tests/e2e/bench-plot-table.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine, boxOf } = require('../support/browser.cjs');
const { TOOLS, analysis, table } = require('./product.cjs');

const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), go = name => p.locator('.b-nav').getByText(name, { exact: true }).click(), shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  const ready = () => p.waitForFunction(() => document.querySelector('#status').textContent.startsWith('已匯入') && !document.querySelector('#bench').inert), item = name => p.getByRole('menuitem', { name, exact: true });
  const N = 101, level = [k => .5 + .3 * Math.sin(k / 9), k => .5 + .3 * Math.cos(k / 7), k => .5 + .002 * k], hz = k => 1e9 + k * 1e7;
  const s2p = (n, notes = '') => ({ name: `part${n + 1}.s2p`, mimeType: 'text/plain', buffer: Buffer.from(notes + '# Hz S RI R 50\n' + Array.from({ length: N }, (_, k) => [hz(k), .1, 0, level[n](k), 0, .01, 0, .1, 0].join(' ')).join('\n') + '\n') });
  await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#file').setInputFiles([s2p(0, `! RF-Studio unreliable Hz: ${hz(20)}..${hz(24)}\n! RF-Studio weak Hz: ${hz(60)}..${hz(61)}\n`), s2p(1), s2p(2)]); await ready();

  await table(p, 'part2'); assert.equal(await p.locator('.b-table .b-state').count(), 0, 'a file without trouble has no state column');
  await table(p, 'part1'); assert.equal(await p.locator('th.b-state').count(), 1); await button('只看有問題的列').click();
  assert.deepEqual(await p.locator('.b-table td.b-rownum').evaluateAll(l => l.map(e => e.textContent).filter(Boolean)), ['21', '22', '23', '24', '25', '61', '62']); assert.deepEqual([...new Set(await p.locator('td.b-state').allInnerTexts())].filter(Boolean), ['不可信', '誤差較大']); await shot('p_state');
  pass('the state column appears only where it is needed, and one press leaves the rows with trouble');

  const cell = (r, c) => p.locator(`.b-table td[data-r="${r}"][data-c="${c}"]`); await cell(5, 3).click(); await cell(5, 3).click({ button: 'right' }); await item('在圖上看這一點').click(); await p.locator('.b-pin').waitFor(); const db = 20 * Math.log10(level[0](60));
  assert.match(await p.locator('.b-pin .b-cursor-box').innerText(), /1\.6 GHz/); assert.ok((await p.locator('.b-pin .b-cursor-box').innerText()).replace('−', '-').includes(String(Number(db.toPrecision(4))))); await shot('p_pin');
  // The ring stands on the value: read the same place with the mouse, then go back to the table from there.
  const ring = await p.locator('.b-pin .b-cursor-dot').first().boundingBox(); await p.mouse.move(ring.x + 5, ring.y + 5); await p.locator('.b-cursor:not(.b-pin)').waitFor(); assert.match(await p.locator('.b-cursor:not(.b-pin) .b-cursor-box').innerText(), /1\.6 GHz/);
  await p.mouse.click(ring.x + 5, ring.y + 5, { button: 'right' }); await item('看這一列數值').click(); assert.equal(await p.locator('.b-table').isVisible(), true); assert.match(await p.locator('.b-fx-at').innerText(), /61$/); assert.ok(Math.abs(Number(await p.getByLabel('內容', { exact: true }).inputValue()) - db) < 1e-9 || Math.abs(Number(await p.getByLabel('內容', { exact: true }).inputValue()) - 20 * Math.log10(.1)) < 1e-9);
  await cell(60, 0).waitFor(); assert.equal(await p.locator('.b-pin').count() <= 1, true);
  pass('a value of the table is found in the chart, and a point of the chart in the table');

  await button('轉成表格').click(); await p.locator('.w-win.on header').filter({ hasText: '表格' }).waitFor(); assert.equal(await cell(20, 0).innerText(), '1.2'); assert.equal(await cell(20, 3).innerText(), ''); assert.notEqual(await cell(19, 3).innerText(), '');
  await cell(30, 3).click(); await cell(30, 3).click({ button: 'right' }); await item('在圖上看這一點').click(); await p.locator('.b-pin').waitFor(); assert.match(await p.locator('.b-pin .b-cursor-box').innerText(), /1\.3 GHz/);
  await cell(30, 3).click(); await p.keyboard.press('Control+Home'); await cell(2, 1).click({ button: 'right' }); await item('遮蔽壞點').click(); assert.equal(await p.locator('td.b-state.warn').count(), 1); assert.equal(await p.locator('td.b-state.warn').innerText(), '有遮蔽');
  pass('the same for tables; masked rows are listed too, and doubtful values do not slip into a table');

  if (TOOLS) {
  const t = await analysis(p, '批次統計'); assert.match(await t.title(), /進來$/); await t.button('選檔案').first().click(); for (const n of ['part1', 'part2', 'part3']) await p.locator('.b-pick').filter({ has: p.getByText(n, { exact: true }) }).click(); await p.keyboard.press('Escape'); assert.match(await t.title(), /^S21 最多差 [\d.]+ dB$/); assert.ok(await p.locator('.b-rf path[data-doubtful]').count() >= 3, 'frequencies without every file are drawn dashed'); await shot('p_spread'); for (const [m, w] of [['phase-unwrapped', /最多差 [\d.]+ °$/], ['mag', /最多差 [\d.]+$/]]) { await t.select('格式', m); assert.match(await t.title(), w); } assert.equal(await t.own.getByLabel('格式', { exact: true }).locator('option[value=vswr]').count(), 0, 'only a reflection has a standing wave ratio'); await t.select('參數', '0,0'); await t.select('格式', 'vswr'); assert.match(await t.title(), /^S11 最多差 [\d.]+$/); await t.select('參數', '1,0'); assert.match(await t.title(), /dB$/);
  const w = p.waitForEvent('download'); await button('輸出表格').click(); const rows = fs.readFileSync(await (await w).path(), 'utf8').trim().split('\r\n').map(r => r.split(',')); assert.equal(rows.length, N + 1);
  for (let k = 0; k < N; k++) {
    const trusted = [0, 1, 2].filter(n => n || k < 20 || k > 24), v = trusted.map(n => 20 * Math.log10(level[n](k))), [f, max, top, , min, bottom, count] = rows[k + 1];
    assert.ok(Math.abs(f * 1e9 - hz(k)) < 1); assert.equal(Number(count), trusted.length); assert.ok(Math.abs(max - Math.max(...v)) < 1e-9 && Math.abs(min - Math.min(...v)) < 1e-9);
    assert.equal(top, `part${trusted[v.indexOf(Math.max(...v))] + 1}`); assert.equal(bottom, `part${trusted[v.indexOf(Math.min(...v))] + 1}`);
  }
  const area = await boxOf(p.locator('.b-rf .b-canvas > svg')); await p.mouse.move(area.x + area.width * .5, area.y + area.height * .3); const read = await p.locator('.b-rf .b-cursor-box').innerText(), at = Number(/([\d.]+) GHz/.exec(read)[1]), row = rows.find(r => Math.abs(r[0] - at) < 1e-6);
  assert.ok(read.includes('最大　' + row[2]) && read.includes('最小　' + row[5]), read); const edge = await p.locator('.b-rf .b-cursor-dot').first().boundingBox(); await p.mouse.move(edge.x + 5, edge.y + 5); await p.mouse.down(); await p.mouse.up(); assert.equal(await p.locator('.b-judged .b-tab[aria-pressed=true]').count(), 1); await shot('p_lit');
  assert.equal(await p.locator('.b-judged .b-tab[aria-pressed=true] span').innerText(), row[2]);
  pass('every point of the two edges names its file, on screen and in the table; doubtful points take no part');
  await button('畫成曲線圖').click(); await p.locator('.w-win.on .b-canvas > svg').waitFor(); await shot('p_chart');
  }
  assert.deepEqual(errors, []);
  await b.close(); console.log('PASS bench chart and table');
})().catch(e => { console.error(e); process.exit(1); });
