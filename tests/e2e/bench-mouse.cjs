// What a hand on the mouse expects of charts, tables, calibration, analyses and drawings, on the delivered product file.
// Run after `npm run build`: node tests/e2e/bench-mouse.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { PAGE, TOOLS, go, table, tool } = require('./product.cjs');
const { boxOf, engine } = require('../support/browser.cjs');

const pass = n => console.log('PASS', n), plain = t => t.replace(/−/g, '-');
const text = shift => { const out = ['# GHz S DB R 50']; for (let i = 1; i <= 201; i++) { const f = i * .05, d = f - 4 * shift; out.push([f.toFixed(2), -1 - 20 / (1 + d * d), 10, -1 - d * d / 3, 20, -1 - d * d / 3, 20, -1 - 20 / (1 + d * d), 10].join(' ')); } return out.join('\n'); };
const file = (name, shift) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text(shift)) });

(async () => {
  const b = await engine.launch(), errors = [], p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(String(e)));
  const shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); }, item = name => p.getByRole('menuitem', { name }), center = async l => { const r = await boxOf(l); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const drag = async (from, to, hold) => { await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 }); await p.mouse.move(...to, { steps: 3 }); if (hold) await hold(); await p.mouse.up(); };
  // Files let go over a place, as they come from a folder.
  const drop = (l, at, files) => l.evaluate((n, [at, files]) => { const r = n.getBoundingClientRect(), dt = new DataTransfer(); for (const [name, text] of files) dt.items.add(new File([text], name)); for (const kind of ['dragover', 'drop']) n.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, clientX: r.x + r.width * at, clientY: r.y + r.height / 2, dataTransfer: dt })); }, [at, files]);
  await p.goto(PAGE); await p.locator('#bench').waitFor();

  // ---- charts
  const svg = p.locator('.b-stage .b-canvas > svg').first(), curves = () => svg.locator('[data-legend] text').allTextContents(), ticks = () => svg.locator('[data-plot-edit="x"] text').allTextContents(), seen = f => p.waitForFunction(f);
  const onCurve = (i, at) => svg.evaluate((s, [i, at]) => { const q = s.querySelector(`[data-plot-curve="${i}"] path`), a = q.getPointAtLength(q.getTotalLength() * at), m = q.getScreenCTM(); return [m.a * a.x + m.e, m.d * a.y + m.f]; }, [i, at]), cursor = q => p.mouse.move(...q).then(() => p.waitForTimeout(60)).then(() => p.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, q));
  await p.locator('#file').setInputFiles([file('dut-a.s2p', 1), file('dut-b.s2p', 1.2)]); await svg.waitFor(); await seen(() => document.querySelectorAll('.b-stage [data-legend] text').length === 4); await shot('m_two');
  assert.deepEqual(await curves(), ['S21 dut-a', 'S11 dut-a', 'S21 dut-b', 'S11 dut-b']); pass('two files at once are compared in one chart');

  const frame = await boxOf(svg), whole = await ticks(), x = frame.x + frame.width * .35, y = frame.y + frame.height * .3; await drag([x, y], [x + 200, y + 150]); await p.locator('.b-back').waitFor(); assert.notDeepEqual(await ticks(), whole); await shot('m_zoom');
  await p.locator('.b-back').click(); await p.locator('.b-back').waitFor({ state: 'hidden' }); assert.deepEqual(await ticks(), whole); pass('a box drawn with the mouse is what the chart shows; one press goes back');

  assert.equal(await cursor(await onCurve(0, .25)), 'pointer'); assert.equal(await cursor(await center(svg.locator('[data-axis-title="x"]'))), 'move'); pass('the pointer says what can be pressed');

  const typed = p.locator('.b-note-entry'); await p.mouse.dblclick(...await center(svg.locator('[data-axis-title="x"]'))); await typed.waitFor(); assert.equal(await typed.innerText(), '頻率 (GHz)'); await typed.fill('Freq (GHz)'); await p.keyboard.press('Enter'); await seen(() => document.querySelector('.b-stage [data-axis-title="x"]').textContent === 'Freq (GHz)');
  assert.equal(await p.evaluate(() => String(getSelection())), '', 'nothing is selected as on a web page'); assert.equal(await p.locator('.b-chart .b-props').isVisible(), false); pass('the name of an axis is written where it stands');

  await p.mouse.click(...await onCurve(1, .3)); await p.locator('.b-chart .b-props').waitFor(); await p.waitForTimeout(450);
  { const a = await boxOf(svg), q = await boxOf(p.locator('.b-chart .b-props')); assert.ok(a.x + a.width <= q.x + 2, 'the panel stands beside the chart, not on it'); } assert.ok(await p.locator('.b-pick-halo').count()); await shot('m_picked');
  await p.keyboard.press('Delete'); await seen(() => document.querySelectorAll('.b-stage [data-legend] text').length === 3); assert.deepEqual(await curves(), ['S21 dut-a', 'S21 dut-b', 'S11 dut-b']); await p.keyboard.press('Control+z'); await seen(() => document.querySelectorAll('.b-stage [data-legend] text').length === 4);
  await p.mouse.click(...await onCurve(0, .25), { button: 'right' }); await item('改顏色').click(); await p.getByRole('button', { name: '紫', exact: true }).click(); await seen(() => document.querySelector('.b-stage [data-plot-curve="0"] path').getAttribute('stroke').toLowerCase() !== '#1f5fa8'); pass('a curve is pressed, coloured and deleted on the chart');

  await p.locator('#file').setInputFiles([file('dut-c.s2p', 1.5)]); const list = p.locator('.b-chart .b-file').filter({ hasText: 'dut-c' }); await list.waitFor(); { const r = await boxOf(list), q = await boxOf(svg); await drag([r.x + 30, r.y + 12], [q.x + q.width / 2, q.y + q.height / 2], async () => { assert.ok(await p.locator('.b-carry').isVisible()); await shot('m_carry'); }); }
  await seen(() => document.querySelectorAll('.b-stage [data-legend] text').length === 6); await drop(svg, .5, [['dut-d.s2p', text(1.8)]]); await seen(() => document.querySelectorAll('.b-stage [data-legend] text').length === 8); pass('files are dropped on a chart, from the list and from outside');

  // ---- tables
  await p.locator('#file').setInputFiles([{ name: 'plan.csv', mimeType: 'text/csv', buffer: Buffer.from('n,a,b\n' + Array.from({ length: 40 }, (_, i) => `${i},${i * 7 % 11},`).join('\n')) }]); const cell = (r, c) => p.locator(`.w-win.on td[data-r="${r}"][data-c="${c}"]`), column = async (c, from, to) => { const out = []; for (let r = from; r <= to; r++) out.push(plain(await cell(r, c).innerText())); return out.join(); };
  await p.locator('.b-chart .b-file').filter({ hasText: 'plan' }).first().waitFor(); await table(p, 'plan'); const square = p.locator('.w-win.on .b-fill-dot'), pull = async (r, c, key) => { const to = await center(cell(r, c)); if (key) await p.keyboard.down(key); await drag(await center(square), to); if (key) await p.keyboard.up(key); await p.waitForTimeout(80); };
  await cell(0, 2).click(); for (const v of ['2', '4']) { await p.keyboard.type(v); await p.keyboard.press('Enter'); } await drag(await center(cell(0, 2)), await center(cell(1, 2))); await pull(7, 2); assert.equal(await column(2, 0, 8), '2,4,6,8,10,12,14,16,', 'two numbers go on in their step');
  await cell(7, 2).click(); await pull(9, 2); assert.equal(await column(2, 7, 9), '16,16,16', 'one number is copied'); await pull(11, 2, 'Control'); await cell(12, 2).click(); await p.keyboard.type('=A13*2'); await p.keyboard.press('Enter'); await cell(12, 2).click(); await pull(15, 2); assert.equal(await column(2, 12, 16), '24,26,28,30,', 'a formula moves along');
  await cell(15, 2).click(); await square.dblclick(); await p.keyboard.press('Control+End'); await cell(39, 2).waitFor(); assert.equal(await column(2, 38, 39), '76,78', 'two presses fill to the end'); await shot('m_fill'); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+Home'); await cell(13, 2).waitFor(); assert.equal(await cell(13, 2).innerText(), ''); pass('the small square of a selection fills cells');

  await table(p, 'dut-a'); const more = p.locator('.w-win.on th[data-h="1"] .b-col-more'); await p.locator('.w-win.on th[data-h="1"]').hover(); { const r = await boxOf(more); assert.ok(r.width >= 24 && r.height >= 24, 'large enough to hit'); } await more.click(); await p.getByRole('menuitemradio', { name: '由小到大' }).click(); await p.waitForTimeout(80); assert.equal(await column(1, 0, 0), '-21'); assert.equal(await column(0, 0, 0), '4'); await shot('m_sorted');
  await cell(0, 2).click(); await p.keyboard.type('-99'); await p.keyboard.press('Enter'); await p.locator('.w-win.on header').filter({ hasText: '表格' }).waitFor(); assert.equal([await column(0, 0, 0), await column(2, 0, 0)].join(), '4,-99', 'the edit goes to the row that was on screen'); pass('S-parameters are sorted without a detour');
  const small = await p.evaluate(() => Array.from(document.querySelectorAll('.w-win header button,.w-stat .b-icon,.b-file .b-icon,.b-file-line .b-icon,.b-col-more')).map(n => [n.title || n.getAttribute('aria-label'), n.offsetWidth, n.offsetHeight]).filter(q => q[1] && Math.min(q[1], q[2]) < 24)); assert.deepEqual(small, []); pass('no button of the windows is smaller than 24 pixels');

  // ---- calibration
  await go(p, '校正'); const board = n => p.locator('.b-board-row').nth(n), names = () => p.locator('.b-boards .b-field > span').allInnerTexts(), menu = p.locator('.b-pick-head'); { const r = await boxOf(board(1)); await p.mouse.move(r.x + r.width * .8, r.y + r.height / 2); await p.waitForTimeout(60); await shot('m_board'); await p.mouse.click(r.x + r.width * .8, r.y + r.height / 2); await menu.waitFor(); assert.match(await menu.innerText(), /短路 埠 2/); await p.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' }); await p.mouse.click(r.x + r.width * .2, r.y + r.height / 2); await menu.waitFor(); assert.match(await menu.innerText(), /短路 埠 1/); await p.keyboard.press('Escape'); }
  const was = await names(); await drop(board(2).locator('.b-board'), .8, [['odd-name.s2p', text(2)]]); await seen(() => document.querySelector('.b-boards').textContent.includes('odd-name')); const now = await names(); assert.deepEqual(now.map((v, i) => v === was[i] ? '' : i + v).filter(Boolean), ['4odd-name'], 'only the place it was dropped on'); await shot('m_dropped'); pass('all of a board takes a press or a file');

  // ---- analyses
  if (TOOLS) {
  await go(p, '計算'); await tool(p, '濾波器').click(); const ready = p.locator('.b-ready-file'); assert.ok(await ready.count() >= 4); await shot('m_ready'); await ready.filter({ hasText: 'dut-b' }).click(); await ready.first().waitFor({ state: 'detached' }); assert.match(await p.locator('.b-tool-own .b-field').first().innerText(), /dut-b/);
  await tool(p, '批次統計').click(); await ready.filter({ hasText: 'dut-a' }).first().click(); await ready.filter({ hasText: 'dut-c' }).click(); await p.locator('.b-tool-own h1').filter({ hasText: '最多差' }).waitFor(); await tool(p, '參數轉換').click(); await p.locator('.b-ready-row').getByRole('button', { name: 'dut-b', exact: true }).click(); assert.match(await p.locator('.b-tool-own .b-field').first().innerText(), /dut-b/); pass('files of the project are one press away in an analysis, and none is taken unasked');
  }

  // ---- drawings
  await go(p, '方塊圖'); const part = n => p.locator('.bd-art [data-shape]').nth(n), put = async (word, kind, at) => { await p.getByLabel('搜尋元件').fill(word); await drag(await center(p.locator(`.bd-library [data-kind="${kind}"]`)), at); await p.waitForTimeout(150); }, words = n => part(n).locator('text').allTextContents(); { const r = await boxOf(p.locator('.bd-stage')); await put('lna', 'lna', [r.x + 400, r.y + 250]); await put('ganpa', 'ganpa', [r.x + 600, r.y + 400]); }
  const inside = async n => { const r = await boxOf(part(n).locator('> g').first()); return [r.x + r.width * .4, r.y + r.height / 2]; }, writing = p.locator('.bd-type'); await p.mouse.dblclick(...await inside(0)); assert.equal(await writing.innerText(), 'LNA'); await writing.fill('LNA-12'); await p.keyboard.press('Enter'); assert.deepEqual(await words(0), ['LNA-12']); await p.mouse.dblclick(...await inside(1)); assert.equal(await writing.innerText(), 'GaN\nPA'); await writing.fill('PA2'); await p.keyboard.press('Enter'); assert.deepEqual(await words(1), ['PA2']);
  await p.mouse.click(...await inside(0), { button: 'right' }); assert.ok(await p.locator('.context-menu > button').count() <= 13); await shot('m_menu'); await item('加名稱').click(); await writing.fill('第一級'); await p.keyboard.press('Enter'); assert.deepEqual((await words(0)).sort(), ['LNA-12', '第一級'].sort()); pass('the letters inside a symbol are changed where they stand');
  await p.mouse.click(...await inside(0), { button: 'right' }); await item('排列').hover(); await item('移到最上層').waitFor(); const [mx, my] = await center(item('移到最上層')); await p.mouse.move(mx, my, { steps: 8 }); await p.waitForTimeout(350); assert.ok(await item('移到最上層').isVisible(), 'the lines beside stay open on the way there'); await shot('m_side'); await p.mouse.click(mx, my); assert.equal(await p.locator('.context-menu').count(), 0); assert.deepEqual(await words(1), ['LNA-12', '第一級']);
  await p.mouse.click(...await inside(1), { button: 'right' }); await item('刪除').click(); assert.equal(await p.locator('.bd-art [data-shape]').count(), 1); pass('the menu of a part is short, and deleting is near the pointer');

  // ---- names of functions are never cut off: what has no room stands behind 「更多」
  await go(p, '曲線圖'); await p.locator('.w-stat:visible .b-tab').filter({ hasText: '2 個檔案' }).click();
  for (const width of [1440, 1280, 1024]) {
    await p.setViewportSize({ width, height: 800 }); for (const page of ['校正', '曲線圖', ...(TOOLS ? ['計算'] : []), '方塊圖', '原理']) {
      await go(p, page); await p.waitForTimeout(150);
      const cut = await p.locator('.w-rib').evaluate(root => [...root.querySelectorAll('.w-g>button>span')].filter(n => n.getClientRects().length).filter(n => { const r = n.getBoundingClientRect(), hit = x => n.parentElement.contains(document.elementFromPoint(x, r.y + r.height / 2)); return n.scrollWidth > n.clientWidth + 1 || !hit(r.x + 1) || !hit(r.right - 1); }).map(n => n.textContent)); assert.deepEqual(cut, [], page + ' ' + width);
    }
  }
  await go(p, '曲線圖'); const rest = p.getByRole('button', { name: '更多功能' }); await rest.click(); assert.deepEqual((await p.locator('.context-menu .menu-label').allTextContents()).slice(-3), ['框選放大', '看全部', '輸出版面']); assert.ok(await p.locator('.w-rib').getByRole('button', { name: '曲線圖細節', exact: true }).isVisible(), 'the way to all settings of the chart stays in the row'); await shot('m_rest'); await item('格線').click(); await p.getByRole('menuitemradio', { name: '主要水平格線' }).waitFor(); await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1920, height: 1080 }); await p.waitForTimeout(150); await rest.click(); assert.deepEqual(await p.locator('.context-menu .menu-label').allTextContents(), ['畫圖形', '局部放大', '輸出版面'], 'on a wide window only what is hardly used'); await p.keyboard.press('Escape'); await p.setViewportSize({ width: 1440, height: 900 }); pass('no function is cut off or out of sight in a narrow window');

  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
