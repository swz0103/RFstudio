// The page 「原理」: every chapter can be read without files, the numbers beside it come from the files, and the references lead somewhere.
// Run after `npm run build`: node tests/e2e/bench-theory.cjs
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url'), { engine } = require('../support/browser.cjs');
const { c, times, series, shunt, line, rlc, y, boards, grid } = require('../support/boards.cjs'), { CHAPTERS } = require('../../build/apps/web/theory/index'), { PAPERS } = require('../../build/apps/web/theory/papers');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html')).href, pass = n => console.log('PASS', n);

const hz = grid(1e8, 7e9, 139), b0 = boards(hz, line(47, 95, .01), line(47, 95.4, .01)), jw = (w, v) => c(0, w * v), part = w => times(shunt(jw(w, 7e-14)), series(rlc(.12, 3.6e-10, 4.7e-12)(w)), shunt(jw(w, 7e-14)));
const file = (name, n) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + Array.from(n.freqHz, (f, k) => [f, ...(n.ports === 1 ? [0, 1] : [0, 1, 4, 5, 2, 3, 6, 7]).map(i => n.data[2 * n.ports ** 2 * k + i])].join(' ')).join('\n') + '\n') });
const two = (kind, f) => b0.behind(f).map((p, i) => file(`${kind}_p${i + 1}.s1p`, p.network)), one = (name, f) => file(name, b0.through(f).network);
const files = [...two('short', y(rlc(0, 7e-11))), ...two('open', w => c(0, w * 5e-14)), ...two('load', y(rlc(50, 2e-11))), one('thru.s2p'), one('line_4mm.s2p', line(42, 24)), one('line_8mm.s2p', line(42, 48)), one('part_dut.s2p', part)];

(async () => {
  const b = await engine.launch(), context = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-TW' }), errors = [], p = await context.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(String(e)));
  const page = p.locator('.theory'), title = () => page.locator('h1').innerText(), tool = n => p.locator('.w-rib').getByRole('button', { name: n, exact: true }), go = n => p.locator('.b-nav').getByText(n, { exact: true }).click(), shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  /** Nothing is wider than its place, no formula is left as it was typed, no mark begins a line. */
  const sound = () => p.evaluate(() => {
    const out = [], root = document.querySelector('.theory'), article = root.querySelector('article'); if (root.scrollWidth > root.clientWidth + 1) out.push('wider than the page');
    for (const n of article.querySelectorAll('.eq')) if (!n.querySelector('.katex-html')) out.push('not set: ' + n.textContent.slice(0, 30));
    const walk = document.createTreeWalker(article, NodeFilter.SHOW_TEXT); let n; while (n = walk.nextNode()) { if (n.parentElement.closest('.katex-mathml, annotation')) continue; const t = n.data; if (!n.parentElement.closest('.katex') && /\\[a-z]|\$|\*\*|\[\[/.test(t)) out.push('left over: ' + t.slice(0, 30)); for (let i = 0; i < t.length; i++) if ('，。：；、）？'.includes(t[i])) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const a = r.getClientRects()[0], box = n.parentElement.closest('p,li,dd,dt,small,th,td'); if (a && box && a.left - box.getBoundingClientRect().left < 2 && a.top - box.getBoundingClientRect().top > 12) out.push('begins a line: ' + t.slice(Math.max(0, i - 3), i + 8)); } }
    return out;
  });
  const beside = (head, label) => page.locator('.side').filter({ has: p.locator('b', { hasText: head }) }).first().evaluate((n, want) => { const k = [...n.querySelectorAll('dt')].find(d => d.textContent.includes(want)); return k?.nextElementSibling?.textContent; }, label);
  try {
    await p.goto(url); await p.locator('#bench').waitFor(); await p.keyboard.press('Alt+5'); assert.equal(await title(), '誤差模型'); assert.deepEqual((await p.locator('.w-rib button').allInnerTexts()).map(t => t.trim()).filter(Boolean), CHAPTERS.map(x => x.name));
    for (const ch of CHAPTERS) {
      await tool(ch.name).click(); assert.equal(await title(), ch.name); assert.deepEqual(await page.locator('nav button').allInnerTexts(), [...ch.sections.map(s => s.title), ...(ch.papers.length ? ['文獻'] : []), ...(ch.id === 'papers' ? [...new Set(Object.values(PAPERS).map(q => q.about))] : [])]);
      assert.equal(await page.locator('.eq').count(), ch.sections.flatMap(s => s.body).filter(x => 'tex' in x).length + ch.sections.flatMap(s => s.body).filter(x => 'why' in x).flatMap(x => x.body).filter(x => 'tex' in x).length); assert.deepEqual(await sound(), [], ch.name); if (ch.id !== 'papers') assert.equal(await page.locator('.lack').count(), 1, ch.name);
    }
    assert.equal(await page.locator('a[href^="https://doi.org/10."][rel~=noopener][target=_blank]').count(), Object.values(PAPERS).filter(q => q.doi).length); assert.equal(await page.locator('.eq').count(), 0); pass(`${CHAPTERS.length} chapters can be read without any file`);

    // References: a number leads to the paper, a name to the chapter, and the list on the left follows the reading.
    await tool('LRRM').click(); await page.locator('.cite').first().click(); const paper = page.locator('li[data-paper].hot'); await paper.waitFor(); assert.ok(await paper.evaluate(n => { const r = n.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; })); await page.locator('nav button').nth(2).click(); await p.waitForFunction(() => document.querySelectorAll('.theory nav button')[2].getAttribute('aria-current') === 'true'); assert.ok(await page.locator('section').nth(2).evaluate(n => Math.abs(n.getBoundingClientRect().top - n.closest('.theory').getBoundingClientRect().top) < 60));
    await page.locator('button.next').click(); assert.notEqual(await title(), 'LRRM'); assert.equal(await page.evaluate(n => n.scrollTop), 0); await p.keyboard.press('Control+k'); await p.locator('.b-search input').fill('LRRM 的原理'); await p.keyboard.press('Enter'); assert.equal(await title(), 'LRRM'); await p.keyboard.press('F1'); assert.equal(await p.locator('dialog.w-help article > h3').innerText(), '原理'); await p.keyboard.press('Escape'); pass('papers, chapters, the list of parts, the search and the help lead to the right place');

    // With files: the numbers of these files, at the frequency that is chosen.
    await page.locator('.lack button').click(); await p.locator('.b-cal').waitFor(); const some = files.filter(f => f.name !== 'open_p2.s1p'), ready = n => p.waitForFunction(k => document.querySelectorAll('.b-field:not(.empty)').length >= k, n); await p.locator('#file').setInputFiles(some); await ready(8); await p.keyboard.press('Alt+5'); assert.match(await page.locator('.lack').innerText(), /^還差開路的埠 2，/); await p.locator('#file').setInputFiles(files.filter(f => !some.includes(f))); await go('校正'); await ready(9); await p.keyboard.press('Alt+5'); assert.equal(await title(), 'LRRM'); await page.locator('.side').nth(2).waitFor(); assert.equal(await page.locator('.lack').count(), 0);
    const close = (t, v, unit) => assert.ok(t.endsWith(' ' + unit) && Math.abs(parseFloat(t) / v - 1) < .03, t); close(await beside('順便得到的答案', '短路'), 70, 'pH'); close(await beside('順便得到的答案', '開路'), 50, 'fF'); assert.equal(await beside('匹配', '直流電阻'), '50.0 Ω（沒有填）'); assert.equal(await beside('匹配', '電感'), '20 pH'); assert.ok(await page.locator('.fig svg').count() >= 3); await shot('theory');
    const read = () => beside('的讀值', '短路'), was = await read(), at = page.locator('button.at').first(); assert.match(await at.innerText(), /1 GHz/); await at.click(); await p.getByRole('option', { name: '5 GHz' }).click(); assert.match(await at.innerText(), /5 GHz/); assert.notEqual(await read(), was); assert.ok(await page.locator('button.at').evaluateAll(l => l.every(n => n.textContent.includes('5 GHz')))); await at.focus(); await p.keyboard.press('Enter'); await p.getByRole('listbox', { name: '頻率' }).waitFor(); await p.keyboard.press('Escape'); assert.equal(await p.getByRole('listbox', { name: '頻率' }).count(), 0);
    for (const ch of CHAPTERS) { await tool(ch.name).click(); await p.waitForFunction(() => !document.querySelector('.theory .lack')?.textContent.includes('計算中')); assert.deepEqual(await sound(), [], ch.name); } pass('the numbers beside the text come from the files and follow the frequency');

    // From the calibration to its chapter, and a comparison shows in its own.
    await go('校正'); await p.getByRole('button', { name: 'LRM', exact: true }).click(); await p.getByRole('button', { name: '計算過程', exact: true }).click(); await p.getByRole('button', { name: '完整推導' }).first().click(); assert.equal(await title(), 'LRM'); await tool('方法比較').click(); await page.locator('.lack button').click(); await p.locator('.b-cal').waitFor(); const start = p.getByRole('button', { name: '比較', exact: true }); if (await start.count()) await start.click(); await p.locator('.b-cal-compare .b-methods').waitFor({ timeout: 60000 }); await p.keyboard.press('Alt+5'); await page.locator('.side').nth(2).waitFor(); assert.ok(await beside('最接近的方法', '最多差')); pass('the calibration leads to its chapter, and the comparison to its own');

    for (const [width, height] of [[1100, 800], [390, 800]]) { await p.setViewportSize({ width, height }); for (const n of ['誤差模型', 'SOLT', 'LRRM', '文獻']) { await tool(n).click(); assert.deepEqual(await sound(), [], `${n} ${width}`); } } pass('narrow windows');
    assert.deepEqual(errors, []);
  } catch (e) { console.error(e, errors); process.exitCode = 1; } finally { await b.close(); }
  if (!process.exitCode) console.log('PASS bench theory');
})();
