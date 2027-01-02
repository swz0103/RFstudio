// Whole jobs from start to end, in the way people do them without having read anything, on the delivered product file.
// Run after `npm run build`: node tests/e2e/bench-jobs.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { PAGE, TOOLS, go, tool } = require('./product.cjs');
const { boxOf, engine } = require('../support/browser.cjs');

const pass = n => console.log('PASS', n), plain = t => t.replace(/−/g, '-');

(async () => {
  const b = await engine.launch(), errors = [], context = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const open = async (from = context) => { const p = await from.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(String(e))); await p.goto(PAGE); await p.locator('#bench').waitFor(); return p; };
  const shot = async (p, n) => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); }, settle = (p, ms = 80) => p.waitForTimeout(ms);

  // ---- numbers typed row by row, as in a spreadsheet
  {
    const p = await open(), win = p.locator('.w-win.on'), cell = (r, c) => win.locator(`td[data-r="${r}"][data-c="${c}"]`), text = async (r, c) => plain(await cell(r, c).innerText()), row = async (r, n) => { const out = []; for (let c = 0; c < n; c++) out.push(await text(r, c)); return out.join(); };
    const keys = async list => { for (const k of list) { await (/^[A-Z]\w+$/.test(k) || k.includes('+') ? p.keyboard.press(k) : p.keyboard.type(k)); await settle(p, 40); } };
    await go(p, '曲線圖'); await p.getByRole('button', { name: '新增空白表格', exact: true }).first().click(); await win.locator('.b-table').waitFor(); await cell(0, 0).click();
    await keys(['1', 'Tab', '2.1', 'Enter', '2', 'Tab', '3.9', 'Enter', '3', 'Tab', '6.2', 'Enter']); assert.deepEqual([await row(0, 2), await row(1, 2), await row(2, 2)], ['1,2.1', '2,3.9', '3,6.2']);
    await cell(0, 1).click(); await keys(['5', 'Enter', '6', 'Enter']); assert.deepEqual([await row(0, 2), await row(1, 2)], ['1,5', '2,6'], 'without Tab the next row begins below');
    // Past the last column: Tab goes on, and the column is there once something is typed.
    await cell(0, 1).click(); await keys(['5', 'Tab', '7', 'Enter']); assert.equal(await row(0, 3), '1,5,7'); await keys(['8', 'Enter']); assert.equal(await text(1, 1), '8', 'the walk began in the second column'); assert.equal(await cell(0, 3).count(), 0);
    pass('Tab and Enter fill a table row by row');
    const at = async (c, r) => { const last = await boxOf(cell(0, 2)), add = 38; return [last.x + last.width + add + 108 * (c - 3) + 50, last.y + 24 * r + 12]; };
    await p.mouse.click(...await at(4, 6)); assert.equal(await win.locator('.b-fx-at').innerText(), 'E7'); await shot(p, 'j_far'); await keys(['4', 'Enter']); assert.equal(await text(6, 4), '4'); assert.equal(await text(6, 3), ''); await p.keyboard.press('Control+z'); await settle(p); assert.equal(await cell(0, 3).count(), 0, 'one step back');
    await p.mouse.dblclick(...await at(3, 1)); await keys(['=A2*10', 'Enter']); assert.equal(await text(1, 3), '20'); await p.mouse.click(...await at(4, 2)); await p.keyboard.press('Escape'); await p.keyboard.press('ArrowRight'); assert.equal(await win.locator('.b-far').count(), 0);
    await shot(p, 'j_table'); pass('an empty cell beyond the table is used by pressing it'); await p.close();
  }

  // ---- several files compared, a point marked, a file taken out again
  {
    const p = await open(), s2p = k => Buffer.from('# GHz S DB R 50\n' + Array.from({ length: 101 }, (_, i) => [1 + i * .1, -10 - k, 0, 12 + k - i * .03, 0, -40, 0, -12, 0].join(' ')).join('\n') + '\n'), files = p.locator('.b-chart button.b-file'), svg = p.locator('.b-stage .b-canvas > svg').first(), legend = async () => (await svg.locator('[data-legend] text').allTextContents()), looks = () => svg.locator('[data-legend] [data-plot-curve]').evaluateAll(g => g.map(n => [n.textContent.trim(), n.querySelector('[stroke]')?.getAttribute('stroke'), n.querySelector('[stroke-dasharray]')?.getAttribute('stroke-dasharray') ?? '']));
    const param = n => p.locator('.b-chart .b-param').getByText(n, { exact: true }), item = n => p.getByRole('menuitem', { name: n, exact: true });
    await go(p, '曲線圖'); await p.locator('#file').setInputFiles([0, 1, 2].map(k => ({ name: `amp${k + 1}.s2p`, mimeType: 'text/plain', buffer: s2p(k) }))); await files.nth(2).waitFor(); await svg.waitFor(); await settle(p, 300);
    await files.nth(0).click(); await files.nth(1).click({ modifiers: ['Control'] }); await files.nth(2).click({ modifiers: ['Control'] }); assert.equal(await p.locator('.b-chart button.b-file.on').count(), 3); await shot(p, 'j_files');
    const before = await looks(); await param('S22').click(); await settle(p); const after = await looks(); assert.equal(after.length, before.length + 3); assert.equal(await param('S22').getAttribute('aria-pressed'), 'true');
    for (const n of ['amp1', 'amp2', 'amp3']) assert.equal(new Set(after.filter(l => l[0].endsWith(n)).map(l => l[1])).size, 1, 'one colour for a file'); assert.equal(new Set(after.filter(l => l[0].startsWith('S22')).map(l => l[2])).size, 1); assert.equal(new Set(after.map(l => l[0].slice(0, 3) + l[2])).size, 3, 'one dash for a parameter'); await shot(p, 'j_params');
    await param('S22').click(); await settle(p); assert.deepEqual(await looks(), before); await files.nth(0).click(); await files.nth(2).click({ modifiers: ['Shift'] }); assert.equal(await p.locator('.b-chart button.b-file.on').count(), 3); await files.nth(1).click(); assert.equal(await p.locator('.b-chart button.b-file.on').count(), 1); pass('several files are chosen and drawn alike');

    await tool(p, '標記').click(); await settle(p); const box = await boxOf(svg); await p.mouse.click(box.x + box.width * .5, box.y + box.height * .3); await settle(p); assert.equal(await svg.locator('[data-marker]').count() > 0, true); await shot(p, 'j_mark'); assert.equal(await p.locator('.b-mark').count(), 1); assert.equal(await tool(p, '標記').getAttribute('aria-pressed') === 'true', false, 'one press, one marker'); await shot(p, 'j_mark');
    const marks = await svg.locator('[data-marker]').count(); await tool(p, '標記').click(); await p.keyboard.press('Escape'); await p.mouse.click(box.x + box.width * .6, box.y + box.height * .3); await settle(p); assert.equal(await svg.locator('[data-marker]').count(), marks); pass('a marker is put where the curve is pressed');

    const asked = []; p.on('dialog', d => { asked.push(d.message()); void d.accept(); }); const all = (await legend()).length; await files.nth(1).click(); await p.keyboard.press('Delete'); await shot(p, 'j_del'); await settle(p, 200); assert.equal(await files.count(), 2); assert.match(asked[0], /2 條曲線/); assert.equal((await legend()).length, all - 2);
    await p.keyboard.press('Control+z'); await settle(p, 200); assert.equal(await files.count(), 3); assert.equal((await legend()).length, all); await p.keyboard.press('Control+y'); await settle(p, 200); assert.equal(await files.count(), 2); await files.nth(0).click({ button: 'right' }); assert.match((await p.getByRole('menuitem').allInnerTexts()).join(), /移除/); await item('改名').click(); await p.keyboard.press('Escape'); pass('a file that was drawn is removed with its curves, and comes back'); await p.close();
  }
  {
    const p = await open(), svg = p.locator('.b-stage .b-canvas > svg').first(); await go(p, '曲線圖'); await p.locator('#file').setInputFiles([{ name: 'power.csv', mimeType: 'text/csv', buffer: Buffer.from('Pin (dBm),Pout (dBm),PAE (%)\n' + Array.from({ length: 20 }, (_, i) => [i, i + 10, i * 2].join()).join('\n') + '\n') }]); for (const n of ['Pout (dBm)', 'PAE (%)']) { await p.locator('.b-chart .b-param').getByText(n, { exact: true }).click(); await settle(p); }
    assert.deepEqual([await svg.locator('[data-axis-title="left"]').textContent(), await svg.locator('[data-axis-title="right"]').textContent()], ['Pout (dBm)', 'PAE (%)'], 'another unit has the other axis'); await shot(p, 'j_units'); pass('columns in different units have an axis each'); await p.close();
  }

  // ---- a chain of parts, named by typing
  {
    const p = await open(), find = p.locator('.bd-library').getByLabel('搜尋元件'), texts = () => p.locator('.bd-art text').allTextContents(); await go(p, '方塊圖');
    for (const n of ['濾波', '放大', '濾波']) { await find.fill(n); await settle(p, 120); await p.locator('.bd-library [data-kind]:visible').first().click(); await settle(p); }
    const left = await p.locator('.bd-art').evaluate(a => { const m = a.getScreenCTM(); return [...a.querySelectorAll('[data-shape]')].map(n => (n.getBoundingClientRect().x - m.e) / m.a / 96 * 25.4); }); assert.ok(left[0] < 60, 'the chain begins at the left: ' + left[0]);
    await p.keyboard.type('Tvp 3'); await p.keyboard.press('Enter'); await settle(p); assert.ok((await texts()).includes('Tvp 3')); await p.keyboard.press('Control+z'); await settle(p); assert.ok(!(await texts()).includes('Tvp 3'));
    await shot(p, 'j_chain'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.keyboard.press('t'); assert.equal(await p.locator('.bd-type').count(), 0); pass('a chosen part takes what is typed as its name'); await p.close();
  }

  // ---- pages with nothing on them yet, and nothing taken by itself
  {
    const p = await open(b), blank = p.locator('.b-empty:visible'), drop = p.locator('.b-drop:visible'), file = (name, hz = f => f) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# GHz S RI R 50\n' + Array.from({ length: 40 }, (_, i) => (i + 1) / 4).map(f => [f, Math.cos(-hz(f) * .3), Math.sin(-hz(f) * .3)].join(' ')).join('\n')) });
    await go(p, '曲線圖'); await blank.getByText('拖到這裡').waitFor(); assert.equal(await blank.getByRole('button').count(), 3);
    if (TOOLS) {
    await go(p, '計算'); await tool(p, '系統增益與雜訊').click(); assert.equal(await p.locator('.b-tool-own').getByRole('button', { name: '畫成曲線圖', exact: true }).count(), 0, 'no button that does nothing');
    const chain = p.locator('.b-chain'), wide = await chain.evaluate(e => e.firstElementChild.lastElementChild.getBoundingClientRect().right - e.getBoundingClientRect().left), room = await chain.evaluate(e => e.clientWidth); assert.ok(wide > room * .9, `the parts use the width: ${wide} of ${room}`);
    await tool(p, '曲線處理').click(); await drop.waitFor(); await p.locator('#file').setInputFiles([{ name: 'v.csv', mimeType: 'text/csv', buffer: Buffer.from('X,Y\n1,2\n2,5\n3,4\n') }]); await go(p, '計算'); assert.match(await p.locator('.b-ready-file').innerText(), /^v\s+2 欄　3 列$/, 'a file says what is in it'); assert.equal(await p.locator('.b-tool-own .b-form').isVisible(), false);
    }
    await p.locator('#file').setInputFiles([file('open.s1p')]); await settle(p, 300); await go(p, '校正'); await tool(p, '參數萃取').click(); await p.getByRole('heading', { name: '選校正件的量測檔', exact: true }).waitFor(); await settle(p); await p.getByRole('button', { name: '照檔名放好：開路', exact: true }).click(); await drop.waitFor({ state: 'detached' }); assert.equal(await drop.count(), 0); await p.locator('.b-kit').waitFor();
    pass('an empty page says what to do, and files are taken only when asked'); await p.close();
  }

  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
