// Chart settings, markers and curve operations, on the delivered product file. Run after `npm run build`: node tests/e2e/bench-chart.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { TOOLS, analysis, choose, details, section, styled, tool, unfold } = require('./product.cjs');
const { boxOf, engine, kind } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..'), url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href, pass = n => console.log('PASS', n);
// A band-pass around `centre` GHz: S21 falls 3 dB at ±0.8 GHz, S11 has its dip in the middle.
const filter = (name, centre) => { const out = ['# GHz S DB R 50']; for (let i = 0; i <= 400; i++) { const f = 1 + i * .02, d = (f - centre) / .8, t = -10 * Math.log10(1 + d ** 6) - 1, r = -1 - 20 / (1 + d * d), a = ((-216 * f) % 360 + 540) % 360 - 180; out.push([f, r, a / 2, t, a, t, a, r, a / 2].map(v => v.toFixed(9)).join(' ')); } return { name, mimeType: 'text/plain', buffer: Buffer.from(out.join('\n') + '\n') }; };

(async () => {
  const b = await engine.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const props = p.locator('.b-chart .b-props'), button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), nav = n => p.locator('.b-nav').getByText(n, { exact: true }).click(), item = name => p.getByRole('menuitem', { name }).click();
  const tab = n => props.locator('.b-props-head').getByText(n, { exact: true }).click(), field = (n, scope = props) => scope.getByLabel(n, { exact: true }), set = async (n, v, scope = props) => { await (await unfold(field(n, scope))).fill(v); await p.keyboard.press('Enter'); }, stage = p.locator('.b-stage .b-canvas > svg'), shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  const save = async click => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };
  const chart = n => p.locator('.w-stat .b-tabs').locator('[data-k^="p:"]').getByText(n, { exact: true }).click(), row = n => props.locator('.b-row').filter({ has: p.getByText(n, { exact: true }) }), near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
  await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#file').setInputFiles([filter('low.s2p', 4), filter('high.s2p', 6)]); await p.locator('.b-stage svg').first().waitFor();
  await p.waitForFunction(() => document.querySelector('.b-stage .b-canvas > svg').textContent.includes('S21 high')); // two files at once are drawn together
  // From here on, one chart each.
  await p.keyboard.press('Control+z'); for (const n of ['low', 'high']) { await p.locator('.b-chart .b-file').filter({ hasText: n }).click({ button: 'right' }); await item('畫成新曲線圖'); } await chart('low'); await details(p);

  // Axes: log scale, ticks, one X range for both charts.
  const labels = () => stage.locator('text').allTextContents(); const axis = n => section(p, n); await axis('X 軸'); await button('對數', props).first().click(); assert.equal(await button('對數', props).first().getAttribute('aria-pressed'), 'true'); await p.keyboard.press('Control+z'); await p.waitForFunction(() => document.querySelector('.b-chart .b-flag[aria-pressed]') && ![...document.querySelectorAll('.b-chart .b-props .b-flag')].some(n => n.textContent === '對數' && n.getAttribute('aria-pressed') === 'true'));
  await axis('Y 軸'); await field('Y 軸下限').fill('-30'); await p.keyboard.press('Enter'); await button('對數', props).click(); assert.equal(await field('Y 軸下限').inputValue(), '', 'a log axis cannot start below zero'); await button('對數', props).click(); await axis('X 軸');
  await field('X 軸主刻度線').selectOption('out'); assert.equal(await field('X 軸主刻度線').inputValue(), 'out');
  const rare = async n => { await unfold(props.locator('details').last()); await button(n, props).click(); }, linked = () => rare('和其他 1 張圖用同一段 X'); await linked(); await set('X 軸下限', '2'); await chart('high'); assert.equal(await field('X 軸下限').inputValue(), '2', 'the other chart follows'); await linked(); await set('X 軸下限', '1'); await chart('low'); assert.equal(await field('X 軸下限').inputValue(), '2', 'and no longer does'); await set('X 軸下限', '1');
  pass('log axes, ticks and a shared X range');

  // How an axis is drawn: distance and form of its numbers, direction, a part left out.
  const under = () => stage.locator('[data-plot-edit="x"] text').allTextContents().then(v => v.filter(t => /^\d/.test(t))), beside = async () => (await stage.locator('[data-plot-edit="left"] text').allTextContents()).filter(t => /^-?\d/.test(t));
  await set('X 軸主刻度間距', '2'); await set('X 軸下限', '2'); await set('X 軸上限', '8'); await field('X 軸數字格式').selectOption('fixed1'); assert.deepEqual(await under(), ['2.0', '4.0', '6.0', '8.0']);
  await button('反向', props).first().click(); assert.deepEqual(await under(), ['2.0', '4.0', '6.0', '8.0']); { const x = await stage.locator('[data-plot-edit="x"] text').evaluateAll(n => n.filter(t => /^\d/.test(t.textContent)).map(t => t.getBoundingClientRect().x)); assert.ok(x[0] > x[3], 'from high to low'); }
  { // The cursor reads what is drawn there, and the wheel keeps the value below the pointer.
    const at = await boxOf(stage.locator('[data-plot-edit="x"] text').filter({ hasText: '6.0' })), frame = await stage.boundingBox(), x = at.x + at.width / 2, y = frame.y + frame.height / 2, read = async () => Number(await p.evaluate(() => document.querySelector('.b-chart .b-canvas').dataset.readerX));
    await p.mouse.move(x - 3, y); await p.mouse.move(x, y); await p.waitForFunction(() => document.querySelector('.b-chart .b-canvas').dataset.readerX); near(await read(), 6, .021); await p.mouse.wheel(0, -300); await p.waitForFunction(() => document.querySelector('[aria-label="X 軸下限"]').value !== '2'); await p.mouse.move(x - 3, y); await p.mouse.move(x, y); await p.waitForFunction(() => document.querySelector('.b-chart .b-canvas').dataset.readerX); near(await read(), 6, .021); await tool(p, '看全部').click();
  }
  assert.equal(await button('反向', props).first().getAttribute('aria-pressed'), 'true', 'seeing all keeps the direction'); await button('反向', props).first().click();
  await axis('Y 軸'); await rare('省略中間一段'); assert.equal(await stage.locator('[data-axis-break]').count(), 1); await set('Y 軸省略起點', '-35'); await set('Y 軸省略終點', '-15'); assert.deepEqual([await field('Y 軸省略起點').inputValue(), await field('Y 軸省略終點').inputValue()], ['-35', '-15']); for (const v of await beside()) assert.ok(!(Number(v) > -35 && Number(v) < -15), v); await set('Y 軸省略終點', '500'); assert.equal(await field('Y 軸省略終點').inputValue(), '-15'); await shot('chart-axes');
  await button('Y 軸不省略', props).click(); assert.equal(await stage.locator('[data-axis-break]').count(), 0); await axis('X 軸'); await set('X 軸主刻度間距', ''); await field('X 軸數字格式').selectOption('');
  pass('steps and form of the numbers, a reversed axis and a broken one');

  // Like the axis settings of a spreadsheet: every distance, mark and grid line is the user's own.
  const gridline = async n => { await tool(p, '格線').click(); await p.getByRole('menuitemradio', { name: n }).click(); }, across = k => stage.locator(`[data-grid="${k}"]`), crossings = async k => (await across(k).getAttribute('d')).split('M').length - 1;
  await set('X 軸下限', '1'); await set('X 軸上限', '9'); await set('X 軸主刻度間距', '2'); await set('X 軸刻度起點', '1'); assert.deepEqual(await under(), ['1', '3', '5', '7', '9'], 'counted from the start that was typed');
  await set('X 軸次刻度間距', '0.5'); await axis('格線與外框'); await field('X 軸主格線').click(); assert.equal(await crossings('x-major'), 5); await field('X 軸次格線').click(); assert.equal(await crossings('x-minor'), 12);
  await styled(p, 'X 軸次格線', async (at, put) => { await at('X 軸次格線點線').click(); await put('X 軸次格線粗細', '0.4'); }); await styled(p, 'X 軸主格線', async (at, put) => { await at('X 軸主格線顏色').evaluate(e => { e.value = '#8899aa'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await put('X 軸主格線粗細', '1.5'); });
  assert.deepEqual(await across('x-major').evaluate(e => [e.getAttribute('stroke'), e.getAttribute('stroke-width')]), ['#8899aa', '1.5']); assert.deepEqual(await across('x-minor').evaluate(e => [e.getAttribute('stroke-dasharray'), e.getAttribute('stroke-width')]), ['1 3', '0.4']); assert.equal(await across('left-major').count(), 0, 'the other axis has settings of its own');
  await styled(p, 'X 軸主格線', async (at, put) => { await put('X 軸主格線線段長', '7'); await put('X 軸主格線間隔長', '2.5'); await put('X 軸主格線粗細', '50'); }); assert.deepEqual(await across('x-major').evaluate(e => [e.getAttribute('stroke-dasharray'), e.getAttribute('stroke-width')]), ['7 2.5', '1.5'], 'strokes and gaps are typed in; a thickness out of reach is refused');
  await axis('X 軸'); await set('X 軸主刻度間距', '0.00001'); assert.equal(await field('X 軸主刻度間距').inputValue(), '2', 'a distance that cannot be drawn is refused'); await shot('chart-grid');
  await gridline('主要水平格線'); assert.equal(await across('left-major').count(), 1); await axis('格線與外框'); assert.equal(await field('Y 軸主格線').getAttribute('aria-pressed'), 'true'); await choose(field('外框'), 'half'); await styled(p, '外框', (_, put) => put('外框粗細', '2')); await shot('chart-grid-y'); await choose(field('外框'), 'box');
  await gridline('主要水平格線'); await field('X 軸次格線').click(); await field('X 軸主格線').click(); await axis('X 軸'); for (const n of ['主刻度間距', '次刻度間距', '刻度起點', '下限', '上限']) await set('X 軸' + n, ''); assert.equal(await stage.locator('[data-grid]').count(), 0);
  pass('ticks, marks and grid lines of each axis are typed in and drawn as asked');

  // Magnified part: placed where it hides least, moved, removed.
  await section(p, '局部放大'); await button('加一個放大框', props).click(); assert.equal(await stage.locator('[data-inset]').count(), 1); await set('放大 1 起點', '3'); assert.equal(await field('放大 1 起點').inputValue(), '3'); await set('放大 1 終點', '2'); assert.deepEqual([await field('放大 1 起點').inputValue(), await field('放大 1 終點').inputValue()], ['3', '2'], 'the two ends may be typed in any order');
  await button('再加一個', props).click(); assert.equal(await stage.locator('[data-inset]').count(), 2); await button('移除放大 2').click(); assert.equal(await stage.locator('[data-inset]').count(), 1); 
  // It is dragged and sized on the chart, has a range of its own and shows the chosen curves.
  { const zoom = stage.locator('[data-inset]').first(), rect = () => boxOf(zoom.locator(':scope > rect').first()), drag = async (x, y, X, Y) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + X) / 2, (y + Y) / 2); await p.mouse.move(X, Y); await p.mouse.up(); }, a = await rect(); await drag(a.x + 9, a.y + 9, a.x + 29, a.y - 41); const m = await rect(); assert.ok(Math.abs(m.x - a.x - 20) < 2 && Math.abs(m.y - a.y + 50) < 2, 'moved'); assert.equal(await field('放大 1 位置').inputValue(), 'own');
    await drag(m.x + m.width - 3, m.y + m.height - 3, m.x + m.width - 53, m.y + m.height - 33); const c = await rect(); assert.ok(Math.abs(m.width - c.width - 50) < 3 && Math.abs(m.height - c.height - 30) < 3, 'sized'); await set('放大 1 Y 下限', '-12'); await set('放大 1 Y 上限', '0'); assert.deepEqual([await field('放大 1 Y 下限').inputValue(), await field('放大 1 Y 上限').inputValue()], ['-12', '0']);
    const strokes = () => zoom.locator('path[stroke-linejoin], path[d*="L"]').count(), both = await strokes(); await button('放大 1 的曲線', props).click(); await p.locator('.b-look .b-pick').first().click(); await p.keyboard.press('Escape'); assert.ok(await strokes() < both, 'one curve'); assert.equal(await button('放大 1 的曲線', props).innerText(), '1 條'); }
  await shot('chart-look'); await button('移除放大 1').click();
  pass('parts of a chart are magnified in its corners');

  // Markers: extremes, a level, moving one, differences, file.
  await tab('標記'); await field('標記的曲線').selectOption({ label: 'S21 low' }); await button('標最高點').click(); near(Number(await field('M1 的位置').inputValue()), 4, .021); await set('目標值', '-4.0103'); const marks = props.locator('.b-mark'); assert.equal(await marks.count(), 3); near(Number(await field('M2 的位置').inputValue()), 3.2, .021); near(Number(await field('M3 的位置').inputValue()), 4.8, .021);
  await field('比較對象').selectOption('2'); assert.match(await marks.nth(2).innerText(), /差 \+1\.6 GHz/); await set('M3 的位置', '6'); near(Number(await field('M3 的位置').inputValue()), 6, 1e-9); await field('標記旁的文字').selectOption('xy'); assert.ok((await stage.locator('text').allTextContents()).some(t => /^M1　4 GHz, .1 dB$/.test(t)), 'the values stand at the marker'); await styled(p, '標記', at => at('方').click()); await field('標記旁的文字').selectOption('name'); await shot('chart-marks');
  const list = await save(() => button('CSV 數據', props).click()); assert.match(list.text, /"M1","S21 low",4,/); assert.equal(await stage.locator('text').filter({ hasText: /^M[123]$/ }).count(), 3);
  { // Chrome drops the eleventh download within a second without a word; every file still has to arrive.
    const got = [], take = d => got.push(d.suggestedFilename()); p.on('download', take);
    await button('CSV 數據', props).evaluate(b => { for (let i = 0; i < 24; i++) b.click(); });
    for (let i = 0; i < 60 && got.length < 24; i++) await p.waitForTimeout(100);
    p.off('download', take); assert.equal(got.length, 24);
  }
  await button('移除 M1').click(); assert.equal(await marks.count(), 2); await button('全部移除').click(); assert.equal(await marks.count(), 0);
  pass('markers find extremes and levels, compare, move and export');

  // A curve goes to the other chart; a look is kept and given to it.
  await tab('曲線'); await button('放到別張圖').click(); await item('複製到「high」'); await chart('high'); assert.equal(await props.locator('.b-curve').count(), 3); await p.keyboard.press('Control+z'); await p.waitForFunction(() => document.querySelectorAll('.b-chart .b-props .b-curve').length === 2);
  await chart('low'); await tab('曲線'); if (!await field('線條樣式').count()) await props.locator('.b-curve').first().click(); await tab('外觀'); await axis('圖'); await styled(p, '配色', async at => { await at('第 1 條的顏色').evaluate(e => { e.value = '#112233'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await at('配色名稱').fill('實驗室'); await p.locator('.b-look').getByText('存成配色', { exact: true }).click(); await p.locator('.b-look').waitFor({ state: 'detached' }); await props.getByRole('button', { name: '配色樣式', exact: true }).click(); }); assert.equal(await field('配色').inputValue(), 'my:實驗室'); await field('配色').selectOption('bench'); await field('配色').selectOption('my:實驗室'); assert.ok(await stage.locator('path[stroke="#112233"]').count(), 'a palette of the user'); await tab('曲線'); await styled(p, '線條', at => at('點虛線').click()); await tab('外觀'); await axis('格線與外框'); await button('X 軸主格線', props).click(); await button('我的樣式').click(); await p.locator('.b-styles input').fill('報告'); await button('存目前的樣式').click(); await button('其他 1 張直角座標圖也用這個樣式').click(); await chart('high'); assert.ok(await p.locator('.b-chart svg [stroke-dasharray]').evaluateAll(n => n.some(e => e.getAttribute('stroke-dasharray').replace(/,/g, ' ') === '8 3 1 3')), 'curves look alike too'); assert.equal(await button('X 軸主格線', props).getAttribute('aria-pressed'), 'true');
  await button('X 軸主格線', props).click(); await button('我的樣式').click(); await button('報告').click(); assert.equal(await button('X 軸主格線', props).getAttribute('aria-pressed'), 'true'); await button('我的樣式').click(); await button('刪除樣式 報告').click(); assert.match(await p.locator('.b-styles').innerText(), /還沒有存過/); await p.keyboard.press('Escape');
  pass('curves move between charts and looks are kept and shared');

  // Two charts on one sheet, as vector.
  await tab('檔案'); for (const n of ['low', 'high']) await props.locator('.b-curve').filter({ hasText: n }).click(); assert.equal(await p.locator('.b-combine svg svg').count(), 2); await set('圖的間隔', '10'); { const at = () => p.locator('.b-combine > svg > svg').evaluateAll(n => n.map(e => ['x', 'width'].map(k => Number(e.getAttribute(k))))), v = await at(); near(v[1][0] - v[0][0] - v[0][1], 10, .01); await field('加大的圖').selectOption({ index: 1 }); const w = await at(); near(w[0][1], 85, .01); near(w[1][1], v[1][1], .01); } await shot('chart-combine'); await field('檔案格式').selectOption('svg'); const sheet = await save(() => button('輸出組圖').click());
  assert.match(sheet.name, /組圖\.svg$/); assert.match(sheet.text, /\(a\)/); assert.match(sheet.text, /\(b\)/); assert.match(sheet.text, /^<svg [^>]*width="85mm"/); const ids = [...sheet.text.matchAll(/ id="([^"]+)"/g)].map(m => m[1]); assert.equal(new Set(ids).size, ids.length, 'the panels do not share clip shapes');
  await field('排成').selectOption('1'); await p.evaluate(() => { window.print = () => { window.printed = true; }; }); await field('檔案格式').selectOption('pdf'); await button('輸出組圖').click(); assert.ok(await p.evaluate(() => window.printed)); if (kind === 'chromium') { const pdf = (await p.pdf({ preferCSSPageSize: true })).toString('latin1'); assert.equal(pdf.match(/\/Type\s*\/Page\b/g).length, 1); } await p.evaluate(() => dispatchEvent(new Event('afterprint'))); await button('清除', props).click();
  pass('several charts become one lettered sheet, as SVG and PDF');

  // Round charts.
  await tab('外觀'); await section(p, '圖'); await choose(field('曲線圖類型'), 'smith'); await section(p, '格線'); const lines = () => stage.locator('path').count(); await field('格線疏密').selectOption('basic'); const few = await lines(); await field('格線疏密').selectOption('dense'); assert.ok(await lines() > few); await tab('標記'); await set('加標記的位置', '6'); assert.match(await props.locator('.b-mark').innerText(), /dB/); await shot('chart-smith');
  await field('標記的曲線').selectOption({ label: 'S11 high' }); await set('加標記的位置', '6'); assert.match(await props.locator('.b-mark').nth(1).innerText(), /Z = .* j.* Ω/); await tab('外觀'); await section(p, '圖'); await choose(field('曲線圖類型'), 'polar'); await section(p, '格線'); await set('圈數', '4'); await section(p, '圖'); await choose(field('曲線圖類型'), 'xy');
  pass('Smith and polar charts have their own grid and marker values');

  // Charts of one file shown with another one.
  await p.locator('.b-chart .b-file').filter({ hasText: 'high' }).click({ button: 'right' }); await item('曲線圖改用別的檔案'); await item('low'); await chart('high'); await tab('標記'); await field('標記的曲線').selectOption({ index: 0 }); await button('全部移除').click(); await button('標最高點').click(); near(Number(await field('M1 的位置').inputValue()), 4, .021); await p.keyboard.press('Control+z');
  pass('a chart is pointed at another file');

  // Symbols: a long sweep starts with twenty, and shape, size, number and hollow show on the chart and in the project.
  await chart('low'); await tab('曲線'); await props.locator('.b-curve').first().click(); const dots = () => stage.locator('[data-point-symbols]').first(), many = () => dots().getAttribute('data-point-symbols');
  assert.equal(await field('符號樣式').count(), 0); await choose(field('資料點'), 'both'); assert.equal(await field('顯示幾個').inputValue(), '20'); assert.equal(await many(), '20');
  await set('顯示幾個', '7'); assert.equal(await many(), '7'); await set('顯示幾個', ''); assert.equal(await many(), '401'); await set('顯示幾個', '0'); assert.equal(await many(), '401', 'nothing changes for a number that cannot be'); await set('顯示幾個', '12');
  await styled(p, '符號', async (at, put) => { await at('三角').click(); await put('符號大小', '5'); await p.locator('.b-look').getByText('空心', { exact: true }).click(); }); assert.equal(await dots().getAttribute('fill'), '#ffffff'); assert.equal(await dots().locator('path').count(), 12); await shot('chart-symbols');
  await styled(p, '符號', async at => { await at('符號填色').evaluate(e => { e.value = '#ffcc00'; e.dispatchEvent(new Event('change', { bubbles: true })); }); }); assert.equal(await dots().getAttribute('fill'), '#ffcc00', 'inside and edge have colours of their own'); await styled(p, '符號', async at => { await at('十字').click(); assert.equal(await at('符號填色').count(), 0); }); assert.equal(await dots().getAttribute('fill'), 'none'); await choose(field('資料點'), 'line'); assert.equal(await stage.locator('[data-point-symbols]').count(), 0); assert.equal(await field('符號樣式').count(), 0);
  await tab('檔案'); pass('symbols have a shape, a size and a number');

  // Curve operations, reached from the data page and by name.
  if (TOOLS) {
  await p.locator('.b-chart .b-file').filter({ hasText: 'low' }).dblclick(); await tool(p, '曲線處理').click(); const own = p.locator('.b-tool-own'), pick = (n, v) => field(n, own).selectOption(v), value = async n => Number((await own.locator('.b-value').filter({ has: p.getByText(n, { exact: true }) }).locator('b').innerText()).replace('−', '-')), title = () => own.locator('h1').innerText();
  await pick('檔案', { label: 'low' }); await pick('要做什麼', 'width'); near(await value('帶寬'), 1.6, .01); near(await value('中心'), 4, .001); await set('數值', '-5', own); assert.equal(await field('數值', own).inputValue(), '3', 'a drop is positive'); await shot('curve-width');
  await pick('要做什麼', 'delay'); near(await value('延遲'), 600, .01); await pick('要做什麼', 'peaks'); await pick('參數', '0,0'); await pick('要找', '1'); assert.equal(await title(), '1 個谷'); near(await value('最低處'), 4, .001); assert.match((await save(() => button('輸出表格', own).click())).text, /深度/);
  await pick('參數', '1,0'); await pick('要做什麼', 'math'); await pick('檔案 B', { label: 'low' }); await pick('參數 B', '1,0'); assert.equal(await value('最大'), 0); await pick('檔案 B', { label: 'high' }); await pick('要做什麼', 'error'); near(await value('交點'), 5, .001); assert.match(await title(), /超出/); await shot('curve-error');
  for (const op of ['smooth', 'slope', 'stats', 'integral', 'baseline', 'resample', 'spectrum']) { await pick('要做什麼', op); assert.doesNotMatch(await title(), /還不能/, op); }
  // The same for every file: a line of numbers each, a table of the project, one chart with all of them.
  await pick('檔案', { label: 'low' }); await pick('要做什麼', 'width'); await set('數值', '3', own); await button('其他 1 個檔案也照樣處理').click(); const each = own.locator('.b-fit-files tbody tr'); assert.equal(await each.count(), 2); assert.match(await each.nth(1).innerText(), /^high\s+1\.(59|6)/); const wide = await save(() => own.locator('.b-fit-files').getByText('輸出表格').click()); assert.match(wide.text, /檔案,帶寬/); assert.match(wide.text, /\nhigh,/);
  await button('做成專案表格').click(); await p.waitForFunction(() => /已放進檔案清單/.test(document.getElementById('status').textContent)); await shot('curve-batch');
  await pick('要做什麼', 'smooth'); await pick('畫在哪張圖', ''); await button('全部加到曲線圖').click(); await p.locator('.w-stat .b-tabs').getByText('平滑', { exact: true }).waitFor(); await p.waitForFunction(() => { const t = document.querySelector('.w-win.on .b-stage svg')?.textContent ?? ''; return t.includes('low') && t.includes('high'); }); await shot('curve-together'); await analysis(p, '曲線處理'); await pick('檔案', { label: 'low' }); await pick('要做什麼', 'smooth'); await button('加到曲線圖').click(); await p.locator('.w-stat .b-tabs').getByText('low 平滑').waitFor(); assert.ok(await stage.locator('path').count() > 2);
  { // A result goes into a chart that is there, on its axis and in a colour of its own.
    await chart('low'); await tab('曲線'); const n = await props.locator('.b-curve').count(); await analysis(p, '曲線處理'); await pick('檔案', { label: 'low' }); await pick('要做什麼', 'smooth'); await field('畫在哪張圖', own).selectOption({ label: '加進「low」' }); await button('加到曲線圖').click(); await p.waitForFunction(n => document.querySelectorAll('.b-chart .b-props .b-curve').length === n + 1, n);
    assert.match(await props.locator('.b-curve').last().innerText(), /平滑/); const inks = await props.locator('.b-curve .b-swatch').evaluateAll(v => v.map(e => getComputedStyle(e).backgroundColor)); assert.equal(new Set(inks).size, inks.length, inks.join()); await p.keyboard.press('Control+z'); await shot('chart-joined');
  }
  await p.keyboard.press('Control+k'); await p.locator('.b-search input').fill('頻譜'); await p.keyboard.press('Enter'); assert.equal(await title(), '頻譜');
  pass('curve operations give the numbers they were made from');
  }
  { // A press on the picture shows the settings of what was pressed, also with the settings closed; a curve less, and the axes fit the others.
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(String(e))); await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#file').setInputFiles([filter('low.s2p', 4)]); await p.locator('.b-stage svg').first().waitFor();
    const props = p.locator('.b-chart .b-props'), button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), tab = n => props.locator('.b-props-head').getByText(n, { exact: true }).click(), stage = p.locator('.b-stage .b-canvas > svg'), axis = n => section(p, n);
    const open = () => props.locator('.b-sec.on .b-sec-name').innerText(), press = async at => { const r = await boxOf(at); await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); }, shut = () => button('關閉曲線圖細節').click();
    assert.ok(await p.evaluate(async () => { const q = () => document.querySelector('.b-stage .b-canvas > svg'), was = q(); dispatchEvent(new Event('resize')); document.querySelector('.w-mdi').style.paddingRight = '0.5px'; await new Promise(d => setTimeout(d, 300)); document.querySelector('.w-mdi').style.paddingRight = ''; await new Promise(d => setTimeout(d, 200)); return q() === was; }), 'a chart that did not change is not drawn again, so a press on it is not lost');
    for (const [at, name] of [['[data-plot-edit="x"]', 'X 軸'], ['[data-plot-edit="left"]', 'Y 軸'], ['[data-legend] text', '圖例']]) { await press(stage.locator(at).last()); await props.waitFor(); assert.equal(await open(), name); await shut(); await p.waitForTimeout(400); /* the chart takes the room back */ }
    const f = await stage.locator('[data-plot-curve] path').first().evaluate(e => { const q = e.getPointAtLength(e.getTotalLength() * .3).matrixTransform(e.getScreenCTM()); return [q.x, q.y]; }); await p.mouse.click(...f); await props.waitFor(); assert.equal(await props.locator('.b-props-head .b-tab[aria-pressed="true"]').innerText(), '曲線'); await shut();
    const names = async () => (await stage.locator('[data-plot-edit="left"] text').allTextContents()).join(), whole = await names(), r = await boxOf(stage); await p.mouse.move(r.x + r.width * .5, r.y + r.height * .5); await p.mouse.wheel(0, -400); await p.waitForFunction(was => [...document.querySelectorAll('.b-stage [data-plot-edit="left"] text')].map(n => n.textContent).join() !== was, whole); const near = await names();
    await details(p); await tab('曲線'); const n = await props.locator('.b-curve').count(); await button('移除這條', props).click(); assert.equal(await props.locator('.b-curve').count(), n - 1); assert.notEqual(await names(), near); await tab('外觀'); await axis('Y 軸'); assert.equal(await props.getByLabel('Y 軸下限', { exact: true }).inputValue(), '', 'the zoom is gone with the curve'); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'chart-press.png') }); await p.context().close();
  }
  pass('pressing the picture opens the settings; the axes fit what is left');
  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
