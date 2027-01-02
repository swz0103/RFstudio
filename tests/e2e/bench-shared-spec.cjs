// A project opened on another computer gives the same verdict, whatever that computer was used for before.
// Run after `npm run build`: node tests/e2e/bench-shared-spec.cjs
process.env.RF_BENCH_HTML ??= require('node:path').resolve(__dirname, '../../build/RF_Studio_analysis.html'); // The tools are not in the delivered file.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { engine } = require('../support/browser.cjs');
const root = path.resolve(__dirname, '../..'), url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href, pass = n => console.log('PASS', n);
const rows = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/rf-tools/reference.json'))).filter.rows, s2p = (name, k = 1) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + rows.map(([f, a, b, c, d, e, g, h, i]) => [f, a * k, b * k, e, g, c, d, h, i].join(' ')).join('\n')) });

(async () => {
  const b = await engine.launch(), errors = [];
  /** A computer of its own: nothing of the other browser is known here. */
  const computer = async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: 'zh-TW' }); await ctx.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
    const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(String(e))); await p.goto(url); await p.locator('#bench').waitFor();
    const own = p.locator('.b-tool-own'), button = (name, scope = p) => scope.getByRole('button', { name, exact: true });
    const said = t => p.waitForFunction(v => document.getElementById('status').textContent.includes(v) && !document.querySelector('#bench').inert, t).catch(async e => { throw new Error(`waited for 「${t}」, the page says 「${await p.locator('#status').textContent()}」`, { cause: e }); });
    return {
      p, own, button, said, title: () => own.locator('h1').innerText(), saved: () => p.locator('.b-saved').textContent(), go: n => p.locator('.b-nav').getByText(n, { exact: true }).click(), tool: n => button(n, p.locator('.w-rib')).click(),
      type: async (label, v) => { await own.getByLabel(label, { exact: true }).fill(v); await p.keyboard.press('Enter'); }, pick: async n => { await own.locator('.b-field, .b-primary[aria-haspopup]').click(); await p.locator('.b-pick').filter({ hasText: n }).click(); },
      text: () => own.evaluate(e => [...e.querySelectorAll('h1,.b-limit b,.b-judged,.b-field')].map(q => q.textContent).join('|') + [...e.querySelectorAll('.b-limit input')].map(q => q.value).join('|')),
      save: async () => { const wait = p.waitForEvent('download'); await p.keyboard.press('Control+s'); return fs.readFileSync(await (await wait).path()); },
      csv: async () => { await button('輸出報告').click(); const wait = p.waitForEvent('download'); await button('輸出數值', p.locator('.w-report')).click(); const text = fs.readFileSync(await (await wait).path(), 'utf8'); await p.keyboard.press('Escape'); return text; },
      open: async buffer => { await p.locator('#project').setInputFiles({ name: 'spec.rfproject', mimeType: 'application/octet-stream', buffer }); await said('已開啟'); },
      undo: async () => { await p.locator('.b-tool-own h1').click(); await p.keyboard.press('Control+z'); },
    };
  };
  try {
    const one = await computer(), two = await computer();
    await one.p.locator('#file').setInputFiles([s2p('good.s2p'), s2p('bad.s2p', 1.4)]); await one.said('已匯入 2 個檔案'); await one.go('計算'); await one.tool('規格檢查'); await one.pick('bad');
    await one.button('加一條規格').click(); await one.type('第 1 條開始', '1.95'); await one.type('第 1 條結束', '2.05'); await one.type('第 1 條數值', '-9'); assert.match(await one.title(), /^不合格/); const verdict = await one.text(), report = await one.csv(); await one.button('輸出報告').click(); const paper = one.p.locator('.w-report'); for (const [k, v] of [['標題', 'BPF-2000'], ['測試者', '甲'], ['備註', '25 °C']]) { await paper.getByLabel(k).fill(v); await one.p.keyboard.press('Enter'); }
    const said = await paper.locator('.rp-page').innerText(); for (const t of [/BPF-2000/, /不合格/, /SHA-256\s+[0-9a-f]{64}/, /測試者\s*甲/, /25 °C/, /沒有計入量測不確定度/, /RF Studio \d+\.\d+\.\d+ \([0-9a-f]{12}\+?\)/, /1\.95–2\.05 GHz/]) assert.match(said, t); assert.equal(await paper.locator('.rp-figure svg').count(), 1); assert.doesNotMatch(await paper.locator('.rp-page dl').innerText(), /[0-9a-f]{16}/, 'the number that proves the file stands at the end'); assert.ok(said.indexOf('SHA-256') > said.indexOf('沒有計入量測不確定度'));
    await one.p.evaluate(() => { window.print = () => { window.sheet = { title: document.title, pages: document.querySelectorAll('.b-print .rp-page').length }; dispatchEvent(new Event('afterprint')); }; }); await one.button('存成 PDF', paper).click(); assert.deepEqual(await one.p.evaluate(() => window.sheet), { title: 'BPF-2000 規格檢查報告', pages: 1 }); assert.equal(await one.p.locator('.b-print').count(), 0); await one.p.keyboard.press('Escape'); const project = await one.save();
    // The second computer was used for something else before, with a limit that would pass everything.
    await two.p.locator('#file').setInputFiles(s2p('other.s2p')); await two.said('已匯入'); await two.go('計算'); await two.tool('規格檢查'); await two.pick('other'); await two.button('加一條規格').click(); await two.type('第 1 條數值', '99'); assert.match(await two.title(), /^合格/);
    await two.tool('線寬計算'); await two.type('板厚', '9'); two.p.on('dialog', d => d.accept());
    await two.p.locator('#project').setInputFiles({ name: 'spec.rfproject', mimeType: 'application/octet-stream', buffer: project }); await two.button('不儲存，直接開啟').click(); await two.said('已開啟'); await two.go('計算'); await two.tool('規格檢查');
    assert.equal(await two.text(), verdict); assert.equal(await two.csv(), report, 'the numbers are the same to the byte'); await two.button('輸出報告').click(); const still = t => t.replace(/\d{4}-\d\d-\d\d \d\d:\d\d/g, ''); assert.equal(still(await two.p.locator('.w-report .rp-page').innerText()).replace('專案\nspec\n', ''), still(said), 'the report is the same but for the hour and the name of the project'); await two.p.keyboard.press('Escape'); assert.equal(await two.saved(), '已存檔', 'looking at the verdict changes nothing');
    await two.tool('線寬計算'); assert.equal(await two.own.getByLabel('板厚').inputValue(), '0.254', 'nothing of the other work gets into the opened project'); pass('the same project gives the same verdict and report on another computer');

    // Undo takes back the last thing that was done, also on this page, and says what it was.
    await one.type('第 1 條數值', '-1'); assert.match(await one.title(), /^合格/); await one.undo(); assert.equal(await one.text(), verdict); await one.said('已復原：規格檢查的設定'); assert.match(await one.p.locator('.b-near').innerText(), /已復原：規格檢查的設定/);
    await one.p.keyboard.press('Control+y'); assert.match(await one.title(), /^合格/); await one.said('已重做：規格檢查的設定'); for (let n = 0; n < 8; n++) await one.undo(); assert.match(await one.title(), /^加一條規格/); await one.said('已復原：規格檢查的設定');
    await one.undo(); await one.said('已復原：新增曲線圖'); await one.undo(); await one.said('已復原：匯入 2 個檔案'); assert.match(await one.title(), /^放一個 S 參數檔進來/); await one.p.keyboard.press('Control+y'); await one.said('已重做：匯入 2 個檔案'); pass('undo on the analysis page goes step by step and names the step');

    // The calculators alone are no work that could be lost.
    const three = await computer(); await three.go('計算'); await three.tool('線寬計算'); await three.type('板厚', '0.5'); assert.equal(await three.saved(), ''); await three.p.reload(); await three.p.locator('#bench').waitFor(); await three.go('計算'); await three.tool('線寬計算'); assert.equal(await three.own.getByLabel('板厚').inputValue(), '0.5', 'a new project starts with the board used last');
    await three.p.locator('#file').setInputFiles(s2p('good.s2p')); await three.said('已匯入'); const kept = await three.save(); const four = await computer(); await four.open(kept); await four.go('計算'); await four.tool('線寬計算'); assert.equal(await four.own.getByLabel('板厚').inputValue(), '0.5', 'what the screen showed is in the file'); pass('a new project starts with the settings used last, and they go into its file');
    assert.deepEqual(errors, []); console.log('PASS bench shared specification');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
