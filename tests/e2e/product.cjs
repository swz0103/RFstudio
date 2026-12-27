/** The same helpers as product.py, for the suites written for Node. */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const PAGE = pathToFileURL(process.env.RF_HTML || path.resolve(__dirname, '../../release/RF_Studio.html')).href;
const go = (page, name) => page.locator('.b-nav').getByText(name, { exact: true }).click();
/** A button of the row above the page. */
const tool = (page, name) => page.locator('.w-rib').getByRole('button', { name, exact: true });
/** The numbers of a file in their window: as a user does it, two presses on its name. */
async function table(page, file) {
  await go(page, '圖表'); if (!await page.locator('.b-chart .b-file').first().isVisible()) await tool(page, '檔案清單').click();
  await page.locator('.b-chart .b-file').filter({ hasText: file ?? '' }).first().dblclick(); await page.locator('.w-win.on .b-table').waitFor();
}
/** The details of the chart, open or opened. */
async function details(page) { if (!await page.locator('.b-chart .b-props').isVisible()) await tool(page, '圖表細節').click(); }
/** One tool of the 分析 page: choose files, set values, take the exported file. */
async function analysis(page, name) {
  const button = (n, scope = page) => scope.getByRole('button', { name: n, exact: true }), own = page.locator('.b-tool-own');
  await go(page, '分析'); await tool(page, name).click();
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
/** Opens one group of the chart settings; the others close. */
async function section(page, name) { const head = page.locator('.b-chart .b-props').getByRole('button', { name: name + '設定', exact: true }); if (await head.getAttribute('aria-expanded') !== 'true') await head.click(); }
/** Presses the button that shows a look, changes what is in its box, and closes it. */
async function styled(page, name, change) { if (await page.locator('.b-diagram').isVisible()) await reach(page, name + '樣式'); await page.locator('.b-page:visible .b-props').getByRole('button', { name: name + '樣式', exact: true }).click(); const box = page.locator('.b-look'); await change(n => box.getByLabel(n, { exact: true }), async (n, v) => { await box.getByLabel(n, { exact: true }).fill(v); await page.keyboard.press('Enter'); }); await page.keyboard.press('Escape'); await box.waitFor({ state: 'detached' }); }
/** A field or button of the diagram settings, after opening the group it stands in. */
async function reach(page, name) {
  const props = page.locator('.b-diagram .b-props'), it = props.getByLabel(name, { exact: true }).or(props.getByRole('button', { name, exact: true })).first(); if (await it.count()) return it;
  const heads = props.locator('.b-sec-head'); for (let i = 0; i < await heads.count(); i++) if (await heads.nth(i).getAttribute('aria-expanded') !== 'true') { await heads.nth(i).click(); if (await it.count()) return it; }
  return it;
}
/** Opens 更多 when a setting stands behind it. */
async function unfold(at) { await at.evaluate(n => { const d = n.closest('details'); if (d) d.open = true; }); return at; }
/** Chooses a value in a list, or in a row of small pictures. */
async function choose(at, value) { await unfold(at); if (await at.evaluate(n => n.matches('.b-pics'))) await at.locator(`[data-v="${value}"]`).click(); else await at.selectOption(value); }
module.exports = { PAGE, analysis, choose, details, go, reach, resize, section, styled, table, tool, unfold };
/** What a metafile holds: the words of its texts, how many records of each kind, and its size in millimetres. */
module.exports.readEmf = data => {
  const text = [], kinds = {}; let at = 0; while (at < data.length) { const type = data.readUInt32LE(at), size = data.readUInt32LE(at + 4); if (size < 8) throw Error('broken record'); kinds[type] = (kinds[type] ?? 0) + 1; if (type === 84) { const n = data.readUInt32LE(at + 44), from = at + data.readUInt32LE(at + 48); text.push(data.toString('utf16le', from, from + n * 2)); } at += size; }
  return { text, kinds, wide: data.readInt32LE(32) / 100, high: data.readInt32LE(36) / 100, whole: at === data.length && data.readUInt32LE(48) === data.length && data.readUInt32LE(40) === 0x464d4520 };
};
