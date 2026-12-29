// Text, wires, pages and parts of the diagram changed as people know it from drawing programs, on the delivered product file.
// Run after `npm run build`: node tests/e2e/bench-diagram-change.cjs
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url'), { boxOf, engine } = require('../support/browser.cjs');
const MM = 96 / 25.4, pass = n => console.log('PASS', n);
(async () => {
  const b = await engine.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } }); p.setDefaultTimeout(8000); const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.goto(pathToFileURL(process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html')).href); await p.locator('.b-nav').getByText('方塊圖', { exact: true }).click();
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))), key = async k => { await p.keyboard.press(k); await settle(); }, rib = async n => { await p.locator('.w-rib').getByRole('button', { name: n, exact: true }).click(); await settle(); };
  const view = () => p.locator('.bd-art').evaluate(e => { const m = e.getScreenCTM(); return { x: m.e, y: m.f, z: m.a }; }), at = async (x, y) => { const v = await view(); return [v.x + x * MM * v.z, v.y + y * MM * v.z]; };
  // Places and sizes in millimetres on the page.
  const shapes = () => p.locator('.bd-art').evaluate((art, M) => { const m = art.getScreenCTM(); return [...art.querySelectorAll('[data-shape]')].map(n => { const r = n.getBoundingClientRect(); return { x: (r.x - m.e) / m.a / M, y: (r.y - m.f) / m.a / M, w: r.width / m.a / M, h: r.height / m.a / M }; }); }, MM);
  const wires = () => p.locator('.bd-art').evaluate((art, M) => [...art.querySelectorAll('[data-wire]')].map(g => { const e = g.querySelector('path'), l = e.getTotalLength(), q = [0, l / 2, l].map(t => e.getPointAtLength(t)); return q.map(v => [v.x / M, v.y / M]); }), MM);
  const drag = async (from, to, o = {}) => { await p.mouse.move(...from); if (o.key) await p.keyboard.down(o.key); await p.mouse.down(); await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 }); await p.mouse.move(...to, { steps: 4 }); await settle(); const seen = await o.see?.(); await p.mouse.up(); if (o.key) await p.keyboard.up(o.key); await settle(); return seen; };
  const find = p.locator('.bd-library').getByLabel('搜尋元件'), put = async (kind, x, y) => { await find.fill(kind); const r = await p.locator(`.bd-library [data-kind="${kind}"]`).first().boundingBox(); await drag([r.x + 20, r.y + 20], await at(x, y)); await key('Escape'); };
  const page = async () => { await key('Escape'); await p.getByRole('button', { name: '新增頁面' }).click(); await settle(); }, mid = async i => { const s = (await shapes())[i]; return at(s.x + s.w / 2, s.y + s.h / 2); }, count = q => p.locator(q).count(), near = (a, b, far = .3) => assert.ok(Math.abs(a - b) <= far, `${a} is not ${b}`);
  const line = async (from, to) => { await rib('畫線'); await drag(await at(...from), await at(...to)); await key('Escape'); };
  const shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); }, item = n => p.getByRole('menuitem', { name: n, exact: true }), kinds = () => p.locator('.bd-art [data-shape]').count(), typed = p.locator('.bd-type'), words = () => p.locator('.bd-art text').allTextContents();

  // ---- text keeps to its box
  await rib('文字'); await p.mouse.click(...await at(80, 40)); await settle(); await p.keyboard.type('這是一段很長的說明文字，會自動換行 low noise amplifier'); await key('Enter'); assert.equal((await words()).length, 1);
  { const box = await boxOf(p.locator('.bd-sel').first()), text = await boxOf(p.locator('.bd-art text').first()); assert.ok(text.width <= box.width + 12, 'the box is as wide as the text'); const h = await boxOf(p.locator('[data-handle="e"]')), from = [h.x + h.width / 2, h.y + h.height / 2]; await drag(from, [from[0] - box.width * .6, from[1]]); await shot('g_wrap');
    const now = await boxOf(p.locator('.bd-sel').first()), lines = await p.locator('.bd-art text').count() > 1 ? p.locator('.bd-art text') : p.locator('.bd-art text tspan'); assert.ok(await lines.count() >= 3, 'several lines'); for (const l of await lines.all()) { const r = await boxOf(l); assert.ok(r.x >= now.x - 6 && r.x + r.width <= now.x + now.width + 6, 'no line sticks out'); assert.ok(r.y + r.height <= now.y + now.height + 8, 'the box is high enough'); } }
  await key('Escape'); pass('text is broken where its box ends');

  // ---- bold letters are bold while they are typed
  await page(); await put('block', 80, 60); await p.mouse.dblclick(...await mid(0)); await typed.waitFor(); await p.keyboard.type('Gain '); await p.keyboard.press('Control+b'); await p.keyboard.type('S'); await p.keyboard.press('Control+='); await p.keyboard.type('21'); await p.keyboard.press('Control+='); await p.keyboard.press('Control+b'); await p.keyboard.type(' dB');
  assert.equal(await typed.innerText(), 'Gain S21 dB'); assert.equal(await typed.evaluate(e => e.value), 'Gain \\b{S}\\b{_{21}} dB'); assert.ok(!(await typed.innerText()).includes('\\')); assert.ok(Number(await typed.locator('b').first().evaluate(e => getComputedStyle(e).fontWeight)) >= 600); await shot('g_bold');
  await key('Enter'); assert.equal((await words()).join(''), 'Gain S21 dB'); await p.mouse.dblclick(...await mid(0)); await typed.waitFor(); assert.equal(await typed.innerText(), 'Gain S21 dB'); await p.keyboard.press('Home'); for (let i = 0; i < 4; i++) await p.keyboard.press('Shift+ArrowRight'); await p.locator('.bd-type-tools').getByRole('button', { name: '粗體' }).click(); assert.equal(await typed.evaluate(e => e.value), '\\b{Gain} \\b{S}\\b{_{21}} dB'); await key('Enter'); await key('Control+z'); await key('Escape'); pass('letters look on the page as they will be printed');

  // ---- a part taken out leaves one wire
  await page(); await put('lna', 40, 60); await put('attenuator', 80, 60); await put('mixer', 120, 60); let s = await shapes(); const end = (q, right) => [q.x + (right ? q.w : 0), q.y + q.h / 2]; if ((await wires()).length < 2) { await line(end(s[0], 1), end(s[1])); await line(end(s[1], 1), end(s[2])); } assert.equal((await wires()).length, 2);
  await p.mouse.click(...await mid(1)); await settle(); await key('Delete'); assert.equal(await kinds(), 2); assert.equal((await wires()).length, 1, 'joined again'); { const [w] = await wires(); s = await shapes(); near(w[0][0], s[0].x + s[0].w, 1.5); near(w[2][0], s[1].x, 1.5); } await shot('g_joined'); await key('Control+z'); assert.equal((await wires()).length, 2); pass('the wires of a deleted part become one');

  // ---- another part in the same place
  await p.mouse.click(...await mid(1), { button: 'right' }); await item('換成別的元件').click(); await p.locator('.bd-swap').waitFor(); await shot('g_swap'); await p.locator('.bd-swap [data-kind="bandpass"]').click(); await settle(); assert.equal(await kinds(), 3); assert.equal((await wires()).length, 2); assert.equal(await p.locator('.bd-anchor').count(), 0); await key('Escape');

  // ---- a box moved to the other side
  const edge = async i => { const q = (await shapes())[i]; return at(q.x + q.w * .3, q.y + .15); };
  await page(); await put('rectangle', 60, 60); await put('rectangle', 130, 60); s = await shapes(); await line(end(s[0], 1), end(s[1])); assert.equal((await wires()).length, 1); { const g = await edge(1), c = await mid(1), to = await at(60, 130); await drag(g, [g[0] + to[0] - c[0], g[1] + to[1] - c[1]]); } s = await shapes(); { const [w] = await wires(); near(w[0][1], s[0].y + s[0].h, .6); near(w[2][1], s[1].y, .6); near(w[0][0], s[0].x + s[0].w / 2, .6); } await shot('g_turned');
  await key('Escape'); await p.mouse.click(...await edge(1)); await p.mouse.click(...await edge(1), { button: 'right' }); await item('換成別的形狀').click(); await p.locator('.bd-swap [data-kind="rhombus"]').click(); await settle(); assert.equal((await wires()).length, 1); await shot('g_shape'); pass('wires go to the side that faces the neighbour, and a figure can become another');

  // ---- pages in another order
  const tabs = () => p.locator('.w-stat .b-tab').allTextContents(), old = await tabs(), first = await boxOf(p.locator('.w-stat .b-tab').first()), third = await boxOf(p.locator('.w-stat .b-tab').nth(2)); await drag([first.x + 12, first.y + first.height / 2], [third.x + third.width - 4, third.y + third.height / 2], { see: () => shot('g_tabs') }); await p.waitForFunction(n => document.querySelectorAll('.w-stat .b-tab')[2].textContent === n, old[0]); assert.deepEqual(await tabs(), [old[1], old[2], old[0], ...old.slice(3)]); pass('page tabs are pulled to another place');

  // ---- zoom to a box
  { const v = await view(), a = await at(20, 20), z = await at(70, 50); await p.keyboard.down('Control'); await p.keyboard.down('Shift'); await drag(a, z, { see: () => shot('g_zoom') }); await p.keyboard.up('Shift'); await p.keyboard.up('Control'); const w = await view(); assert.ok(w.z > v.z * 1.5); const c = await at(45, 35), r = await boxOf(p.locator('.bd-stage')); near(c[0], r.x + r.width / 2, 20); near(c[1], r.y + r.height / 2, 20); } pass('Ctrl Shift and a box go closer to that place');

  assert.deepEqual(errors, []); await b.close(); pass('no page errors');
})().catch(e => { console.error(e); process.exit(1); });
