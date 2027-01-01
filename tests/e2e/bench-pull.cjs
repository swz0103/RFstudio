// Things that are taken hold of and moved, as in Origin, Excel and Visio, on the delivered product file.
// Run after `npm run build`: node tests/e2e/bench-pull.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { PAGE, go, table, tool } = require('./product.cjs');
const { boxOf, engine } = require('../support/browser.cjs');
const { more } = require('../support/ribbon.cjs');

const pass = n => console.log('PASS', n), plain = t => Number(t.replace(/−/g, '-'));
const text = shift => { const out = ['# GHz S DB R 50']; for (let i = 1; i <= 201; i++) { const f = i * .05, d = f - 4 * shift; out.push([f.toFixed(2), -1 - 20 / (1 + d * d), 10, -1 - d * d / 3, 20, -1 - d * d / 3, 20, -1 - 20 / (1 + d * d), 10].join(' ')); } return out.join('\n'); };
const file = (name, shift) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text(shift)) });

(async () => {
  const b = await engine.launch(), errors = [], p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(String(e)));
  const shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); }, item = name => p.getByRole('menuitem', { name }), center = async l => { const r = await boxOf(l); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const drag = async (from, to, hold) => { await p.mouse.move(...from); await p.mouse.down(); await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 }); await p.mouse.move(...to, { steps: 3 }); if (hold) await hold(); await p.mouse.up(); await p.waitForTimeout(60); };
  await p.goto(PAGE); await p.locator('#bench').waitFor();
  const svg = p.locator('.b-stage .b-canvas > svg').first(), part = q => svg.locator(q), curves = () => part('[data-legend] text').allTextContents(), ticks = async k => (await part(`[data-plot-edit="${k}"] text:not([data-axis-title])`).allTextContents()).map(plain);
  const onCurve = (i, at) => svg.evaluate((s, [i, at]) => { const q = s.querySelector(`[data-plot-curve="${i}"] path`), a = q.getPointAtLength(q.getTotalLength() * at), m = q.getScreenCTM(); return [m.a * a.x + m.e, m.d * a.y + m.f]; }, [i, at]), settle = () => p.waitForTimeout(700);
  await p.locator('#file').setInputFiles([file('dut-a.s2p', 1), file('dut-b.s2p', 1.2)]); await svg.waitFor(); await p.waitForFunction(() => document.querySelectorAll('.b-stage [data-legend] text').length === 4);

  // ---- axes
  { const x = await ticks('x'), y = await ticks('left'), f = await boxOf(svg); await p.mouse.move(f.x + f.width * .5, f.y + f.height - 50); await p.mouse.wheel(0, -300); await settle(); assert.notDeepEqual(await ticks('x'), x); assert.deepEqual(await ticks('left'), y); await p.locator('.b-back').click(); await settle();
    assert.deepEqual(await ticks('x'), x); await drag([f.x + 50, f.y + f.height * .5], [f.x + 50, f.y + f.height * .5 + 90], () => shot('p_axis')); assert.notDeepEqual(await ticks('left'), y); assert.deepEqual(await ticks('x'), x); await p.locator('.b-back').click(); await settle(); assert.deepEqual(await ticks('left'), y);
    await p.mouse.move(f.x + f.width * .5, f.y + f.height * .45); await p.mouse.down({ button: 'middle' }); await p.mouse.move(f.x + f.width * .4, f.y + f.height * .45, { steps: 4 }); await p.mouse.up({ button: 'middle' }); await settle(); assert.notDeepEqual(await ticks('x'), x); await p.locator('.b-back').click(); await settle(); assert.deepEqual(await ticks('x'), x); }
  pass('the wheel or a pull over the numbers changes that axis alone; the pressed wheel moves the plane');
  { const t = part('[data-axis-title="x"]'), from = await center(t); await drag(from, [from[0] + 200, from[1]]); const to = await center(t); assert.ok(Math.abs(to[0] - from[0] - 200) < 3, String(to)); await shot('p_title'); await p.mouse.click(...to, { button: 'right' }); await item('軸名稱放回原位').click(); await settle(); assert.ok(Math.abs((await center(t))[0] - from[0]) < 2); await p.keyboard.press('Escape'); }
  pass('the name of an axis is pulled away and put back');

  // ---- marker
  await p.mouse.click(...await onCurve(0, .3), { button: 'right' }); await item('加標記').click(); const marker = part('[data-marker="0"]'), value = () => marker.locator('text').textContent(), dot = marker.locator('circle,path').first(); await marker.waitFor();
  { const from = await center(dot), x = await ticks('x'); await drag(from, [from[0] + 180, from[1] - 40], async () => { assert.match(await p.locator('.b-pull-tip').innerText(), /GHz.*dB/); await shot('p_marker'); }); const to = await center(dot); assert.ok(Math.abs(to[0] - from[0] - 180) < 6, 'it goes along with the pointer'); assert.deepEqual(await ticks('x'), x, 'and does not zoom');
    const near = await svg.evaluate((s, [x, y]) => { const q = s.querySelector('[data-plot-curve="0"] path'), m = q.getScreenCTM(); let d = 1e9; for (let i = 0; i <= 4000; i++) { const a = q.getPointAtLength(q.getTotalLength() * i / 4000); d = Math.min(d, Math.hypot(m.a * a.x + m.e - x, m.d * a.y + m.f - y)); } return d; }, to); assert.ok(near < 2, 'it stays on the curve');
    await p.mouse.click(...to); await p.locator('.b-chart .b-props').waitFor(); let at = await center(dot); for (let same = 0; same < 4;) { await p.waitForTimeout(50); const now = await center(dot); same = Math.hypot(now[0] - at[0], now[1] - at[1]) < .01 ? same + 1 : 0; at = now; } // The details open beside the chart, which gets narrower.
    const until = async (ok, why) => { for (let i = 0; i < 60; i++) { if (ok((await center(dot))[0])) return; await p.waitForTimeout(50); } assert.fail(why); }; await p.keyboard.press('ArrowLeft'); await until(x => x < at[0], 'the arrow key moves the marker to the left'); await p.keyboard.press('Control+z'); await until(x => Math.abs(x - at[0]) < 1, 'and undo brings it back'); }
  pass('a marker is pulled along its curve, or moved with the arrow keys');

  // ---- reference line
  await tool(p, '參考線').click(); const line = part('[data-reference="0"]'), place = p.getByLabel('參考線 1 的位置'); await line.waitFor({ state: 'attached' }); { const was = plain(await place.inputValue()), r = await boxOf(line), y = r.y + r.height / 2; await drag([r.x + 90, y], [r.x + 90, y + 100], () => shot('p_ref')); const now = plain(await place.inputValue()); assert.ok(now < was, `${was} to ${now}`); assert.ok(String(now).length < 8, 'a round value'); const q = await boxOf(line); assert.ok(Math.abs(q.y + q.height / 2 - y - 100) < 4); await p.mouse.click(q.x + 90, q.y + q.height / 2); await p.waitForTimeout(80); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(80); assert.ok(plain(await place.inputValue()) > now); }
  pass('a reference line is pulled to a round value');

  // ---- text
  { const f = await boxOf(svg), at = [f.x + f.width * .3, f.y + f.height * .55]; await more(p, '畫圖形'); await item('文字').click(); await p.mouse.click(...at); const typed = p.locator('.b-note-entry'); await typed.fill('通帶'); await p.keyboard.press('Enter'); const note = part('[data-note="0"]'); await note.waitFor(); const from = await center(note); await p.mouse.click(...from); await p.waitForTimeout(150); assert.equal(await p.locator('.b-note-edit').count(), 0, 'one press only chooses it');
    await drag(from, [from[0] + 60, from[1] + 30]); assert.ok(Math.abs((await center(note))[0] - from[0] - 60) < 3); await p.mouse.dblclick(...await center(note)); await p.locator('.b-note-edit').waitFor(); await p.keyboard.press('Escape'); await p.locator('.b-note-edit').waitFor({ state: 'detached' }); await p.mouse.click(...await center(note)); await p.keyboard.press('Delete'); await note.waitFor({ state: 'detached' }); await p.keyboard.press('Control+z'); await note.waitFor(); }
  pass('a text is chosen, pulled, changed by two presses and deleted');

  // ---- figures
  { const f = await boxOf(svg), a = [f.x + f.width * .4, f.y + f.height * .3]; await more(p, '畫圖形'); await item('方框').click(); await drag(a, [a[0] + 120, a[1] + 80]); const one = part('[data-drawn="0"]'); await one.waitFor(); const was = await boxOf(one.locator('path').first()); assert.ok(Math.abs(was.width - 120) < 4 && Math.abs(was.height - 80) < 4, JSON.stringify(was)); await p.getByLabel('圖形線條樣式').waitFor(); await p.getByLabel('圖形填色顯示').click(); await p.waitForTimeout(80); await shot('p_box');
    await drag([was.x + was.width, was.y + was.height], [was.x + was.width + 50, was.y + was.height + 20]); const wide = await boxOf(one.locator('path').first()); assert.ok(Math.abs(wide.width - was.width - 50) < 5, 'pulled at its corner'); await drag([wide.x + 30, wide.y + 1], [wide.x + 70, wide.y + 31]); const moved = await boxOf(one.locator('path').first()); assert.ok(Math.abs(moved.x - wide.x - 40) < 4 && Math.abs(moved.width - wide.width) < 3, 'pulled as a whole');
    await more(p, '畫圖形'); await item('箭頭').click(); await drag([a[0] - 100, a[1] + 200], [a[0], a[1] + 150]); await part('[data-drawn="1"]').waitFor(); await shot('p_arrow'); await p.keyboard.press('Delete'); await part('[data-drawn="1"]').waitFor({ state: 'detached' }); }
  pass('boxes and arrows are drawn on the chart, sized, moved and deleted');

  // ---- several curves
  { await p.mouse.click(...await onCurve(0, .2)); await p.waitForTimeout(100); await p.keyboard.down('Control'); await p.mouse.click(...await onCurve(1, .3)); await p.keyboard.up('Control'); await p.waitForTimeout(100); assert.equal(await p.locator('.b-curve[aria-pressed=true]').count(), 2); await shot('p_two'); await p.getByRole('button', { name: '線條樣式' }).click(); await p.getByLabel('線寬', { exact: true }).last().fill('4'); await p.keyboard.press('Enter'); await p.waitForTimeout(100); await p.keyboard.press('Escape');
    const wide = await svg.evaluate(s => [0, 1, 2].map(i => s.querySelector(`[data-plot-curve="${i}"] path`).getAttribute('stroke-width'))); assert.deepEqual([wide[0], wide[1], wide[2] === '4'], ['4', '4', false]);
    const row = n => p.locator('.b-curve').nth(n), names = await curves(), from = await center(row(3)), to = await boxOf(row(0)); await drag(from, [from[0], to.y + 3], () => shot('p_order')); await p.waitForTimeout(100); assert.deepEqual(await curves(), [names[3], ...names.slice(0, 3)]); await row(0).click({ button: 'right' }); await item('移到最下面').click(); await p.waitForTimeout(100); assert.deepEqual(await curves(), names);
    await row(2).click(); await row(3).click({ modifiers: ['Control'] }); await p.getByRole('button', { name: '移除這 2 條' }).click(); await p.waitForTimeout(100); assert.deepEqual(await curves(), ['S21', 'S11']); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); assert.deepEqual(await curves(), names); }
  pass('several curves are changed together, and curves change places');

  assert.deepEqual(errors, []); await b.close(); pass('no page errors');
})().catch(e => { console.error(e); process.exit(1); });
