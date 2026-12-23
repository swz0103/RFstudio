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

async function verifyProjection(page) {
 await upload(page,'#file','projection.s1p',Buffer.from('# Hz S RI R 75\n1 0 0\n2 .3 .4\n3 -1 0'));
 await status(page,'已解析');await idle(page);
 await page.selectOption('#mode','phase');await page.selectOption('#projectionVersion','2');
 await page.click('#addPlot');await page.locator('.plot-card').getByRole('button',{name:'加入曲線'}).click();
 const saved=await download(page,page.locator('#saveProject')),json=JSON.parse(saved);
 assert.equal(json.version,4);assert.equal(json.view.projectionVersion,2);assert.equal(json.plots[0].traces[0].projectionVersion,2);
 const binary=await download(page,page.locator('#saveBinary'));
 await page.reload();await upload(page,'#project','projection.rfproject',binary);await status(page,'專案完整性驗證通過');await idle(page);
 assert.equal(await page.locator('#projectionVersion').inputValue(),'2');
 assert.deepEqual(JSON.parse(await download(page,page.locator('#saveProject'))),json);
 console.log('PASS: V4 engineering projection actual JSON/binary export and restored preview/trace');
}

async function verifyPhaseAnalysis(page) {
 await upload(page,'#file','delay.s1p',Buffer.from('# GHz S MA R 75\n1 1 170\n1.1 1 134\n1.2 0 0\n1.3 1 -170\n1.4 1 154'));
 await status(page,'已解析');await idle(page);
 assert.equal(await page.locator('#projectionVersion').inputValue(),'2');
 assert.equal(await page.locator('#mode option[value="group-delay"]').isDisabled(),false);
 await page.selectOption('#projectionVersion','1');
 assert.equal(await page.locator('#mode option[value="group-delay"]').isDisabled(),true);
 await page.selectOption('#projectionVersion','2');await page.selectOption('#mode','phase-unwrapped');
 await page.click('#addPlot');
 const chart=page.locator('.plot-card');
 await chart.getByRole('button',{name:'加入曲線'}).click();
 await page.selectOption('#mode','group-delay');await chart.getByRole('button',{name:'加入曲線'}).click();
 const ops=chart.locator('details').filter({has:page.locator('summary',{hasText:'數據操作與匯出'})});
 const csv=async()=>{
  await ops.locator('summary').click();await ops.getByLabel('曲線 A').selectOption({index:1});
  return download(page,ops.getByRole('button',{name:'匯出曲線 CSV'}));
 };
 const first=await csv(),rows=first.toString('utf8').trim().split('\r\n');
 assert.match(rows[0],/群延遲 \(s\)/);
 assert.equal(rows.length,6);assert.equal(rows[3].split(',')[1],'');
 for(const k of [1,2,4,5])assert.ok(Math.abs(Number(rows[k].split(',')[1])-1e-9)<1e-20);
 await chart.getByLabel('圖表類型').selectOption('smith');
 assert.equal(await chart.getByLabel('圖表類型').inputValue(),'xy');
 const json=JSON.parse(await download(page,page.locator('#saveProject')));assert.equal(json.version,4);
 assert.deepEqual(json.plots[0].traces.map(t=>t.mode),['phase-unwrapped','group-delay']);
 assert.equal(json.plots[0].traces[1].axis,'right','different RF quantities require separate axes');
 const binary=await download(page,page.locator('#saveBinary'));
 await page.reload();await upload(page,'#project','delay.rfproject',binary);await status(page,'專案完整性驗證通過');await idle(page);
 assert.equal(await page.locator('#mode').inputValue(),'group-delay');assert.deepEqual(await csv(),first);
 console.log('PASS: advanced phase and group delay UI, gap-preserving CSV, incompatible Smith refusal and exact V4 reopen');
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.RF_CHROMIUM || undefined,
    args: ['--disable-background-networking']
  });
  try {
    for (const verify of [verifyPhase, verifyOversize, verifyProjection, verifyPhaseAnalysis]) {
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
