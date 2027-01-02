// The delivered file has no 「計算」: nothing points to it, and a project that was worked on with it loses nothing here.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { engine } = require('../support/browser.cjs');
const { PAGE, analysis, go } = require('./product.cjs');
const FULL = pathToFileURL(path.resolve(__dirname, '../../build/RF_Studio_analysis.html')).href, pass = n => console.log('PASS', n);
(async () => {
  const b = await engine.launch(), errors = [];
  const open = async page => { const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(String(e))); await p.goto(page); await p.locator('#bench').waitFor(); await p.evaluate(() => { delete window.showSaveFilePicker; }); return p; };
  const save = async p => { const [d] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('Control+s')]); return { name: 'work.rfproject', mimeType: 'application/octet-stream', buffer: fs.readFileSync(await d.path()) }; };
  const load = async (p, file) => { await p.locator('#project').setInputFiles(file); await p.waitForFunction(() => /已開啟/.test(document.getElementById('status').textContent) && !document.querySelector('#bench').inert); }, here = p => p.locator('.b-nav [aria-current]').textContent();
  const line = { name: 'line.s2p', mimeType: 'text/plain', buffer: Buffer.from('# GHz S DB R 50\n' + Array.from({ length: 60 }, (_, i) => `${1 + i / 20} ${-20 + i / 10} ${i} -1 -30 -1 -30 ${-18 + i / 9} 7`).join('\n')) };

  // A project left on a calculation, with settings of its own.
  const full = await open(FULL); await full.locator('#file').setInputFiles(line); await full.waitForFunction(() => /已匯入/.test(document.getElementById('status').textContent));
  const board = await analysis(full, '線寬計算'); await board.fill('板厚', '0.77'); const made = await save(full);

  const p = await open(PAGE); await load(p, made); assert.equal(await here(p), '曲線圖', 'the page that is not there gives way to the chart'); assert.ok(await p.locator('.w-win .b-canvas > svg, .b-chart .b-file').count() > 0);
  await go(p, '首頁'); assert.equal(await p.getByText('計算工具', { exact: true }).count(), 0); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'without-home.png') });
  await p.keyboard.press('Control+k'); const find = p.locator('.b-search input'); for (const word of ['穩定度', '曲線處理', '線寬計算']) { await find.fill(word); await p.waitForTimeout(100); assert.equal(await p.locator('.b-search').getByText(word, { exact: true }).count(), 0, word); } await p.keyboard.press('Escape');
  for (const key of ['1', '2', '3', '4', '5', '6']) await p.keyboard.press('Alt+' + key); assert.ok(['校正', '原理'].includes(await here(p)), 'the keys go by the pages that are there');
  pass('no page, tool, search or key leads to a calculation');

  // Worked on and saved here, opened there again: the settings are as they were left.
  await go(p, '曲線圖'); await p.locator('#file').setInputFiles({ ...line, name: 'two.s2p', buffer: Buffer.concat([line.buffer, Buffer.from('\n')]) }); await p.waitForFunction(() => /已匯入/.test(document.getElementById('status').textContent)); const again = await save(p);
  const back = await open(FULL); await load(back, again); const kept = await analysis(back, '線寬計算'); assert.equal(await kept.own.getByLabel('板厚', { exact: true }).inputValue(), '0.77'); assert.equal(await back.evaluate(() => document.querySelectorAll('.b-page').length > 0), true);
  pass('settings of the calculations stay in a project that is saved without them');
  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench without tools');
})().catch(e => { console.error(e); process.exit(1); });
