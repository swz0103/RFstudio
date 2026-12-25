// Workbench interface acceptance, on the delivered product file. Run after `npm run build`: node tests/e2e/bench.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');

const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const data = path.join(root, 'tests/fixtures/measured/pcb-sma-multiline');
const files = ['line_0_0mm.s2p', 'line_10_0mm.s2p', 'step_line.s2p'].map(f => path.join(data, f));
const pass = n => console.log('PASS', n);

(async () => {
  const b = await chromium.launch({ executablePath: process.env.RF_CHROMIUM || undefined });
  const context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await context.newPage(); p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const go = async name => { await p.locator('.b-nav').getByText(name, { exact: true }).click(); await p.locator(`.b-nav [aria-current]`).getByText(name, { exact: true }).waitFor(); };
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true });
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  await p.goto(url); await p.locator('#bench').waitFor();
  assert.equal(await p.locator('.b-saved').textContent(), '', 'nothing to save yet');
  assert.ok(await button('匯入量測檔').isVisible());
  assert.deepEqual(await p.locator('.b-door').allTextContents(), ['校正板', '圖表', '資料表', '分析', '方塊圖']);
  pass('empty desk offers import and a door to every part');

  await p.locator('#file').setInputFiles(files);
  await p.locator('#plots .b-canvas > svg').waitFor();
  assert.equal(await p.locator('.b-saved').textContent(), '未存檔');
  assert.equal(await p.locator('.b-chart .b-file').count(), 3);
  const lines = () => p.evaluate(() => document.querySelectorAll('.b-param[aria-pressed=true]').length);
  assert.equal(await lines(), 2, 'first chart holds S21 and S11');
  await button('S12', p.locator('.b-params')).click(); await settle(); assert.equal(await lines(), 3);
  await button('S12', p.locator('.b-params')).click(); await settle(); assert.equal(await lines(), 2);
  pass('import draws a chart; parameters toggle curves');

  for (const [w, h] of [[1440, 900], [1920, 1080], [1366, 768], [1280, 720]]) {
    await p.setViewportSize({ width: w, height: h }); await settle();
    for (const page of ['圖表', '資料表', '校正板', '分析', '方塊圖']) {
      await go(page); await settle();
      const share = await p.evaluate(() => { const r = document.querySelector('.b-sheet').getBoundingClientRect(); return r.width * r.height / innerWidth / innerHeight; });
      assert.ok(share >= .85, `${page} ${w}x${h}: work area ${(share * 100).toFixed(1)} %`);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), `${page} ${w}x${h} overflows`);
    }
  }
  // A laptop at 125 % scaling: panels leave two thirds to the work, and the list of analyses fits.
  await p.setViewportSize({ width: 1536, height: 730 }); await go('分析'); await settle(); assert.ok(await p.evaluate(() => { const r = document.querySelector('.b-sheet').getBoundingClientRect(), h = document.querySelector('.b-home').getBoundingClientRect(); return h.top >= r.top && h.bottom <= r.bottom; }), 'all analyses are in view');
  assert.equal(await p.locator('#bench').evaluate(e => getComputedStyle(e).fontSize), '13px'); const panels = await p.evaluate(() => { const probe = c => { const e = document.createElement('div'); e.className = c; document.querySelector('#bench').append(e); const w = e.getBoundingClientRect().width; e.remove(); return w; }; return probe('b-drawer left') + probe('b-drawer right'); }); assert.ok(panels > 300 && panels < 1536 / 3, 'side panels ' + panels);
  await p.setViewportSize({ width: 1440, height: 900 });
  pass('work area is at least 85 % on every page at four screen sizes');

  await go('圖表');
  await p.waitForFunction(() => { const v = document.querySelector('#plots .b-canvas > svg').viewBox.baseVal, s = document.querySelector('.b-stage'); return Math.abs(v.width - s.clientWidth) < 2 && Math.abs(v.height - s.clientHeight) < 2; });
  const chart = await p.locator('#plots .b-canvas > svg').boundingBox(), stage = await p.locator('.b-stage').boundingBox();
  assert.ok(Math.abs(chart.width - stage.width) < 2 && Math.abs(chart.height - stage.height) < 2, `chart fills its area: ${JSON.stringify({ chart, stage, view: await p.locator('#plots .b-canvas > svg').getAttribute('viewBox') })}`);
  await p.mouse.move(chart.x + chart.width / 2, chart.y + chart.height / 2);
  await p.locator('.b-cursor-box').waitFor(); assert.match(await p.locator('.b-cursor-box').textContent(), /GHz.*dB.*dB/);
  // The value shown must be the measured sample at that frequency, not something read off the picture.
  const shown = await p.locator('.b-cursor-box').innerText(), f = Number(shown.match(/([\d.]+) GHz/)[1]);
  const text = fs.readFileSync(files[2], 'utf8').split(/\r?\n/), unit = { hz: 1e9, khz: 1e6, mhz: 1e3, ghz: 1 }[text.find(l => l.startsWith('#')).split(/\s+/)[1].toLowerCase()], form = text.find(l => l.startsWith('#')).split(/\s+/)[3].toUpperCase();
  const row = text.filter(l => /^\s*[\d.]/.test(l)).map(l => l.trim().split(/\s+/).map(Number)).reduce((a, r) => Math.abs(r[0] / unit - f) < Math.abs(a[0] / unit - f) ? r : a);
  const db = form === 'DB' ? row[3] : 20 * Math.log10(form === 'MA' ? row[3] : Math.hypot(row[3], row[4]));
  const read = Number(shown.split(/\n/).join(' ').match(/S21 \S+\s+([−-]?[\d.]+) dB/)[1].replace('−', '-'));
  assert.ok(Math.abs(read - db) < .001, `S21 readout ${read} vs file ${db}`);
  pass('chart fills the page and the cursor reads the measured sample');

  await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('存一份在瀏覽器').click();
  await p.waitForFunction(() => document.querySelector('.b-saved').dataset.kind === 'local');
  await button('S22', p.locator('.b-params')).click(); await p.waitForFunction(() => document.querySelector('.b-saved').dataset.kind === 'dirty');
  await p.evaluate(() => { window.showSaveFilePicker = async () => ({ name: 'x.rfproject', getFile: async () => new File([], 'x.rfproject'), createWritable: async () => { throw new Error('disk full'); }, queryPermission: async () => 'granted', requestPermission: async () => 'granted' }); });
  await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('另存新檔').click();
  await p.waitForFunction(() => document.querySelector('.b-saved').textContent === '存檔失敗');
  assert.ok(await p.locator('.b-toast.bad').isVisible(), 'the reason stays on screen');
  pass('saved state is honest: unsaved, saved in this browser, failed');

  await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('匯入檔案').click(); await settle();
  assert.equal(await p.locator('.b-chart .b-file').count(), 3); assert.equal(await lines(), 0, 'history returns to the state after import');
  for (let i = 0; i < 12 && !await button('重做 (Ctrl+Y)').isDisabled(); i++) await button('重做 (Ctrl+Y)').click();
  assert.equal(await lines(), 3); pass('history goes back to a named step and forward again');

  await go('桌面'); assert.equal(await p.locator('.b-hero').innerText().then(t => t.trim().split(/\s+/).join()), '校正板,圖表,資料表,分析,方塊圖', 'icons and names only');
  for (const page of ['校正板', '圖表', '資料表', '分析', '方塊圖']) { await button(page, p.locator('.b-desk')).click(); assert.equal(await p.locator('.b-nav [aria-current]').textContent(), page); await go('桌面'); }
  await go('圖表'); await button('新增圖表').click(); await p.getByText('史密斯圖', { exact: true }).last().click(); await button('S11', p.locator('.b-params')).click(); await settle();
  await button('全部').click(); assert.equal(await p.locator('.b-tile').count(), 2);
  await p.locator('.b-tile').first().click(); assert.equal(await p.locator('.b-tile').count(), 0);
  pass('desk opens every part; overview opens one chart');
  // Projects used lately come back after a restart, open with the same content, and can be removed.
  {
    const q = await p.context().newPage(), card = q.locator('.b-recent'), home = () => q.locator('.b-nav').getByText('桌面').click(), saved = () => q.locator('.b-saved').textContent();
    await go('桌面'); await p.locator('.b-recent').first().waitFor(); await q.goto(p.url().split('#')[0]); await q.locator('.b-recent').first().waitFor(); const before = await card.count();
    await q.locator('#file').setInputFiles(files[0]); await q.locator('#plots .b-canvas > svg').waitFor(); await home();
    await q.waitForFunction(n => document.querySelectorAll('.b-recent').length === n, before + 1); assert.match(await card.first().innerText(), /使用中/); assert.match(await saved(), /未存檔/, 'the list never claims that work is saved');
    const curves = () => q.locator('#plots .b-canvas path[stroke-dasharray]').evaluateAll(a => a.map(e => e.getAttribute('d')).sort());
    await q.locator('.b-nav').getByText('圖表').click(); await q.waitForTimeout(150); const drawn = await curves(); assert.ok(drawn.length >= 1);
    q.on('dialog', d => d.accept()); await q.reload(); await card.first().waitFor(); assert.doesNotMatch(await card.first().innerText(), /使用中/);
    assert.ok(await card.first().locator('img').evaluate(e => e.decode().then(() => e.naturalWidth > 0)), 'the picture can be drawn');
    await card.first().click(); await q.locator('#plots .b-canvas > svg').waitFor(); await q.waitForTimeout(150);
    assert.deepEqual(await curves(), drawn); await home();
    await q.locator('.b-recent-box').first().hover(); await q.locator('.b-recent-box .b-icon').first().click(); await q.waitForFunction(n => document.querySelectorAll('.b-recent').length === n, before);
    // A damaged entry is reported and leaves the current work alone.
    await q.evaluate(() => new Promise((ok, fail) => { const r = indexedDB.open('rf-studio-recent', 1); r.onsuccess = () => { const tx = r.result.transaction('projects', 'readwrite'); tx.objectStore('projects').put({ id: 'bad', name: '壞掉', at: Date.now() + 1e6, picture: '', archive: new Blob(['x']) }); tx.oncomplete = () => { r.result.close(); ok(); }; tx.onabort = fail; }; }));
    await q.locator('.b-nav').getByText('圖表').click(); await home(); await q.locator('.b-recent', { hasText: '壞掉' }).click(); await q.locator('.b-toast', { hasText: '打開 壞掉 失敗' }).waitFor(); await q.locator('.b-nav').getByText('圖表').click(); await q.waitForTimeout(150); assert.deepEqual(await curves(), drawn);
    await q.close();
  }
  pass('recent projects survive a restart, open unchanged and can be removed');

  // One press on 輸出 writes the file. Everything about it is set beside the chart.
  const down = async run => { const [d] = await Promise.all([p.waitForEvent('download'), run()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  const png = (await down(() => button('輸出', p.locator('.b-header')).click())).data;
  assert.equal(png.subarray(1, 4).toString(), 'PNG'); assert.equal(png.readUInt32BE(16), 2008, '85 mm at 600 dpi');
  const phys = png.indexOf('pHYs'); assert.equal(png.readUInt32BE(phys + 4), Math.round(600 / .0254));
  await button('樣式').click(); const panel = p.locator('.b-props'), tab = name => button(name, panel).click(), pick = (name, value) => panel.locator(`select[aria-label="${name}"]`).selectOption(value);
  const drawn = () => p.locator('#plots .b-canvas > svg').evaluate(e => e.outerHTML), fill = async (name, value) => { await panel.locator(`input[aria-label="${name}"]`).fill(value); await p.keyboard.press('Enter'); await settle(); };
  const [sheet, room] = await Promise.all(['.b-canvas.paper', '.b-stage'].map(q => p.locator(q).boundingBox()));
  assert.ok(Math.abs(sheet.x * 2 + sheet.width - room.x * 2 - room.width) < 4 && Math.abs(sheet.y * 2 + sheet.height - room.y * 2 - room.height) < 4, 'the sheet is centred');
  assert.ok(Math.abs(sheet.width / sheet.height - 85 / 64) < .01, 'the sheet has the proportions of the file');
  await tab('外觀');
  for (const change of [() => button('加格線', panel).click(), () => pick('字體', 'times'), () => pick('配色', 'mono'), () => pick('圖例', 'bottom-left'), () => fill('字級', '10'), () => fill('X 軸名稱', 'Frequency / GHz'), () => fill('X 軸上限', '12'), () => button('顯示', panel).click(), () => button('English', panel).click()]) {
    const before = await drawn(); await change(); await settle(); assert.notEqual(await drawn(), before, String(change));
  }
  assert.match(await drawn(), /Frequency \(GHz\)/); await pick('字體', 'inter'); await fill('字級', '8'); await tab('檔案'); await pick('格式', 'svg'); await settle();
  const file = await down(() => button('輸出', panel).click()), svg = file.data.toString(); assert.match(file.name, /\.svg$/);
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
  await tab('曲線'); await fill('線寬', '3'); assert.match(await drawn(), /stroke-width="3"/); await button('收合樣式').click();
  pass('figures come out at the chosen width, resolution and text size');

  await p.keyboard.press('Control+k'); await p.keyboard.type('穩定'); await p.keyboard.press('Enter');
  assert.equal(await p.locator('.b-nav [aria-current]').textContent(), '分析'); await p.locator('.b-tool-head h2').getByText('穩定度').waitFor();
  assert.match(await p.locator('.b-tool-own h1').innerText(), /穩定|振盪/);
  await button('全部分析').click(); await button('差模與共模', p.locator('.b-home')).click();
  await p.locator('.b-tool-own .b-field').click(); assert.match(await p.locator('.b-pick[aria-disabled]').first().getAttribute('title'), /s2p/i); assert.ok(await p.locator('.b-pick[aria-disabled]').count() >= 1, 'a two-port file is shown but cannot be chosen'); await p.keyboard.press('Escape');
  await button('全部分析').click();
  const tools = await p.locator('.b-home-item').allTextContents(); assert.ok(tools.length >= 15);
  for (const t of tools) {
    await button(t, p.locator('.b-home')).click(); await settle();
    assert.ok((await p.locator('.b-tools-page > :is(.b-tool-body, .b-tool-own):visible').innerText()).trim().length > 10, t + ' is empty'); await button('全部分析').click();
  }
  pass('search finds a tool; every analysis opens');

  await go('方塊圖'); await p.locator('.bd-library [data-kind="amplifier"]').click(); await settle();
  assert.equal(await p.locator('.bd-art [data-shape]').count(), 1);
  pass('a part from the library goes on the diagram');

  await p.setViewportSize({ width: 390, height: 844 });
  for (const page of ['桌面', '圖表', '資料表', '校正板', '分析', '方塊圖']) { await go(page); await settle(); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page + ' overflows on a phone'); }
  pass('phone width has no sideways scrolling');

  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench');
})().catch(e => { console.error(e); process.exit(1); });
