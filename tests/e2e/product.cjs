/** The same helpers as product.py, for the suites written for Node. */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const PAGE = pathToFileURL(process.env.RF_HTML || path.resolve(__dirname, '../../release/RF_Studio.html')).href;
const go = (page, name) => page.locator('.b-nav').getByText(name, { exact: true }).click();
/** Show one of the full panels by its number, or all of them, as 校正板 > 進階工具 does. */
async function panels(page, tool = -1) {
  if (!await page.locator('#rfAnalysisPanel').isVisible()) { await go(page, '校正板'); await page.getByRole('button', { name: '進階工具', exact: true }).click(); }
  await page.locator(`.analysis-launch [data-tool="${tool}"]`).evaluate(b => b.click());
}
/** One tool of the 分析 page: choose files, set values, take the exported file. */
async function analysis(page, name) {
  const button = (n, scope = page) => scope.getByRole('button', { name: n, exact: true }), own = page.locator('.b-tool-own');
  await go(page, '分析'); if (await button('全部分析').isVisible()) await button('全部分析').click();
  await button(name, page.locator('.b-home')).click();
  return {
    own, button: n => button(n, own), title: () => own.locator('h1').innerText(), note: () => own.locator('.b-result-head .b-note').innerText(),
    async pick(file, slot = 0) { await own.locator('.b-field').nth(slot).click(); await page.locator('.b-pick').filter({ has: page.getByText(file, { exact: true }) }).first().click(); },
    async fill(label, value) { await own.getByLabel(label, { exact: true }).fill(String(value)); await page.keyboard.press('Enter'); },
    select: (label, value) => own.getByLabel(label, { exact: true }).selectOption(value),
    value: async n => (await own.locator('.b-value').filter({ has: page.getByText(n, { exact: true }) }).locator('b').innerText()).replace('−', '-'),
    async export(n) { const [d] = await Promise.all([page.waitForEvent('download'), button(n, own).click()]); return fs.readFileSync(await d.path()); }
  };
}
/** Change the window size and wait for the page to react. */
async function resize(page, size) {
  await page.setViewportSize(size);
  await page.waitForFunction(w => innerWidth === w, size.width);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}
module.exports = { PAGE, analysis, go, panels, resize };
