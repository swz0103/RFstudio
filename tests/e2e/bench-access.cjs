// What a screen reader, a voice command or weak eyes need on every page: names, roles and contrast.
// Run after `npm run build`: node tests/e2e/bench-access.cjs
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url'), { engine } = require('../support/browser.cjs'), { c, times, series, shunt, line, rlc, y, boards, grid: steps } = require('../support/boards.cjs');
const { TOOLS } = require('./product.cjs');
const html = process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html'), pass = n => console.log('PASS', n);
/** Runs in the page. Returns what is wrong, as short lines. */
const audit = () => {
  const out = [], shown = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && !e.closest('[inert],[aria-hidden=true]'); }, tidy = t => t.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
  const words = e => { let t = ''; for (const n of e.childNodes) if (n.nodeType === 3) t += n.data; else if (n.nodeType === 1 && n.getAttribute('aria-hidden') !== 'true' && !(n instanceof SVGElement)) t += words(n); return t; };
  const label = e => e.getAttribute('aria-label') ?? (e.labels?.length ? [...e.labels].map(words).join(' ') : words(e)), say = e => e.outerHTML.slice(0, 90);
  for (const e of document.querySelectorAll('button,input:not([type=hidden]),select,textarea,[role=separator],[tabindex="0"]')) {
    if (!shown(e)) continue; const name = label(e) || e.title; if (!name.trim()) out.push('no name: ' + say(e));
    if (e.tagName === 'BUTTON' && e.hasAttribute('aria-label') && !tidy(name).includes(tidy(words(e)))) out.push(`"${words(e)}" is not in the name "${name}"`);
  }
  // Numbers made for machines, such as the hash of a file, tell a person nothing.
  const code = t => (t.match(/(?<![0-9a-z])[0-9a-f]{8,}(?![0-9a-z])/gi) ?? []).find(v => /[a-f]/i.test(v) && /\d/.test(v));
  for (const e of document.querySelectorAll('#bench *')) { if (!shown(e)) continue; const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join(' '), found = code([own, e.title ?? '', e.getAttribute('aria-label') ?? '', e.placeholder ?? ''].join(' ').replace(/\b10\.\d{4,}\/\S+/g, '')); if (found) out.push(`machine number "${found}": ` + say(e)); } // The number of a paper (DOI) is an address, not one of a machine.
  // Contrast of every piece of text on a plain ground. Text on pictures and words of things that cannot be used are left out.
  const dot = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), known = new Map(), rgb = t => { if (!known.has(t)) { dot.clearRect(0, 0, 1, 1); dot.fillStyle = t; dot.fillRect(0, 0, 1, 1); const [r, g, b, a] = dot.getImageData(0, 0, 1, 1).data; known.set(t, { c: [r, g, b], a: a / 255 }); } return known.get(t); }, over = (a, b) => a.c.map((v, i) => v * a.a + b[i] * (1 - a.a)), light = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const walk = document.createTreeWalker(document.getElementById('bench'), NodeFilter.SHOW_TEXT), seen = new Set();
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement; if (!walk.currentNode.data.trim() || seen.has(e) || !shown(e) || e.closest('svg,:disabled,[aria-disabled=true],.off')) continue; seen.add(e); const chain = []; let plain = true, dim = 1;
    for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n), g = rgb(c.backgroundColor); dim *= Number(c.opacity); if (c.backgroundImage !== 'none') plain = false; if (g?.a) { chain.push(g); if (g.a === 1) break; } }
    if (!plain || dim < 1) continue; const ground = chain.reverse().reduce((b, g) => over(g, b), [255, 255, 255]), ink = rgb(getComputedStyle(e).color);
    const [a, b] = [light(over(ink, ground)), light(ground)].sort((x, y) => y - x), k = (a + .05) / (b + .05), size = parseFloat(getComputedStyle(e).fontSize), big = size >= 24 || size >= 18.66 && Number(getComputedStyle(e).fontWeight) >= 700; if (k < (big ? 3 : 4.5)) out.push(`contrast ${k.toFixed(2)}: ${walk.currentNode.data.trim().slice(0, 20)} ${say(e)}`);
  }
  return out;
};
(async () => {
  const b = await engine.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-TW' })).newPage(); p.setDefaultTimeout(10000);
  try {
    await p.goto(pathToFileURL(html).href); await p.locator('#bench').waitFor(); assert.equal(await p.evaluate(() => document.documentElement.lang), 'zh-Hant');
    const rows = Array.from({ length: 60 }, (_, i) => `${1 + i / 20} ${-20 + i / 10} ${i} -1 -30 -40 5 ${-18 + i / 9} 7`).join('\n'), go = n => p.locator('.b-nav').getByText(n, { exact: true }).click(), check = async n => { await p.waitForTimeout(150); assert.deepEqual(await p.evaluate(audit), [], n); };
    await check('nothing open'); await p.locator('#file').setInputFiles({ name: 'line.s2p', mimeType: 'text/plain', buffer: Buffer.from('# GHz S DB R 50\n' + rows) }); await p.waitForFunction(() => /已匯入/.test(document.getElementById('status').textContent));
    for (const n of ['首頁', '校正', '曲線圖', ...(TOOLS ? ['計算'] : []), '方塊圖', '原理']) { await go(n); await check(n); }
    let tools = 0; if (TOOLS) await go('計算'); if (TOOLS) for (const n of await p.locator('.w-rib button[aria-label], .w-rib button').allInnerTexts()) { if (!n.trim()) continue; const t = p.locator('.w-rib').getByRole('button', { name: n.trim(), exact: true }); if (await t.count() !== 1 || await t.getAttribute('aria-disabled') === 'true') continue; await t.click(); await check('分析 ' + n); tools++; if (await p.locator('.b-popover').count()) await p.keyboard.press('Escape'); }
    await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('關於 RF Studio', { exact: true }).click(); await p.locator('dialog.w-about').waitFor(); await check('關於'); await p.keyboard.press('Escape'); await p.keyboard.press('F1'); await p.locator('dialog[open]').waitFor(); await check('使用說明'); await p.keyboard.press('Escape');
    assert.ok(!TOOLS || tools >= 15, `only ${tools} tools were looked at`); pass('every control has a name that holds its words, and every text can be read');
    // The table under the chart is a grid of its own making: its parts have to say so.
    await go('曲線圖'); const grid = p.locator('.b-table'); await grid.locator('td[data-r="2"][data-c="1"]').click();
    assert.deepEqual(await grid.evaluate(g => { const at = document.getElementById(g.getAttribute('aria-activedescendant')); return { role: g.getAttribute('role'), rows: g.getAttribute('aria-rowcount'), at: [at?.dataset.r, at?.dataset.c, at?.getAttribute('role'), at?.getAttribute('aria-selected')], row: at?.parentElement.getAttribute('aria-rowindex'), loose: [...g.querySelectorAll('tr:not([aria-hidden]),td,th')].filter(n => !n.getAttribute('role') && !n.closest('[aria-hidden]')).length }; }), { role: 'grid', rows: '61', at: ['2', '1', 'gridcell', 'true'], row: '4', loose: 0 });
    await p.keyboard.press('ArrowDown'); assert.equal(await grid.evaluate(g => document.getElementById(g.getAttribute('aria-activedescendant')).dataset.r), '3'); assert.ok(await grid.getByRole('gridcell').count() > 20);
    assert.match(await p.locator('.plot-canvas svg').first().getAttribute('aria-label'), /折線圖，頻率 \(GHz\) 從 1 到 3\.95，\d 條曲線：S/); pass('the table tells its rows and the cell in use, and the chart tells what it shows');
    // Every stop of the Tab key shows where it is.
    await p.mouse.click(5, 5); await go(TOOLS ? '計算' : '校正'); const dark = []; for (let i = 0; i < 45; i++) { await p.keyboard.press('Tab'); const s = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return ''; const look = n => { const c = getComputedStyle(n), a = getComputedStyle(n, '::after'); return [c.outlineStyle, c.outlineWidth, c.boxShadow, c.backgroundColor, a.height, a.backgroundColor].join(); }, on = look(e); e.blur(); const off = look(e); e.focus({ focusVisible: true }); return on === off ? e.outerHTML.slice(0, 90) : ''; }); if (s) dark.push(s); }
    assert.deepEqual(dark, []); pass('the Tab key always shows where it stands');
    // The calibration that needs a set of boards: its settings, all methods side by side, its result, and the pads.
    const hz = steps(1e8, 5e9, 99), made = boards(hz, line(47, 95, .01), line(47, 95.4, .01)), cap = w => c(0, w * 1.4e-13), text = (name, n) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n' + Array.from(n.freqHz, (f, k) => [f, ...(n.ports === 1 ? [0, 1] : [0, 1, 4, 5, 2, 3, 6, 7]).map(i => n.data[2 * n.ports ** 2 * k + i])].join(' ')).join('\n') + '\n') }), pair = (n, f) => made.behind(f).map((v, i) => text(`${n}_p${i + 1}.s1p`, v.network));
    await p.goto(pathToFileURL(html).href); await p.locator('#bench').waitFor(); await go('校正'); await p.locator('#file').setInputFiles([...pair('short', y(rlc(0, 7e-11))), ...pair('load', y(rlc(50, 2e-11))), text('thru.s2p', made.through().network), text('line_4mm.s2p', made.through(line(42, 24)).network), text('part_dut.s2p', made.through(w => times(shunt(cap(w)), series(rlc(.12, 3.6e-10, 4.7e-12)(w)), shunt(cap(w)))).network)]);
    await p.waitForFunction(() => document.querySelectorAll('.b-field:not(.empty)').length > 3); const press = (n, scope = p) => scope.getByRole('button', { name: n, exact: true }).click(); await press('LRM'); await check('LRM'); await press('標準件與選項'); await check('LRM 選項'); await press('標準件與選項');
    await press('方法比較'); await p.locator('.b-cal-compare .b-methods').waitFor({ timeout: 60000 }); await check('方法比較'); await press('用這個方法：LRM'); await p.locator('.b-cal-result h1').waitFor(); await check('LRM 結果'); await press('扣焊墊', p.locator('.b-cal-result .b-result-head')); await p.locator('.b-cal-pads .b-methods').first().waitFor(); await check('扣焊墊');
    for (const [w, h] of [[1024, 700], [390, 800]]) { await p.setViewportSize({ width: w, height: h }); await check('扣焊墊 ' + w); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'pads fit ' + w); await press('方法比較'); await p.locator('.b-cal-compare .b-methods').waitFor(); await check('方法比較 ' + w); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'compare fits ' + w); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'compare-' + w + '.png') }); await press('扣焊墊'); await p.locator('.b-cal-pads .b-methods').first().waitFor(); if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, 'pads-' + w + '.png') }); }
    pass('the comparison of methods and the pads can be read and named, on narrow windows too');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { await b.close(); }
  if (!process.exitCode) console.log('PASS bench access');
})();
