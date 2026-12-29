// Wires between parts on whole millimetres turn on whole millimetres, and their corners and ends can be chosen.
const { test } = require('node:test'), a = require('node:assert/strict'), V = '../../build/packages/rf-visio/';
const { addShape, emptyDrawing, connect, setPage, validateWireStyle, validateStyle, defaultStyle, defaultWireStyle } = require(V + 'drawing'), { newShape } = require(V + 'join'), { MM, offered, spec } = require(V + 'symbols'), { layWire, moveWirePiece, straightenWires, wirePieces } = require(V + 'smart-route');
const { netOf, gridAt } = require(V + 'page-setup'), { turnedEnd } = require(V + 'snap'), { shapeOf } = require(V + 'shape-ops'), { parseDrawing } = require(V + 'editor'), { drawingMarkup } = require(V + 'svg');
const whole = (d, points, what) => { const g = netOf(d.page); for (const p of points) for (const k of ['x', 'y']) { const v = (p[k] - g[k]) / MM; a.ok(Math.abs(v - Math.round(v)) < 1e-3, `${what}: ${k} ${v}`); } };
const put = (d, id, kind, x, y, rotation = 0) => { const g = netOf(d.page), c = spec(kind), turn = rotation % 180 !== 0, w = turn ? c.height : c.width, h = turn ? c.width : c.height; return addShape(d, { ...newShape(id, kind, { x: 0, y: 0 }), label: '', rotation, x: g.x + x * MM + w / 2 - c.width / 2, y: g.y + (y - Math.round(g.y / MM)) * MM + h / 2 - c.height / 2 }); };
const wire = (d, u, v) => connect(d, layWire(d, { id: 'w' + d.connectors.length, from: { shapeId: u[0], portId: u[1] }, to: { shapeId: v[0], portId: v[1] } }));

test('every wire between parts on whole millimetres turns on whole millimetres', () => {
  let seed = 7; const rand = n => (seed = seed * 16807 % 2147483647) % n, kinds = offered.filter(k => spec(k).ports.length > 1); let corners = 0, halves = 0;
  for (let run = 0; run < 250; run++) {
    let d = emptyDrawing(); const list = [];
    for (let i = 0; i < 5; i++) { const k = kinds[rand(kinds.length)], id = 's' + i; d = put(d, id, k, 5 + (i % 3) * 60 + rand(30), 10 + Math.floor(i / 3) * 80 + rand(40), rand(4) * 90); list.push([id, k]); }
    for (let i = 0; i < 4; i++) { const [u, k] = list[i], [v, l] = list[i + 1], p = spec(k).ports, q = spec(l).ports; d = wire(d, [u, p[rand(p.length)].id], [v, q[rand(q.length)].id]); }
    for (const w of d.connectors) for (const p of w.bends) { corners++; const g = netOf(d.page), v = ['x', 'y'].map(k => (p[k] - g[k]) / MM), off = n => v.some(t => Math.abs(t * n - Math.round(t * n)) > 2e-3); a.ok(!off(2), `run ${run} ${w.id}: ${v}`); if (off(1)) halves++; }
  }
  a.ok(corners > 1000); // Only between parts a single millimetre apart is there no whole line.
  a.ok(halves < corners / 100, `${halves} of ${corners}`);
});
test('close parts and parts beside the grid still get a clear, square way', () => {
  for (const gap of [.5, 1, 1.5, 2, 3, 5]) { let d = put(put(emptyDrawing(), 'a', 'amplifier', 10, 20), 'b', 'amplifier', 10 + spec('amplifier').width / MM + gap, 33); d = wire(d, ['a', 'out'], ['b', 'in']); const p = wirePieces(d, d.connectors[0]); for (let i = 1; i < p.length; i++) a.ok(p[i].x === p[i - 1].x || p[i].y === p[i - 1].y, 'gap ' + gap); for (let i = 1; i < p.length; i++) if (gap >= 2) a.ok(p[i].x >= p[i - 1].x - 1e-6, 'never back into a part, gap ' + gap); }
  const at = (x, y) => ({ ...newShape(x + 's', 'amplifier', { x: x * MM, y: y * MM }), label: '' }); let d = addShape(addShape(emptyDrawing(), at(30.37, 20.21)), at(90.13, 60.77)); d = wire(d, ['30.37s', 'out'], ['90.13s', 'in']); const p = wirePieces(d, d.connectors[0]); a.equal(p.length, 4); a.ok(Math.abs(p[1].x / MM - Math.round(p[1].x / MM)) < 1e-3, 'the piece between the parts is on the grid');
});
test('putting everything on the grid takes older routes along', () => {
  let d = wire(put(put(emptyDrawing(), 'a', 'amplifier', 10, 20), 'b', 'amplifier', 80, 70), ['a', 'out'], ['b', 'in']); const old = { ...d, connectors: d.connectors.map(w => ({ ...w, bends: w.bends.map(p => ({ x: p.x + 1.3, y: p.y })) })) }; whole(d, straightenWires(old).connectors[0].bends, 'laid by the program');
  let h = moveWirePiece(d, 'w0', 2, { x: 5.17, y: 0 }); const was = h.connectors[0].bends.length; h = straightenWires(h); a.equal(h.connectors[0].bends.length, was); whole(h, h.connectors[0].bends, 'laid by hand');
});
test('a line held to an angle ends on the grid', () => {
  const net = { x: 0, y: 0, step: MM }, from = { x: 10 * MM, y: 20 * MM };
  for (const [x, y] of [[13.3, .4], [.2, -9.4], [7.2, 7.9], [-8.6, 8.1], [-5.3, -5.2]]) { const q = turnedEnd(from, { x: from.x + x * MM, y: from.y + y * MM }, net); for (const v of [q.x, q.y]) a.ok(Math.abs(v / MM - Math.round(v / MM)) < 1e-3, `${x} ${y}`); }
  const q = turnedEnd(from, { x: from.x + 10 * MM, y: from.y + 5.6 * MM }, net), l = Math.hypot(q.x - from.x, q.y - from.y) / MM; a.ok(Math.abs(l - Math.round(l)) < 1e-6); a.ok(Math.abs(Math.atan2(q.y - from.y, q.x - from.x) - Math.PI / 6) < 1e-6);
});
test('however close the view, steps have one decimal at most', () => { for (const zoom of [.1, 1, 5, 20, 60, 200]) a.ok(gridAt(undefined, zoom).snap / MM >= .1 - 1e-9, String(zoom)); });
test('corners and ends are chosen, kept and drawn', () => {
  let d = wire(put(put(emptyDrawing(), 'a', 'amplifier', 10, 20), 'b', 'amplifier', 80, 70), ['a', 'out'], ['b', 'in']); const look = (d, style) => ({ ...d, connectors: d.connectors.map(w => ({ ...w, style: validateWireStyle({ ...defaultWireStyle, ...style }) })) }), tips = m => (m.match(/h\.001/g) ?? []).length;
  a.doesNotMatch(drawingMarkup(look(d, {})), /Q/); a.match(drawingMarkup(look(d, { cornerRadius: 8 })), /Q/); a.equal(tips(drawingMarkup(look(d, {}))), 0); const round = look(d, { cap: 'round' }); a.equal(tips(drawingMarkup(round)), 2); a.equal(tips(drawingMarkup(look(d, { cap: 'round', endArrow: true }))), 1); a.deepEqual(parseDrawing(JSON.stringify(round)), round); a.equal('cap' in validateWireStyle({ ...defaultWireStyle, cap: 'flat' }), false); a.throws(() => validateWireStyle({ ...defaultWireStyle, cap: 'x' }));
  const free = cap => addShape(emptyDrawing(), shapeOf('l', [{ segs: [{ a: { x: 10, y: 10 }, b: { x: 90, y: 10 } }], closed: false }], validateStyle({ ...defaultStyle, ...(cap ? { cap } : {}) }))); a.match(drawingMarkup(free('flat')), /stroke-linecap="butt"/); a.doesNotMatch(drawingMarkup(free('round')), /butt/); a.equal(drawingMarkup(free()), drawingMarkup(free('round')));
  const s = setPage(d, { sharp: true }); a.equal(parseDrawing(JSON.stringify(s)).page.sharp, true);
});
test('pulling a corner and spreading evenly keep whole numbers', () => {
  const { stretchShape } = require(V + 'interaction'), { spreadShapes } = require(V + 'snap'), { shapePorts } = require(V + 'drawing');
  for (const kind of offered.filter(k => spec(k).ports.length)) for (const by of [7.3, 3.8, -3.1]) {
    const d = put(emptyDrawing(), 's', kind, 20, 20), s = d.shapes[0], r = stretchShape(d, 's', 'se', { x: by * MM, y: by * MM }, MM, true).shapes[0];
    for (const p of shapePorts(r)) for (const v of [p.x * r.width, p.y * r.height]) a.ok(Math.abs(v / MM - Math.round(v / MM)) < 1e-3, `${kind} ${by}: ${v / MM}`);
    if (s.width === s.height) a.ok(Math.abs(r.width - r.height) < 1e-6, kind + ' stays square');
  }
  let d = put(put(put(put(emptyDrawing(), 'a', 'mixer', 5, 20), 'b', 'mixer', 30, 20), 'c', 'mixer', 60, 20), 'e', 'mixer', 105, 20); d = spreadShapes(d, ['a', 'b', 'c', 'e'], 'horizontal'); const x = d.shapes.map(s => s.x / MM);
  for (const v of x) a.ok(Math.abs(v * 2 - Math.round(v * 2)) < 1e-3, String(v)); const gaps = x.slice(1).map((v, i) => v - x[i]); a.ok(Math.max(...gaps) - Math.min(...gaps) < .51, String(gaps));
});
