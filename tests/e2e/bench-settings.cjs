// Chart settings found by name, formats, mixed imports and analyses drawn as charts, on the delivered product file.
// Run after `npm run build`: node tests/e2e/bench-settings.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..'), url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href, pass = n => console.log('PASS', n);
const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
// A 0.6 ns line with a constant 3 dB reflection whose last digit flickers.
const net = file('line.s2p', ['# GHz S DB R 50', ...Array.from({ length: 201 }, (_, i) => { const f = 1 + i * .04, a = ((-216 * f) % 360 + 540) % 360 - 180; return [f, (-3 + (i % 3 - 1) * 5e-7).toFixed(7), a, -1 - i * .05, a, -1 - i * .05, a, -3, a].join(' '); })].join('\n'));
const table = file('iv.csv', 'Vd (V),Id (mA),gm (mS)\n' + Array.from({ length: 30 }, (_, i) => [i / 10, i * 2, i * .3].join()).join('\n'));

// 8.2 nH in series, with 90 fF across it.
const coil = file('coil.s2p', ['# Hz S RI R 50', ...Array.from({ length: 150 }, (_, i) => { const f = (i + 1) * 4e7, w = 2 * Math.PI * f, a = 1 - w * w * 8.2e-9 * 9e-14, c = w * 9e-14 * 1.2, q = a * a + c * c, r = 1.2 / q, x = (w * 8.2e-9 * a - 1.2 * c) / q, d = (r + 100) ** 2 + x * x, t = [100 * (r + 100) / d, -100 * x / d]; return [f, 1 - t[0], -t[1], ...t, ...t, 1 - t[0], -t[1]].join(' '); })].join('\n'));

(async () => {
  const b = await engine.launch(), errors = [];
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(String(e)));
  const props = p.locator('.b-chart .b-props'), stage = p.locator('.b-stage'), button = (n, scope = p) => scope.getByRole('button', { name: n, exact: true }), field = n => props.getByLabel(n, { exact: true }), nav = n => p.locator('.b-nav').getByText(n, { exact: true }).click(), here = () => p.locator('.b-nav [aria-current]').innerText();
  const axis = k => stage.locator(`[data-axis-title="${k}"]`).allTextContents(), find = async t => { await p.keyboard.press('Control+k'); await p.locator('.b-search input').fill(t); await p.keyboard.press('Enter'); }, focused = () => p.evaluate(() => document.activeElement?.getAttribute('aria-label'));

  // A measurement and a table together: the measurement is drawn, the table waits in the open list.
  await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#file').setInputFiles([net, table]); await stage.locator('svg').first().waitFor();
  assert.equal(await here(), '圖表'); assert.ok(await p.locator('.b-chart .b-file').filter({ hasText: 'iv' }).isVisible()); await button('收合資料').click();
  pass('a measurement and a table imported together give a chart');

  for (const [words, label] of [['群延遲', '格式'], ['圖例', '圖例'], ['誤差棒', '誤差'], ['符號', '資料點'], ['error bar', '誤差'], ['legend', '圖例']]) { await find(words); assert.equal(await focused(), label, words); }
  await find('參考線'); assert.ok(await button('加一條參考線', props).isVisible());
  pass('chart settings are found by name');

  // The other quantity goes to its own axis; when both curves have it they share one again.
  await props.locator('.b-props-head').getByText('曲線', { exact: true }).click(); const curve = n => props.locator('.b-curve').nth(n).click();
  await curve(0); await field('格式').selectOption('group-delay'); assert.equal(await field('格式').inputValue(), 'group-delay'); assert.equal(await field('Y 軸').inputValue(), 'right'); assert.deepEqual(await axis('right'), ['群延遲 (ns)']);
  assert.ok((await stage.locator("text").allTextContents()).includes('0.6'), 'nanoseconds'); await curve(1); await field('格式').selectOption('group-delay'); assert.deepEqual(await axis('right'), []); assert.deepEqual(await axis('left'), ['群延遲 (ns)']);
  await field('格式').selectOption('db'); assert.deepEqual([await axis('left'), await axis('right')], [['群延遲 (ns)'], ['幅度 (dB)']]); await field('格式').selectOption('group-delay');
  await field('格式').selectOption('re'); await curve(0); await field('格式').selectOption('im'); assert.deepEqual(await axis('left'), ['虛部、實部']);
  pass('a format moves a curve to the right axis by itself');

  // A standing wave ratio exists for a reflection only.
  await field('資料').selectOption('0,0'); await field('格式').selectOption('vswr'); assert.ok([...await axis('left'), ...await axis('right')].includes('駐波比')); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'vswr.png') }); await field('資料').selectOption('1,0'); assert.equal(await field('格式').inputValue(), 'db'); assert.equal(await field('格式').locator('option[value=vswr]').count(), 0);
  pass('standing wave ratio of a reflection');

  // Every number of a nearly constant reading is on the sheet and clear of the axis name.
  await field('資料').selectOption('0,0'); await field('格式').selectOption('db'); await curve(1); await button('移除這條', props).click();
  const clear = async () => stage.locator('svg').first().evaluate(svg => { 
    // Where the strokes are: Firefox counts the line height of the font, which for Chinese is far more.
    const ink = t => { if (t.children.length) return t.getBoundingClientRect(); const c = getComputedStyle(t), q = t.getBBox(), m = t.getScreenCTM(), y = Number(t.getAttribute('y') ?? 0); pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; const k = pen.measureText(t.textContent), at = [[q.x, y - k.actualBoundingBoxAscent], [q.x + q.width, y + k.actualBoundingBoxDescent]].map(([x, v]) => new DOMPoint(x, v).matrixTransform(m)), xs = at.map(v => v.x), ys = at.map(v => v.y); return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }; };
    const sheet = svg.getBoundingClientRect(), pen = document.createElement('canvas').getContext('2d'), all = [...svg.querySelectorAll('text')].map(t => ({ t, b: ink(t) })), hit = (a, b) => a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5, out = []; for (const [i, { t, b }] of all.entries()) { if (b.left < sheet.left - .5 || b.right > sheet.right + .5 || b.top < sheet.top - .5 || b.bottom > sheet.bottom + .5) out.push(t.textContent + ' is cut'); for (const o of all.slice(i + 1)) if (hit(b, o.b)) out.push(`${t.textContent} on ${o.t.textContent}`); } return out; });
  assert.deepEqual(await clear(), []); await props.locator('.b-props-head').getByText('外觀', { exact: true }).click(); await field('圖表類型').selectOption('polar'); assert.deepEqual(await clear(), []); await button('樣式').click(); assert.deepEqual(await clear(), [], 'full size'); await button('樣式').click(); await field('圖表類型').selectOption('xy');
  pass('numbers of the axes and of a polar chart stay readable');

  await button('加一條參考線', props).click(); await field('參考線 1 的位置').fill('-10'); await p.keyboard.press('Enter'); assert.equal(await stage.locator('path[stroke-dasharray="5 4"]').count(), 1); await field('參考線 1 的軸').selectOption('x'); await button('移除參考線 1', props).click(); assert.equal(await stage.locator('path[stroke-dasharray="5 4"]').count(), 0);
  const frame = () => stage.locator('[data-legend] rect').first(); const before = await frame().getAttribute('stroke'); await button('外框', props).click(); assert.notEqual(await frame().getAttribute('stroke'), before); await button('底色', props).click(); assert.equal(await frame().getAttribute('fill-opacity'), '0');
  await field('名稱字體').selectOption('times'); assert.match(await stage.locator('[data-axis-title="left"]').getAttribute('font-family'), /Times/); await field('名稱字體').selectOption(''); assert.equal(await stage.locator('[data-axis-title="left"]').getAttribute('font-family'), null);
  pass('reference lines, the look of the legend and the font of names can be set');

  // The picture of an analysis as a chart of the project.
  await nav('分析'); await p.locator('#file').setInputFiles([coil]); await p.waitForFunction(() => /已解析/.test(document.querySelector('#status').textContent) && !document.querySelector('#bench').inert);
  for (const [tool, name] of [['時域', 'line 時域'], ['濾波器指標', 'line 濾波器指標'], ['元件模型', 'coil 元件模型'], ['線路尺寸', '線路尺寸'], ['規格判定', 'line 規格判定']]) {
    await nav('分析'); if (await button('全部分析').isVisible()) await button('全部分析').click(); await button(tool, p.locator('.b-home')).click(); if (tool === '元件模型') { await p.locator('.b-tool-own .b-field').click(); await p.locator('.b-pick').filter({ hasText: 'coil' }).click(); } await button('畫成圖表', p.locator('.b-tool-own')).click(); await p.locator('.b-chart .b-tabs [aria-pressed="true"]').getByText(name, { exact: true }).waitFor(); assert.equal(await here(), '圖表'); assert.ok(await stage.locator('svg path').count() > 2, tool);
  }
  await nav('分析'); if (await button('全部分析').isVisible()) await button('全部分析').click(); await button('穩定度', p.locator('.b-home')).click(); assert.equal(await button('畫成圖表', p.locator('.b-tool-own')).count(), 1, 'one button, not two');
  pass('analyses are drawn as charts');
  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench settings');
})().catch(e => { console.error(e); process.exit(1); });
