/** The browser-storage section is folded by default; suites that use its buttons open it first, as a user would. */
async function openStorage(page) {
  await page.locator('#previewPanel .side .section-toggle').waitFor({state: 'attached'});
  const toggle = page.locator('#previewPanel .side .section-toggle[aria-expanded=false]');
  if (await toggle.count()) await toggle.click();
}
/** Change the window size and wait for the page to react: charts are drawn again when the width crosses the phone layout. */
async function resize(page, size) {
  await page.setViewportSize(size);
  await page.waitForFunction(w => innerWidth === w, size.width);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}
module.exports = {openStorage, resize};
