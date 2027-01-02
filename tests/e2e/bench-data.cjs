// Tables, fits and figure elements, on the delivered product file. Run after `npm run build`: node tests/e2e/bench-data.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { TOOLS, analysis, details, go, table, tool, styled } = require('./product.cjs');
const { engine, kind, boxOf } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..'), url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href, pass = n => console.log('PASS', n);
const csv = (name, rows) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(rows.map(r => r.join()).join('\n') + '\n') });
const f = Array.from({ length: 40 }, (_, i) => 1 + i / 4), loss = (a, b) => [['f', 'loss', 'sd'], ...f.map((x, i) => [x, a * Math.sqrt(x) + b * x + (i % 2 ? .001 : -.001), .01 * (i % 3 + 1)])];

(async () => {
  const b = await engine.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), nav = n => p.locator('.b-nav').getByText(n, { exact: true }).click(), item = name => p.getByRole('menuitem', { name }).click();
  const column = n => p.locator('.w-win.on .b-table .b-col-name').getByText(n, { exact: true });
  const cell = (r, c) => p.locator(`.w-win.on .b-table td[data-r="${r}"][data-c="${c}"]`), text = async (r, c) => (await cell(r, c).innerText()).replace('−', '-'), file = n => p.locator('.b-file').filter({ hasText: n }), head = () => p.locator('.w-facts-box').innerText();
  const shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  // Through the clipboard and the keyboard, as a user does it.
  const paste = async t => { await p.evaluate(v => { const a = document.createElement('textarea'); window.before = document.activeElement; a.id = 'copied'; a.value = v; document.body.append(a); a.select(); }, t); await p.keyboard.press('Control+c'); await p.evaluate(() => { document.getElementById('copied').remove(); window.before.focus(); }); await p.keyboard.press('Control+v'); };
  await p.goto(url); await p.locator('#bench').waitFor();
  // Without a file: a blank table, or one from the clipboard.
  await button('空白表格').click(); await cell(0, 0).click(); await paste('1\t2\n3\t4'); assert.equal(await text(1, 1), '4'); await p.reload(); await p.locator('#bench').waitFor();
  await p.locator('#file').setInputFiles([csv('board_1.csv', loss(-.3, -.05)), csv('board_2.csv', loss(-.5, -.02)), csv('map.csv', [['x', 'y', 'z'], ...Array.from({ length: 30 }, (_, i) => [i % 6, Math.floor(i / 6), i])])]);
  await p.waitForFunction(() => /已匯入/.test(document.getElementById('status')?.textContent ?? '')); await table(p, 'board_1');

  // Typing, refusing, undoing.
  const first = await text(2, 1); await cell(2, 1).click(); await p.keyboard.type('-7.5'); await p.keyboard.press('Enter'); assert.equal(await text(2, 1), '-7.5'); assert.match(await head(), /改了 1 格/); assert.match(await cell(2, 1).getAttribute('class'), /edited/);
  await p.keyboard.press('Control+z'); await p.waitForFunction(() => !/改了/.test(document.querySelector('.w-facts-box').textContent)); assert.equal(await text(2, 1), first);
  await p.keyboard.press('Control+y'); await p.waitForFunction(() => /改了 1 格/.test(document.querySelector('.w-facts-box').textContent));
  // A masked point stays readable but leaves the statistics.
  await cell(2, 1).click({ button: 'right' }); await item('遮蔽壞點'); assert.match(await cell(2, 1).getAttribute('class'), /masked/); assert.equal(await text(2, 1), '-7.5');
  await cell(0, 1).click(); await cell(4, 1).click({ modifiers: ['Shift'] }); assert.match(await p.locator('.b-fx-sum').innerText(), /個數\s*4/);
  // A computed column follows its inputs; its formula can be corrected.
  const add = async (n, t) => { await cell(0, 0).click(); await tool(p, '公式').click(); await p.locator('.b-ask').getByLabel('欄名').fill(n); await p.locator('.b-ask').getByLabel('公式').fill(t); await button('確定').click(); };
  await add('twice', '2*A'); assert.equal(await text(4, 3), '4'); await cell(4, 0).click(); await p.keyboard.type('10'); await p.keyboard.press('Enter'); assert.equal(await text(4, 3), '20');
  await cell(4, 3).click(); await p.locator('.w-win.on .b-fx .b-input').fill('=A+1'); await p.keyboard.press('Enter'); assert.equal(await text(4, 3), '11');
  await cell(0, 0).click(); await tool(p, '公式').click(); await p.locator('.b-ask').getByLabel('公式').fill('2*Q'); await button('確定').click(); assert.ok(await p.locator('.b-ask').isVisible(), 'a wrong formula keeps the box open'); await p.keyboard.press('Escape');
  await file('board_1').click({ button: 'right' }); await item(/公式欄加到其他 1 個檔案/); await table(p, 'board_2'); assert.equal(await text(0, 3), '2');
  pass('cells, masks and formula columns are edited, undone and carried to files alike');

  // Formulas of single cells, filled down with their references; a circle is refused.
  await cell(0, 2).click(); await p.keyboard.type('=A1*10+1'); await p.keyboard.press('Enter'); assert.equal(await text(0, 2), '11'); await cell(0, 2).click(); assert.equal(await p.locator('.w-win.on .b-fx .b-input').inputValue(), '=A1*10+1'); assert.match(await head(), /1 格公式/);
  await cell(3, 2).click({ modifiers: ['Shift'] }); await p.keyboard.press('Control+d'); assert.equal(await text(3, 2), '18.5'); await cell(1, 2).click(); assert.equal(await p.locator('.w-win.on .b-fx .b-input').inputValue(), '=A2*10+1');
  await cell(0, 1).click(); await p.keyboard.type('=sum(C1:C4)'); await p.keyboard.press('Enter'); assert.equal(await text(0, 1), '59'); await cell(0, 2).click(); await p.keyboard.type('=B1'); await p.keyboard.press('Enter'); await p.waitForFunction(() => /互相引用/.test(document.getElementById('status').textContent)); await p.keyboard.press('Escape'); assert.equal(await text(0, 2), '11');
  await cell(0, 0).click(); await p.keyboard.type('5'); await p.keyboard.press('Enter'); assert.equal(await text(0, 1), '99', 'what depends on a cell follows it'); await shot('cell-formula');
  for (let i = 0; i < 4; i++) { await p.keyboard.press('Control+z'); await p.waitForTimeout(120); } assert.equal(await text(0, 0), '1'); assert.doesNotMatch(await head(), /格公式/);
  pass('single cells have formulas that follow their inputs and fill down');

  { // Rows: put in, filled, taken away with the menu of the row number, and undone.
    const heads = p.locator('.w-win.on td.b-rownum[data-row]'), total = await heads.count(), was = [await text(0, 0), await text(1, 0)];
    await cell(1, 0).click(); await tool(p, '插入列').click(); assert.equal(await text(1, 0), ''); assert.equal(await text(2, 0), was[1]); await cell(1, 0).click(); await p.keyboard.type('77'); await p.keyboard.press('Enter'); assert.equal(await text(1, 0), '77');
    await heads.nth(1).click({ button: 'right' }); await shot('row-menu'); await item('刪除這一列'); assert.equal(await text(1, 0), was[1]); assert.equal(await heads.count(), total);
    await p.keyboard.press('Control+z'); await p.waitForTimeout(120); assert.equal(await text(1, 0), '77'); for (let i = 0; i < 2; i++) { await p.keyboard.press('Control+z'); await p.waitForTimeout(120); } assert.deepEqual([await text(0, 0), await text(1, 0)], was);
    pass('rows are put in and taken away, one step each to undo');
  }

  // Words: a column of the file, an empty column that takes them, sorting and filtering by them.
  await go(p, '首頁'); await p.locator('#file').setInputFiles([csv('samples.csv', [['date', 'x', 'sample', 'y'], ['2026-12-01', 1, 'W3', 5], ['2026-12-02', 2, 'W1', 6], ['2026-12-03', 3, 'W2', 7]])]); await table(p, 'samples'); assert.deepEqual([await text(0, 0), await text(0, 1), await text(0, 2), await text(0, 3)], ['2026-12-01', '1', 'W3', '5']); assert.match(await head(), /4 欄/);
  await cell(1, 2).click(); await p.keyboard.type('W9 重測'); await p.keyboard.press('Enter'); assert.equal(await text(1, 2), 'W9 重測'); await p.locator('.w-win.on .b-col-add button').click(); await p.keyboard.press('Escape'); await cell(0, 4).click(); await p.keyboard.type('good'); await p.keyboard.press('Enter'); assert.equal(await text(0, 4), 'good'); assert.match(await cell(0, 4).getAttribute('class'), /words/);
  await cell(0, 3).click(); await p.keyboard.type('bad'); await p.keyboard.press('Enter'); await p.waitForFunction(() => /不是數字/.test(document.getElementById('status').textContent)); await p.keyboard.press('Escape'); assert.equal(await text(0, 3), '5');
  await cell(0, 2).click(); await tool(p, '排序').click(); await item('由小到大'); assert.equal(await text(0, 2), 'W2'); await tool(p, '篩選').click(); await p.locator('.b-ask input').fill('重測'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelectorAll('.w-win.on .b-table td[data-c="2"]').length <= 2); assert.equal(await text(0, 2), 'W9 重測'); await shot('words'); await button('全部列出').click();
  await tool(p, '畫成曲線圖').click(); await p.locator('.b-stage svg [data-plot-curve]').first().waitFor(); await table(p, 'board_2');
  pass('words and dates stand beside the numbers and are edited, sorted and searched');

  // Pasting a block, a blank table, order and filter.
  await table(p, 'map'); await cell(28, 1).click(); await paste('7\t8\n9\t10\n11\t12'); assert.match(await head(), /31 列|改了 6 格/); assert.equal(await text(30, 2), '12');
  await p.locator('.w-win.on .b-table th').filter({ hasText: 'z' }).hover(); const menu = async n => { await p.locator('.w-win.on .b-table th').filter({ hasText: n }).locator('.b-col-more').click(); };
  await menu('z'); await p.getByRole('menuitemradio', { name: '由大到小' }).click(); assert.equal(await text(0, 2), '27');
  await menu('z'); await item('篩選'); await p.locator('.b-ask input').fill('> 24'); await button('確定').click(); assert.match(await p.locator('.w-win.on .b-fx-rows').innerText(), /列出 3 \/ 31 列/); await button('全部列出').click(); assert.equal(await text(0, 2), '0');
  await tool(p, '回到原始檔').click(); assert.doesNotMatch(await head(), /改了/);
  pass('blocks are pasted, rows ordered and filtered, and the file as imported comes back');

  // The other charts.
  const other = async (n, columns) => { await table(p, 'map'); for (const [i, c] of columns.entries()) await column(c).click(i ? { modifiers: ['Control'] } : {}); await button('其他圖').click(); await item(n); };
  await other('色圖', ['y', 'z']); assert.ok(await p.locator('.w-win.on .b-stage [data-map], .w-win.on .b-stage svg image, .w-win.on .b-stage svg rect').count() > 20);
  // Colours, limits and contours are the user's own.
  const props = p.locator('.b-chart .b-props'), curves = async () => { await details(p); await props.locator('.b-props-head').getByText('曲線', { exact: true }).click(); }, on = q => p.locator('.w-win.on .b-stage ' + q), color = (at, v) => at.evaluate((e, c) => { e.value = c; e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  await curves(); await props.getByLabel('畫法', { exact: true }).selectOption('both'); await styled(p, '等高線', async (at, put) => { await put('等高線間隔', '0.5'); await put('等高線粗細', '2'); }); assert.ok(await on('[data-contour]').count() > 0); for (const v of await on('[data-contour]').evaluateAll(n => n.map(e => [Number(e.dataset.contour), e.getAttribute('stroke-width')]))) assert.ok(Math.abs(v[0] * 2 - Math.round(v[0] * 2)) < 1e-9 && v[1] === '2', String(v));
  await styled(p, '色階', async (at, put) => { await color(at('色階第 1 色'), '#ffffff'); await put('色階下限', '0'); await put('色階上限', '10'); await shot('data-map'); }); assert.equal(await props.getByLabel('色階', { exact: true }).inputValue(), 'own'); assert.ok((await on('[data-color-bar] text').allTextContents()).includes('10'));
  await other('分布圖', ['z']); assert.ok(await p.locator('.w-win.on .b-stage [data-bars]').count()); await other('長條圖', ['y']); assert.ok(await p.locator('.w-win.on .b-stage [data-bars]').count()); { await curves(); const wide = () => on('[data-bars] rect').first().evaluate(e => Number(e.getAttribute('width'))), was = await wide(); await styled(p, '長條', async (at, put) => { await put('長條寬度', '38'); await put('長條透明度', '50'); }); assert.ok(Math.abs(await wide() / was - .5) < .06, 'half as wide'); assert.equal(await on('[data-bars]').getAttribute('fill-opacity'), '0.5'); }
  await table(p, 'board_2'); await column('loss').click(); await column('sd').click({ modifiers: ['Control'] }); await button('其他圖').click(); await item('誤差圖'); assert.ok(await p.locator('.w-win.on .b-stage [data-error-bars]').count());
  { await curves(); await styled(p, '誤差棒', async (at, put) => { await color(at('誤差棒顏色'), '#aa0000'); await put('誤差棒粗細', '2'); await put('誤差棒端點長', '0'); }); const e = on('[data-error-bars]'); assert.deepEqual(await e.evaluate(n => [n.getAttribute('stroke'), n.getAttribute('stroke-width'), /h/.test(n.getAttribute('d'))]), ['#aa0000', '2', false]);
    await props.getByLabel('誤差畫成', { exact: true }).selectOption('band'); await props.getByLabel('填色', { exact: true }).selectOption('zero'); await styled(p, '填色', async (at, put) => { await color(at('填色顏色'), '#00aa55'); await put('填色透明度', '60'); }); assert.ok(await on('path[fill="#00aa55"][fill-opacity="0.4"]').count()); await shot('data-error'); await props.getByLabel('填色', { exact: true }).selectOption(''); await props.getByLabel('誤差畫成', { exact: true }).selectOption('bars'); await button('關閉曲線圖細節').click(); }
  // Text on the chart: signs, arrow, moving, removal.
  await p.locator('.w-win.on .b-stage svg').first().click({ button: 'right', position: { x: 420, y: 300 } }); await item('加文字'); await p.locator('.b-note-entry').fill('S_{21} \\Omega'); await p.keyboard.press('Enter');
  const note = p.locator('.b-chart-note'); assert.equal(await note.locator('text').textContent(), 'S21 Ω'); await note.dblclick(); await button('箭頭').click(); await note.locator('path').first().waitFor({ state: 'attached' });
  const at = await boxOf(note.locator('text')); await p.mouse.move(at.x + 5, at.y + 5); await p.mouse.down(); await p.mouse.move(at.x + 95, at.y + 35, { steps: 4 }); await p.mouse.up(); const now = await boxOf(note.locator('text')); assert.ok(Math.abs(now.x - at.x - 90) < 3 && Math.abs(now.y - at.y - 30) < 3, 'the text lands where it was dropped');
  pass('colour map, distribution, bars, error bars and text with an arrow');

  // The same figure for the other file, and a PDF as large as the figure.
  await file('board_2').click({ button: 'right' }); await item(/其他 1 個檔案也畫成這樣/); 
  await p.locator('.w-stat .b-tab[data-k^="p:"]').getByText('board_1', { exact: true }).click(); assert.ok(await p.locator('.w-win.on .b-stage [data-error-bars]').count(), 'the other file got the same chart'); await details(p); await p.locator('.b-props').getByText('檔案', { exact: true }).click(); await p.getByRole('toolbar').getByLabel('輸出格式').selectOption('pdf'); assert.equal(await p.locator('.b-page:visible .b-props-out').getByLabel('檔案格式').inputValue(), 'pdf', 'the same choice on both places');
  await p.evaluate(() => { window.print = () => { window.printed = true; }; }); await button('輸出', p.locator('.b-page:visible .b-props-out')).click(); assert.ok(await p.evaluate(() => window.printed)); if (kind === 'chromium') {
    const doc = (await p.pdf({ preferCSSPageSize: true })).toString('latin1');
  assert.equal(doc.match(/\/Type\s*\/Page\b/g).length, 1); assert.match(doc, /MediaBox\s*\[0 0 24[01][\d.]* 18[01][\d.]*\]/); assert.doesNotMatch(doc, /\/Subtype\s*\/Image/);
  }
  pass('one figure becomes a one-page vector PDF of its own size');

  // Fit: known parameters come back, for both files.
  if (TOOLS) {
  await analysis(p, '公式擬合'); const own = p.locator('.b-tool-own'), value = async n => Number((await own.locator('.b-value').filter({ has: p.getByText(n, { exact: true }) }).locator('b').innerText()).replace('−', '-'));
  assert.match(await own.locator('h1').innerText(), /進來$/); await own.getByRole('button', { name: '選檔案', exact: true }).first().click(); await p.locator('.b-pick').getByText('board_2', { exact: true }).click();
  await own.getByLabel('公式', { exact: true }).fill('p*sqrt(x) + q*x'); await p.keyboard.press('Enter'); assert.ok(Math.abs(await value('p') + .5) < .002); assert.ok(Math.abs(await value('q') + .02) < .001); assert.equal(await own.locator('h1').innerText(), '自訂公式擬合');
  await own.getByRole('button', { name: /也照樣擬合/ }).click(); assert.equal(await own.locator('.b-fit-files tbody tr').count(), 4); const [d] = await Promise.all([p.waitForEvent('download'), button('輸出表格').click()]); assert.match(fs.readFileSync(await d.path(), 'utf8'), /board_1/);
  await own.getByLabel('公式', { exact: true }).fill('p*sqrt('); await p.keyboard.press('Enter'); assert.equal(await own.locator('h1').innerText(), '還不能擬合');
  pass('a typed formula is fitted with its errors, for every file alike');
  }
  // Digits of a column: what is shown changes, the numbers do not, and undo takes it back.
  await nav('曲線圖'); await table(p, 'board_2'); const head2 = p.locator('.w-win.on .b-table th[data-h="1"]'), format = async (style, n) => { await head2.click({ button: 'right' }); await item('數字格式'); const box = p.locator('.b-look'); await box.getByLabel('數字寫法').selectOption(style); if (n !== undefined) { await box.getByLabel('數字位數').fill(String(n)); await p.keyboard.press('Enter'); } await p.keyboard.press('Escape'); }, was = await text(1, 1);
  await format('fixed', 2); assert.match(await text(1, 1), /^-?\d+\.\d\d$/); await format('sci', 3); assert.match(await text(1, 1), /^-?\d\.\d{3}e/); await shot('data-digits'); await format('', undefined); assert.equal(await text(1, 1), was);
  pass('the digits of a column are chosen');
  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
