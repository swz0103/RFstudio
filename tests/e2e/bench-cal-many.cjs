// Several devices with one set of standards. Run after `npm run build`: node tests/e2e/bench-cal-many.cjs
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..');
const { TOOLS } = require('./product.cjs');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), go = name => p.locator('.b-nav').getByText(name, { exact: true }).click(), shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  const heading = () => p.locator('.b-cal h1:visible').first().innerText(), solved = () => p.locator('.b-cal-result h1').waitFor({ timeout: 20000 }), list = p.locator('.b-result-list'), row = name => list.locator('.b-tab').filter({ hasText: name });
  const take = async press => { const w = p.waitForEvent('download'); await press(); const d = await w; return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) }; };

  const fx = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/multiport-skrf/four-port.json'))), order = [0, 1, 4, 5, 2, 3, 6, 7];
  const snp = (name, rows, keep = () => true, scale = 1) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + rows.map((r, k) => keep(k) ? [fx.hz[k], ...(r.length === 8 ? order.map(i => r[i] * scale) : r)].join(' ') + '\n' : '').join('')) });
  const standards = [...['short', 'open', 'load'].flatMap(k => [0, 1].map(i => snp(`${k}_p${i + 1}.s1p`, fx.reflect[k][i]))), snp('thru_12.s2p', fx.line['0'][0])], half = k => k % 2 === 0;
  const boards = [snp('board1.s2p', fx.line['4'][0]), snp('board2.s2p', fx.line['11'][0]), snp('board3.s2p', fx.line['4'][0], half), snp('board4.s2p', fx.line['4'][0], undefined, .9), snp('board5.s2p', fx.line['11'][0], undefined, .9)];
  await p.goto(url); await p.locator('#bench').waitFor(); await go('校正'); await p.locator('#file').setInputFiles([...standards, ...boards]); await p.waitForFunction(() => document.querySelectorAll('.b-field:not(.empty)').length > 5);
  await button('一次校多顆').click(); await button('全選').click(); assert.equal(await p.locator('.b-pick.on').count(), 5); await shot('m_pick'); await p.keyboard.press('Escape'); assert.equal(await button('共 5 顆').count(), 1);
  await button('開始校正').click(); await solved(); assert.equal(await heading(), '4 顆校正完成，1 顆沒有校正'); assert.equal(await list.locator('.b-tab').count(), 6); assert.match(await row('board3').innerText(), /沒有校正/); await shot('m_all');
  pass('five devices at once; the one with other frequencies is set aside and the rest are done');

  const zip = await take(() => button('全部輸出').click()), entries = zip.bytes.toString('latin1'); assert.equal(zip.name, '校正結果.zip');
  await row('board2').click(); assert.equal(await heading(), '校正完成，9 點都有結果'); const alone = await take(() => button('輸出 S2P').click()); assert.equal(alone.name, 'board2_校正.s2p'); assert.ok(entries.includes(alone.bytes.toString('latin1')), 'the file in the archive is the one written alone');
  const said = alone.bytes.toString('utf8'); assert.match(said, /^! 待測件：board2\.s2p$/m); assert.ok(said.includes(`! board2.s2p　${crypto.createHash('sha256').update(boards[1].buffer).digest('hex')}\n`)); assert.doesNotMatch(said, /board[1345]/, 'a device names its own file and not the others');
  { // Two devices are looked at in the same place; one without a result leads back to the page that says why.
    const back = button('回到放大前'), ticks = () => p.locator('.b-cal-result .b-canvas>svg text').allTextContents(); await button('放大').click(); await back.waitFor(); const near = await ticks(); await button('放大到整個視窗').click(); await row('board1').click(); await back.waitFor(); assert.deepEqual((await ticks()).filter(v => /^\d/.test(v)), near.filter(v => /^\d/.test(v)), 'the same frequencies');
    await row('board3').click(); assert.ok(await p.locator('.b-cal-result h1').isVisible()); assert.equal(await p.locator('[inert]').count(), 0); assert.equal(await button('放大到整個視窗').count(), 0);
  }
  await row('board3').click(); assert.equal(await heading(), 'board3 沒有校正'); await shot('m_missing'); await button('只用相同的 5 點').click(); await p.waitForFunction(() => /^5 顆校正完成$/.test(document.querySelector('.b-cal-result h1').textContent), undefined, { timeout: 20000 }); assert.match(await row('board3').innerText(), /都有結果/);
  await row('board1').click(); assert.equal(await heading(), '校正完成，9 點都有結果', 'the others keep all their points');
  pass('one archive, each file named after its device; the shared points are used only for the device that needs it');

  const saved = (await take(() => p.keyboard.press('Control+s'))).bytes; await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: saved }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); await go('校正'); await solved();
  assert.equal(await heading(), '5 顆校正完成'); await row('board2').click(); assert.ok((await take(() => button('輸出 S2P').click())).bytes.equals(alone.bytes)); assert.equal(await p.locator('.b-cal-result .b-bad').count(), 0);
  pass('all of them come back with the project');

  { // A typed range stays from one device to the next.
    const range = p.locator('.b-cal-result').getByRole('button', { name: '圖的範圍', exact: true }), low = p.getByRole('textbox', { name: 'Y 軸下限', exact: true }); await row('board1').click(); await range.click(); await low.fill('-90'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); await row('board2').click(); await range.click(); assert.equal(await low.inputValue(), '-90'); await button('全部自動').click(); await row('board1').click(); await range.click(); assert.equal(await low.inputValue(), ''); await p.keyboard.press('Escape');
  }
  if (TOOLS) { // All results against each other, or one of them by itself.
    const more = p.locator('.b-cal-result').getByRole('button', { name: '計算', exact: true }), item = n => p.getByRole('menuitem', { name: n, exact: true }), own = p.locator('.b-tool-own');
    await row('全部').click(); await more.click(); await item('批次統計').click(); await own.locator('h1').waitFor(); assert.match(await own.innerText(), /board1_校正[^]*board5_校正/); await go('校正'); await row('全部').click(); await more.click(); await item('board4').hover(); await item('濾波器').click(); await own.locator('.b-field').getByText('board4_校正').waitFor(); await go('校正');
  }
  await row('全部').click(); assert.equal(await button('規格檢查').count(), TOOLS ? 1 : 0);
  if (TOOLS) {
  await button('規格檢查').click(); await button('加一條規格').click(); await p.getByLabel('第 1 條參數').selectOption('1,0'); await p.getByLabel('第 1 條方向').selectOption('min'); await p.getByLabel('第 1 條數值', { exact: true }).fill('-0.5'); await p.keyboard.press('Enter');
  const judged = p.locator('.b-judged .b-tab'); await p.waitForFunction(() => document.querySelectorAll('.b-judged b.fail').length > 0); assert.equal(await judged.count(), 5); assert.deepEqual(await judged.locator('b').allInnerTexts(), ['合格', '合格', '合格', '不合格', '不合格']); assert.equal(await p.locator('.b-tool-own h1').innerText(), '2 個不合格，3 個合格'); await shot('m_judge');
  await button('輸出報告').click(); const pages = p.locator('.w-report .rp-page'); assert.equal(await pages.count(), 6, 'a list and one page for each file'); assert.match(await pages.first().innerText(), /不合格[^]*5 個檔案，2 個不是「合格」/);
  const [report, origin] = (await take(() => p.locator('.w-report').getByRole('button', { name: '輸出數值' }).click())).bytes.toString('utf8').trim().split('\r\n\r\n').map(t => t.split('\r\n')); await p.keyboard.press('Escape'); assert.equal(report.length, 6); assert.equal(origin.filter(l => /,[0-9a-f]{64}$/.test(l)).length, 5, 'every file with its hash'); assert.match(report[0], /^\ufeff?檔案,參數/); assert.match(report[4], /^board4_校正,S21,.*不合格/);
  await go('校正');
  }
  await button('畫成曲線圖').click(); await p.locator('.w-win .b-canvas > svg').waitFor(); await shot('m_chart');
  assert.deepEqual(errors, []); pass('all are judged against one specification and drawn in one chart');
  await b.close(); console.log('PASS bench several devices');
})().catch(e => { console.error(e); process.exit(1); });
