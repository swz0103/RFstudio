/** The browser-storage section is folded by default; suites that use its buttons open it first, as a user would. */
async function openStorage(page) {
  await page.locator('#previewPanel .side .section-toggle').waitFor({state: 'attached'});
  const toggle = page.locator('#previewPanel .side .section-toggle[aria-expanded=false]');
  if (await toggle.count()) await toggle.click();
}
module.exports = {openStorage};
