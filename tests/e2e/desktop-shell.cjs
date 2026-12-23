// Desktop shell acceptance (Alpha 0.36): right-click menus, dark theme, unsaved-change guards, save toast.
// Run after `npm run build`: node tests/e2e/desktop-shell.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');

const url = pathToFileURL(process.env.RF_HTML || path.resolve(__dirname, '../../release/RF_Studio_R2_M1_preview.html')).href;
const idle = p => p.waitForFunction(() => !document.querySelector('main > .bar').inert);
const pass = n => console.log('PASS', n);
// In-memory stand-in for the native save picker: the production write/verify path still runs.
const fakePicker = () => {
  window.__written = 0;
  const handle = { kind: 'file', name: 'desk.rfproject', size: 0,
    queryPermission: async () => 'granted', requestPermission: async () => 'granted',
    createWritable: async () => ({ write: async b => { handle.size = b.size; }, close: async () => { window.__written++; }, abort: async () => {} }),
    getFile: async () => ({ size: handle.size }) };
  window.showSaveFilePicker = async () => handle;
  window.showOpenFilePicker = async () => [handle];
};
const menu = p => p.locator('.context-menu');
const plotCount = p => p.locator('#plots .plot-card').count();
const prevented = (p, sel) => p.evaluate(s => {
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
  document.querySelector(s).dispatchEvent(e);
  document.querySelector('.context-menu')?.remove();
  return e.defaultPrevented;
}, sel);

(async () => {
  const b = await chromium.launch({ executablePath: process.env.RF_CHROMIUM || undefined });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(fakePicker);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(url);
  await idle(p);
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme ?? 'light'), 'light', 'default theme is light');

  // Clean workspace: closing the tab is not guarded.
  const unload = () => p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); return e.defaultPrevented; });
  assert.equal(await unload(), false, 'no close guard while nothing changed');

  await p.click('#demo'); await p.waitForFunction(() => document.querySelector('#status').textContent.includes('已解析')); await idle(p);
  await p.click('#addPlot'); await idle(p);
  await p.locator('.plot-card').getByRole('button', { name: '加入曲線' }).click(); await idle(p);

  // ---- Browser menu suppressed in chrome, kept in text fields ----
  for (const sel of ['#status', '.titlebar', '#dataTools', '.work-nav', '#plots .plot-card svg']) assert.equal(await prevented(p, sel), true, sel);
  for (const sel of ['#sourceSearch', '.plot-inspector input[aria-label="圖表名稱"]']) assert.equal(await prevented(p, sel), false, sel);
  pass('browser context menu suppressed inside the app except in text fields');

  // ---- Chart menu: open, keyboard, action ----
  const svg = p.locator('#plots .plot-card .plot-canvas svg').first();
  await svg.click({ button: 'right', position: { x: 120, y: 80 } });
  const chartMenu = p.getByRole('menu', { name: '圖表' });
  assert.equal(await chartMenu.isVisible(), true);
  const labels = await chartMenu.getByRole('menuitem').allInnerTexts();
  for (const l of ['專注檢視', '加入曲線', '複製', '刪除', '匯出 SVG', '匯出 PNG']) assert.ok(labels.some(t => t.includes(l)), l);
  await p.keyboard.press('ArrowDown');
  assert.match(await p.evaluate(() => document.activeElement.textContent), /專注檢視|加入曲線/);
  await p.keyboard.press('Escape');
  assert.equal(await menu(p).count(), 0, 'Esc closes');
  // Keyboard choose 複製: End goes to the last item, then walk back to 複製.
  await svg.click({ button: 'right', position: { x: 120, y: 80 } });
  for (let i = 0; i < 8 && !(await p.evaluate(() => document.activeElement.textContent.trim() === '複製')); i++) await p.keyboard.press('ArrowDown');
  assert.equal(await p.evaluate(() => document.activeElement.textContent.trim()), '複製');
  await p.keyboard.press('Enter'); await idle(p);
  assert.equal(await plotCount(p), 2, 'menu 複製 duplicates the chart');
  assert.equal(await menu(p).count(), 0);
  // 匯出 SVG through the menu downloads the same file as the button, in either theme.
  const exportSvg = async () => {
    await svg.click({ button: 'right', position: { x: 120, y: 80 } });
    const [d] = await Promise.all([p.waitForEvent('download'), chartMenu.getByRole('menuitem', { name: '匯出 SVG' }).click()]);
    const chunks = []; for await (const c of await d.createReadStream()) chunks.push(c);
    return Buffer.concat(chunks).toString();
  };
  const lightSvg = await exportSvg();
  assert.match(lightSvg, /<svg/);
  // Outside click closes.
  await svg.click({ button: 'right', position: { x: 120, y: 80 } });
  await p.mouse.click(700, 15);
  assert.equal(await menu(p).count(), 0, 'outside click closes');
  pass('chart menu: items, arrows/Enter/Esc, 複製 and 匯出 SVG act, outside click closes');

  // ---- Never off-screen ----
  const ws = await p.locator('#plotWorkspace').boundingBox();
  await p.mouse.click(ws.x + ws.width - 8, ws.y + ws.height - 50, { button: 'right' });
  const box = await menu(p).boundingBox();
  assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1440 && box.y + box.height <= 900, 'menu stays on screen');
  await p.keyboard.press('Escape');
  pass('menu near the window corner stays on screen');

  // ---- Canvas menu: 新增圖表 ----
  await p.mouse.click(ws.x + ws.width - 8, ws.y + ws.height - 50, { button: 'right' });
  await p.getByRole('menu', { name: '工作區' }).getByRole('menuitem', { name: '新增圖表' }).click(); await idle(p);
  assert.equal(await plotCount(p), 3, 'canvas menu adds a chart');
  pass('canvas menu adds a chart');

  // ---- Source menu: disabled state mirrors the button ----
  await p.locator('#sourceList .source-item').first().click({ button: 'right' });
  const srcMenu = p.getByRole('menu', { name: '資料來源' });
  const removeBtn = p.locator('#sourceDetail').getByRole('button', { name: '移除工作區來源' });
  const disabled = await removeBtn.isDisabled();
  assert.equal(disabled, true, 'demo source is used by a chart, so removal is disabled');
  assert.equal(await srcMenu.getByRole('menuitem', { name: '移除工作區來源' }).getAttribute('aria-disabled'), 'true');
  const [dl] = await Promise.all([p.waitForEvent('download'), srcMenu.getByRole('menuitem', { name: '下載原始檔' }).click()]);
  assert.ok(dl, 'download started');
  pass('source menu: 下載原始檔 works, 移除 mirrors the disabled button');

  // ---- Dirty-close guard and open guard ----
  assert.equal(await unload(), true, 'beforeunload is cancelled while there are unsaved changes');
  const [saved] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => document.getElementById('saveBinary').click())]);
  const buffer = require('fs').readFileSync(await saved.path());
  await idle(p); const before = await plotCount(p);
  await p.locator('#project').setInputFiles({ name: 'other.rfproject', mimeType: 'application/octet-stream', buffer });
  await p.locator('#unsavedWorkspaceDialog [data-action=cancel]').click(); await idle(p);
  assert.equal(await plotCount(p), before, 'cancel keeps the workspace');
  pass('unsaved changes: close guard registered, loading a project asks first');

  // ---- Save: toast in the status bar, guard released ----
  await p.keyboard.press('Control+s');
  await p.waitForFunction(() => document.querySelector('#statusToast:not([hidden])')?.textContent === '已儲存');
  assert.equal(await p.evaluate(() => window.__written), 1);
  assert.equal(await unload(), false, 'saved: no close guard');
  await p.waitForFunction(() => document.querySelector('#statusToast').hidden, null, { timeout: 5000 });
  pass('Ctrl+S saves, shows a transient 已儲存 toast, and clears the close guard');

  // ---- Dark theme: ribbon toggle, persistence, shortcut, unchanged export ----
  await p.getByRole('tablist', { name: '功能區' }).getByRole('tab', { name: '檢視', exact: true }).click();
  const toggle = p.getByRole('tabpanel').getByRole('button', { name: '深色主題' });
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  await toggle.click();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.equal(await p.evaluate(() => localStorage.getItem('rf-studio-theme')), 'dark');
  const bg = await p.evaluate(() => getComputedStyle(document.querySelector('.titlebar')).backgroundColor);
  assert.notEqual(bg, 'rgb(243, 244, 246)', 'chrome is dark');
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.plot-card .plot-canvas')).backgroundColor), 'rgb(255, 255, 255)', 'chart page stays paper-white');
  await p.getByRole('tablist', { name: '功能區' }).getByRole('tab', { name: '常用', exact: true }).click();
  assert.equal(await exportSvg(), lightSvg, 'exported SVG is identical in dark theme');
  await p.reload(); await idle(p);
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark', 'theme remembered across reloads');
  await p.keyboard.press('Control+Shift+L');
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme ?? 'light'), 'light');
  assert.equal(await p.evaluate(() => localStorage.getItem('rf-studio-theme')), 'light');
  pass('dark theme: View toggle, aria-pressed, remembered, Ctrl+Shift+L, paper-white chart, export unchanged');

  assert.deepEqual(errors, []);
  await b.close();
  console.log('DESKTOP SHELL CHECKS PASSED');
})().catch(e => { console.error(e); process.exit(1); });
