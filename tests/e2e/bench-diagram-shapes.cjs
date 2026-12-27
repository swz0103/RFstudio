// Changing parts and shapes in the block diagram: names, groups, cutting, arrows, paper. Run after `npm run build`.
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url');
const { engine, boxOf } = require('../support/browser.cjs'), { vsdx } = require('../fixtures/visio/sample.cjs');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.resolve(__dirname, '../../release/RF_Studio.html')).href, pass = n => console.log('PASS', n);const { choose: pickOne, reach, styled } = require('./product.cjs');


(async () => {
  const b = await engine.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.setDefaultTimeout(8000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), item = async name => { await p.getByRole('menuitem', { name: new RegExp('^' + name) }).first().click(); await settle(); };
  const field = name => p.locator('.b-diagram .b-props').getByLabel(name, { exact: true }), set = async (name, v) => { const f = await reach(p, name); await f.fill(v); await f.press('Enter'); await settle(); };
  const count = () => p.locator('.bd-art [data-shape]').count(), words = () => p.locator('.bd-art').evaluate(n => [...n.querySelectorAll('text')].map(t => t.textContent)), inside = () => p.locator('.bd-crumb').isVisible();
  const box = await (async () => { await p.goto(url); await p.locator('.b-nav').getByText('方塊圖', { exact: true }).click(); await settle(); await button('樣式', p.locator('.w-rib')).click(); await settle(); return boxOf(p.locator('.bd-stage')); })();
  const X = box.x + 180, Y = box.y + 160, click = async (x, y, o) => { await p.mouse.click(x, y, o); await settle(); }, drag = async (x, y, u, v) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move((x + u) / 2, (y + v) / 2, { steps: 3 }); await p.mouse.move(u, v, { steps: 3 }); await p.mouse.up(); await settle(); };
  const draw = async (what, ...at) => { await button('圖形').click(); await item(what); await drag(...at); }, all = async () => { await p.keyboard.press('Control+a'); await settle(); }, clear = async () => { await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await all(); await p.keyboard.press('Delete'); await settle(); assert.equal(await count(), 0); };
  const fresh = async name => { await p.locator('.bd-library').getByLabel('搜尋元件').fill(name); await p.locator(`.bd-library [data-kind="${name}"]`).click(); await settle(); const r = await boxOf(p.locator('.bd-art [data-shape]').last()); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; };

  const zoom = p.getByLabel('畫面比例', { exact: true }), view = async v => { await zoom.fill(v); await zoom.press('Enter'); await settle(); };
  { // A drawn line is pulled by its ends; its length and angle can be typed as well. It needs nothing to hold on to.
    await view('100'); const rib = p.locator('.w-rib'), tool = async n => { await button(n, rib).click(); await settle(); }, tip = p.locator('[data-tip]'), at = async i => { const b = await boxOf(tip.nth(i)); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, near = (a, b, far = 2) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < far, JSON.stringify([a, b]));
    assert.equal(await button('連接線', rib).getAttribute('aria-disabled'), 'true', 'there is nothing to connect yet');
    await tool('畫線'); await drag(X, Y, X + 150, Y); assert.equal(await count(), 1); assert.equal(await tip.count(), 2); assert.equal(await p.locator('[data-handle]').count(), 0, 'a line has ends, not a frame');
    const fixed = await at(0), end = await at(1); await p.mouse.move(end.x, end.y); await p.mouse.down(); await p.mouse.move(X + 80, Y + 90, { steps: 4 }); await settle(); assert.match(await p.locator('.bd-paper-size').textContent(), /mm.*-\d+(\.\d)?°/); await p.mouse.up(); await settle(); near(await at(0), fixed); near(await at(1), { x: X + 80, y: Y + 90 }, 14 /* the grid */);
    for (const [n, v] of [['角度', '90'], ['長度', '20']]) { const cell = await reach(p, n); await cell.fill(v); await cell.press('Enter'); await settle(); } near(await at(0), fixed); const up = await at(1); assert.ok(Math.abs(up.x - fixed.x) < 2 && Math.abs(fixed.y - up.y - 20 * 96 / 25.4) < 2, 'typed length and angle'); await clear();
    await tool('畫線'); for (const [x, y] of [[0, 0], [80, 0], [80, 60]]) { await click(X + x, Y + y); await p.waitForTimeout(320); } await p.keyboard.press('Enter'); await settle(); assert.equal(await count(), 1); assert.equal(await tip.count(), 3, 'pressing point after point draws a bent line'); await clear();
    const a = await fresh('amplifier'); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(X + 60, Y + 60, { steps: 4 }); await p.mouse.up(); await p.keyboard.press('Escape'); const b = await fresh('mixer'); await p.mouse.move(b.x, b.y); await p.mouse.down(); await p.mouse.move(X + 320, Y + 220, { steps: 4 }); await p.mouse.up(); await p.keyboard.press('Escape'); await settle();
    const wires = p.locator('.bd-art [data-wire]'), had = await wires.count(); await tool('連接線'); assert.ok(await p.locator('.bd-port').count() >= 4, 'every place to hold on is shown'); await drag(X + 60, Y + 60, X + 320, Y + 220); assert.equal(await wires.count(), had + 1); await clear();
    await view('6400'); assert.equal(await zoom.inputValue(), '6400%', 'close enough to put lines exactly'); await view('2'); assert.equal(await zoom.inputValue(), '2%'); await shot?.('far'); await view('100');
    pass('lines are pulled by their ends; lines and connections are two tools');
  }
  await view('100'); await draw('圓、橢圓', X, Y, X + 160, Y + 160); const round = await boxOf(p.locator('.bd-art [data-shape]').last()), mid = round.y + round.height / 2 + 3; await draw('直線', X - 40, mid, X + 220, mid); assert.equal(await count(), 2); await all();
  await button('分割').click(); await settle(); assert.equal(await count(), 2, 'a circle cut by a line is two half circles');
  const half = await p.locator('.bd-art [data-shape]').evaluateAll(n => n.map(e => { const r = e.getBBox(); return r.width / r.height; })); for (const r of half) assert.ok(Math.abs(r - 2) < .01, 'twice as wide as high: ' + r);
  await shot('s_half'); await p.keyboard.press('Control+z'); await settle(); assert.equal(await count(), 2); await clear();
  await draw('矩形', X, Y, X + 120, Y + 90); await draw('圓、橢圓', X + 60, Y + 20, X + 200, Y + 120); await all(); await button('聯集').click(); await settle(); assert.equal(await count(), 1); await p.keyboard.press('Control+z'); await settle();
  await all(); await button('相減').click(); await settle(); assert.equal(await count(), 1); await clear();
  pass('shapes are drawn by dragging, cut into half circles, merged and subtracted; undo brings them back');

  await draw('箭頭', X, Y, X + 200, Y); await reach(p, '線條樣式'); await styled(p, '線條', async at => assert.equal(await at('終點箭頭').inputValue(), 'triangle')); const head = () => boxOf(p.locator('.bd-art [data-shape] g[transform*="rotate"] > *').last());
  const small = await head(); await styled(p, '線條', (_, put) => put('終點大小', '220')); await settle(); const big = await head(); assert.ok(big.width > small.width * 1.8, 'the arrow grows');
  await styled(p, '線條', async at => { await at('起點箭頭').selectOption('circle'); await at('線型').selectOption('dashdot'); await shot('s_line'); }); await settle(); await shot('s_arrow'); await clear();
  pass('kind and size of arrows, more line types');

  await button('放元件時附上名稱').click(); let q = await fresh('lna'); assert.ok((await words()).includes('低雜訊放大器'));
  const name = async () => { const r = await boxOf(p.locator('.bd-art text').filter({ hasText: '低雜訊放大器' })); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  let n = await name(); await drag(n.x, n.y, n.x + 60, n.y - 90); const m = await name(); assert.ok(Math.abs(m.x - n.x - 60) < 4 && Math.abs(m.y - n.y + 90) < 4, 'a name goes where it is dragged'); assert.equal(await (await reach(p, '名稱位置')).inputValue(), 'moved');
  await click(m.x, m.y); await p.keyboard.press('Delete'); await settle(); assert.ok(!(await words()).includes('低雜訊放大器')); assert.equal(await count(), 1, 'only the name is gone');
  await p.keyboard.press('Control+z'); await settle(); assert.ok((await words()).includes('低雜訊放大器')); await button('放元件時附上名稱').click(); await clear();
  pass('a name is moved and deleted on its own');

  await fresh('attenuator'); await button('編輯元件').click(); await settle(); assert.ok(await inside()); const parts = await count(); assert.ok(parts >= 3, 'ports and lines on their own');
  const line = await boxOf(p.locator('.bd-art [data-shape]').last()); await click(line.x + 1.5, line.y + line.height / 2); await p.keyboard.press('Delete'); await settle(); assert.equal(await count(), parts - 1); await shot('s_edit');
  await button('完成').click(); await settle(); assert.ok(!await inside()); assert.equal(await (await reach(p, '損耗')).count(), 1, 'it is still an attenuator with its numbers');
  await (await reach(p, '在圖上移動接點')).click(); await settle(); assert.equal(await p.locator('[data-pin]').count(), 2); const [l, r] = [await boxOf(p.locator('[data-pin=in]')), await boxOf(p.locator('[data-pin=out]'))]; await click((l.x + r.x + l.width) / 2 + 8, l.y + l.height / 2 - (r.x - l.x) / 2); assert.equal(await p.locator('[data-pin]').count(), 3, 'a press on the edge adds a port');
  const pin = await boxOf(p.locator('[data-pin]').last()); await click(pin.x + pin.width / 2, pin.y + pin.height / 2, { button: 'right' }); await item('刪除接點'); assert.equal(await p.locator('[data-pin]').count(), 2); await clear();
  pass('a part is taken apart, changed, and stays a part with ports');

  await (await reach(p, '紙張')).selectOption('a3'); await settle(); assert.equal(await (await reach(p, '紙張寬')).inputValue(), '420'); await set('格線間距', '10'); await set('格線起點 X', '3'); assert.equal(Number(await p.locator('#bdMinor').getAttribute('width')).toFixed(1), (96 / 2.54).toFixed(1));
  await (await reach(p, '頁面底色')).evaluate(e => { e.value = '#fff8e0'; e.dispatchEvent(new Event('change')); }); await settle(); assert.equal(await p.locator('.bd-paper').getAttribute('fill'), '#fff8e0'); await pickOne(await reach(p, '格線'), 'dots'); await settle(); await shot('s_page');
  const f = p.waitForEvent('filechooser'); await button('匯入 Visio 檔').click(); await (await f).setFiles({ name: 'a.vsdx', mimeType: 'application/octet-stream', buffer: Buffer.from(vsdx()) }); await p.locator('.w-stat .b-tabs').last().getByText('接收機').waitFor(); await settle();
  assert.deepEqual([await (await reach(p, '紙張寬')).inputValue(), await (await reach(p, '紙張高')).inputValue()], ['203.2', '254'], 'the page keeps the size it had in Visio');
  const lo = await boxOf(p.locator('.bd-art [data-shape]').filter({ hasText: 'LO' })), c = [lo.x + lo.width / 2, lo.y + lo.height / 2], before = await count(); await click(...c); await click(...c); assert.ok(await inside(), 'a second press goes into the group'); await p.keyboard.press('Delete'); await settle(); assert.equal(await count(), before - 1);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await settle(); assert.ok(!await inside());
  pass('paper, colour and grid; a Visio page keeps its own; single things in a group can be removed');

  await p.getByRole('button', { name: '新增頁面' }).click(); await settle(); await view('50%'); const now = async name => Number(await (await reach(p, name)).inputValue()), near = (a, v, t, why) => assert.ok(Math.abs(a - v) < t, `${why}: ${a}, not ${v}`);
  const paper = await boxOf(p.locator('.bd-paper')), stage = await boxOf(p.locator('.bd-stage')), MM = 96 / 25.4;
  // The long line of the top ruler that stands for 0 is where the paper begins.
  const tabsOf = () => p.locator('.w-stat .b-tabs').last(), long = () => p.locator('.bd-ruler.top').evaluate(c => { const g = c.getContext('2d'), k = c.width / c.clientWidth, d = g.getImageData(0, Math.round(k), c.width, 1).data, out = []; for (let i = 0; i < c.width; i++) if (d[i * 4 + 3] > 200 && d[i * 4] < 120) out.push(i / k); return out; });
  const lines = await long(); assert.ok(lines.some(x => Math.abs(x - (paper.x - stage.x)) <= 1.5), 'zero of the ruler at the corner of the paper'); assert.ok(lines.some(x => Math.abs(x - (paper.x - stage.x) - 25 * MM) <= 1.5), '50 mm at half size');
  // Every strong grid line stands at a number of the ruler and every thin one at a mark, whatever the zoom.
  const meets = async () => p.evaluate(() => {
    const svg = document.querySelector('.bd-stage svg'), box = svg.getBoundingClientRect(), at = document.querySelector('.bd-paper').getScreenCTM(), out = {};
    const marks = (sel, up, deep) => { const c = document.querySelector(sel), g = c.getContext('2d'), k = devicePixelRatio, d = up ? g.getImageData(Math.round((20 - deep) * k), 0, 1, c.height).data : g.getImageData(0, Math.round((20 - deep) * k), c.width, 1).data, r = []; for (let i = 0; i < d.length / 4; i++) if (d[i * 4 + 3] > 200 && d[i * 4] < 120) r.push(i / k); return r; };
    for (const [id, deep] of [['bdMajor', 19], ['bdMinor', 2]]) for (const up of [false, true]) {
      const q = document.getElementById(id), gap = Number(q.getAttribute('width')) * at.a, zero = up ? at.f - box.y + Number(q.getAttribute('y')) * at.a : at.e - box.x + Number(q.getAttribute('x')) * at.a, m = marks(up ? '.bd-ruler.side' : '.bd-ruler.top', up, deep), end = (up ? box.height : box.width) - 4; let off = 0;
      for (let v = zero + Math.ceil((24 - zero) / gap) * gap; v < end; v += gap) off = Math.max(off, Math.min(...m.map(n => Math.abs(n - v)))); out[id + (up ? ' side' : ' top')] = off; if (!up) out[id] = gap / at.a / 96 * 25.4;
    } return out; });
  const gaps = []; for (const z of ['30', '50', '89', '100', '150', '240', '400', '600']) { await view(z); const m = await meets(); for (const k of ['bdMajor top', 'bdMajor side', 'bdMinor top', 'bdMinor side']) assert.ok(m[k] <= 1.5, `${k} misses the ruler by ${m[k]} at ${z}%`); gaps.push(+m.bdMinor.toFixed(3)); if (['50', '240'].includes(z)) await shot('s_grid' + z); }
  assert.ok(gaps.every((v, i) => !i || v <= gaps[i - 1]) && new Set(gaps).size >= 5, 'the grid gets finer: ' + gaps);
  await view('100'); assert.equal(await (await reach(p, '格線間距')).inputValue(), ''); await set('格線起點 Y', '7'); const shifted = await meets(); assert.ok(shifted['bdMajor side'] <= 1.5, 'rulers start where the grid starts'); await set('格線起點 Y', '0');
  await set('格線間距', '10'); const own = (await meets()).bdMinor; await view('200'); assert.equal((await meets()).bdMinor, own, 'a distance typed in stays'); await set('格線間距', ''); assert.equal(await (await reach(p, '格線間距')).inputValue(), '');
  await tabsOf().getByText('接收機').click(); await settle(); const visio = await meets(); for (const k of ['bdMajor top', 'bdMajor side', 'bdMinor top', 'bdMinor side']) assert.ok(visio[k] <= 1.5, 'Visio page: ' + k + ' ' + visio[k]); await tabsOf().locator('.b-tab').last().click(); await settle(); await view('100');
  pass('grid and rulers share one scale and one zero, and change with the zoom');
  await view('100');
  await fresh('amplifier'); const part = () => boxOf(p.locator('.bd-art [data-shape]').last()), first = await now('寬'), high = await now('高'), at = [await now('X 座標'), await now('Y 座標')]; assert.equal(await now('縮放百分比'), 100); near((await part()).width, first * MM, 4, 'width in millimetres');
  await set('縮放百分比', '200'); near(await now('寬'), first * 2, .02, 'twice as wide'); near(await now('高'), high * 2, .02, 'twice as high'); near(await now('X 座標'), at[0] - first / 2, .02, 'the middle stays');
  await set('縮放百分比', '100'); near(await now('寬'), first, .01, 'back to its own size'); await set('寬', '30'); assert.equal(await now('寬'), 30); near(await now('高'), high, .01, 'only the width');
  await set('X 座標', '50'); await set('Y 座標', '40'); assert.deepEqual([await now('X 座標'), await now('Y 座標')], [50, 40]); await set('X 座標', '137.58'); for (const n of ['寬', '高', '縮放百分比', 'X 座標', 'Y 座標']) assert.ok(await (await reach(p, n)).evaluate(e => e.scrollWidth <= e.clientWidth), n + ' is cut off'); await shot('s_ruler');
  await set('縮放百分比', '-5'); assert.equal(await now('寬'), 30, 'a size below zero is refused'); await fresh('filter'); await all(); const wide = await now('寬'); await set('縮放百分比', '50'); near(await now('寬'), wide / 2, .02, 'several at once'); await p.keyboard.press('Control+z'); await settle(); near(await now('寬'), wide, .02, 'undo');
  await view('250'); assert.equal(await zoom.inputValue(), '250%'); await view('1'); assert.equal(await zoom.inputValue(), '250%', 'too small is refused'); await view('100');
  const tick = async () => { await p.getByRole('menuitemradio', { name: '顯示尺標' }).click(); await settle(); }, whole = await boxOf(p.locator('.bd-stage'));
  await p.locator('.bd-ruler.top').click({ button: 'right', position: { x: 300, y: 9 } }); await tick(); assert.ok(!await p.locator('.bd-ruler.top').isVisible(), 'the rulers can be hidden'); await p.mouse.click(whole.x + 40, whole.y + 60, { button: 'right' }); await tick(); assert.ok(await p.locator('.bd-ruler.top').isVisible());
  pass('rulers in millimetres; size, place and view set with numbers and percent');
  { // Ports on all four sides of a block, by number; one that a wire holds is not taken away.
    await p.getByRole('button', { name: '新增頁面' }).click(); await settle(); await fresh('block'); const count = async n => (await reach(p, n + '邊接點')).inputValue(), was = [await count('左'), await count('右')]; await set('上邊接點', '3'); await set('下邊接點', '1'); assert.deepEqual([await count('左'), await count('右'), await count('上'), await count('下')], [...was, '3', '1']); await shot('s_ports'); await set('透明度', '50');
    assert.ok(await p.locator('.bd-art [data-shape][opacity="0.5"]').count(), 'half transparent'); await styled(p, '文字', async () => shot('s_text'));
  }
  pass('ports on four sides, and transparency in percent');
  { // Straight and curved connectors, a shared background with a title block, and the whole of it as a Visio file.
  await p.getByRole('button', { name: '新增頁面' }).click(); await settle(); await fresh('filter'); await fresh('mixer'); const wires = p.locator('.bd-art [data-wire]'), way = () => wires.first().evaluate(n => n.querySelector('path').getAttribute('d'));
  await set('X 座標', '160'); await set('Y 座標', '120'); assert.ok(await wires.count(), 'the two parts are wired'); await p.keyboard.press('Escape'); await settle();
  await pickOne(await reach(p, '整頁連接線'), 'curved'); await settle(); assert.match(await way(), /C/); await p.keyboard.press('Control+z'); await settle(); assert.doesNotMatch(await way(), /C/, 'one step to undo'); await p.keyboard.press('Control+y'); await settle();
  const middle = () => wires.first().evaluate(n => { const q = [...n.querySelectorAll('path')].find(e => /C/.test(e.getAttribute('d')) || true), o = q.getPointAtLength(q.getTotalLength() / 2).matrixTransform(q.getScreenCTM()); return [o.x, o.y]; }); await click(...await middle()); assert.equal(await (await reach(p, '走法')).locator('[aria-pressed=true]').getAttribute('data-v'), 'curved'); assert.equal(await p.locator('[data-pull]').count(), 2);
  const old = await way(), grip = await boxOf(p.locator('[data-pull]').first()); await drag(grip.x + grip.width / 2, grip.y + grip.height / 2, grip.x + 40, grip.y + 70); assert.notEqual(await way(), old, 'a curve is bent by its control point'); await shot('s_curve');
  await pickOne(await reach(p, '走法'), 'straight'); await settle(); assert.match(await way(), /^M[^C]*L[^LC]*$/); await pickOne(await reach(p, '走法'), ''); await settle(); const sharp = await way(); await set('轉角半徑', '3'); assert.notEqual(await way(), sharp, 'corners are round'); await shot('s_wire'); await set('轉角半徑', '0'); await set('透明度', '40'); assert.equal(await wires.first().getAttribute('opacity'), '0.6'); await set('透明度', '0'); await pickOne(await reach(p, '走法'), 'curved'); await settle(); await p.keyboard.press('Escape'); await settle();
  pass('connectors are laid at right angles, straight or curved, one by one or for the page');

  const under = () => p.locator('.bd-under').evaluate(n => n.textContent), tabs = p.locator('.w-stat .b-tabs').last(), pages = await tabs.locator('.b-tab').count(), here = await (await reach(p, '頁面名稱')).inputValue(); await (await reach(p, '加標題欄')).click(); await settle(); assert.equal(await tabs.locator('.b-tab').count(), pages + 1); assert.equal(await tabs.locator('.b-tab.back').count(), 1);
  await set('公司', '範例公司'); await set('圖號', 'RF-001'); assert.match(await under(), /範例公司/); assert.ok((await under()).includes(here) && (await under()).includes(`${pages} / ${pages}`)); await shot('s_title');
  const inFront = await count(); assert.equal(await p.locator('.bd-under').evaluate(n => getComputedStyle(n).pointerEvents), 'none'); await tabs.locator('.b-tab').first().click(); await settle(); assert.equal(await p.locator('.bd-under').count(), 0, 'paper of another size stays without'); await tabs.locator('.b-tab').nth(1).click(); await settle(); assert.ok((await under()).includes(`2 / ${pages}`), 'every page has its own number'); await tabs.locator('.b-tab').nth(pages - 1).click(); await settle();
  await (await reach(p, '背景頁')).selectOption(''); await settle(); assert.equal(await p.locator('.bd-under').count(), 0); await p.keyboard.press('Control+z'); await settle(); assert.equal(await count(), inFront);
  await (await reach(p, '檔案格式')).selectOption('svg'); await settle(); const save = async n => { const d = p.waitForEvent('download'); await button(n, p.locator('.b-page:visible .b-props-out')).click(); const q = await d; return [q.suggestedFilename(), require('node:fs').readFileSync(await q.path())]; };
  assert.match((await save('輸出'))[1].toString(), /範例公司/); await (await reach(p, '檔案格式')).selectOption('vsdx'); await (await reach(p, '範圍')).selectOption('all'); await settle(); await shot('s_vsdx'); const [called, file] = await save('輸出'); assert.match(called, /\.vsdx$/);
  const { parseVsdx } = require('../../build/packages/rf-visio/vsdx'), r = await parseVsdx(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)), mine = r.pages.find(q => q.name === here); assert.equal(new Set(mine.drawing.shapes.map(q => q.groupId?.split('/')[0] ?? q.id)).size, 2, 'each part is one thing in Visio'); assert.equal(mine.drawing.connectors[0].path, 'curved'); assert.ok(r.pages.some(q => q.id === mine.background));
  const c2 = p.waitForEvent('filechooser'); await button('匯入 Visio 檔').click(); await (await c2).setFiles({ name: 'b.vsdx', mimeType: 'application/octet-stream', buffer: file }); await p.waitForFunction(n => document.querySelectorAll('.w-stat .b-tab.back').length === n, 2); await settle(); await tabs.locator('.b-tab').nth(pages + 2).click(); await settle(); assert.match(await under(), /範例公司/);
  pass('a title block behind all pages; the drawing leaves as a Visio file and comes back');
  }
  { // What is moved, drawn, copied or read from Visio lands on the lines that are seen.
    const c = p.waitForEvent('filechooser'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await settle(); if (!await button('匯入 Visio 檔').isVisible()) await button('樣式', p.locator('.w-rib')).click(); await button('匯入 Visio 檔').click(); await (await c).setFiles({ name: 'c.vsdx', mimeType: 'application/octet-stream', buffer: vsdx() }); await p.waitForFunction(() => /已加入/.test(document.body.textContent)); await settle();
    await view('100'); const at = async () => [Number(await (await reach(p, 'X 座標')).inputValue()), Number(await (await reach(p, 'Y 座標')).inputValue())], on = (v, by, why) => { for (const n of v) assert.ok(Math.abs(n / by - Math.round(n / by)) * by < .02, `${why}: ${v}`); };
    const r = await boxOf(p.locator('.bd-art [data-shape]').filter({ hasText: 'LO' }).last()), one = { x: r.x + r.width / 2, y: r.y + r.height / 4 };
    await drag(one.x, one.y, one.x + 47, one.y + 33); on(await at(), 5, 'dragged'); const was = await at(); await p.keyboard.press('ArrowRight'); await settle(); assert.ok(Math.abs((await at())[0] - was[0] - 5) < .02, 'an arrow key goes one line further');
    await set('X 座標', String(was[0] + 1.7)); await p.locator('.bd-stage svg').first().focus(); await p.keyboard.press('ArrowRight'); await settle(); on([(await at())[0]], 5, 'from between the lines to the next one'); await set('Y 座標', String(was[1] + 1.2)); await p.mouse.click(one.x + 47, one.y + 38, { button: 'right' }); await settle(); await item('靠齊格線'); await settle(); on(await at(), 5, 'put on the grid');
    await p.keyboard.press('Control+d'); await settle(); on(await at(), 5, 'a copy'); await p.keyboard.press('Control+z'); await settle(); await shot('s_snap');
    await view('240'); await draw('矩形', X + 33, Y + 41, X + 171, Y + 122); on(await at(), 2, 'drawn'); on([Number(await (await reach(p, '寬')).inputValue()), Number(await (await reach(p, '高')).inputValue())], 2, 'size'); await view('100');
  }
  pass('everything goes to the nearest grid line, also things from Visio');
  for (const [page, open] of [['方塊圖', '樣式'], ['圖表', '圖表細節']]) { // The settings stand at the side like the library, and stay so the next time.
    await p.locator('.b-nav').getByText(page, { exact: true }).click(); await settle(); if (page === '圖表') { await p.locator('#file').setInputFiles({ name: 'a.s1p', mimeType: 'text/plain', buffer: Buffer.from('# GHz S MA R 50\n1 0.5 0\n2 0.4 10\n3 0.3 20\n') }); await p.locator('.b-chart .b-canvas').first().waitFor(); }
    const here = p.locator('.b-page:visible'), side = here.locator('.b-drawer.right'), main = here.locator('.b-center'); if (!await side.isVisible()) { await button(open, p.locator('.w-rib')).click(); await settle(); }
    const wide = (await boxOf(main)).width; await button('固定在右邊', side).click(); await settle(); const a = await boxOf(main), r = await boxOf(side); assert.ok(Math.abs(a.x + a.width - r.x) < 1.5 && a.width < wide - 200, 'beside the page, not over it'); assert.ok(Math.abs(r.x + r.width - 1440) < 1.5 && Math.abs(r.height - a.height) < 1.5); await shot('s_dock_' + open);
    const edge = await boxOf(side.locator('.w-grip')); await drag(edge.x + 3, edge.y + 300, edge.x - 57, edge.y + 300); assert.ok(Math.abs((await boxOf(side)).width - r.width - 60) < 3, 'its width can be changed'); if (page === '方塊圖') { await view('100'); const m = await meets(); assert.ok(m['bdMajor top'] <= 1.5 && m['bdMajor side'] <= 1.5); }
    await button('固定在右邊', side).click(); await settle(); assert.ok(Math.abs((await boxOf(main)).width - wide) < 1.5, 'and float again'); await button('固定在右邊', side).click(); await settle();
  }
  const again = await p.context().newPage(); again.on('pageerror', e => errors.push(String(e))); await again.goto(url); await again.locator('.b-nav').getByText('方塊圖', { exact: true }).click(); await again.locator('.b-diagram .b-drawer.right.w-docked').waitFor(); await again.close();
  pass('the settings float or stand at the side; the choice is remembered');
  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench diagram shapes');
})().catch(e => { console.error(e); process.exit(1); });
