// App shell layout acceptance (Alpha 0.33; ribbon and status bar since 0.34). Run after `npm run build`: node tests/e2e/ui-shell.cjs
const { resize } = require('./panes.cjs');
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
  for (const [name, shown] of [['選擇檔案', true], ['載入示範', true], ['畫成圖表', false]]) assert.equal(await p.getByRole('button', { name }).isVisible(), shown, name);
  pass('empty state hides unusable controls and shows first steps');

  await p.click('#demo'); await p.waitForFunction(() => document.querySelector('#status').textContent.includes('已解析')); await idle(p);
  // One click from data to a finished chart, and files can be dropped anywhere on the workspace.
  await p.getByRole('button', { name: '畫成圖表' }).click();
  assert.equal(await p.locator('.plot-card').count(), 1);
  assert.equal(await p.locator('.plot-card .trace-head').count(), 1, 'the first chart already holds the curve');
  assert.equal(await p.getByRole('button', { name: '畫成圖表' }).isVisible(), false);
  pass('start panel draws the first chart in one click');
  assert.equal(await p.locator('#current').isVisible(), true);

  // Desktop shell: the page itself never scrolls; the data pane and the workspace scroll independently.
  assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1));
  for (const sel of ['#dataPane', '#plotWorkspace']) assert.equal(await p.evaluate(s => getComputedStyle(document.querySelector(s)).overflowY, sel), 'auto', sel);
  const nav = await box(p, '.work-nav');
  assert.ok(nav.width < 80, 'wide screens start with the icon rail');
  pass('desktop: fixed app shell, independent pane scrolling, icon rail');

  // Chart and inspector side by side at common laptop and desktop widths.
  for (const w of [1280, 1440, 1920]) {
    await resize(p, { width: w, height: 900 });
    const c = await box(p, '.plot-card .plot-canvas'), i = await box(p, '.plot-card .plot-inspector');
    assert.ok(i.x >= c.x + c.width - 1 && i.y < c.y + c.height, `inspector beside chart at ${w}`);
  }
  pass('inspector sits beside the chart at 1280 / 1440 / 1920');

  // Data pane collapses to give the chart the full width, and the nav brings it back.
  await resize(p, { width: 1440, height: 900 });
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

  // Ribbon: File menu plus tabs. Home holds the real controls; other tabs proxy them.
  const tab = name => p.getByRole('tablist', { name: '功能區' }).getByRole('tab', { name, exact: true });
  assert.equal(await tab('常用').getAttribute('aria-selected'), 'true');
  for (const [n, text] of ['專案', '編輯', '資料', '來源與曲線', '圖表'].entries()) assert.equal(await p.locator('#ribbonHome .rgroup-label').nth(n).innerText(), text);
  await tab('圖表').click();
  assert.equal(await p.locator('#ribbonHome').isVisible(), false);
  assert.equal(await p.locator('#addPlot').isVisible(), false);
  await p.getByRole('tabpanel').getByRole('button', { name: '批次匯出' }).click();
  assert.notEqual(await p.locator('#plotWorkspace > details').getAttribute('open'), null, 'Chart > Batch export opens the export options');
  await tab('圖表').press('ArrowLeft');
  assert.equal(await tab('資料').getAttribute('aria-selected'), 'true', 'arrow keys move between tabs');
  await tab('資料').press('Home');
  assert.equal(await p.locator('#addPlot').isVisible(), true);
  await p.getByRole('button', { name: '檔案', exact: true }).click();
  const fileMenu = p.getByRole('menu', { name: '檔案' });
  { const r = await box(p, '.menu-popup [role=menuitem]'); assert.ok(await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.menu-popup'), [r.x + r.width / 2, r.y + r.height / 2]), 'File menu is painted, not clipped'); }
  assert.equal(await fileMenu.getByRole('menuitem', { name: /重做/ }).count(), 0);
  await fileMenu.getByRole('menuitem', { name: /另存新檔/ }).hover();
  await p.keyboard.press('Escape');
  assert.equal(await fileMenu.isVisible(), false);
  await tab('檢視').click();
  await p.getByRole('tabpanel').getByRole('button', { name: '資料窗格' }).click();
  assert.equal(await p.locator('#dataPane').isVisible(), false, 'View > Data pane proxies the pane toggle');
  await p.getByRole('tabpanel').getByRole('button', { name: '資料窗格' }).click();
  assert.equal(await p.locator('#dataPane').isVisible(), true);
  await tab('說明').click();
  await p.getByRole('tabpanel').getByRole('button', { name: '鍵盤快捷鍵' }).click();
  assert.match(await p.locator('dialog.app-dialog').innerText(), /Ctrl\+S/);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('dialog.app-dialog'));
  await tab('常用').click();
  // Page tabs sit at the bottom of the canvas; the left rail starts below the ribbon.
  const ws = await box(p, '#plotWorkspace'), nav2 = await box(p, '#plotNavigation');
  assert.ok(nav2.y + nav2.height >= ws.y + ws.height - 2, 'page tabs at the bottom');
  assert.ok((await box(p, '.work-nav')).y >= (await box(p, '#dataTools')).y + (await box(p, '#dataTools')).height - 1, 'rail below ribbon');
  // Status bar shows file state and browser-save state from the existing (authoritative) elements.
  assert.match(await p.locator('#statusFile').innerText(), /未命名專案/);
  assert.equal(await p.locator('#statusSave').textContent(), await p.locator('#workspaceSaveState').textContent());
  assert.ok(await p.locator('#statusMeta').isVisible());
  pass('ribbon: File menu, tabs, keyboard, proxies, dialogs; page tabs at bottom; status bar mirrors state');

  // Work comes back through the saved workspace; view preferences come back by themselves.
  const reopen = async () => {
    await p.evaluate(() => document.getElementById('saveWorkspace').click());
    await p.waitForFunction(() => document.querySelector('#status').textContent.includes('保存成功')); await idle(p);
    await p.reload(); await p.locator('.start-nodata .start-secondary').click();
    await p.waitForFunction(() => document.querySelector('#status').textContent.includes('還原成功')); await idle(p);
  };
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
  await reopen();
  assert.ok(Math.abs(await paneW() - (wDefault + 16)) <= 2, 'width remembered after reload');
  await p.locator('#paneSplitter').dblclick();
  // Each chart page: the format pane never makes the page taller than its chart.
  await p.waitForFunction(() => document.querySelectorAll('.plot-card').length > 0);
  const canvas = await box(p, '.plot-card .plot-canvas'), insp = await box(p, '.plot-card .plot-inspector');
  assert.ok(Math.abs(insp.height - canvas.height) <= 2 && insp.y >= canvas.y - 1, 'format pane matches chart height');
  // Ribbon collapse: Ctrl+F1 / pin; a tab click shows the panel as an overlay; remembered.
  await p.click('#ribbonCollapse');
  assert.equal(await p.locator('#addPlot').isVisible(), false);
  const work0 = (await box(p, '#plotWorkspace')).y;
  await p.getByRole('tab', { name: '常用', exact: true }).click();
  assert.equal(await p.locator('#addPlot').isVisible(), true, 'peek shows the panel');
  assert.equal((await box(p, '#plotWorkspace')).y, work0, 'peek overlays, layout does not jump');
  await p.click('#addPlot'); await idle(p);
  assert.equal(await p.locator('#addPlot').isVisible(), false, 'peek closes after a command');
  await reopen();
  assert.equal(await p.locator('#addPlot').isVisible(), false, 'collapsed state remembered');
  await p.keyboard.press('Control+F1');
  assert.equal(await p.locator('#addPlot').isVisible(), true);
  pass('pane splitter (drag/keys/reset/persist), equal-height format pane, collapsible ribbon');

  // Data pane: explorer list, property grid, foldable sections remembered across reloads.
  await p.locator('#sourceList .source-item').first().click();
  // Rarely needed facts start collapsed: file info (incl. SHA-256), dependencies, data preview.
  for (const sel of ['details.source-facts', 'details.source-preview']) assert.equal(await p.locator('#sourceDetail ' + sel).getAttribute('open'), null, sel + ' starts collapsed');
  assert.equal(await p.locator('#sourceDetail .hash-value').isVisible(), false, 'hash hidden until asked for');
  await p.locator('#sourceDetail details.source-facts > summary').click();
  assert.match(await p.locator('#sourceDetail details.source-facts .prop-grid').innerText(), /原始檔[\s\S]*大小[\s\S]*SHA-256/);
  const hashBox = await box(p, '#sourceDetail .hash-value');
  assert.ok(hashBox.height < 20, 'hash stays on one line');
  await p.locator('#sourceDetail details.source-preview > summary').click();
  await p.locator('#sourceDetail .source-preview select').first().selectOption({ index: 0 }).catch(() => {});
  assert.notEqual(await p.locator('#sourceDetail details.source-preview').getAttribute('open'), null, 'stays open across re-render');
  const fold = p.getByRole('button', { name: '收合「資料來源」' });
  await fold.click();
  assert.equal(await p.locator('#sourceList').isVisible(), false);
  await reopen();
  assert.equal(await p.locator('#sourceList').isVisible(), false, 'folded section remembered');
  await p.getByRole('button', { name: '展開「資料來源」' }).click();
  assert.equal(await p.locator('#sourceList').isVisible(), true);
  pass('data pane: explorer list, property grid, foldable sections');

  // Chart cards: icon commands (no extra SVG in the card), one emphasised primary action.
  const card = p.locator('.plot-card').first();
  assert.equal(await card.getByRole('button', { name: '加入曲線' }).getAttribute('data-glyph'), 'plus');
  assert.ok((await card.getByRole('button', { name: '加入曲線' }).getAttribute('class')).includes('card-primary'));
  assert.equal(await card.locator('svg').count(), 1, 'only the chart itself is an SVG');
  // Format-pane divider: drag, keys, double-click reset, remembered.
  const iw = async () => (await box(p, '.plot-card .plot-inspector')).width;
  const i0 = await iw(), hb = await box(p, '.plot-card .insp-handle');
  await p.mouse.move(hb.x + 3, hb.y + 100); await p.mouse.down(); await p.mouse.move(hb.x + 3 + 60, hb.y + 100, { steps: 4 }); await p.mouse.up();
  assert.ok(Math.abs(await iw() - (i0 - 60)) <= 3, 'drag right narrows the format pane');
  await p.locator('.plot-card .insp-handle').first().press('ArrowLeft');
  assert.ok(Math.abs(await iw() - (i0 - 44)) <= 3, 'arrow left widens by 16 px');
  await reopen(); await p.waitForFunction(() => document.querySelector('.plot-card .insp-handle'));
  assert.ok(Math.abs(await iw() - (i0 - 44)) <= 3, 'width remembered');
  await p.locator('.plot-card .insp-handle').first().dblclick();
  assert.ok(Math.abs(await iw() - i0) <= 3, 'double-click resets');
  // Single chart page grows with the window.
  await p.locator('#plotNavigation .plot-tabs button').nth(1).click();
  const svgH = (await box(p, '.plot-card.plot-single .plot-canvas svg')).height;
  await resize(p, { width: 1440, height: 1100 });
  assert.ok((await box(p, '.plot-card.plot-single .plot-canvas svg')).height > svgH + 150, 'single chart fills taller windows');
  await resize(p, { width: 1440, height: 900 });
  await p.locator('#plotNavigation [data-nav-key=all]').click();
  pass('chart cards: icon commands and primary action; format-pane divider; single chart fills the canvas');

  // Format pane: everyday sections first; advanced ones folded; trace style behind a remembered toggle.
  const fp = p.locator('.plot-card .plot-inspector').first();
  const order = await fp.evaluate(e => [...e.children].map(c => (c.querySelector(':scope > h4, :scope > summary, :scope > .fold-toggle') || c).textContent.trim()));
  assert.deepEqual(order.slice(2, 5), ['數列', '曲線設定', '標記'], 'series category first: curves, markers');
  assert.deepEqual(order.filter(t => ['數列', '座標軸', '外觀', '版面'].includes(t)), ['數列', '座標軸', '外觀', '版面'], 'Excel-style categories in order');
  assert.ok(order.indexOf('版面配置') > order.indexOf('名稱與匯出'));
  assert.equal(await fp.locator('details[open]').count(), 0, 'advanced groups start folded');
  const styleToggle = fp.getByRole('button', { name: '曲線樣式' }).first();
  assert.equal(await styleToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await fp.getByLabel('曲線線寬').first().isVisible(), false, 'trace style hidden by default');
  const nameBox = await fp.getByLabel('曲線名稱').first().boundingBox(), inspBox = await fp.boundingBox();
  assert.ok(nameBox.x + nameBox.width <= inspBox.x + inspBox.width, 'trace row fits the pane');
  await styleToggle.click();
  await fp.getByLabel('曲線線寬').first().fill('2.5'); await fp.getByRole('button', { name: '套用曲線樣式' }).first().click();
  assert.equal(await fp.getByRole('button', { name: '曲線樣式' }).first().getAttribute('aria-expanded'), 'true', 'stays open after the chart redraws');
  await fp.getByRole('button', { name: '曲線樣式' }).first().click();
  // Category tabs jump to their group; the pane keeps its scroll position when the chart redraws.
  await fp.locator('.insp-tabs button[data-cat=look]').click();
  await p.waitForFunction(() => { const i = document.querySelector('.plot-card .plot-inspector'), h = i.querySelector('.insp-cat[data-cat=look]'); return Math.abs(h.getBoundingClientRect().top - i.querySelector('.insp-tabs').getBoundingClientRect().bottom) < 8 || (i.scrollTop > 0 && i.scrollTop + i.clientHeight >= i.scrollHeight - 2); });
  assert.equal(await fp.locator('.insp-tabs button[data-cat=look]').getAttribute('aria-pressed'), 'true');
  await p.waitForFunction(() => document.querySelector('.plot-card .plot-inspector').scrollTop > 0);
  const pane = p.locator('.plot-card .plot-inspector').first(), nameField = pane.getByLabel('曲線名稱').first();
  const atRest = () => pane.evaluate(async e => {
    for (let still = 0, last = e.scrollTop; still < 12;) { await new Promise(requestAnimationFrame); still = e.scrollTop === last ? still + 1 : 0; last = e.scrollTop; }
    return e.scrollTop;
  });
  // The tab jump is a smooth scroll that left the name field under the pane's tabs: focusing it must uncover it.
  await atRest(); await nameField.focus(); await atRest();
  assert.ok(await pane.evaluate(i => document.activeElement.getBoundingClientRect().top >= i.querySelector('.insp-tabs').getBoundingClientRect().bottom), 'the field being edited is not hidden under the pane tabs');
  // From a fixed position with both this field and the next in full view, a redraw must not move the pane.
  await pane.evaluate(e => { e.scrollTop = 40; }); await nameField.fill('renamed');
  const scroll0 = await atRest(); assert.equal(scroll0, 40);
  await p.keyboard.press('Tab');
  assert.ok(Math.abs(await p.locator('.plot-card .plot-inspector').first().evaluate(e => e.scrollTop) - scroll0) <= 2, 'scroll kept after redraw');
  await p.waitForFunction(() => { const a = document.activeElement; return a !== document.body && a.closest('.plot-card .plot-inspector') && a.getAttribute('aria-label') !== '曲線名稱'; });
  await p.click('#undoPlot');
  // Excel-style label | value rows inside groups.
  await p.locator('.plot-card .plot-inspector').first().getByText('圖表屬性與註解', { exact: true }).click();
  assert.ok(await p.locator('.plot-card .plot-inspector details .frow .flabel', { hasText: 'X 軸' }).count() >= 1, 'axis row has a label column');
  await p.locator('.plot-card .plot-inspector').first().getByText('圖表屬性與註解', { exact: true }).click();
  pass('format pane: everyday first, advanced folded, trace style remembered');

  // No horizontal overflow from phone to wide desktop; narrow screens stack the inspector below the chart.
  for (const w of [320, 390, 768, 1024, 1100, 1280, 1440, 1920]) {
    await resize(p, { width: w, height: 800 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow at ${w}`);
    if (w <= 768) {
      const c = await box(p, '.plot-card .plot-canvas'), i = await box(p, '.plot-card .plot-inspector');
      assert.ok(i.y >= c.y + c.height - 1, `stacked inspector at ${w}`);
    }
  }
  pass('no horizontal overflow 320–1920 px; inspector stacks on narrow screens');

  assert.deepEqual(errors, []);
  const q = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await q.goto(url); await idle(q);
  const dt = await q.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['# GHz S DB R 50\n1 -20 10\n2 -26 20\n'], 'dropped.s1p')); return d; });
  await q.dispatchEvent('#plotWorkspace', 'drop', { dataTransfer: dt });
  await q.waitForFunction(() => document.querySelector('#sourceManager').textContent.includes('dropped.s1p'));
  assert.equal(await q.getByRole('button', { name: '畫成圖表' }).isVisible(), true);
  pass('files dropped on the workspace are imported');
  // Template imports can really be reached with the mouse.
  await q.getByRole('button', { name: '畫成圖表' }).click();
  for (const [kind, group, name] of [['xy', '圖表外觀與模板', '匯入自訂模板'], ['smith', 'Smith 格線與刻度', '匯入 Smith 格線模板'], ['polar', 'Polar 格線與刻度', '匯入 Polar 格線模板']]) {
    await q.locator('.plot-card').getByLabel('圖表類型').selectOption(kind);
    const d = q.locator('.plot-card .plot-inspector > details').filter({ hasText: group });
    if (!await d.evaluate(e => e.open)) await d.locator('summary').first().click();
    const [chooser] = await Promise.all([q.waitForEvent('filechooser', { timeout: 5000 }), d.getByRole('button', { name }).click()]);
    assert.ok(chooser, name);
  }
  pass('template imports open the file chooser');
  await b.close();
  console.log('\n14 UI shell checks passed');
})().catch(e => { console.error(e); process.exit(1); });
