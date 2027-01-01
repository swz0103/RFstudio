// The frame around the work: windows, tables as in a spreadsheet, panning with the right button, guides, the strip of parts, and keys.
const fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), assert = require('node:assert/strict');
const { go, table, tool } = require('./product.cjs'), { engine } = require('../support/browser.cjs');
const { more } = require('../support/ribbon.cjs');
const root = path.resolve(__dirname, '../..'), url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const data = path.join(root, 'tests/fixtures/measured/pcb-sma-multiline'), pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 860 } })).newPage(); p.setDefaultTimeout(8000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))), box = l => l.boundingBox();
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), item = async n => { await p.getByRole('menuitem', { name: n }).first().click(); await settle(); };
  const pull = async (x, y, u, v, o) => { await p.mouse.move(x, y); await p.mouse.down(o); await p.mouse.move((x + u) / 2, (y + v) / 2, { steps: 4 }); await p.mouse.move(u, v, { steps: 4 }); await p.mouse.up(o); await settle(); };
  const wins = p.locator('.w-win'), on = p.locator('.w-win.on'), title = l => l.locator('header b').innerText(), key = async k => { await p.keyboard.press(k); await settle(); };
  await p.goto(url); await p.locator('#file').setInputFiles([{ name: 'line_0_0mm.s2p', mimeType: 'text/plain', buffer: fs.readFileSync(path.join(data, 'line_0_0mm.s2p')) }, { name: 'iv.csv', mimeType: 'text/csv', buffer: Buffer.from('Vd,Id\n0,0\n1,2\n2,4\n3,6\n') }]); await p.waitForFunction(() => !document.querySelector('#bench').inert && document.querySelectorAll('.b-file').length === 2);

  // Windows fill the page, share it, change places and give it to one of them.
  await go(p, '曲線圖'); await button('新增曲線圖或表格').click(); await item('新增直角座標圖'); await p.locator('.b-chart .b-file').filter({ hasText: 'line_0_0mm' }).click(); if (await button('S21', p.locator('.b-params')).getAttribute('aria-pressed') !== 'true') await button('S21', p.locator('.b-params')).click(); await table(p, 'iv'); await button('左右並排').click(); await settle();
  assert.equal(await wins.count(), 2); const page = await box(p.locator('.w-mdi')), area = async () => { let a = 0; for (const w of await wins.all()) { const r = await box(w); a += r.width * r.height; } return a / page.width / page.height; };
  assert.ok(await area() > .995, 'no room is lost between windows');
  const drawn = await p.locator('.w-win .b-canvas > svg').evaluate(e => { const s = e.getBoundingClientRect(), w = e.closest('.b-stage').getBoundingClientRect(); return s.width * s.height / w.width / w.height; }); assert.ok(drawn > .97, 'the chart fills its window: ' + drawn);
  { const s = await box(p.locator('.w-split.x')), w0 = (await box(wins.first())).width; await pull(s.x + s.width / 2, s.y + 200, s.x + 150, s.y + 200); assert.ok(Math.abs((await box(wins.first())).width - w0) > 100, 'the line between two windows moves'); assert.ok(await area() > .995); }
  { const left = async () => { const v = []; for (const w of await wins.all()) v.push([(await box(w)).x, await title(w), await w.locator('.b-table').count()]); return v.sort((a, c) => a[0] - c[0])[0][2]; }, was = await left(), h = await box(on.locator('header')), o = await box(p.locator('.w-win:not(.on)')); await pull(h.x + 120, h.y + 12, o.x + o.width / 2, o.y + 200); assert.notEqual(await left(), was, 'pulled by the title, two windows change places'); }
  const first = await on.locator('.b-table').count(); await key('F6'); assert.notEqual(await on.locator('.b-table').count(), first, 'F6 goes to the next window');
  await button('放大視窗', on).click(); await settle(); assert.equal(await wins.count(), 1); await button('放大視窗', on).click(); await settle(); assert.equal(await wins.count(), 2);
  pass('windows fill the page, are resized, change places and are enlarged');

  // Panes at the sides have the width the user gives them, also next time.
  { const pane = p.locator('.b-chart .b-drawer.left'), w = (await box(pane)).width, g = await box(pane.locator('.w-grip')); await pull(g.x + g.width / 2, g.y + 300, g.x + 70, g.y + 300); const now = (await box(pane)).width; assert.ok(now > w + 40); await pane.locator('.w-grip').dblclick(); await settle(); assert.ok(Math.abs((await box(pane)).width - w) < 2, 'two presses give the first width back'); }
  pass('a side pane is resized');

  // A table is worked on as in a spreadsheet.
  await table(p, 'iv'); const heads = () => on.locator('.b-col-name').allInnerTexts(), head = n => on.locator('th[data-h] > .b-link:first-child').filter({ hasText: n }), cell = (r, c) => on.locator(`td[data-r="${r}"][data-c="${c}"]`);
  assert.ok(await on.locator('.b-table').evaluate(e => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), 'empty cells up to the edge need no scroll bar');
  await on.getByRole('button', { name: '新增一欄' }).click(); await p.keyboard.type('Gm'); await key('Enter'); assert.deepEqual(await heads(), ['Vd', 'Id', 'Gm']);
  await cell(0, 2).click(); await p.keyboard.type('7'); await key('Enter'); assert.equal(await cell(0, 2).innerText(), '7', 'the new column takes values');
  await head('Id').dblclick(); await key('Control+a'); await p.keyboard.type('Ids'); await key('Enter'); assert.deepEqual(await heads(), ['Vd', 'Ids', 'Gm']);
  await cell(0, 1).click(); await tool(p, '插入欄').click(); await key('Enter'); assert.equal((await heads()).length, 4); assert.equal((await heads())[2], 'Ids', 'a column goes in before the active one'); await p.keyboard.press('Control+z'); await p.waitForFunction(() => document.querySelectorAll('.w-win.on .b-col-name').length === 3);
  { const a = await box(head('Gm')), t = await box(head('Vd')); await pull(a.x + 60, a.y + 15, t.x + 15, t.y + 15); assert.deepEqual(await heads(), ['Gm', 'Vd', 'Ids'], 'a column is pulled to its place'); }
  { const th = on.locator('th[data-h="0"]'), w = (await box(th)).width, e = await box(th.locator('.b-col-edge')); await pull(e.x + e.width / 2, e.y + 10, e.x + 60, e.y + 10); assert.ok((await box(th)).width > w + 40, 'a column is as wide as it is pulled'); }
  await cell(0, 0).click(); await tool(p, '刪除欄').click(); await settle(); assert.deepEqual(await heads(), ['Vd', 'Ids']);
  await cell(0, 1).click(); await key('Shift+ArrowDown'); await key('Shift+ArrowDown'); await p.keyboard.press('Control+z'); await p.waitForFunction(() => document.querySelectorAll('.w-win.on .b-col-name').length === 3);
  pass('columns are added, named, put in, moved, widened, removed and brought back');

  // Measured S-parameters stay as measured: a change is made in a table of its own.
  await table(p, 'line_0_0mm'); const file = await p.locator('.b-chart .b-file').count(); await cell(0, 1).click(); await p.keyboard.type('-3'); await key('Enter'); await p.waitForFunction(n => document.querySelectorAll('.b-chart .b-file').length === n + 1, file); assert.equal(await cell(0, 1).innerText(), '−3');
  await p.locator('.b-chart .b-file').filter({ hasText: 'line_0_0mm' }).filter({ hasText: '2 埠' }).dblclick(); await settle(); assert.notEqual(await cell(0, 1).innerText(), '−3', 'the measured file is as it was');
  pass('changing an S-parameter file makes a table and leaves the file alone');

  // Block diagram: the right button pans, a press without a pull still opens the menu.
  await go(p, '方塊圖'); await settle(); const stage = await box(p.locator('.bd-stage')), sheet = () => box(p.locator('.bd-paper')), cx = stage.x + stage.width / 2, cy = stage.y + stage.height / 2, menu = p.getByRole('menuitem', { name: /^全選/ });
  const right = { button: 'right' }, p0 = await sheet(); await pull(cx, cy, cx + 90, cy + 50, right); const p1 = await sheet(); assert.ok(Math.abs(p1.x - p0.x - 90) < 3 && Math.abs(p1.y - p0.y - 50) < 3, 'the page follows the pointer'); assert.equal(await menu.count(), 0, 'no menu after a pull');
  await p.mouse.click(cx, cy, right); await settle(); assert.ok(await menu.isVisible(), 'a plain right press opens the menu'); await key('Escape');
  { const g = () => p.locator('.bd-stage [data-guide]').count(); await pull(stage.x + 8, cy, cx - 100, cy); assert.equal(await g(), 1, 'a guide is pulled out of the ruler'); const l = await box(p.locator('.bd-stage [data-guide]').first()); await pull(l.x + l.width / 2, cy, stage.x + 5, cy); assert.equal(await g(), 0, 'and put back'); }
  pass('the right button pans; guides come out of the rulers and go back');

  { const strip = p.locator('.bd-palette'); if (!await strip.isVisible()) await more(p, '快速區'); await settle(); assert.ok(await strip.isVisible()); const h = await box(strip.locator('.w-qh')); await pull(h.x + 6, h.y + h.height / 2, cx, stage.y + 120); const a = await box(strip); assert.ok(Math.abs(a.y - stage.y - 120) < 40, 'the strip lies where it is put'); const k = await box(strip.locator('.w-qh')); await pull(k.x + 6, k.y + k.height / 2, stage.x + stage.width - 30, cy); const u = await box(strip); assert.ok(u.height > u.width, 'upright at the side');
    await button('關掉快速區').click(); await settle(); assert.ok(!await strip.isVisible()); await more(p, '快速區'); await settle(); assert.ok(await strip.isVisible()); }
  pass('the strip of parts is moved, stands upright at a side, and is switched off and on');

  // Keys known from Visio, Excel and Office.
  await p.mouse.click(cx, cy); await key('Control+8'); await pull(cx, cy, cx + 90, cy + 60); assert.equal(await p.locator('.bd-art [data-shape]').count(), 1, 'Ctrl 8 draws a rectangle'); await key('Control+d'); assert.equal(await p.locator('.bd-art [data-shape]').count(), 2, 'Ctrl D once more');
  await key('F1'); const dialog = p.getByRole('dialog', { name: '使用說明' }); assert.ok(await dialog.isVisible()); assert.equal(await dialog.locator('article > h3').innerText(), '方塊圖', 'the page in use is explained'); await dialog.getByRole('button', { name: '快捷鍵', exact: true }).click(); assert.equal(await dialog.locator('section h3').first().innerText(), '方塊圖', 'its keys come first'); await key('Escape'); assert.equal(await dialog.count(), 0);
  await key('Alt+3'); assert.equal(await p.locator('.b-nav [aria-current]').textContent(), '曲線圖'); await key('Control+F1'); assert.ok(!await p.locator('.w-rib').isVisible()); await key('Control+F1'); assert.ok(await p.locator('.w-rib').isVisible());
  await table(p, 'iv'); await cell(0, 1).click(); await key('Shift+ArrowDown'); await key('Control+d'); assert.equal(await cell(1, 1).innerText(), await cell(0, 1).innerText(), 'Ctrl D fills down');
  assert.deepEqual(errors, []); pass('keys of Visio, Excel and Office'); await b.close(); console.log('PASS bench frame');
})().catch(e => { console.error(e); process.exit(1); });
