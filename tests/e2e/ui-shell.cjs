// App shell layout acceptance (Alpha 0.33; macOS-style toolbar since 0.34). Run after `npm run build`: node tests/e2e/ui-shell.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');

const url = pathToFileURL(process.env.RF_HTML || path.resolve(__dirname, '../../release/RF_Studio_R2_M1_preview.html')).href;
const idle = p => p.waitForFunction(() => !document.querySelector('main > .bar').inert);
const box = (p, sel) => p.locator(sel).first().boundingBox();
const pass = n => console.log('PASS', n);

(async () => {
  const b = await chromium.launch({ executablePath: process.env.RF_CHROMIUM || undefined });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(url);
  await idle(p);

  // Empty state: no blank source selectors, no plot-only controls, step-by-step guide.
  assert.equal(await p.locator('#current').isVisible(), false);
  for (const sel of ['#overviewOptions', '#plotNavigation', '#plotWorkspace > details']) assert.equal(await p.locator(sel).isVisible(), false, sel);
  assert.match(await p.evaluate(() => getComputedStyle(document.querySelector('#plots'), '::after').content), /匯入資料/);
  pass('empty state hides unusable controls and shows first steps');

  await p.click('#demo'); await p.waitForFunction(() => document.querySelector('#status').textContent.includes('已解析')); await idle(p);
  await p.click('#addPlot');
  await p.locator('.plot-card').getByRole('button', { name: '加入曲線' }).click();
  assert.equal(await p.locator('#current').isVisible(), true);

  // Desktop shell: the page itself never scrolls; the data pane and the workspace scroll independently.
  assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1));
  for (const sel of ['#dataPane', '#plotWorkspace']) assert.equal(await p.evaluate(s => getComputedStyle(document.querySelector(s)).overflowY, sel), 'auto', sel);
  const nav = await box(p, '.work-nav');
  assert.ok(nav.width < 80, 'wide screens start with the icon rail');
  pass('desktop: fixed app shell, independent pane scrolling, icon rail');

  // Chart and inspector side by side at common laptop and desktop widths.
  for (const w of [1280, 1440, 1920]) {
    await p.setViewportSize({ width: w, height: 900 });
    const c = await box(p, '.plot-card .plot-canvas'), i = await box(p, '.plot-card .plot-inspector');
    assert.ok(i.x >= c.x + c.width - 1 && i.y < c.y + c.height, `inspector beside chart at ${w}`);
  }
  pass('inspector sits beside the chart at 1280 / 1440 / 1920');

  // Data pane collapses to give the chart the full width, and the nav brings it back.
  await p.setViewportSize({ width: 1440, height: 900 });
  const before = (await box(p, '#plotWorkspace')).width;
  await p.click('#dataPaneToggle');
  assert.equal(await p.locator('#dataPane').isVisible(), false);
  assert.ok((await box(p, '#plotWorkspace')).width > before + 250);
  assert.equal(await p.getAttribute('#dataPaneToggle', 'aria-expanded'), 'false');
  await p.locator('.work-nav a[href="#previewPanel"]').click();
  assert.equal(await p.locator('#dataPane').isVisible(), true);
  pass('data pane collapses (+workspace width) and reopens from navigation');

  // Workspace-wide undo/redo from the toolbar and the keyboard; text fields keep native undo.
  const cards = () => p.locator('.plot-card').count();
  await p.click('#addPlot');
  assert.equal(await cards(), 2);
  await p.locator('body').click({ position: { x: 5, y: 5 } });
  await p.keyboard.press('Control+z'); await idle(p);
  assert.equal(await cards(), 1);
  await p.keyboard.press('Control+Shift+z'); await idle(p);
  assert.equal(await cards(), 2);
  await p.locator('#sourceSearch').fill('abc');
  await p.locator('#sourceSearch').press('Control+z');
  assert.equal(await cards(), 2, 'Ctrl+Z inside a text field must not undo the workspace');
  assert.equal(await p.locator('#sourceManager').getByRole('button', { name: '復原工作區操作' }).count(), 0, 'single undo control');
  pass('one undo/redo in the toolbar; Ctrl+Z / Ctrl+Shift+Z; text fields unaffected');

  // macOS-style toolbar: icons only (names kept for assistive tech and tooltips), ⋯ menu, toast, window title.
  for (const id of ['openFile', 'saveFile', 'saveFileAs', 'undoPlot', 'addPlot', 'demo']) {
    const b = p.locator('#' + id);
    assert.equal(await b.evaluate(e => getComputedStyle(e).fontSize), '0px', `${id} shows an icon only`);
    assert.ok((await b.getAttribute('title'))?.length, `${id} has a tooltip`);
    assert.ok((await b.boundingBox()).width <= 40, `${id} is a compact icon button`);
  }
  assert.equal(await p.getByRole('button', { name: '儲存', exact: true }).count(), 1, 'accessible name unchanged');
  assert.equal(await p.locator('#ribbonTabs').count(), 0, 'no ribbon tabs');
  await p.getByRole('button', { name: '更多' }).click();
  const more = p.getByRole('menu', { name: '更多' });
  { const r = await box(p, '#moreMenuHost [role=menuitem]'); assert.ok(await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.menu-popup'), [r.x + r.width / 2, r.y + r.height / 2]), 'menu is painted, not clipped'); }
  assert.ok(await more.getByRole('menuitem', { name: '批次匯出…' }).isVisible());
  await more.getByRole('menuitem', { name: '批次匯出…' }).click();
  assert.notEqual(await p.locator('#plotWorkspace > details').getAttribute('open'), null, 'More > Batch export opens the export options');
  await p.locator('#plotWorkspace > details > summary').click();
  await p.getByRole('button', { name: '更多' }).press('ArrowDown');
  assert.equal(await p.evaluate(() => document.activeElement.closest('[role=menu]')?.getAttribute('aria-label')), '更多', 'keyboard opens the menu');
  await p.keyboard.press('Escape');
  assert.equal(await more.isVisible(), false);
  await p.getByRole('button', { name: '更多' }).click();
  await more.getByRole('menuitem', { name: '鍵盤快捷鍵' }).click();
  assert.match(await p.locator('dialog.app-dialog').innerText(), /Ctrl\+S/);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('dialog.app-dialog'));
  // Window title shows the document and its edited state; status messages are transient toasts.
  assert.match(await p.locator('#headerFile').innerText(), /未命名專案 — 已編輯/);
  await p.evaluate(() => { document.getElementById('status').textContent = '測試訊息'; });
  await p.waitForFunction(() => document.getElementById('status').classList.contains('toast-show'));
  const toast = await box(p, '#status');
  assert.ok(toast.y > 800 && toast.width < 600, 'toast floats at the bottom');
  assert.equal(await p.locator('#statusMeta').isVisible(), false, 'no permanent status bar');
  // Page tabs sit at the bottom of the canvas.
  const ws = await box(p, '#plotWorkspace'), nav2 = await box(p, '#plotNavigation');
  assert.ok(nav2.y + nav2.height >= ws.y + ws.height - 2, 'page tabs at the bottom');
  pass('toolbar: icon-only buttons with tooltips, ⋯ menu (mouse/keyboard), window title, toast');

  // Pane splitter: drag, keyboard, double-click reset, remembered across reloads.
  const paneW = async () => (await box(p, '#dataPane')).width;
  const sp = await box(p, '#paneSplitter');
  const w0 = await paneW();
  await p.mouse.move(sp.x + sp.width / 2, sp.y + 200); await p.mouse.down();
  await p.mouse.move(sp.x + sp.width / 2 + 120, sp.y + 200, { steps: 5 }); await p.mouse.up();
  assert.ok(Math.abs(await paneW() - (w0 + 120)) <= 3, 'drag widens the pane');
  await p.locator('#paneSplitter').focus(); await p.keyboard.press('ArrowLeft');
  assert.ok(Math.abs(await paneW() - (w0 + 104)) <= 3, 'arrow key narrows by 16 px');
  await p.locator('#paneSplitter').press('Home');
  assert.ok(Math.abs(await paneW() - 240) <= 2, 'Home = minimum width');
  await p.locator('#paneSplitter').dblclick();
  const wDefault = await paneW();
  await p.locator('#paneSplitter').press('ArrowRight');
  await p.reload(); await idle(p);
  assert.ok(Math.abs(await paneW() - (wDefault + 16)) <= 2, 'width remembered after reload');
  await p.locator('#paneSplitter').dblclick();
  // Each chart page: the format pane never makes the page taller than its chart.
  await p.waitForFunction(() => document.querySelectorAll('.plot-card').length > 0);
  const canvas = await box(p, '.plot-card .plot-canvas'), insp = await box(p, '.plot-card .plot-inspector');
  const card = await box(p, '.plot-card');
  assert.ok(Math.abs((insp.y + insp.height) - (canvas.y + canvas.height)) <= 2 && Math.abs(insp.y - card.y) <= 2, 'format pane spans the card and never makes it taller than the chart');
  pass('pane splitter (drag/keys/reset/persist), equal-height format pane');

  // Data pane: explorer list, property grid, foldable sections remembered across reloads.
  await p.locator('#sourceList .source-item').first().click();
  const grid = p.locator('#sourceDetail .prop-grid');
  assert.match(await grid.innerText(), /原始檔[\s\S]*大小[\s\S]*SHA-256/);
  const hashBox = await box(p, '#sourceDetail .hash-value');
  assert.ok(hashBox.height < 20, 'hash stays on one line');
  const fold = p.getByRole('button', { name: '收合「資料來源」' });
  await fold.click();
  assert.equal(await p.locator('#sourceList').isVisible(), false);
  await p.reload(); await idle(p);
  assert.equal(await p.locator('#sourceList').isVisible(), false, 'folded section remembered');
  await p.getByRole('button', { name: '展開「資料來源」' }).click();
  assert.equal(await p.locator('#sourceList').isVisible(), true);
  pass('data pane: explorer list, property grid, foldable sections');

  // No horizontal overflow from phone to wide desktop; narrow screens stack the inspector below the chart.
  for (const w of [320, 390, 768, 1024, 1100, 1280, 1440, 1920]) {
    await p.setViewportSize({ width: w, height: 800 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow at ${w}`);
    if (w <= 768) {
      const c = await box(p, '.plot-card .plot-canvas'), i = await box(p, '.plot-card .plot-inspector');
      assert.ok(i.y >= c.y + c.height - 1, `stacked inspector at ${w}`);
    }
  }
  pass('no horizontal overflow 320–1920 px; inspector stacks on narrow screens');

  assert.deepEqual(errors, []);
  await b.close();
  console.log('\n9 UI shell checks passed');
})().catch(e => { console.error(e); process.exit(1); });
