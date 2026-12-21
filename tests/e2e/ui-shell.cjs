// App shell layout acceptance (Alpha 0.33; menu bar and status bar since 0.34). Run after `npm run build`: node tests/e2e/ui-shell.cjs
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

  // Menu bar: mouse and keyboard, items mirror toolbar state, disabled items do nothing.
  const menu = name => p.getByRole('menubar').getByRole('menuitem', { name, exact: true });
  assert.equal(await p.getByRole('menubar').getByRole('menuitem').count() >= 6, true);
  await menu('圖表').click();
  assert.equal(await menu('圖表').getAttribute('aria-expanded'), 'true');
  await p.getByRole('menu', { name: '圖表' }).getByRole('menuitem', { name: '新增圖表' }).click(); await idle(p);
  assert.equal(await cards(), 3, 'Chart > New chart adds a plot');
  assert.equal(await p.getByRole('menu', { name: '圖表' }).isVisible(), false, 'menu closes after a command');
  await menu('編輯').focus();
  await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(() => document.activeElement.textContent), '復原Ctrl+Z');
  await p.keyboard.press('Enter'); await idle(p);
  assert.equal(await cards(), 2, 'Edit > Undo via keyboard');
  await menu('編輯').click();
  assert.equal(await p.getByRole('menu', { name: '編輯' }).getByRole('menuitem', { name: /重做/ }).getAttribute('aria-disabled'), 'false');
  await p.keyboard.press('Escape');
  assert.equal(await p.getByRole('menu', { name: '編輯' }).isVisible(), false);
  await menu('檔案').click(); await p.keyboard.press('ArrowRight');
  assert.equal(await p.getByRole('menu', { name: '編輯' }).isVisible(), true, 'arrow keys move between menus');
  await p.keyboard.press('Escape');
  await menu('說明').click();
  await p.getByRole('menuitem', { name: '鍵盤快捷鍵' }).click();
  assert.match(await p.locator('dialog.app-dialog').innerText(), /Ctrl\+S/);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('dialog.app-dialog'));
  // Status bar shows file state and autosave state from the existing (authoritative) elements.
  assert.match(await p.locator('#statusFile').innerText(), /未命名專案/);
  assert.equal(await p.locator('#statusSave').innerText(), await p.locator('#autosave').innerText());
  assert.ok(await p.locator('#statusMeta').isVisible());
  pass('menu bar: mouse, keyboard, disabled state, dialogs; status bar mirrors file/autosave state');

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
  console.log('\n7 UI shell checks passed');
})().catch(e => { console.error(e); process.exit(1); });
