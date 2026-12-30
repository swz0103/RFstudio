// Which program made a file, and what a person can report when something goes wrong.
// Run after `npm run build`: node tests/e2e/bench-about.cjs
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { engine, kind } = require('../support/browser.cjs');
const html = process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html'), pass = n => console.log('PASS', n), { version } = require('../../package.json');
(async () => {
  const b = await engine.launch(), ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'zh-TW' }); await ctx.addInitScript(() => { delete window.showSaveFilePicker; });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000);
  try {
    await p.goto(pathToFileURL(html).href); await p.locator('#bench').waitFor();
    const about = p.locator('dialog.w-about'), open = async () => { await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('關於 RF Studio', { exact: true }).click(); await about.waitFor(); }, said = t => p.waitForFunction(v => document.getElementById('status').textContent.includes(v) && !document.querySelector('#bench').inert, t);
    await p.locator('#file').setInputFiles({ name: 'secret-part.s1p', mimeType: 'text/plain', buffer: Buffer.from('# GHz S MA R 50\n1 1 179\n2 .5 0\n3 1 -179\n') }); await said('已匯入');
    await open(); const [, commit] = (await p.locator('meta[name="rf-version"]').getAttribute('content')).split(' '); assert.equal(await about.locator('dd').first().innerText(), version); assert.match(commit, /^[0-9a-f]{12}\+?$/); assert.ok((await about.innerText()).includes(commit)); assert.doesNotMatch(await about.innerText(), /存檔時的版本/, 'a new project was not saved by anything');
    const text = await about.locator('textarea').inputValue(); assert.match(text, /沒有記錄到錯誤/); assert.match(text, /1 個檔案/); assert.doesNotMatch(text, /secret-part/, 'no name of a file'); await about.locator('summary').click(); assert.match(await about.locator('pre').innerText(), /Inter Project Authors[^]*SIL OPEN FONT LICENSE[^]*Adobe/);
    if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'about.png') }); await p.keyboard.press('Escape'); await about.waitFor({ state: 'detached' }); pass('the program says its version and the licences of its fonts');
    // The project remembers which program wrote it.
    const wait = p.waitForEvent('download'); await p.keyboard.press('Control+s'); const file = fs.readFileSync(await (await wait).path()); await said('已下載'); p.on('dialog', d => d.accept());
    await p.locator('#project').setInputFiles({ name: 'a.rfproject', mimeType: 'application/octet-stream', buffer: file }); await p.locator('#unsavedWorkspaceDialog [data-action=discard]').click(); await said('已開啟'); await open(); assert.match(await about.innerText(), new RegExp(`存檔時的版本\\s*RF Studio ${version.replaceAll('.', '\\.')} \\(${commit.replace('+', '\\+')}\\)`)); await p.keyboard.press('Escape'); pass('a project says which version saved it');
    // An error nobody expected is said, stays on the screen and can be reported, without telling where the file lies.
    await p.evaluate(() => { const fail = () => { throw new Error('盒子空了'); }; setTimeout(fail); setTimeout(fail); void Promise.reject(new TypeError('沒有接住')); const same = way => { const e = new RangeError('同一處'); e.stack = `RangeError: 同一處\nput@app:1:2\n${way}@app:9:9`; void Promise.reject(e); }; same('first'); same('second'); for (let i = 0; i < 2; i++) dispatchEvent(new ErrorEvent('error', { message: 'Script error.' })); }); await said('程式發生沒預期的錯誤'); await p.waitForTimeout(100); assert.ok(await p.locator('.b-toast.bad').isVisible());
    await open(); const report = await about.locator('textarea').inputValue(); assert.match(report, kind === 'webkit' ? /4 次 瀏覽器沒有提供細節/ : /2 次 Error: 盒子空了/, 'WebKit hides what a page from a file throws'); assert.match(report, /次 瀏覽器沒有提供細節/); assert.doesNotMatch(report, /Script error/); assert.match(report, /2 次 RangeError: 同一處/, 'browsers write the way to an error differently'); assert.match(report, /TypeError: 沒有接住/); assert.ok(!report.includes(path.dirname(html)), 'the folder on this computer is not in it'); await p.keyboard.press('Escape');
    await p.locator('.b-nav').getByText('圖表', { exact: true }).click(); assert.ok(await p.locator('.w-stat .b-tab').count() > 0, 'the work goes on'); pass('an unexpected error is said, and can be reported');
    console.log('PASS bench about');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
