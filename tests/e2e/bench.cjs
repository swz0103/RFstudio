// Workbench interface acceptance, on the delivered product file. Run after `npm run build`: node tests/e2e/bench.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { TOOLS, choose, details, tool, section, styled } = require('./product.cjs');
const { engine, kind } = require('../support/browser.cjs');
const { more } = require('../support/ribbon.cjs');

const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const data = path.join(root, 'tests/fixtures/measured/pcb-sma-multiline');
const files = ['line_0_0mm.s2p', 'line_10_0mm.s2p', 'step_line.s2p'].map(f => path.join(data, f));
const pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch();
  const context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await context.newPage(); p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const go = async name => { await p.locator('.b-nav').getByText(name, { exact: true }).click(); await p.locator(`.b-nav [aria-current]`).getByText(name, { exact: true }).waitFor(); };
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true });
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  await p.goto(url); await p.locator('#bench').waitFor();
  assert.equal(await p.locator('.b-saved').textContent(), '', 'nothing to save yet');
  assert.ok(await button('匯入檔案').isVisible());
  assert.deepEqual(await p.locator('.w-do').allTextContents(), ['開啟專案', '匯入檔案', '儲存', '另存新檔', '關於']); assert.deepEqual(await p.locator('.w-start').allTextContents(), ['方塊圖', '直角座標', '史密斯圖', '空白表格', '校正', '示範資料']); assert.equal(await p.locator('.w-tool').count(), TOOLS ? 18 : 0); assert.deepEqual(await p.locator('.b-nav button').allTextContents(), ['首頁', '方塊圖', '曲線圖', ...(TOOLS ? ['計算'] : []), '校正', '原理']); assert.equal(await p.getByText('計算工具', { exact: true }).count(), TOOLS ? 1 : 0);
  pass('the file page offers what can be started');

  await p.locator('#file').setInputFiles(files);
  await p.locator('.w-win .b-canvas > svg').waitFor();
  assert.equal(await p.locator('.b-saved').textContent(), '未存檔');
  assert.equal(await p.locator('.b-chart .b-file').count(), 3);
  const lines = () => p.evaluate(() => document.querySelectorAll('.b-param[aria-pressed=true]').length);
  assert.equal(await lines(), 2, 'first chart holds S21 and S11');
  await button('S12', p.locator('.b-params')).click(); await settle(); assert.equal(await lines(), 3);
  await button('S12', p.locator('.b-params')).click(); await settle(); assert.equal(await lines(), 2);
  pass('import draws a chart; parameters toggle curves');

  // Work area: with the tools folded away nine tenths of the window, with them open what the user agreed to.
  for (const [w, h, open] of [[1440, 900, .83], [1920, 1080, .86], [1366, 768, .80], [1280, 720, .79]]) {
    await p.setViewportSize({ width: w, height: h }); await settle();
    for (const page of ['曲線圖', '校正', ...(TOOLS ? ['計算'] : []), '方塊圖']) {
      await go(page); await settle(); const share = () => p.evaluate(() => { const r = document.querySelector('.b-sheet').getBoundingClientRect(); return r.width * r.height / innerWidth / innerHeight; });
      const a = await share(); assert.ok(a >= open, `${page} ${w}x${h}: work area ${(a * 100).toFixed(1)} %`);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), `${page} ${w}x${h} overflows`);
      await p.keyboard.press('Control+F1'); await settle(); const f = await share(); assert.ok(f >= .89, `${page} ${w}x${h}: folded ${(f * 100).toFixed(1)} %`); await p.keyboard.press('Control+F1'); await settle();
    }
  }
  // A laptop at 125 % scaling: every analysis is in the row, and the list of files leaves the room to the work.
  await p.setViewportSize({ width: 1536, height: 730 }); if (TOOLS) { await go('計算'); await settle(); assert.ok(await p.locator('.w-rib').evaluate(e => e.scrollWidth <= e.clientWidth), 'all analyses are in view'); }
  await go('曲線圖'); assert.equal(await p.locator('#bench').evaluate(e => getComputedStyle(e).fontSize), '13px'); const list = await p.locator('.b-chart .b-drawer.left').evaluate(e => e.getBoundingClientRect().width); assert.ok(list > 120 && list < 1536 / 5, 'side list ' + list);
  await p.setViewportSize({ width: 1440, height: 900 });
  pass('work area at four screen sizes, with the tools open and folded');

  await go('曲線圖');
  await p.waitForFunction(() => { const v = document.querySelector('.w-win .b-canvas > svg').viewBox.baseVal, s = document.querySelector('.b-stage'); return Math.abs(v.width - s.clientWidth) < 2 && Math.abs(v.height - s.clientHeight) < 2; });
  const chart = await p.locator('.w-win .b-canvas > svg').boundingBox(), stage = await p.locator('.b-stage').boundingBox();
  assert.ok(Math.abs(chart.width - stage.width) < 2 && Math.abs(chart.height - stage.height) < 2, `chart fills its area: ${JSON.stringify({ chart, stage, view: await p.locator('.w-win .b-canvas > svg').getAttribute('viewBox') })}`);
  await p.mouse.move(chart.x + chart.width / 2, chart.y + chart.height / 2);
  await p.locator('.b-cursor-box').waitFor(); assert.match(await p.locator('.b-cursor-box').textContent(), /GHz.*dB.*dB/);
  // The value shown must be the measured sample at that frequency, not something read off the picture.
  const shown = await p.locator('.b-cursor-box').innerText(), f = Number(shown.match(/([\d.]+) GHz/)[1]);
  const text = fs.readFileSync(files[2], 'utf8').split(/\r?\n/), unit = { hz: 1e9, khz: 1e6, mhz: 1e3, ghz: 1 }[text.find(l => l.startsWith('#')).split(/\s+/)[1].toLowerCase()], form = text.find(l => l.startsWith('#')).split(/\s+/)[3].toUpperCase();
  const row = text.filter(l => /^\s*[\d.]/.test(l)).map(l => l.trim().split(/\s+/).map(Number)).reduce((a, r) => Math.abs(r[0] / unit - f) < Math.abs(a[0] / unit - f) ? r : a);
  const db = form === 'DB' ? row[3] : 20 * Math.log10(form === 'MA' ? row[3] : Math.hypot(row[3], row[4]));
  const read = Number(shown.split(/\n/).join(' ').match(/S21 step_line\s+([−-]?[\d.]+) dB/)[1].replace('−', '-'));
  assert.ok(Math.abs(read - db) < .001, `S21 readout ${read} vs file ${db}`);
  pass('chart fills the page and the cursor reads the measured sample');

  await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('存一份在瀏覽器').click();
  await p.waitForFunction(() => document.querySelector('.b-saved').dataset.kind === 'local');
  await button('S22', p.locator('.b-params')).click(); await p.waitForFunction(() => document.querySelector('.b-saved').dataset.kind === 'dirty');
  await p.evaluate(() => { window.showOpenFilePicker ??= async () => []; window.showSaveFilePicker = async () => ({ name: 'x.rfproject', getFile: async () => new File([], 'x.rfproject'), createWritable: async () => { throw new Error('disk full'); }, queryPermission: async () => 'granted', requestPermission: async () => 'granted' }); });
  await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('另存新檔').click();
  await p.waitForFunction(() => document.querySelector('.b-saved').textContent === '存檔失敗');
  assert.ok(await p.locator('.b-toast.bad').isVisible(), 'the reason stays on screen');
  assert.ok(await p.locator('.b-near.bad').isVisible(), 'and is said where it was pressed');
  pass('saved state is honest: unsaved, saved in this browser, failed');
  { // What only confirms a step stays in the last row; what the person has to know, or a window over that row, brings it beside the press.
    const say = t => p.evaluate(t => { document.getElementById('status').textContent = t; return new Promise(r => requestAnimationFrame(() => r([document.querySelector('.b-toast').textContent, document.querySelector('.b-near')?.textContent ?? '']))); }, t);
    for (const t of ['已匯入 8 個檔案', '已輸出 a.s2p', '「a」已放進檔案清單', '已刪除標記，Ctrl+Z 可以復原']) assert.deepEqual(await say(t), [t, ''], 'nothing floats over the work'); const more = '已匯入「a」；57 個頻率點在校正時不可信'; assert.deepEqual(await say(more), [more, more]);
    const paint = () => p.locator('.b-near').evaluate(e => getComputedStyle(e).backgroundColor); assert.equal(await paint(), 'rgb(255, 255, 255)'); await say('匯入失敗：試試看'); assert.ok(await p.locator('.b-near.bad').isVisible()); await say('');
    pass('routine messages stay in the last row');
  }

  await p.locator('.b-name').click(); await p.locator('.b-menu').getByText(/　匯入/).first().click(); await settle();
  assert.equal(await p.locator('.b-chart .b-file').count(), 3); assert.equal(await lines(), 0, 'history returns to the state after import');
  for (let i = 0; i < 12 && !await button('重做').isDisabled(); i++) await button('重做').click();
  assert.equal(await lines(), 3); pass('history goes back to a named step and forward again');

  for (const page of ['首頁', '校正', ...(TOOLS ? ['計算'] : []), '方塊圖', '原理', '曲線圖']) { await go(page); assert.equal(await p.locator('.b-nav [aria-current]').textContent(), page); }
  await button('新增曲線圖或表格').click(); await p.getByRole('menuitem', { name: '新增史密斯圖' }).click(); await button('S11', p.locator('.b-params')).click(); await settle();
  assert.equal(await p.locator('.w-stat .b-tab[data-k^="p:"]').count(), 2); await p.locator('.w-stat .b-tab[data-k^="p:"]').first().click(); assert.equal(await tool(p, '直角座標').getAttribute('aria-pressed'), 'true');
  pass('every page opens; a second chart gets a tab');
  // Projects used lately come back after a restart, open with the same content, and can be removed.
  {
    const q = await p.context().newPage(), card = q.locator('.w-item'), home = () => q.locator('.b-nav').getByText('首頁').click(), saved = () => q.locator('.b-saved').textContent();
    await go('首頁'); await p.locator('.w-item').first().waitFor(); await q.goto(p.url().split('#')[0]); await q.locator('.w-item').first().waitFor(); const before = await card.count();
    await q.locator('#file').setInputFiles(files[0]); await q.locator('.w-win .b-canvas > svg').waitFor(); await home();
    await q.waitForFunction(n => document.querySelectorAll('.w-item').length === n, before + 1); assert.match(await card.first().innerText(), /使用中/); assert.match(await saved(), /未存檔/, 'the list never claims that work is saved');
    const curves = () => q.locator('.w-win .b-canvas path[stroke-dasharray]').evaluateAll(a => a.map(e => e.getAttribute('d')).sort());
    await q.locator('.b-nav').getByText('曲線圖').click(); await q.waitForTimeout(150); const drawn = await curves(); assert.ok(drawn.length >= 1);
    q.on('dialog', d => d.accept()); await q.reload(); await card.first().waitFor(); assert.doesNotMatch(await card.first().innerText(), /使用中/);
    assert.match(await card.first().innerText(), /曲線圖/, 'what it was last worked on'); await card.first().locator('.w-open').click(); await q.locator('.w-win .b-canvas > svg').waitFor(); await q.waitForTimeout(150);
    assert.deepEqual(await curves(), drawn); await home();
    await card.first().locator('.w-open').focus(); await q.keyboard.press('Delete'); await q.waitForFunction(n => document.querySelectorAll('.w-item').length === n, before);
    // A damaged entry is reported and leaves the current work alone.
    await q.evaluate(() => new Promise((ok, fail) => { const r = indexedDB.open('rf-studio-recent', 1); r.onsuccess = () => { const tx = r.result.transaction('projects', 'readwrite'); tx.objectStore('projects').put({ id: 'bad', name: '壞掉', at: Date.now() + 1e6, picture: '', archive: new Blob(['x']) }); tx.oncomplete = () => { r.result.close(); ok(); }; tx.onabort = fail; }; }));
    await q.locator('.b-nav').getByText('曲線圖').click(); await home(); await q.locator('.w-item', { hasText: '壞掉' }).locator('.w-open').click(); await q.locator('.b-toast', { hasText: '打開 壞掉 失敗' }).waitFor(); await q.locator('.b-nav').getByText('曲線圖').click(); await q.waitForTimeout(150); assert.deepEqual(await curves(), drawn);
    await q.close();
  }
  pass('recent projects survive a restart, open unchanged and can be removed');

  // One press on 輸出 writes the file. Everything about it is set beside the chart.
  const down = async run => { const [d] = await Promise.all([p.waitForEvent('download'), run()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  await go('曲線圖'); const png = (await down(() => tool(p, '輸出').click())).data;
  assert.equal(png.subarray(1, 4).toString(), 'PNG'); assert.equal(png.readUInt32BE(16), 2008, '85 mm at 600 dpi');
  const phys = png.indexOf('pHYs'); assert.equal(png.readUInt32BE(phys + 4), Math.round(600 / .0254));
  await details(p); await more(p, '輸出版面'); const panel = p.locator('.b-props'), tab = name => button(name, panel).click(), pick = (name, value) => choose(panel.getByLabel(name, { exact: true }), value);
  const drawn = () => p.locator('.w-win .b-canvas > svg').evaluate(e => e.outerHTML), fill = async (name, value) => { await panel.locator(`input[aria-label="${name}"]`).fill(value); await p.keyboard.press('Enter'); await settle(); };
  const [sheet, room] = await Promise.all(['.b-canvas.paper', '.b-stage'].map(q => p.locator(q).boundingBox()));
  assert.ok(Math.abs(sheet.x * 2 + sheet.width - room.x * 2 - room.width) < 4 && Math.abs(sheet.y * 2 + sheet.height - room.y * 2 - room.height) < 4, 'the sheet is centred');
  assert.ok(Math.abs(sheet.width / sheet.height - 85 / 64) < .01, 'the sheet has the proportions of the file');
  await tab('外觀');
  for (const [group, change] of [['格線與外框', () => button('X 軸主格線', panel).click()], ['文字', () => pick('字體', 'times')], ['圖', () => pick('配色', 'mono')], ['圖例', () => pick('圖例', 'bottom-left')], ['文字', () => fill('字級', '10')], ['X 軸', () => fill('X 軸名稱', 'Frequency / GHz')], ['X 軸', () => fill('X 軸上限', '12')], ['圖', () => button('顯示', panel).click()], ['圖', () => button('English', panel).click()]]) {
    await section(p, group); const before = await drawn(); await change(); await settle(); assert.notEqual(await drawn(), before, String(change));
  }
  assert.match(await drawn(), /Frequency \(GHz\)/); await section(p, '文字'); await pick('字體', 'inter'); await fill('字級', '8'); await tab('檔案'); await pick('檔案格式', 'svg'); await settle();
  const file = await down(() => button('輸出', panel).click()), svg = file.data.toString(); assert.match(file.name, /\.svg$/);
  // The kind of file is chosen beside the button of the ribbon as well, without opening anything.
  { const bar = p.getByRole('toolbar'), kind = bar.getByLabel('輸出格式'); assert.equal(await kind.inputValue(), 'svg'); await kind.selectOption('png'); const png = await down(() => button('輸出', bar).click()); assert.match(png.name, /\.png$/); assert.equal(png.data.subarray(1, 4).toString(), 'PNG'); await kind.selectOption('svg'); await settle(); }
  assert.match(svg, /width="85mm"/); assert.match(svg, /@font-face/);
  // 8 pt text on an 85 mm wide figure.
  const size = Number(svg.match(/viewBox="0 0 (\d+)/)[1]), font = Number(svg.match(/font-size="([\d.]+)"/)[1]);
  assert.ok(Math.abs(font / size * 85 / 25.4 * 72 - 8) < .1, 'text size on paper ' + font / size * 85 / 25.4 * 72);
  // What is on screen is what was written: same box, same words, same curves.
  const parts = t => p.evaluate(x => { const s = new DOMParser().parseFromString(x, 'text/html').querySelector('svg'); return { box: s.getAttribute('viewBox'), text: [...s.querySelectorAll('text')].map(t => [t.textContent, t.getAttribute('x'), t.getAttribute('y')].join()).sort(), curves: [...s.querySelectorAll('path[stroke-dasharray]')].map(c => c.getAttribute('d')).sort() }; }, t);
  assert.deepEqual(await parts(await drawn()), await parts(svg));
  assert.equal(await p.evaluate(() => { const ids = [...document.querySelectorAll('clipPath')].map(c => c.id); return ids.length - new Set(ids).size; }), 0, 'every drawing has its own clip area');
  assert.match((await down(() => button('CSV 數據', panel).click())).name, /\.(csv|zip)$/); assert.match((await down(() => panel.getByRole('button', { name: /^全部 \d+ 張$/ }).click())).name, /\.zip$/);
  await button('透明', panel).click(); assert.match((await down(() => button('輸出', panel).click())).data.toString(), /<rect width="\d+" height="\d+" fill="none"\/>/); await button('透明', panel).click();
  await tab('曲線'); await styled(p, '線條', (_, put) => put('線寬', '3')); await settle(); assert.match(await drawn(), /stroke-width="3"/); await button('關閉曲線圖細節').click(); await more(p, '輸出版面');
  pass('figures come out at the chosen width, resolution and text size');

  if (TOOLS) {
  await p.keyboard.press('Control+k'); await p.keyboard.type('穩定'); await p.keyboard.press('Enter');
  assert.equal(await p.locator('.b-nav [aria-current]').textContent(), '計算'); assert.equal(await p.locator('.w-rib [aria-pressed=true]').innerText(), '穩定度');
  assert.match(await p.locator('.b-tool-own h1').innerText(), /穩定|振盪/);
  await tool(p, '差動 S 參數').click();
  await p.locator('.b-tool-own').locator('.b-field, .b-primary[aria-haspopup]').click(); assert.match(await p.locator('.b-pick[aria-disabled]').first().getAttribute('title'), /s2p/i); assert.ok(await p.locator('.b-pick[aria-disabled]').count() >= 1, 'a two-port file is shown but cannot be chosen'); await p.keyboard.press('Escape');
  const tools = await p.locator('.w-rib button').allTextContents(); assert.ok(tools.length >= 15);
  for (const t of tools) {
    await tool(p, t).click(); await settle();
    assert.ok((await p.locator('.b-tools-page > :is(.b-tool-body, .b-tool-own):visible').innerText()).trim().length > 10, t + ' is empty');
  }
  pass('search finds a tool; every analysis opens');
  }

  await go('方塊圖'); await p.locator('.bd-library [data-kind="amplifier"]').click(); await settle();
  assert.equal(await p.locator('.bd-art [data-shape]').count(), 1);
  pass('a part from the library goes on the diagram');

  await p.setViewportSize({ width: 390, height: 844 });
  for (const page of ['首頁', '曲線圖', '校正', ...(TOOLS ? ['計算'] : []), '方塊圖']) { await go(page); await settle(); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page + ' overflows on a phone'); }
  pass('phone width has no sideways scrolling');

  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench');
})().catch(e => { console.error(e); process.exit(1); });
