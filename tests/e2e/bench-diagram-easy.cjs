// How the diagram answers to the hand: things stay where they are put, wires hold on everywhere, nothing appears that nobody asked for. Run after `npm run build`.
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url'), { engine } = require('../support/browser.cjs');
const { more } = require('../support/ribbon.cjs');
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

  await put('lna', 40, 60); await put('mixer', 80, 61); await put('bandpass', 150, 90); let s = await shapes(); near(s[1].y, s[0].y);
  { // Taken slowly over the edge of the view, a part brings nothing along; held at the far edge, the page and the part go together.
    await find.fill('lna'); const r = await p.locator('.bd-library [data-kind="lna"]').first().boundingBox(), v = await view(), box = await p.locator('.bd-art').evaluate(e => { const q = e.ownerSVGElement.getBoundingClientRect(); return { l: q.left, r: q.right }; }), y = v.y + 130 * MM * v.z;
    await p.mouse.move(r.x + 20, r.y + 20); await p.mouse.down(); for (let x = box.l - 12; x < box.l + 60; x += 4) { await p.mouse.move(x, y); await settle(); } assert.deepEqual(await view(), v, 'the page stays while a part comes in');
    const far = Math.min(box.r, 1440) - 6; await p.mouse.move(far - 100, y); await settle(); await p.mouse.move(far, y); await p.waitForFunction(x => document.querySelector('.bd-art').getScreenCTM().e < x - 40, v.x); await p.mouse.up(); await settle();
    const w = await view(), q = (await shapes()).at(-1); near(w.x + (q.x + q.w / 2) * MM * w.z, far, 20); await key('Escape'); await key('Control+z'); assert.equal((await shapes()).length, 3);
  }
  const seen = await drag(await mid(2), await at(120, 62), { see: async () => [await count('.bd-cross'), await count('.bd-space'), await count('.bd-guide')] }); assert.ok(seen.every(n => n > 0), 'place, space and line are shown while dragging: ' + seen); s = await shapes(); near(s[2].x - s[1].x, s[1].x - s[0].x); near(s[2].y, s[0].y); assert.equal((await wires()).length, 0);
  pass('things stop at whole places, level with their neighbours and evenly spaced');
  await drag(await mid(1), await at(77, 65)); await rib('自動排列'); s = await shapes(); near(s[0].y, s[1].y); near(s[1].y, s[2].y); near(s[1].x - s[0].x - s[0].w, s[2].x - s[1].x - s[1].w); await key('Control+z');
  pass('one press makes rows and spaces even');

  await page(); await put('lna', 40, 60); await put('mixer', 140, 60); await line([44, 60], [136, 60]); assert.equal((await wires()).length, 1); const before = await shapes(); await put('attenuator', 90, 61); s = await shapes(); assert.equal((await wires()).length, 2); near(s[0].x, before[0].x); near(s[1].x, before[1].x); near(s[2].y, s[0].y);
  pass('a part let go on a wire goes into it and moves nothing');

  { // Bench: sockets on the front take the line, also of a chosen instrument; a cable stays in hand until Escape.
    const tile = p.locator('.bd-library [data-cable="coax"]'), sockets = i => p.locator(`.bd-port`).evaluateAll((a, id) => a.filter(e => e.dataset.of === id).map(e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }), i), idOf = i => p.locator('.bd-art [data-shape]').nth(i).getAttribute('data-shape');
    await page(); await put('vna', 60, 50); await put('positioner', 60, 140); await put('positioner', 150, 140); const ids = [await idOf(0), await idOf(1), await idOf(2)], ports = [];
    for (let i = 0; i < 3; i++) { await key('Escape'); await p.mouse.move(...await mid(i)); await settle(); ports.push(await sockets(ids[i])); } assert.deepEqual(ports.map(q => q.length), [2, 2, 2]); const back = q => q.reduce((a, b) => a[1] < b[1] ? a : b);
    await p.mouse.click(...await mid(0)); await settle(); const still = (await shapes())[0]; await drag(ports[0][0], back(ports[1])); assert.equal((await wires()).length, 1); near((await shapes())[0].x, still.x); near((await shapes())[0].y, still.y); await key('Control+z');
    await key('Escape'); await find.fill('coax'); await tile.click(); await settle(); assert.equal(await tile.getAttribute('aria-pressed'), 'true'); await drag(ports[0][0], back(ports[1])); await drag(ports[0][1], back(ports[2])); assert.equal((await wires()).length, 2, 'one cable after the other'); assert.equal(await tile.getAttribute('aria-pressed'), 'true');
    await key('Escape'); assert.equal(await tile.getAttribute('aria-pressed'), 'false'); near((await shapes())[0].x, still.x);
  }
  pass('sockets take the line and cables are drawn one after the other');

  { // An oscillator straight below its mixer, a part into a wire too short for it, and a copy with its wires.
    const end = (q, x, y) => [q.x + q.w * x, q.y + q.h * y]; await page(); await put('mixer', 100, 60); await put('vco', 100, 95); s = await shapes(); await line(end(s[1], .5, 0), end(s[0], .5, 1)); { const [w] = await wires(); near(w[0][0], w[2][0]); near(w[1][0], w[0][0]); }
    await put('bandpass', 70, 60); s = await shapes(); await line(end(s[2], 1, .5), end(s[0], 0, .5)); await put('lna', 85, 61); s = await shapes(); assert.equal((await wires()).length, 3); near(s[3].x - s[2].x - s[2].w, s[0].x - s[3].x - s[3].w, .6); assert.ok(s[0].x - s[3].x - s[3].w > 3, 'room on both sides'); near(s[1].x + s[1].w / 2, s[0].x + s[0].w / 2, .4);
    await key('Control+a'); await key('Control+d'); assert.equal((await wires()).length, 6); await key('Delete'); assert.equal((await wires()).length, 3); assert.equal((await shapes()).length, 4);
    await key('Escape'); const out = p.locator('.w-rib .main, .w-rib button').filter({ hasText: '輸出' }); assert.equal(await out.innerText(), '輸出'); await p.mouse.click(...await mid(0)); await settle(); assert.equal(await out.innerText(), '輸出選取');
  }
  pass('an oscillator below, room in a short wire, and what would be written is said');

  await page(); await p.mouse.dblclick(...await at(90, 90)); await settle(); assert.equal(await count('.bd-type'), 0); await rib('文字'); await p.mouse.click(...await at(60, 60)); await settle(); assert.equal(await count('.bd-type'), 1); await key('Escape'); await key('Control+y'); assert.equal(await count('.bd-art [data-shape]'), 0);
  await rib('文字'); await p.mouse.click(...await at(60, 60)); await settle(); await p.keyboard.type('IF'); await p.mouse.click(...await at(120, 120)); await settle(); assert.equal(await count('.bd-art [data-shape]'), 1); await key('Control+z'); assert.equal(await count('.bd-art [data-shape]'), 0);
  pass('a text box comes only when asked for, and an empty one leaves nothing');

  await page(); await put('rectangle', 50, 50); await put('ellipse', 120, 80); s = await shapes(); await rib('畫線'); assert.equal(await count('.bd-port'), 8); const r = [s[0].x + s[0].w, s[0].y + s[0].h / 2], q = [s[1].x, s[1].y + s[1].h / 2];
  assert.ok(await drag(await at(...r), await at(...q), { see: () => count('.bd-port') }) >= 8, 'the places stay in sight while the line is pulled'); await key('Escape'); assert.equal((await wires()).length, 1); await drag(await mid(1), await at(150, 100)); { const [w] = await wires(), e = (await shapes())[1]; near(w[2][0], e.x, .6); near(w[2][1], e.y + e.h / 2, .6); }
  await line([70, 130], [110, 130]); await line([90, 130], [90, 150]); assert.equal((await wires()).length, 4, 'a drawn line takes a branch');
  pass('wires hold on to drawn shapes and lines');

  await page(); await put('lna', 40, 60); const port = (await shapes())[0], from = await at(port.x + port.w, 60); await p.mouse.move(...await mid(0)); await settle(); await drag(from, await at(90, 90)); assert.equal(await count('.bd-strip'), 0); assert.equal((await wires()).length, 1); near((await wires())[0][2][1], 90);
  pass('a wire pulled into the open stays there');

  await page(); await put('capacitor', 60, 60); await key('Escape'); const c = (await shapes())[0]; await p.mouse.move(...await at(c.x + c.w - 1.5, c.y + c.h / 2)); await settle(); await drag(await at(c.x + c.w - 1.5, c.y + c.h / 2), await at(c.x + c.w + 28.5, c.y + c.h / 2)); assert.equal((await wires()).length, 0); near((await shapes())[0].x, c.x + 30, 1.1);
  await drag(await mid(0), await at(130, 66), { key: 'Shift' }); near((await shapes())[0].y, c.y, .01); const x = (await shapes())[0].x; await key('Shift+ArrowRight'); near((await shapes())[0].x, x + .5, .01);
  pass('small parts are moved near their edge, level with Shift, by half a millimetre with the arrows');

  await page(); await put('lna', 40, 60); await put('mixer', 160, 120); await line([44, 60], [156, 120]); const w0 = (await wires())[0]; await key('Escape'); await drag(await at(w0[0][0] + 4, 80), await at(w0[0][0] + 44, 80)); const w1 = (await wires())[0]; assert.notDeepEqual(w1, w0); await line([60, 130], [100, 130]);
  await key('Escape'); await drag(await at(20, 40), await at(180, 140)); await p.locator('.w-rib').getByLabel('線的粗細', { exact: true }).fill('4'); await key('Enter'); assert.ok((await p.locator('.bd-art [data-wire]').first().evaluate(g => [g, ...g.querySelectorAll('*')].map(e => e.getAttribute('stroke-width')))).includes('4'), 'the wire takes the width too'); await key('Escape'); await key('Delete'); assert.equal(await count('.bd-art [data-shape]') + await count('.bd-art [data-wire]'), 0);
  pass('wires are pulled anywhere, and chosen, styled and removed with the parts');

  await page(); await put('lna', 40, 60); await put('mixer', 130, 60); await line([44, 60], [126, 60]); await key('Escape'); await p.mouse.click(...await mid(0), { button: 'right' }); await p.getByRole('menuitem', { name: '編輯元件', exact: true }).click(); await settle(); assert.equal(await count('[data-handle]'), 8);
  const pull = async (h, dx, dy) => { const k = await p.locator(`[data-handle=${h}]`).boundingBox(), z = (await view()).z; await drag([k.x + k.width / 2, k.y + k.height / 2], [k.x + k.width / 2 + dx * MM * z, k.y + k.height / 2 + dy * MM * z]); }, size = async () => { const l = await shapes(), a = l.reduce((m, q) => q.h > m.h && q.x < 60 ? q : m, { h: 0 }); return [a.w, a.h, a.x + a.w]; };
  const [w, h] = await size(); await pull('e', 20, 0); let n = await size(); near(n[0], w + 20, 2.6 /* half a line of the grid */); near(n[1], h, .3); near((await wires())[0][0][0], n[2], .6); await pull('s', 0, 10); n = await size(); near(n[0], w + 20, 2.6); near(n[1], h + 10, 2.6);
  await p.getByRole('button', { name: '完成', exact: true }).click(); await settle(); await p.mouse.click(...await at(45, 62)); await settle(); await pull('e', 10, 0); n = await size(); near(n[0], w + 30, 5.2); near(n[1], h + 10, 2.6);
  pass('the frame of an edited part changes width and height each on its own, and its wire follows');

  { // An amplifier stage by pressing parts: even gaps, ground below, supply above, and small parts are not hidden by their handles.
    const press = async kind => { await find.fill(kind); await p.locator(`.bd-library [data-kind="${kind}"]`).first().click(); await settle(); }, pick = async i => { await key('Escape'); await p.mouse.click(...await mid(i)); await settle(); };
    await page(); await put('rfport', 30, 80); await p.mouse.click(...await mid(0)); await settle(); for (const k of ['capacitor', 'tline', 'ganhemt']) await press(k);
    for (const w of (await wires()).slice(1)) near(w[2][0] - w[0][0], 3, .02); await press('ground'); await pick(3); await press('quarter'); await press('vdd'); let q = await shapes(); assert.equal((await wires()).length, 6); assert.ok(q[4].y > q[3].y + 8, 'ground below'); assert.ok(q[5].y < q[3].y && q[6].y < q[5].y, 'supply above'); assert.ok(q[4].y + q[4].h - q[6].y < 55 && q[3].x + q[3].w - q[0].x < 60, 'a small drawing');
    await pick(1); const face = await p.locator('.bd-art [data-shape]').nth(1).boundingBox(); for (const h of await p.locator('[data-handle]').all()) { const r = await h.boundingBox(); assert.ok(r.x + r.width <= face.x + 1 || r.x >= face.x + face.width - 1 || r.y + r.height <= face.y + 1 || r.y >= face.y + face.height - 1, 'a handle covers the part'); }
    assert.ok((await p.locator('.bd-art text').allTextContents()).includes('VDD')); await pick(3); await press('vgg'); assert.equal((await wires()).length, 6, 'a gate supply never goes to the drain'); assert.ok((await p.locator('.bd-art text').allTextContents()).includes('VGG'));
    // The arrow that was pressed keeps its place for a part from the library.
    await page(); await put('ganhemt', 80, 80); await p.mouse.click(...await mid(0)); await settle(); const a = await p.locator('.bd-next[data-next=source]').boundingBox(); await p.mouse.click(a.x + a.width / 2, a.y + a.height / 2); await press('inductor'); q = await shapes(); assert.ok(q[1].y > q[0].y + 8, 'on the port whose arrow was pressed');
    // Names in the library are never cut off.
    await find.fill(''); await settle(); assert.deepEqual(await p.locator('.bd-library .bd-part > span:not(.bd-icon)').evaluateAll(l => l.filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map(e => e.textContent)), []);
    pass('an amplifier stage by pressing parts stays small, even and in order');
    // The last stage of a power amplifier: one cell, repeated, both sides joined at one press each, a line drawn level to the common line stays level.
    await page(); await put('ganhemt', 100, 30); await p.mouse.click(...await mid(0)); await settle(); await press('ground'); await key('Escape'); await key('Control+a'); if (!await p.getByRole('button', { name: '複製成陣列' }).isVisible()) await rib('樣式');
    await p.getByRole('button', { name: '複製成陣列' }).click(); for (const [k, v] of [['欄數', '1'], ['列數', '4'], ['上下間距', '4']]) { await p.getByLabel(k).fill(v); await key('Enter'); } await p.getByRole('button', { name: '建立' }).click(); await settle();
    const before = (await wires()).length; for (const k of ['閘極', '汲極']) { await p.getByRole('button', { name: '並聯' + k }).click(); await settle(); } assert.equal((await wires()).length, before + 10); const dots = () => p.locator('.bd-art [data-joint]').count(), had = await dots(); assert.equal(had, 4);
    await put('tline', 140, 53); const bus = Math.max(...(await wires()).flat().map(v => v[0])), t = (await shapes()).at(-1); await line([t.x, t.y + t.h / 2], [bus, t.y + t.h / 2]); const last = (await wires()).find(w => w.some(v => Math.abs(v[0] - (t.x + t.w / 2 - 5)) < .3 && Math.abs(v[1] - t.y - t.h / 2) < .3)); assert.equal(new Set(last.map(v => Math.round(v[1] * 5))).size, 1, 'level'); assert.equal(await dots(), had + 1);
    pass('equal transistors are joined at one press, and a line drawn level to them stays level');
  }

  { // Turned right after it was put down, a part looks again for what it faces; and the empty room goes at one press.
    await page(); await put('ganhemt', 100, 60); const drain = await mid(0); await put('resistor', 102, 46); await p.mouse.click(...await mid(1)); await settle(); await p.keyboard.press('Control+r'); await settle(); let w = await wires(); assert.equal(w.length, 1, 'wired after the turn'); assert.ok(w[0].every(v => Math.abs(v[0] - w[0][0][0]) < .1), 'straight up'); assert.ok(drain);
    await key('Control+z'); assert.equal((await wires()).length, 0, 'first only the wire'); await key('Control+z'); await key('Control+z'); await settle(); assert.equal((await shapes()).length, 1);
    await put('capacitor', 170, 55); await put('rfport', 230, 120); const wide = q => Math.max(...q.map(s => s.x + s.w)) - Math.min(...q.map(s => s.x)), had = wide(await shapes()); await key('Escape'); await more(p, '收緊間距'); await settle(); const now = await shapes(); assert.ok(wide(now) < had / 2, 'closer'); assert.ok(now[0].x < now[1].x && now[1].x < now[2].x);
    pass('a turned part is wired where it stands, and empty room goes at one press');
  }

  { // Twelve things a circuit drawn by hand ran into. A stage with its bias, supply and ground first.
    const text = () => p.locator('.bd-art').evaluate(e => [...e.querySelectorAll('text')].map(v => v.textContent)), typed = () => count('.bd-type'), stage = async () => { await page(); await put('ganhemt', 100, 100); await put('ground', 102, 113); await put('vdd', 102, 85); };
    await stage(); assert.equal(await count('.bd-art [data-wire]'), 2); const from = await shapes(), q = await mid(0); await drag(q, [q[0] + 15 * MM * (await view()).z, q[1] + 10 * MM * (await view()).z]); const to = await shapes(); for (const i of [0, 1, 2]) { near(to[i].x - from[i].x, 15); near(to[i].y - from[i].y, 10); } await key('Escape');
    await p.mouse.click(...await mid(0)); await key('Delete'); assert.equal(await count('.bd-art [data-wire]'), 0, 'the supply is not tied to ground'); await key('Control+z'); assert.equal(await count('.bd-art [data-wire]'), 2); await key('Escape');
    await p.mouse.dblclick(...await mid(0)); await settle(); await p.keyboard.type('8×75 µm'); await key('Escape'); assert.equal(await typed(), 0); const all = await text(); assert.ok(all.includes('8×75 µm') && all.includes('GaN'), String(all)); await key('Escape'); await key('Escape');
    await more(p, '檢查漏接'); assert.equal(await count('.bd-open'), 1, 'the gate'); await more(p, '檢查漏接'); assert.equal(await count('.bd-open'), 0);
    pass('ground and supply go along, a deleted transistor leaves no short, text stays on Escape, open ends are shown');
    await page(); await put('capacitor', 60, 60); await put('resistor', 100, 60); await line([64, 60], [96, 60]); await put('inductor', 60, 60); assert.equal((await shapes()).length, 2, 'takes the place'); assert.equal(await count('.bd-art [data-wire]'), 1);
    await p.mouse.click(...await mid(1)); await key('Control+d'); let s = await shapes(); assert.equal(s.length, 3); const apart = (a, b) => a.x + a.w <= b.x + .5 || b.x + b.w <= a.x + .5 || a.y + a.h <= b.y + .5 || b.y + b.h <= a.y + .5; for (const o of s.slice(0, 2)) assert.ok(apart(o, s[2]), 'a copy covers nothing');
    pass('a part dropped on another takes its place, and a copy stands beside it');
    await page(); await put('antenna', 100, 50); await put('ground', 100, 100); { const [a, g] = await shapes(); await line([a.x + a.w / 2, a.y + a.h], [g.x + g.w / 2, g.y]); } assert.equal(await count('.bd-art [data-wire]'), 1); await put('resistor', 100, 78); s = await shapes(); assert.ok(s[2].h > s[2].w, 'upright'); assert.equal(await count('.bd-art [data-wire]'), 2);
    pass('a part put on an upright wire turns into it');
    // Wired by itself, and taken back.
    const made = () => count('.bd-made'), links = () => count('.bd-art [data-wire]'); await page(); await put('capacitor', 60, 60); { await find.fill('resistor'); const b = await p.locator('.bd-library [data-kind="resistor"]').first().boundingBox(); await drag([b.x + 20, b.y + 20], await at(75, 60)); } assert.deepEqual([await links(), await made()], [1, 1], 'the new wire is lit');
    { const n = await p.locator('.bd-note').boundingBox(), v = await view(), s = await shapes(), px = s.map(q => ({ l: v.x + q.x * MM * v.z, r: v.x + (q.x + q.w) * MM * v.z, t: v.y + q.y * MM * v.z, b: v.y + (q.y + q.h) * MM * v.z })), far = Math.min(...px.map(q => Math.hypot(Math.max(q.l - n.x - n.width, n.x - q.r, 0), Math.max(q.t - n.y - n.height, n.y - q.b, 0)))); assert.ok(far > 2 && far < 80, 'said beside the wire, covering nothing: ' + far); }
    await p.locator('.bd-note').getByRole('button', { name: '取消接線' }).click(); await settle(); assert.equal(await count('.bd-note'), 0); assert.deepEqual([await links(), (await shapes()).length, await made()], [0, 2, 0], 'only the wire goes'); await key('Escape'); const b0 = await mid(1), pull = (await view()).z * MM * 5; await drag(b0, [b0[0], b0[1] + 3 * pull]); await drag(await mid(1), b0); assert.equal(await links(), 0, 'refused once, not offered again');
    await key('Escape'); await put('resistor', 45, 60); assert.equal(await links(), 1, 'others still are'); await key('Control+z'); await key('Control+z'); assert.equal((await shapes()).length, 2, 'the second step takes the part');
    const off = async () => { await p.mouse.click(...await at(200, 150), { button: 'right' }); await p.getByRole('menuitemradio', { name: '自動接線' }).click(); await settle(); }; await off(); await put('resistor', 45, 60); assert.equal(await links(), 0, 'switched off'); await off();
    pass('a wire that came by itself is shown, goes with one step back, and can be switched off');
    // What else the program does by itself is said beside it, with the way back.
    const said1 = () => p.locator('.bd-note').innerText(), way = async n => { await p.locator('.bd-note').getByRole('button', { name: n }).click(); await settle(); }; await page(); await put('capacitor', 60, 60); await put('resistor', 75, 60); await put('inductor', 90, 60); assert.equal(await links(), 2);
    await key('Escape'); await p.mouse.click(...await mid(1)); await key('Delete'); assert.match(await said1(), /兩邊的線已接起來/); assert.deepEqual([await links(), (await shapes()).length], [1, 2]); await way('改成斷開'); assert.deepEqual([await links(), (await shapes()).length], [0, 2]); await key('Control+z'); assert.deepEqual([await links(), (await shapes()).length], [2, 3], 'one step');
    await key('Escape'); await put('capacitor', 75, 60); assert.match(await said1(), /已換掉原來的元件/); await way('還原'); assert.equal((await shapes()).length, 3);
    { // A habit is explained twice in a session, not at every part of a chain.
      const q = await b.newPage({ viewport: { width: 1440, height: 900 } }); q.setDefaultTimeout(8000); await q.goto(p.url()); await q.locator('.b-nav').getByText('方塊圖', { exact: true }).click(); await q.locator('.bd-library').getByLabel('搜尋元件').fill('resistor');
      const part = q.locator('.bd-library [data-kind="resistor"]').first(), n = s => q.locator(s).count(), told = []; await part.click(); for (let i = 0; i < 3; i++) { await part.click(); await q.locator('.bd-art [data-wire]').nth([0, 1, 1][i]).waitFor({ state: 'attached' }); told.push(await n('.bd-note')); if (i === 1) { await q.locator('.bd-note').getByRole('button', { name: '分開放' }).click(); assert.deepEqual([await n('.bd-art [data-wire]'), await n('.bd-art [data-shape]')], [1, 3], 'put apart'); } }
      assert.deepEqual(told, [1, 1, 0]); await q.close();
    }
    pass('what the program does by itself is said beside it and can be taken back');
  }

  { // A wire of two millimetres between a drain and what stands on it is taken by a press on it, also with the transistor chosen.
    const V = '../../build/packages/rf-visio/', D = require(V + 'drawing'), J = require(V + 'join'), look = { stroke: '#171c21', strokeWidth: 2.4, lineType: 'solid', fill: '#ffffff', opacity: 1, fontSize: 10, textColor: '#171c21', fontFamily: 'inter', textAlign: 'center' }; let d = D.emptyDrawing();
    const stand = (id, kind, port, x, y, rotation) => { const s = { ...J.newShape(id, kind, { x: 0, y: 0 }, look), label: '', ...(rotation ? { rotation } : {}) }; d = D.addShape(d, s); const e = port ?? D.shapePorts(s).map(q => q.id).sort((a, b) => D.portPosition(d, { shapeId: id, portId: b }).y - D.portPosition(d, { shapeId: id, portId: a }).y)[0], a = D.portPosition(d, { shapeId: id, portId: e }); d = { ...d, shapes: d.shapes.map(q => q.id === id ? { ...q, x: q.x + x * MM - a.x, y: q.y + y * MM - a.y } : q) }; return { shapeId: id, portId: e }; };
    const from = stand('q', 'ganhemt', 'drain', 100, 100), to = stand('r', 'resistor', undefined, 100, 98, 90); d = { ...d, connectors: [{ id: 'w', from, to, style: { stroke: '#171c21', strokeWidth: 2.4, lineType: 'solid', opacity: 1, startArrow: false, endArrow: false } }] };
    await p.locator('#file').setInputFiles({ name: 'short.rfdiagram', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) }); await p.waitForFunction(() => document.querySelector('.bd-art [data-wire="w"]')); await settle(); const picked = async () => [await count('.bd-wire'), await count('.bd-sel')];
    for (const chosen of [false, true]) for (const [x, y] of [[-3, -.4], [0, -1], [3, -1.6]]) { await key('Escape'); await key('Escape'); if (chosen) { await p.mouse.click(...await at(98, 105)); assert.deepEqual(await picked(), [0, 1]); } const a = await at(100, 100 + y); await p.mouse.move(a[0] + x, a[1]); await settle(); if (!chosen) assert.equal(await count('.bd-over'), 1, 'shown before the press'); await p.mouse.click(a[0] + x, a[1]); await settle(); assert.deepEqual(await picked(), [1, 0], `the wire at ${x}, ${y}`); }
    await key('Escape'); await p.mouse.click(...await at(100, 93)); await settle(); assert.deepEqual(await picked(), [0, 1], 'and the part by its body'); await key('Escape'); await p.mouse.click(...await at(100, 99)); await key('Delete'); assert.deepEqual([await count('.bd-art [data-wire]'), (await shapes()).length], [0, 2]);
    pass('a very short wire is taken as easily as a long one');
  }

  await page(); await put('lna', 250, 60); const was = (await view()).x, edge = await p.locator('.bd-stage').boundingBox(); await p.mouse.move(...await mid(0)); await p.mouse.down(); await p.mouse.move(edge.x + edge.width - 5, edge.y + 300, { steps: 5 }); await p.waitForTimeout(400); await p.mouse.up(); await settle(); assert.ok((await view()).x < was - 20, 'the page comes along');
  const said = () => p.locator('.b-toast').evaluate(e => e.hidden ? '' : e.textContent); await rib('畫線'); assert.notEqual(await said(), ''); await key('Escape'); assert.equal(await said(), '');
  pass('the view follows to the edge, and a hint goes with its tool');
  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench diagram easy');
})().catch(e => { console.error(e); process.exit(1); });
