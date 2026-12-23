const {openStorage} = require('./panes.cjs');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');

const html = process.env.RF_HTML || path.resolve(__dirname, '../../release/RF_Studio_R2_M1_preview.html');
const url = pathToFileURL(html).href;
const s1p = rows => Buffer.from('# GHz S MA R 50\n' + rows);
const upload = (page, selector, name, buffer) => page.locator(selector).setInputFiles({
  name, mimeType: 'application/octet-stream', buffer
});
const status = (page, expected) => page.waitForFunction(
  text => document.querySelector('#status').textContent.includes(text), expected
);
const idle = page => page.waitForFunction(() => !document.querySelector('main > .bar').inert);
async function download(page, button) {
  const [result] = await Promise.all([page.waitForEvent('download'), button.click()]);
  const bytes = await readFile(await result.path());
  await idle(page);
  return bytes;
}

async function verifyPhase(page) {
  await upload(page, '#file', 'reference.s1p', s1p('1 1 179\n3 1 -179\n'));
  await status(page, '已解析');
  await idle(page);
  await page.selectOption('#mode', 'phase');
  await page.click('#addPlot');
  const chart = page.locator('.plot-card');
  await chart.getByRole('button', { name: '加入曲線' }).click();
  await upload(page, '#file', 'zero-phase.s1p', s1p('1 1 0\n2 1 0\n3 1 0\n'));
  await status(page, '已解析');
  await idle(page);
  await chart.getByRole('button', { name: '加入曲線' }).click();
  const operations = chart.locator('details').filter({ has: page.locator('summary', { hasText: '數據操作與匯出' }) });
  await operations.locator('summary').click();
  await operations.getByLabel('曲線運算').selectOption('sub');
  await operations.getByRole('button', { name: '建立衍生曲線' }).click();
  await status(page, '已建立衍生曲線');
  const csv = async () => {
    await operations.locator('summary').click();
    await operations.getByLabel('曲線 A').selectOption({ index: 2 });
    return download(page, operations.getByRole('button', { name: '匯出曲線 CSV' }));
  };
  const first = await csv();
  assert.match(first.toString('utf8'), /\r\n2,-180,/);
  const json = await download(page, page.locator('#saveProject'));
  assert.equal(JSON.parse(json).plots[0].traces.length, 3);
  await page.reload(); await openStorage(page);
  await upload(page, '#project', 'phase.rfproject', json);
  await status(page, '專案完整性驗證通過');
  await idle(page);
  assert.deepEqual(await csv(), first);
  console.log('PASS: derived phase CSV, JSON download, reload, reopen, and identical CSV');
}

async function verifyOversize(page) {
  const raw = Buffer.alloc(16 * 1024 * 1024, 'z');
  raw.write('# GHz S RI R 50\n1 .2 .3\n!');
  await upload(page, '#file', 'commented.s1p', raw);
  await status(page, '已解析');
  await idle(page);
  const downloads = [];
  page.on('download', download => downloads.push(download.suggestedFilename()));
  await page.click('#saveProject');
  await status(page, '超過 64 MiB');
  await idle(page);
  assert.match(await page.locator('#status').textContent(), /下載二進位專案/);
  assert.deepEqual(downloads, []);
  const binary = await download(page, page.locator('#saveBinary'));
  assert.equal(binary.subarray(0, 8).toString(), 'RFSBIN01');
  assert.equal(downloads.length, 1);
  await page.reload(); await openStorage(page);
  await upload(page, '#project', 'large.rfproject', binary);
  await status(page, '專案完整性驗證通過');
  await idle(page);
  assert.match(await page.locator('#info').textContent(), /1 埠 · 1 點 · 50 Ω/);
  console.log('PASS: no oversized JSON download, binary export, reload, and reopen');
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.RF_CHROMIUM || undefined,
    args: ['--disable-background-networking']
  });
  try {
    for (const verify of [verifyPhase, verifyOversize]) {
      const page = await browser.newPage();
      page.setDefaultTimeout(45_000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url); await openStorage(page);
      assert.equal(await page.locator('.version').textContent(), 'R2 · Alpha 0.' + require('../../package.json').version.split('.').at(-1));
      await verify(page);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
