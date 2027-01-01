// The calibration is part of the project: saved, opened again and worked out to the same numbers.
// Run after `npm run build`: node tests/e2e/bench-cal-remembered.cjs
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const data = path.join(root, 'tests/fixtures/measured/pcb-sma-multiline');
const pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), errors = [];
  await context.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const p = await context.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), go = name => p.locator('.b-nav').getByText(name, { exact: true }).click();
  const heading = () => p.locator('.b-cal h1:visible').first().innerText(), result = p.locator('.b-cal-result'), head = result.locator('.b-result-head'), solved = () => result.locator('h1').waitFor({ timeout: 20000 });
  const take = async press => { const w = p.waitForEvent('download'); await press(); return fs.readFileSync(await (await w).path()); }, output = () => take(() => button('輸出 S2P').click()), project = () => take(() => p.keyboard.press('Control+s'));
  const openProject = async bytes => { await p.goto(url); await p.locator('#bench').waitFor(); await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: bytes }); await p.waitForFunction(() => /已開啟/.test(document.querySelector('#status').textContent)); };
  const as = (from, name) => ({ name, mimeType: 'text/plain', buffer: fs.readFileSync(path.join(data, from)) });

  await p.goto(url); await p.locator('#bench').waitFor(); await go('校正');
  for (const m of ['單線 TRL', '去嵌入', 'SOLT']) await button(m).click();
  assert.equal(await p.locator('.w-tabs').getByText('未存檔').count(), 0, 'looking at the methods is not a change');
  await p.locator('#file').setInputFiles([as('line_0_0mm.s2p', 'thru_0mm.s2p'), as('line_2_5mm.s2p', 'line_2.5mm.s2p'), as('line_10_0mm.s2p', 'board.s2p'), as('short_0_0mm.s2p', 'short.s2p'), as('Gamma_12.s1p', 'switch_reverse.s1p'), as('Gamma_21.s1p', 'switch_forward.s1p')]);
  await button('單線 TRL').click(); await button('標準件與選項').click(); await p.getByLabel('線的阻抗', { exact: true }).fill('49'); await p.keyboard.press('Enter');
  await button('開始校正').click(); await solved(); const said = await heading(), first = await output(), text = first.toString('utf8');
  for (const line of [/^! 參考阻抗 1 Ω/m, /^! 長度：0 mm、2\.5 mm；參考面：直通的正中央；線的阻抗：49 Ω；等效介電常數：從線算出$/m, /^! 切換項：已使用$/m, /^! 待測件：board\.s2p$/m]) assert.match(text, line);
  assert.ok(text.split('! 使用的檔案（SHA-256）\n')[1].includes(`! board.s2p　${crypto.createHash('sha256').update(fs.readFileSync(path.join(data, 'line_10_0mm.s2p'))).digest('hex')}\n`), 'the end proves which file was corrected');
  pass('the exported file states what it rests on');

  await go('曲線圖'); await go('校正'); assert.equal(await heading(), said, 'the result is still there after a look at another page');
  const saved = await project(); await openProject(saved); await go('校正'); await solved(); assert.equal(await heading(), said);
  assert.ok((await output()).equals(first), 'every number is the same'); assert.ok(!/不一樣/.test(await head.innerText())); assert.equal(await p.locator('.w-tabs').getByText('未存檔').count(), 0, 'opening and working it out again changes nothing');
  await button('改設定').click(); await button('標準件與選項').click(); assert.equal(await p.getByLabel('線的阻抗', { exact: true }).inputValue(), '49');
  pass('saved, opened again, and worked out to the same bytes');

  // The chart keeps the earlier numbers until the user says otherwise.
  await button('校正結果').click(); await button('畫成曲線圖').click(); await p.locator('.w-win .b-canvas > svg').waitFor(); await go('校正');
  await button('改設定').click(); await p.getByLabel('線的阻抗', { exact: true }).fill('45'); await p.keyboard.press('Enter');
  await p.getByText('設定改過，重新校正後結果才會更新').waitFor(); await button('校正結果').click(); assert.match(await head.innerText(), /這是改之前的結果/);
  await button('重新校正').click(); await head.getByText('改之前').waitFor({ state: 'detached', timeout: 20000 }); assert.match(await head.innerText(), /曲線圖畫的還是之前的結果/); assert.ok(!(await output()).equals(first));
  await button('更新曲線圖').click(); await head.getByText('曲線圖畫的還是').waitFor({ state: 'detached' });
  pass('a changed setting marks the result and the chart as out of date until both are renewed');

  // Settings without a result, and a project without a calibration.
  await button('改設定').click(); await p.getByLabel('線的阻抗', { exact: true }).fill('47'); await p.keyboard.press('Enter'); await openProject(await project()); await go('校正');
  assert.match(await heading(), /個檔案都對上了/); assert.equal(await button('單線 TRL').getAttribute('aria-pressed'), 'true'); await button('標準件與選項').click(); assert.equal(await p.getByLabel('線的阻抗', { exact: true }).inputValue(), '47');
  await p.locator('#project').setInputFiles({ name: 'b.rfproject', mimeType: 'application/octet-stream', buffer: saved }); await solved(); assert.equal(await heading(), said, 'a project opened on this page shows its own result');
  assert.deepEqual(errors, []); pass('settings without a result stay settings; another project replaces them');
  await b.close(); console.log('PASS bench remembered calibration');
})().catch(e => { console.error(e); process.exit(1); });
