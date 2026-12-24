/** The same helpers as product.py, for the suites written for Node. */
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const PAGE = pathToFileURL(process.env.RF_HTML || path.resolve(__dirname, '../../release/RF_Studio.html')).href;
const go = (page, name) => page.locator('.b-nav').getByText(name, { exact: true }).click();
/** Show one of the full panels by its number, or all of them, as 校正板 > 進階工具 does. */
async function panels(page, tool = -1) {
  if (!await page.locator('#rfAnalysisPanel').isVisible()) { await go(page, '校正板'); await page.getByRole('button', { name: '進階工具', exact: true }).click(); }
  await page.locator(`.analysis-launch [data-tool="${tool}"]`).evaluate(b => b.click());
}
/** Change the window size and wait for the page to react. */
async function resize(page, size) {
  await page.setViewportSize(size);
  await page.waitForFunction(w => innerWidth === w, size.width);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}
module.exports = { PAGE, go, panels, resize };
