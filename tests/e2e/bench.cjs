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
  assert.deepEqual(await p.locator('.b-card-name').allTextContents(), ['校正板', '分析', '資料表', '方塊圖']);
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
  await p.setViewportSize({ width: 1440, height: 900 });
  pass('work area is at least 85 % on every page at four screen sizes');

  await go('圖表'); await button('樣式').click();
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

  await go('桌面');
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 720], [1440, 900]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250);
    const [tray, cards] = await p.evaluate(() => ['.b-tray', '.b-cards'].map(q => { const r = document.querySelector(q).getBoundingClientRect(), l = document.querySelector(q).lastElementChild.getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom, last: l.bottom }; }));
    assert.ok(tray.right < cards.left && h - tray.bottom < 70 && h - cards.last < 70 && cards.last <= cards.bottom + 1, `desk is filled at ${w}x${h}: ${JSON.stringify({ tray, cards })}`);
  }
  assert.ok(await p.locator('.b-desk-face [data-axes] path').count() >= 2 && await p.locator('.b-desk-face [clip-path] path').count() >= 3, 'the current chart is on the desk');
  assert.match(await p.locator('.b-card', { hasText: '資料表' }).locator('.b-mini').textContent(), /GHz.*dB.*-?\d/);
  await button('史密斯圖', p.locator('.b-desk')).click(); await p.locator('.b-desk-tabs .b-tab[aria-pressed=true]').getByText('史密斯圖').waitFor();
  for (const page of ['校正板', '分析', '資料表', '方塊圖']) { await p.locator('.b-card', { hasText: page }).first().click(); assert.equal(await p.locator('.b-nav [aria-current]').textContent(), page); await go('桌面'); }
  await button('打開圖表').click(); await p.locator('.b-chart .b-tab[aria-pressed=true]').getByText('史密斯圖').waitFor();
  await button('全部').click(); assert.equal(await p.locator('.b-tile').count(), 2);
  await p.locator('.b-tile').first().click(); assert.equal(await p.locator('.b-tile').count(), 0);
  pass('desk opens a Smith chart; overview opens one chart');

  await button('輸出').click();
  const down = async name => { const [d] = await Promise.all([p.waitForEvent('download'), name()]); return fs.readFileSync(await d.path()); };
  const png = await down(() => p.locator('.b-output .b-primary').click());
  assert.equal(png.subarray(1, 4).toString(), 'PNG'); assert.equal(png.readUInt32BE(16), 2008, '85 mm at 600 dpi');
  const phys = png.indexOf('pHYs'); assert.equal(png.readUInt32BE(phys + 4), Math.round(600 / .0254));
  await p.locator('.b-output select[aria-label="格式"]').selectOption('svg');
  await p.locator('.b-output select[aria-label="字體"]').selectOption('inter');
  const svg = (await down(() => p.locator('.b-output .b-primary').click())).toString();
  assert.match(svg, /width="85mm"/); assert.match(svg, /@font-face/);
  // 8 pt text on an 85 mm wide figure.
  const size = Number(svg.match(/viewBox="0 0 (\d+)/)[1]), font = Number(svg.match(/font-size="([\d.]+)"/)[1]);
  assert.ok(Math.abs(font / size * 85 / 25.4 * 72 - 8) < .1, 'text size on paper ' + font / size * 85 / 25.4 * 72);
  // Two drawings of one chart must not share a clip area: the browser would use the first, possibly hidden, one.
  assert.equal(await p.evaluate(() => { const ids = [...document.querySelectorAll('clipPath')].map(c => c.id); return ids.length - new Set(ids).size; }), 0, 'every drawing has its own clip area');
  // Every setting shows in the preview, and none of them touches the chart itself.
  const out = p.locator('.b-output'), paper = () => out.locator('.b-paper').innerHTML(), pick = (name, value) => out.locator(`select[aria-label="${name}"]`).selectOption(value);
  const fill = async (name, value) => { await out.locator(`input[aria-label="${name}"]`).fill(value); await p.keyboard.press('Enter'); };
  for (const change of [() => button('加格線', out).click(), () => pick('字體', 'times'), () => pick('曲線顏色', 'mono'), () => pick('圖例位置', 'bottom-left'), () => fill('線寬', '1.5'), () => fill('字級', '10'), () => fill('X 軸標題', 'Frequency / GHz'), () => fill('X 軸最大', '12'), () => button('圖名', out).click(), () => button('透明底', out).click()]) {
    const before = await paper(); await change(); assert.notEqual(await paper(), before, String(change));
  }
  assert.match(await paper(), /Frequency \/ GHz/); assert.match(await paper(), /<rect width="\d+" height="\d+" fill="none">/);
  await fill('X 軸最小', '15'); assert.match(await p.locator('.b-toast').textContent(), /左邊比右邊小/);
  await p.keyboard.press('Escape'); assert.equal(await p.locator('.b-output').count(), 0);
  assert.ok(!/Frequency \/ GHz|Times New Roman/.test(await p.locator('#plots .b-canvas > svg').evaluate(e => e.outerHTML)), 'the chart keeps its own look');
  await button('輸出').click(); assert.equal(await out.locator('select[aria-label="字體"]').inputValue(), 'times', 'the look is remembered'); await p.keyboard.press('Escape');
  pass('figures come out at the chosen width, resolution and text size');

  await p.keyboard.press('Control+k'); await p.keyboard.type('穩定'); await p.keyboard.press('Enter');
  assert.equal(await p.locator('.b-nav [aria-current]').textContent(), '分析'); await p.locator('.b-tool-head h2').getByText('穩定度').waitFor();
  assert.ok(await p.locator('#analysisStability').isVisible());
  assert.equal(await p.locator('#analysisMatrix').isVisible(), false, 'only the chosen tool is shown');
  await button('全部分析').click(); await button('差模與共模', p.locator('.b-home')).click();
  assert.match(await p.locator('.b-missing').textContent(), /S4P/, 'a two-port file gets a reason instead of an empty page');
  await button('全部分析').click();
  const tools = await p.locator('.b-home-item').allTextContents(); assert.ok(tools.length >= 9);
  for (const t of tools) {
    await button(t, p.locator('.b-home')).click(); await settle();
    assert.ok((await p.locator('#rfAnalysisPanel').innerText()).trim().length > 10, t + ' is empty'); await button('全部分析').click();
  }
  await go('校正板'); for (const t of await p.locator('.b-tool-head .b-tab').allTextContents()) { await button(t, p.locator('.b-tool-head')).click(); await settle(); assert.ok((await p.locator('#rfAnalysisPanel').innerText()).trim().length > 10, t + ' is empty'); }
  pass('search finds a tool; every analysis and calibration opens');

  await go('方塊圖'); await p.locator('.drawing-palette').getByText('放大器', { exact: true }).click();
  await go('桌面'); await p.locator('.b-card img').waitFor(); pass('diagram shows on the desk');

  await p.setViewportSize({ width: 390, height: 844 });
  for (const page of ['桌面', '圖表', '資料表', '校正板', '分析', '方塊圖']) { await go(page); await settle(); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page + ' overflows on a phone'); }
  pass('phone width has no sideways scrolling');

  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench');
})().catch(e => { console.error(e); process.exit(1); });
