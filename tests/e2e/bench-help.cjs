// The built-in help: every analysis has a topic, F1 opens the one in use, and what it says about files is true.
// Run after `npm run build`: node tests/e2e/bench-help.cjs
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url'), { engine } = require('../support/browser.cjs');
const { TOOLS } = require('./product.cjs');
const html = process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html'), pass = n => console.log('PASS', n);
(async () => {
  const b = await engine.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-TW' })).newPage(); p.setDefaultTimeout(10000);
  try {
    await p.goto(pathToFileURL(html).href); await p.locator('#bench').waitFor();
    const help = p.locator('dialog.w-help'), title = help.locator('article > h3'), go = n => p.locator('.b-nav').getByText(n, { exact: true }).click(), shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); }, asked = async want => { await p.keyboard.press('F1'); await help.waitFor(); assert.equal(await title.innerText(), want); await p.keyboard.press('Escape'); await help.waitFor({ state: 'detached' }); };
    for (const [page, topic] of [['首頁', '匯入量測檔'], ['校正', '校正'], ['曲線圖', '畫圖'], ['方塊圖', '方塊圖']]) { await go(page); await asked(topic); }
    // Without the tools, the help opened last is the one of the diagrams, and no topic is about a tool that is not there.
    if (TOOLS) await go('計算'); const names = TOOLS ? (await p.locator('.w-rib button').allInnerTexts()).map(t => t.trim()).filter(Boolean) : []; if (TOOLS) assert.ok(names.length >= 18, names.join()); for (const n of names) { await p.locator('.w-rib').getByRole('button', { name: n, exact: true }).click(); await asked(n); }
    pass(`F1 explains the page and each of the ${names.length} analyses`);
    await p.getByRole('button', { name: '使用說明 (F1)' }).click(); await shot('help'); const list = help.locator('nav button'), all = await list.count(); assert.equal(await help.locator('nav [aria-current=true]').innerText(), names.at(-1) ?? '方塊圖'); assert.equal(await help.getByText('曲線處理', { exact: true }).count(), TOOLS ? 1 : 0);
    await help.getByLabel('找說明').fill('IEEE 370'); assert.deepEqual(await list.allInnerTexts(), ['去嵌入']); assert.equal(await title.innerText(), '去嵌入'); await help.getByLabel('找說明').fill('沒有這個'); assert.equal(await list.count(), 0); await help.getByLabel('找說明').fill(''); assert.equal(await list.count(), all);
    for (let i = 0; i < all - 1; i++) { await list.nth(i).click(); assert.ok(await help.locator('article ol li').count(), await title.innerText()); } await p.keyboard.press('Escape'); await p.keyboard.press('Control+k'); await p.locator('.b-search input').fill('快捷鍵'); await p.keyboard.press('Enter'); assert.equal(await title.innerText(), '快捷鍵'); await p.keyboard.press('Escape'); pass('topics are found by any word in them, and the keys are one of them');
    // Two sentences of the help that a test can hold to their word.
    const file = name => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# GHz S MA R 50\n1 .5 0\n2 .4 0\n') }), said = t => p.waitForFunction(v => document.getElementById('status').textContent.includes(v) && !document.querySelector('#bench').inert, t);
    await p.locator('#file').setInputFiles(file('a.s1p')); await said('已匯入'); await p.locator('#file').setInputFiles(file('b.s1p')); await said('「a」'); await p.keyboard.press('Control+k'); await p.locator('.b-search input').fill('s1p'); await p.waitForTimeout(100); await p.keyboard.press('Escape'); await go('曲線圖'); assert.equal(await p.getByText('b.s1p').count(), 0); assert.equal(await p.locator('.b-files .b-file, .b-side .b-file').count(), 1, 'the same content is kept once');
    await p.locator('#file').setInputFiles({ name: 'odd.csv', mimeType: 'text/csv', buffer: Buffer.from('f,a,b\n1,2,3\n2,3\n3,4,5\n') }); await said('第 3 列'); pass('the same content is kept once, and a row with too few cells is named');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await b.close(); }
  if (!process.exitCode) console.log('PASS bench help');
})();
