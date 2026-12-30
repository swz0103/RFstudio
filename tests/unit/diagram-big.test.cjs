'use strict';
// What drawing twenty published circuits asked for: parts that touch are wired, a turned part looks again, short ways out of a transistor, and no empty room.
const test = require('node:test'), a = require('node:assert/strict'), V = '../../build/packages/rf-visio/';
const D = require(V + 'drawing'), { MM } = require(V + 'page-setup'), { spec, findSymbols } = require(V + 'symbols'), J = require(V + 'join'), { layWire } = require(V + 'smart-route'), { endsInPlace } = require(V + 'keep-wired'), { drawWire } = require(V + 'line'), { tighten } = require(V + 'tighten');
const part = (d, id, kind, port, x, y, more = {}) => { const s = spec(kind), n = D.addShape(d, { id, kind, x: 0, y: 0, width: s.width, height: s.height, label: '', ...more }), p = D.portPosition(n, { shapeId: id, portId: port }); return { ...n, shapes: n.shapes.map(q => q.id === id ? { ...q, x: x * MM - p.x, y: y * MM - p.y } : q) }; };
const e = (shapeId, portId) => ({ shapeId, portId }), at = (d, s, p) => { const q = D.portPosition(d, e(s, p)); return [q.x / MM, q.y / MM]; }, near = (p, q, m) => p.forEach((v, i) => a.ok(Math.abs(v - q[i]) < 1e-6, `${m ?? ''} ${p} / ${q}`));
const wire = (d, id, f, t) => D.connect(d, layWire(d, { id, from: e(...f), to: e(...t) })), corners = (d, id) => D.wirePoints(d, d.connectors.find(w => w.id === id)).length - 2;
test('symbols whose ports touch, or lap a little, are wired 2 mm apart; boxes and probes may touch', () => {
  for (const gap of [0, .5, -1, -2]) { let d = part(part(D.emptyDrawing(), 'q', 'ganhemt', 'source', 50, 50), 'g', 'ground', 'in', 50, 50 + gap); const j = J.findJoin(d, ['g']); a.ok(j, String(gap)); d = J.applyJoin(d, ['g'], j, 'w'); near(at(d, 'g', 'in'), [50, 52]); a.equal(corners(d, 'w'), 0); }
  a.equal(J.findJoin(part(part(D.emptyDrawing(), 'a', 'dut', 'out', 50, 50), 'b', 'gsgprobe', 'in', 50, 50), ['b']), undefined);
  const d = part(part(D.emptyDrawing(), 'a', 'resistor', 'out', 50, 50), 'b', 'capacitor', 'in', 54, 51); near(at(J.applyJoin(d, ['b'], J.findJoin(d, ['b']), 'w'), 'b', 'in'), [54, 50], 'level');
});
test('a part flipped in its line stays in that line', () => {
  let d = part(part(part(D.emptyDrawing(), 'a', 'rfport', 'out', 30, 50), 'm', 'pa', 'in', 34, 50), 'c', 'capacitor', 'in', 34 + spec('pa').width / MM + 4, 50); d = wire(wire(d, 'u', ['a', 'out'], ['m', 'in']), 'v', ['m', 'out'], ['c', 'in']);
  const f = endsInPlace(d, D.orientShapes(d, ['m'], 'flipX')); a.deepEqual([f.connectors[0].to.portId, f.connectors[1].from.portId], ['out', 'in']); a.deepEqual([corners(f, 'u'), corners(f, 'v')], [0, 0]);
  let q = part(part(D.emptyDrawing(), 'q', 'ganhemt', 'gate', 50, 50), 'c', 'capacitor', 'in', 70, 45); q = wire(q, 'w', ['q', 'drain'], ['c', 'in']); a.equal(endsInPlace(q, D.orientShapes(q, ['q'], 'flipY')).connectors[0].from.portId, 'drain', 'the ports of a transistor mean something');
});
test('the gate of a transistor can be tied to its own drain', () => {
  const d = part(D.emptyDrawing(), 'q', 'nmos', 'gate', 50, 50), p = s => ({ at: D.portPosition(d, e('q', s)), port: e('q', s) }); let n = 0; const r = drawWire(d, p('gate'), p('drain'), 'w', () => 'n' + ++n, D.defaultWireStyle);
  a.deepEqual([r.connectors[0].from.shapeId, r.connectors[0].to.shapeId], ['q', 'q']); a.throws(() => drawWire(d, p('gate'), p('gate'), 'w', () => 'n' + ++n, D.defaultWireStyle));
});
test('a line leaves a transistor with as few corners as the place allows', () => {
  const to = (y, port = 'drain') => wire(part(part(D.emptyDrawing(), 'q', 'ganhemt', 'drain', 50, 50), 'c', 'capacitor', 'in', 65, y), 'w', ['q', port], ['c', 'in']);
  a.equal(corners(to(50), 'w'), 0, 'level'); for (const y of [49, 48, 46, 40]) a.equal(corners(to(y), 'w'), 1, 'above ' + y); for (const y of [51, 53]) a.equal(corners(to(y), 'w'), 2, 'below ' + y);
  const d = part(part(D.emptyDrawing(), 'q', 'ganhemt', 'drain', 50, 50), 'c', 'capacitor', 'in', 57, 50); a.ok(J.findJoin(d, ['c']), 'wired by itself when level');
});
test('empty room goes, order, rows, columns and lines stay', () => {
  let d = part(part(part(part(D.emptyDrawing(), 'a', 'rfport', 'out', 20, 50), 'b', 'capacitor', 'in', 60, 50), 'c', 'pa', 'in', 120, 50), 'g', 'resistor', 'in', 130, 130); d = wire(wire(wire(d, 'u', ['a', 'out'], ['b', 'in']), 'v', ['b', 'out'], ['c', 'in']), 'x', ['c', 'out'], ['g', 'in']);
  const t = tighten(d), w = q => { const b = q.shapes.map(D.shapeBounds); return [Math.max(...b.map(v => v.x + v.width)) - b[0].x, Math.max(...b.map(v => v.y + v.height)) - Math.min(...b.map(v => v.y))]; }; w(t).forEach((v, i) => a.ok(v < w(d)[i] * .7));
  near([at(t, 'a', 'out')[1], at(t, 'b', 'in')[1], at(t, 'c', 'in')[1]], [50, 50, 50]); a.ok(Math.abs(at(t, 'b', 'in')[0] - at(t, 'a', 'out')[0] - 3) < 1e-6); a.deepEqual([corners(t, 'u'), corners(t, 'v')], [0, 0]); a.equal(t.connectors.length, 3); a.equal(tighten(t), t, 'nothing left to take');
  for (const s of t.shapes) for (const o of t.shapes) if (s !== o) { const p = D.shapeBounds(s), q = D.shapeBounds(o); a.ok(p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y); }
  const held = { ...d, shapes: d.shapes.map(s => s.id === 'c' ? { ...s, locked: true } : s) }; a.equal(tighten(held).shapes.find(s => s.id === 'c').x, d.shapes.find(s => s.id === 'c').x, 'locked parts stay');
});
test('two lines from one pin that run together still do after the room is taken out', () => {
  let d = part(part(part(D.emptyDrawing(), 'b', 'capacitor', 'out', 50, 60), 'p', 'pa', 'in', 90, 30), 'q', 'pa', 'in', 90, 90); const way = y => ({ bends: [{ x: 54 * MM, y: 60 * MM }, { x: 54 * MM, y: y * MM }] });
  d = wire(wire(d, 'u', ['b', 'out'], ['p', 'in']), 'v', ['b', 'out'], ['q', 'in']); d = { ...d, connectors: d.connectors.map((w, i) => ({ ...w, ...way(i ? 90 : 30) })) };
  const t = tighten(d), x = i => D.wirePoints(t, t.connectors[i])[1].x; a.ok(at(t, 'p', 'in')[0] - at(t, 'b', 'out')[0] < 20); near([x(0)], [x(1)]);
});
test('ground is the plain symbol; the via hole is no longer offered', () => { a.ok(!findSymbols('via').includes('via')); a.equal(findSymbols('via')[0], 'ground'); });
