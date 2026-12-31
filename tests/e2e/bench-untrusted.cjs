// Files from somebody else: what they name and write stays text, and the page refuses anything that is not its own.
// Run after `npm run build`: node tests/e2e/bench-untrusted.cjs
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url');
const { engine, boxOf } = require('../support/browser.cjs'), { packBinary } = require('../../build/packages/project/binary.js');
const html = process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html'), pass = n => console.log('PASS', n);
const shape = (id, x, more = {}) => ({ id, kind: 'amplifier', x, y: 100, width: 60, height: 40, label: '', ...more });
const project = async shapes => Buffer.from(await (await packBinary([], [], null, undefined, undefined, { version: 2, activePageId: 'p1', pages: [{ id: 'p1', name: '頁面 1', drawing: { version: 1, shapes, connectors: [] } }] })).arrayBuffer());
(async () => {
  const b = await engine.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-TW' })).newPage(), errors = []; p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.goto(pathToFileURL(html).href); await p.locator('#bench').waitFor();
    const said = async t => { await p.waitForFunction(v => document.getElementById('status').textContent.includes(v) && !document.querySelector('#bench').inert, t); };
    const open = async (name, buffer, t) => { await p.locator('#project').setInputFiles({ name, mimeType: 'application/octet-stream', buffer }); await said(t); };
    const drawn = () => p.locator('.b-diagram [data-shape]').count(), foreign = () => p.locator('b[data-foreign],[data-mark]').count();
    // Text that looks like markup is shown as it was typed.
    const text = '<b data-foreign="1">Q1</b>';
    await open('names.rfproject', await project([shape('s1', 100, { label: text }), shape('s2', 300)]), '已開啟'); await p.locator('.b-nav').getByText('方塊圖', { exact: true }).click(); await p.locator('.b-diagram [data-shape]').first().waitFor();
    assert.equal(await drawn(), 2); assert.equal(await foreign(), 0); assert.ok((await p.locator('.b-diagram').textContent()).includes('Q1')); pass('markup typed as a name stays a name');
    // Names of things that no version of the program writes: the file is refused and the open work stays.
    for (const id of ['s"1', 's<1', '" data-mark="1']) { await open('odd.rfproject', await project([shape(id, 100)]), '開啟 odd.rfproject 失敗'); assert.equal(await drawn(), 2, id); assert.equal(await foreign(), 0); }
    pass('a file with unknown names inside is refused, and the open project stays');
    const at = await boxOf(p.locator('.b-diagram [data-shape]').first()); await p.mouse.move(at.x + at.width / 2, at.y + at.height / 2); await p.locator('.b-diagram [data-port]').first().waitFor({ state: 'attached' }); assert.equal(await foreign(), 0); pass('the marks over a part are the program\'s own');
    // The browser itself is the second line: only the scripts of the page run, and nothing leaves it.
    const outcome = await p.evaluate(async () => {
      window.ran = 0; const refused = []; document.addEventListener('securitypolicyviolation', e => refused.push(e.effectiveDirective));
      const box = document.createElement('div'); box.innerHTML = '<img src="data:x" onerror="window.ran++">'; document.body.append(box);
      const s = document.createElement('script'); s.textContent = 'window.ran++'; document.body.append(s);
      let sent = true; try { await fetch('https://example.com/', { mode: 'no-cors' }); } catch { sent = false; }
      await new Promise(ok => setTimeout(ok, 300)); box.remove(); s.remove(); return { ran: window.ran, sent, refused };
    });
    assert.equal(outcome.ran, 0); assert.equal(outcome.sent, false); assert.ok(outcome.refused.some(v => v.startsWith('script-src')) && outcome.refused.includes('connect-src'), outcome.refused.join()); pass('the browser refuses foreign scripts and connections');
    assert.deepEqual(errors, []); console.log('PASS bench untrusted');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
