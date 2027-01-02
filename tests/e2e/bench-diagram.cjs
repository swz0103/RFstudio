// Block diagram acceptance, on the delivered product file. Run after `npm run build`: node tests/e2e/bench-diagram.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine, kind } = require('../support/browser.cjs');
const { more } = require('../support/ribbon.cjs');

const { TOOLS, choose: pickOne, reach, styled } = require('./product.cjs');
const root = path.resolve(__dirname, '../..');
const url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href;
const { vsdx } = require('../fixtures/visio/sample.cjs');
const s2p = path.join(root, 'tests/fixtures/measured/pcb-sma-multiline/line_10_0mm.s2p');
const pass = n => console.log('PASS', n);

(async () => {
  const b = await engine.launch();
  const context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await context.newPage(); p.setDefaultTimeout(8000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const shot = async n => { if (process.env.RF_SHOTS) await p.screenshot({ path: path.join(process.env.RF_SHOTS, n + '.png') }); };
  const go = async name => { await p.locator('.b-nav').getByText(name, { exact: true }).click(); await settle(); };
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true });
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const shapes = () => p.locator('.bd-art [data-shape]').count(), wires = () => p.locator('.bd-art [data-wire]').count();
  const words = () => p.locator('.bd-art').evaluate(n => [...n.querySelectorAll('text')].map(t => t.textContent));
  const middle = async loc => { const r = await loc.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const part = name => p.locator('.bd-art [data-shape]').filter({ hasText: name }).first();
  /** The drawn symbol of a part, without its caption. */
  const body = name => middle(part(name).locator('> g').first());
  const library = p.locator('.bd-library');
  const find = async text => { await library.getByLabel('搜尋元件').fill(text); };
  const bring = async (kind, x, y) => {
    await find(''); await find(kind); const from = await middle(library.locator(`[data-kind="${kind}"]`));
    await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move(from.x + 12, from.y + 4, { steps: 2 }); await p.mouse.move(x - 8, y, { steps: 4 }); await p.mouse.move(x, y, { steps: 2 }); await settle(); await p.mouse.up(); await settle();
  };
  const field = (name, scope = p.locator('.b-diagram .b-props')) => scope.getByLabel(name, { exact: true });
  const sums = async () => { await reach(p, '輸入功率'); return p.locator('.bd-chain').innerText(); };
  const set = async (name, v) => { const f = await reach(p, name); await f.fill(v); await f.press('Enter'); await settle(); };
  const stage = async () => p.locator('.bd-stage').boundingBox();
  let turn = 0; const empty = async () => { const s = await stage(); await p.mouse.click(s.x + 26 + 14 * (turn = 1 - turn), s.y + 26); await settle(); };

  await p.goto(url); await p.locator('#bench').waitFor(); await go('方塊圖');
  assert.equal(await p.locator('.bd-stage rect[fill="url(#bdMajor)"]').count(), 1, 'grid is on from the start');
  assert.ok(await library.isVisible());
  for (const g of ['儀器', '探針與治具', '接頭與線材', '天線', '放大器', '變頻與訊號源', '濾波器', '開關與控制', '分路與耦合', '被動元件', '電晶體', '電源與偏壓', '類比與數位', '微帶與佈局', '圖形']) assert.equal(await library.locator(`[data-group="${g}"]`).count(), 1, g);
  await shot('d_empty');
  pass('paper with grid lines, parts in groups on the left');

  const s0 = await stage(), X = s0.x, Y = s0.y;
  await bring('lna', X + 260, Y + 300); assert.deepEqual([await shapes(), (await words()).length], [1, 1], 'a new part brings no name of its own, only its letters'); await p.keyboard.press('Delete'); await settle();
  await button('放元件時附上名稱').click(); await bring('lna', X + 260, Y + 300); const unit = await p.locator('.bd-art').evaluate(e => e.getScreenCTM().a) * 96 / 25.4; await bring('mixer', X + 260 + 16 * unit, Y + 303);
  assert.deepEqual([await shapes(), await wires()], [2, 1], 'a part released near another one is wired');
  const [a, c] = [await body('低雜訊放大器'), await body('混頻器')]; assert.ok(Math.abs(a.y - c.y) < 1.5, 'and lined up with it'); assert.ok(c.x - a.x < 21 * unit, 'and stays where it was put');
  await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.mouse.move(c.x + 30 * unit, c.y, { steps: 5 }); await p.mouse.up(); await settle(); c.x = (await body('混頻器')).x;
  await bring('bandpass', (a.x + c.x) / 2, a.y); assert.deepEqual([await shapes(), await wires()], [3, 2], 'a part released on a wire goes into it'); assert.deepEqual([await body('低雜訊放大器'), await body('混頻器')].map(q => Math.round(q.x)), [a, c].map(q => Math.round(q.x)), 'and moves nothing else');
  await p.keyboard.press('Control+z'); await settle(); assert.deepEqual([await shapes(), await wires()], [2, 1]);
  await p.keyboard.press('Control+y'); await settle(); assert.deepEqual([await shapes(), await wires()], [3, 2]);
  pass('releasing a part wires it, or puts it into a wire; undo takes back both');

  const mix = await body('混頻器'); await p.mouse.click(mix.x, mix.y); await settle(); const arrow = await p.locator('.bd-next[data-next=out]').boundingBox(); await p.mouse.click(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2);
  await p.locator('.bd-strip').getByRole('button', { name: '功率放大器' }).click(); await settle(); assert.deepEqual([await shapes(), await wires()], [4, 3]);
  await find('antenna'); await library.locator('[data-kind=antenna]').click(); await settle(); assert.deepEqual([await shapes(), await wires()], [5, 4], 'pressing a part continues the chain');
  pass('arrow next to a part offers the next one');

  await button('樣式', p.locator('.w-rib')).click(); await settle();
  const choose = async name => { const q = await body(name); await p.mouse.click(q.x, q.y); await settle(); };
  const chain = [['低雜訊放大器', 18, 1.1], ['帶通濾波器', -2.5, 2.5], ['混頻器', -7, 7.5], ['功率放大器', 25, 6]];
  await choose('低雜訊放大器'); await set('增益', '18'); await set('雜訊指數', '1.1');
  await choose('帶通濾波器'); await set('損耗', '2.5'); await choose('混頻器'); await set('損耗', '7');
  await empty(); assert.match(await sums(), /還缺 功率放大器 的增益/, 'a missing number is named, not guessed');
  await choose('混頻器'); await set('雜訊指數', '7.5'); await choose('功率放大器'); await set('增益', '25'); await set('雜訊指數', '6'); await empty();
  let gain = 1, f = 0; chain.forEach(([, g, n], i) => { f += (10 ** (n / 10) - (i ? 1 : 0)) / gain; gain *= 10 ** (g / 10); });
  const total = await sums(); assert.ok(total.includes((10 * Math.log10(gain)).toFixed(1) + ' dB') && total.includes((10 * Math.log10(f)).toFixed(2) + ' dB'), `total gain and noise follow Friis: ${total}`);
  await set('輸入功率', '-40'); await (await reach(p, '標在線上')).click(); await settle();
  for (const v of ['−22.0 dBm', '−24.5 dBm', '−31.5 dBm', '−6.5 dBm']) assert.ok((await words()).includes(v), v + ' stands on its wire');
  await shot('d_chain');
  assert.equal(await (await reach(p, '打開系統增益與雜訊')).count(), TOOLS ? 1 : 0);
  if (TOOLS) {
  await (await reach(p, '打開系統增益與雜訊')).click(); await settle(); assert.match(await p.locator('.b-rf h1').innerText(), new RegExp(`總增益 ${(10 * Math.log10(gain)).toFixed(1)} dB，雜訊 ${(10 * Math.log10(f)).toFixed(2)} dB`));
  assert.equal(await p.getByLabel('第 1 級', { exact: true }).inputValue(), '低雜訊放大器'); await go('方塊圖');
  }
  pass('parts carry numbers; the drawing gives total gain, noise and the level on every wire');

  // A second row that crosses the first: the crossing must be drawn as a bridge.
  await p.keyboard.press('Control+0'); await settle(); const w0 = await wires(), m = await body('混頻器'), n = await body('帶通濾波器'), below = { x: (m.x + n.x) / 2, y: m.y };
  await bring('capacitor', below.x - 34, below.y + 170); await bring('ground', below.x - 12, below.y - 130); // the wire goes up beside it, so through the middle of the gap
  if (await wires() > w0) throw Error('far parts must not be wired');
  const hover = await body('接地'); await empty(); await p.mouse.move(hover.x, hover.y); await settle(); const g = await middle(p.locator('.bd-port').first()), cap = await body('電容'); await p.mouse.move(cap.x, cap.y); await settle(); const right = await middle(p.locator('.bd-port[data-port=out]'));
  await p.mouse.move(right.x, right.y); await p.mouse.down(); await p.mouse.move(below.x, below.y + 40, { steps: 3 }); await p.mouse.move(g.x, g.y, { steps: 5 }); await p.mouse.up(); await settle();
  assert.equal(await wires(), w0 + 1, 'dragging from port to port draws a wire');
  await shot('d_cross');
  assert.ok((await p.locator('.bd-art [data-wire] > path:first-child').evaluateAll(q => q.map(x => x.getAttribute('d')))).some(d => /A5 5/.test(d)), 'crossing wires get a bridge');
  await shot('d_cross');
  pass('wires that cross without touching are drawn with a bridge');

  // Text on a wire, format painter, find and replace over pages.
  await empty(); const w = await p.locator('.bd-art [data-wire]').first().locator('path').first().boundingBox(); await p.mouse.dblclick(w.x + w.width * .5, w.y + w.height / 2); await p.locator('.bd-type').fill('2.4 GHz'); await p.keyboard.press('Enter'); await settle(); assert.ok((await words()).includes('2.4 GHz'));
  await choose('低雜訊放大器'); await reach(p, '線條樣式'); await styled(p, '線條', async at => { await at('線條顏色').evaluate(x => { x.value = '#cf3b2e'; x.dispatchEvent(new Event('change')); }); }); await settle();
  await choose('低雜訊放大器'); await more(p, '格式刷'); await choose('混頻器'); assert.equal(await part('混頻器').locator('> g').first().getAttribute('stroke'), '#cf3b2e', 'the look is painted');
  await button('新增頁面').click(); await settle(); assert.equal(await shapes(), 0); await find('amplifier'); await library.locator('[data-kind=amplifier]').click(); await settle();
  await p.keyboard.press('Control+f'); await p.getByRole('textbox', { name: '尋找', exact: true }).fill('放大器'); assert.match(await p.locator('.bd-find .b-note').innerText(), /^\d \/ 3$/); await p.getByLabel('取代成').fill('AMP'); await button('全部取代').click(); await settle();
  await button('關閉尋找').click(); await button('頁面 2').click(); await settle(); assert.ok((await words()).includes('AMP')); await button('頁面 1').click(); await settle(); assert.ok((await words()).includes('低雜訊AMP') && (await words()).includes('功率AMP'));
  pass('text on wires, format painter, find and replace over all pages');

  // Clipboard, groups, drawing by hand, editing its nodes.
  const before = await shapes(); await p.keyboard.press('Control+a'); await p.keyboard.press('Control+d'); await settle(); assert.equal(await shapes(), before * 2); await p.keyboard.press('Delete'); await settle(); assert.equal(await shapes(), before);
  const s1 = await stage(), q = { x: s1.x + 90, y: s1.y + 470 }; await empty(); await p.keyboard.press('p'); for (const [dx, dy] of [[0, 0], [90, 0], [90, 70]]) { await p.mouse.click(q.x + dx, q.y + dy); } await p.keyboard.press('Enter'); await settle(); assert.equal(await shapes(), before + 1);
  await p.mouse.dblclick(q.x + 45, q.y + 1); await settle(); assert.equal(await p.locator('.bd-node').count(), 3); const node = await middle(p.locator('.bd-node').nth(1)); await p.mouse.move(node.x, node.y); await p.mouse.down(); await p.mouse.move(node.x + 40, node.y - 30, { steps: 4 }); await p.mouse.up(); await settle();
  const moved = await middle(p.locator('.bd-node').nth(1)); assert.ok(moved.x - node.x > 25 && node.y - moved.y > 18, 'a node can be moved out of its frame'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  pass('copy, delete, free lines and their nodes');

  // Pictures and links to charts.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
  const chooser = p.waitForEvent('filechooser'); await button('圖片').click(); await (await chooser).setFiles({ name: 'board.png', mimeType: 'image/png', buffer: png }); await p.locator('.bd-art image').waitFor(); await p.keyboard.press('Delete'); await settle();
  await p.locator('#file').setInputFiles(s2p); await p.waitForFunction(() => /已匯入/.test(document.getElementById('status').textContent)); assert.equal(await p.locator('.b-nav [aria-current]').textContent(), '方塊圖', 'importing leaves the drawing open');
  await go('曲線圖'); if (!await p.locator('.w-win .b-canvas').count()) await p.keyboard.press('Control+k').then(async () => { await p.keyboard.type('新增直角座標圖'); await p.keyboard.press('Enter'); }); await p.waitForTimeout(200); await go('方塊圖');
  await choose('帶通濾波器'); const link = (await reach(p, '量測圖')), id = await link.locator('option').nth(1).getAttribute('value'); await link.selectOption(id); await settle(); await button('打開', p.locator('.b-diagram .b-props')).click(); await settle(); assert.equal(await p.locator('.b-nav [aria-current]').textContent(), '曲線圖'); await go('方塊圖');
  pass('pictures go on the page; a part opens its measured chart');

  // Output is written at once, without grid or handles.
  await empty(); const read = async run => { const d = p.waitForEvent('download'); await run(); return fs.readFileSync(await (await d).path()); };
  const image = await read(() => button('輸出', p.locator('.b-page:visible .b-props-out')).click()); assert.equal(image.subarray(1, 4).toString(), 'PNG'); await button('預覽', p.locator('.b-page:visible .b-props-out')).click(); const mm = Number((await p.locator('.b-preview .b-note').first().innerText()).match(/^[\d.]+/)[0]); await p.locator('.b-preview img').waitFor(); await shot('d_preview'); await button('關閉預覽').click(); assert.equal(image.readUInt32BE(16), Math.round(mm / 25.4 * 300));
  // Paper white or clear, the resolution written into the file, and a refused width that changes nothing.
  const corner = data => p.evaluate(async b64 => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(1, 1, 1, 1).data]; }, data.toString('base64')), perMetre = data => data.readUInt32BE(data.indexOf('pHYs') + 4);
  assert.deepEqual(await corner(image), [255, 255, 255, 255]); assert.equal(perMetre(image), 11811);
  await (await reach(p, '透明')).click(); await (await reach(p, '解析度')).selectOption('600'); await (await reach(p, '圖寬')).fill('100'); await (await reach(p, '圖寬')).press('Enter'); await settle();
  const clear = await read(() => button('輸出', p.locator('.b-page:visible .b-props-out')).click()); assert.equal((await corner(clear))[3], 0); assert.equal(clear.readUInt32BE(16), Math.round(100 / 25.4 * 600)); assert.equal(perMetre(clear), 23622);
  await (await reach(p, '圖寬')).fill('5'); await (await reach(p, '圖寬')).press('Enter'); await settle(); assert.equal(await (await reach(p, '圖寬')).inputValue(), '100', 'too small is refused'); await (await reach(p, '透明')).click(); await (await reach(p, '圖寬')).fill(''); await (await reach(p, '圖寬')).press('Enter'); await settle();
  await (await reach(p, '檔案格式')).selectOption('svg'); const svg = (await read(() => button('輸出', p.locator('.b-page:visible .b-props-out')).click())).toString(); assert.ok(svg.includes('低雜訊AMP') && !svg.includes('bdMajor') && !/class="bd-/.test(svg), 'only the drawing is written');
  await p.evaluate(() => { window.print = () => { window.printed = document.querySelectorAll('.b-print > div').length; dispatchEvent(new Event('afterprint')); }; }); await (await reach(p, '檔案格式')).selectOption('pdf'); await (await reach(p, '範圍')).selectOption('all'); await button('輸出', p.locator('.b-page:visible .b-props-out')).click(); await p.waitForFunction(() => window.printed === 2);
  pass('PNG at the chosen resolution, SVG and PDF of all pages');
  { // Selected shapes alone, also at the finest resolution; then the paper is drawn larger by its corner.
    await (await reach(p, '檔案格式')).selectOption('png'); await (await reach(p, '範圍')).selectOption('now'); const write = () => button('輸出', p.locator('.b-page:visible .b-props-out')).click();
    await (await reach(p, '解析度')).selectOption('300'); const whole = await read(write); await (await reach(p, '解析度')).selectOption('600'); 
    await (await reach(p, '圖寬')).fill('800'); await (await reach(p, '圖寬')).press('Enter'); await settle(); const wait = p.waitForEvent('download', { timeout: 60000 }), begun = Date.now(); await write(); const large = fs.readFileSync(await (await wait).path()); console.log('large picture', Date.now() - begun, 'ms'); assert.equal(large.readUInt32BE(16), Math.round(800 / 25.4 * 600), 'a picture larger than one canvas keeps its resolution'); assert.equal(perMetre(large), 23622); if (process.env.RF_SHOTS) fs.writeFileSync(path.join(process.env.RF_SHOTS, 'large.png'), large); await (await reach(p, '圖寬')).fill(''); await (await reach(p, '圖寬')).press('Enter'); await settle();
    const at = await middle(p.locator('.bd-art [data-shape]').first()); await p.mouse.click(at.x, at.y); await settle();
    const one = await read(() => button('輸出選取', p.locator('.b-page:visible .b-props-out')).click()); assert.equal(one.subarray(1, 4).toString(), 'PNG'); assert.equal(perMetre(one), 23622); assert.ok(one.readUInt32BE(16) / 600 < whole.readUInt32BE(16) / 300 / 2, 'only the selected shape'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await settle();
    await p.keyboard.press('Control+0'); await settle(); const corner = p.locator('[data-paper=se]'), size = () => corner.evaluate(n => [n.cx.baseVal.value, n.cy.baseVal.value]), old = await size(), r = await middle(corner); await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.mouse.move(r.x - 60, r.y - 40, { steps: 4 }); await p.mouse.up(); await settle();
    const now = await size(); assert.ok(now[0] < old[0] - 40 && now[1] < old[1] - 25, `${old} became ${now}`); await p.keyboard.press('Control+z'); await settle(); assert.deepEqual(await size(), old);
    pass('selected shapes are written alone; the paper is sized by its edge');
  }

  // Kept with the project.
  const kept = [await shapes(), await wires(), (await words()).join()];
  await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('存一份在瀏覽器').click(); await p.waitForFunction(() => document.querySelector('.b-saved').dataset.kind === 'local');
  await p.reload(); await p.locator('#bench').waitFor(); await go('方塊圖'); await p.locator('.b-name').click(); await p.locator('.b-menu').getByText('還原瀏覽器裡的那份').click(); await p.waitForFunction(() => document.querySelector('.b-saved').dataset.kind === 'local'); await go('方塊圖');
  assert.deepEqual([await shapes(), await wires(), (await words()).join()], kept); assert.equal(await p.locator('.w-stat .w-for:nth-child(2) .b-tabs .b-tab').count(), 2);
  pass('the drawing is saved with the project and comes back');

  // Files of the earlier editor.
  const old = { version: 1, shapes: [{ id: 'a', kind: 'amplifier', x: 100, y: 100, width: 60, height: 60, label: '舊圖' }, { id: 'b', kind: 'filter', x: 300, y: 260, width: 60, height: 60, label: 'F' }], connectors: [{ id: 'w', from: { shapeId: 'a', portId: 'out' }, to: { shapeId: 'b', portId: 'in' } }] };
  await empty(); const legacy = p.waitForEvent('filechooser'); await button('匯入 Visio 檔').click(); await (await legacy).setFiles({ name: '舊圖.rfdiagram', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) }); await p.waitForFunction(() => document.querySelector('.bd-art').textContent.includes('舊圖')); assert.deepEqual([await shapes(), await wires()], [2, 1]);
  pass('drawings of the earlier editor open as a new page');
  { // A Visio file, from any page; own parts leave as a file and come back.
    const before = await p.locator('.w-stat .w-for:nth-child(2) .b-tabs .b-tab').count(); await go('曲線圖'); await p.locator('#file').setInputFiles({ name: '接收機.vsdx', mimeType: 'application/octet-stream', buffer: vsdx() });
    await p.waitForFunction(() => document.querySelector('.bd-art').textContent.includes('Mixer')); assert.equal(await p.locator('.b-nav [aria-current]').textContent(), '方塊圖'); assert.equal(await p.locator('.w-stat .w-for:nth-child(2) .b-tabs .b-tab').count(), before + 1); assert.equal(await wires(), 1); assert.match(await p.locator('#status').innerText(), /已加入 1 頁；位置已靠齊格線，外形不變；隱藏圖層/); await shot('d_visio');
    const mine = p.locator('[data-group="我的元件"]'); await mine.click(); assert.ok(await p.getByText('選取畫好的元件').isVisible()); const at = await body('Mixer'); await p.mouse.click(at.x, at.y); await settle(); await p.mouse.click(at.x, at.y, { button: 'right' }); await p.getByRole('menuitem', { name: '更多' }).hover(); await p.getByRole('menuitem', { name: '加到我的元件' }).click(); await settle();
    const own = p.getByRole('button', { name: 'Mixer', exact: true }), file = await read(() => button('存成檔案').click()); assert.equal(JSON.parse(file).assemblies[0].name, 'Mixer');
    await own.click({ button: 'right' }); await p.getByRole('menuitem', { name: '從我的元件移除' }).click(); await settle(); assert.equal(await own.count(), 0);
    for (let i = 0; i < 2; i++) { const c = p.waitForEvent('filechooser'); await button('從檔案加入').click(); await (await c).setFiles({ name: '我的元件.rfparts', mimeType: 'application/json', buffer: file }); await p.waitForFunction(t => document.getElementById('status').textContent.includes(t), i ? '都有了' : '已加入 1 個元件'); }
    assert.equal(await own.count(), 1); await shot('d_own'); await mine.click(); await p.locator('.w-stat .w-for:nth-child(2) .b-tabs .b-tab').filter({ hasText: '舊圖' }).click(); await settle();
  }
  pass('a Visio file opens as a page; own parts are kept in a file');
  const level = async () => Math.abs((await body('舊圖')).y - (await body('F')).y), order = '依訊號流向排整齊'; assert.ok(await level() > 50);
  await p.keyboard.press('Control+a'); await settle(); await button(order).click(); await settle(); assert.ok(await level() < 1); assert.deepEqual([await shapes(), await wires()], [2, 1]);
  await p.keyboard.press('Control+z'); await settle(); assert.ok(await level() > 50, 'one step to undo'); const st = await stage(); await p.mouse.click(st.x + 6, st.y + 6, { button: 'right' }); await p.getByRole('menuitem', { name: '整理' }).hover(); await p.getByRole('menuitem', { name: order }).click(); await settle(); assert.ok(await level() < 1);
  pass('connected parts are put in the order of the signal');
  { // The same circuit several times, on another page, with another part, and on layers of its own.
    const count = async () => [await shapes(), await wires()], item = name => p.getByRole('menuitem', { name, exact: true }).click(); await p.keyboard.press('Control+a'); await settle();
    await button('複製成陣列').click(); for (const [k, v] of [['欄數', '2'], ['列數', '3']]) { await (await reach(p, k)).fill(v); await p.keyboard.press('Enter'); } await button('建立').click(); await settle(); await shot('d_array'); assert.deepEqual(await count(), [12, 6]);
    await p.keyboard.press('Control+z'); await settle(); assert.deepEqual(await count(), [2, 1], 'one step to undo');
    const tabs = p.locator('.w-stat .w-for:nth-child(2) .b-tabs .b-tab'), pages = await tabs.count(); await p.keyboard.press('Control+a'); await settle(); let at = await body('F'); await p.mouse.click(at.x, at.y, { button: 'right' }); await p.getByRole('menuitem', { name: '更多' }).hover(); await item('複製到另一頁'); await item('新的一頁'); await settle();
    assert.equal(await tabs.count(), pages + 1); assert.deepEqual(await count(), [2, 1]); await p.keyboard.press('Control+z'); await settle(); assert.equal(await tabs.count(), pages); assert.deepEqual(await count(), [2, 1], 'back on the page it came from');
    await empty(); at = await body('F'); await p.mouse.click(at.x, at.y); await settle(); await button('換成別的元件').click(); await p.getByLabel('找元件').fill('衰減器'); await p.locator('.bd-swap [data-kind=attenuator]').click(); await settle(); assert.deepEqual(await count(), [2, 1]); assert.equal(await p.locator('.b-diagram .bd-title').innerText(), '衰減器');
    await empty(); await (await reach(p, '加圖層')).click(); await (await reach(p, '圖層名稱 圖層 2')).fill('偏壓'); await p.keyboard.press('Enter'); await settle(); at = await body('F'); await p.mouse.click(at.x, at.y); await settle(); await (await reach(p, '圖層')).selectOption('偏壓');
    await empty(); await (await reach(p, '偏壓 顯示')).click(); await settle(); assert.equal(await shapes(), 1, 'a layer is hidden as a whole'); await (await reach(p, '偏壓 顯示')).click(); await (await reach(p, '圖層名稱 偏壓')).fill('Default'); await p.keyboard.press('Enter'); await settle(); assert.match(await p.locator('#status').innerText(), /已經有這個名稱/); assert.equal(await (await reach(p, '圖層名稱 偏壓')).inputValue(), '偏壓');
    await (await reach(p, '加圖層')).click(); await (await reach(p, '刪除圖層 2')).click(); await settle(); assert.equal(await p.locator('.bd-layer').count(), 2);
  }
  pass('array, copy to another page, another part in place, layers');

  { // Scattered parts, put in order by the signal: from an empty place for the whole page, and for a selection.
    await button('新增頁面').click(); await settle(); const box = await p.locator('.bd-stage').boundingBox(), at = (x, y) => [box.x + box.width * x, box.y + box.height * y];
    await bring('amplifier', ...at(.35, .3)); await bring('filter', ...at(.6, .7)); assert.equal(await wires(), 0);
    const ports = async n => p.locator('.bd-art [data-shape]').nth(n).locator('> g').first().boundingBox();
    await p.mouse.click(...at(.05, .95), { button: 'right' }); await p.getByRole('menuitem', { name: '整理' }).hover(); await p.getByRole('menuitem', { name: '依訊號流向排整齊' }).waitFor(); assert.ok(await p.getByRole('menuitem', { name: '依訊號流向排整齊' }).isDisabled()); await p.keyboard.press('Escape');
    assert.equal(await button('依訊號流向排整齊').count(), 0, 'nothing to order without a wire');
    await p.keyboard.press('Control+a'); await settle(); assert.ok(await button('同寬').isVisible() && await button('同高').isVisible());
  }
  pass('parts are only put in order when wires say which');
  { // The loss of a part read from its measured file, at one frequency for the whole drawing.
    await button('新增頁面').click(); await settle(); const box = await p.locator('.bd-stage').boundingBox(); await bring('filter', box.x + box.width * .35, box.y + box.height * .4); await settle();
    const rows = fs.readFileSync(s2p, 'utf8').split('\n').filter(l => /^\s*\d/.test(l)).map(l => l.trim().split(/\s+/).map(Number)), loss = hz => { const r = rows.find(r => Math.abs(r[0] - hz) < 1); return -20 * Math.log10(Math.hypot(r[3], r[4])); }, drawn = v => (+(-v).toFixed(3)).toString().replace('-', '−') + ' dB @ ';
    await p.locator('.bd-next[data-next=out]').click(); await p.locator('.bd-strip').getByRole('button', { name: '功率放大器' }).click(); await settle(); await set('增益', '20'); await set('雜訊指數', '3'); const f = await body('濾波器'); await p.mouse.click(f.x, f.y); await settle();
    await (await reach(p, '實測檔')).click(); await p.locator('.b-pick').filter({ hasText: 'line_10_0mm' }).first().click(); await settle(); await empty(); await set('量測檔的頻率', '10');
    assert.ok((await words()).some(w => w.includes(drawn(loss(1e10)) + '10 GHz')), 'the drawing says the measured loss and its frequency: ' + await words()); assert.ok((await sums()).includes((20 - loss(1e10)).toFixed(1) + ' dB'));
    await set('量測檔的頻率', '900'); assert.match(await p.locator('#status').innerText(), /在 900 GHz 沒有可用的 S21/); assert.equal(await (await reach(p, '量測檔的頻率')).inputValue(), '10', 'a frequency outside the file changes nothing'); await shot('d_measured');
    await p.mouse.click(f.x, f.y); await settle(); await set('損耗', '1.5'); assert.equal(await (await reach(p, '實測檔')).innerText(), '選檔案', 'a typed number is no longer the measured one'); await empty(); assert.equal(await (await reach(p, '量測檔的頻率')).count(), 0);
  }
  pass('a part takes its loss from a measured file');
  await empty(); await shot('d_old'); await pickOne(await reach(p, '格線'), 'none'); await settle(); assert.equal(await p.locator('.bd-stage rect[fill="url(#bdMajor)"]').count(), 0); pass('the grid can be switched off');
  assert.deepEqual(errors, []); await b.close(); console.log('PASS bench diagram');
})().catch(e => { console.error(e); process.exit(1); });
