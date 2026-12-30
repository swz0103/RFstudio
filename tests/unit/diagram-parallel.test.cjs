'use strict';
// A power amplifier: many equal transistors joined by one line on each side, and parts that find a place in a tight spot.
const test = require('node:test'), a = require('node:assert/strict'), V = '../../build/packages/rf-visio/';
const D = require(V + 'drawing'), { MM } = require(V + 'page-setup'), { spec } = require(V + 'symbols'), J = require(V + 'join'), { parallelSides, joinParallel } = require(V + 'parallel'), { junctions } = require(V + 'junction');
const part = (d, id, kind, x, y, more) => { const s = spec(kind); return D.addShape(d, { id, kind, x: x * MM, y: y * MM, width: s.width, height: s.height, label: '', ...more }); };
const fresh = () => { let n = 0; return () => 'n' + ++n; }, of = (d, id) => d.shapes.find(s => s.id === id), mm = v => v / MM;
const square = d => d.connectors.every(w => D.wirePoints(d, w).every((v, i, l) => !i || Math.abs(v.x - l[i - 1].x) < 1e-6 || Math.abs(v.y - l[i - 1].y) < 1e-6));
const joined = (d, ids, port) => { const up = {}, root = k => up[k] === undefined ? k : root(up[k]), key = e => d.shapes.find(s => s.id === e.shapeId).kind === 'node' ? e.shapeId : e.shapeId + '.' + e.portId; for (const w of d.connectors) { const p = root(key(w.from)), q = root(key(w.to)); if (p !== q) up[p] = q; } return new Set(ids.map(i => root(i + '.' + port))).size === 1; };
test('gates and drains of a column are joined by one line each, square and with a dot at every branch', () => {
  let d = D.emptyDrawing(); const ids = ['a', 'b', 'c', 'd'], id = fresh(); ids.forEach((k, i) => { d = part(d, k, 'ganhemt', 50, 20 + 22 * i); }); d = part(d, 'g', 'via', 90, 20);
  const sides = parallelSides(d, new Set([...ids, 'g'])); a.deepEqual(sides.map(s => [s.name, s.port, s.ids]), [['閘極', 'gate', ids], ['汲極', 'drain', ids]]);
  for (const s of sides) { d = joinParallel(d, s.ids, s.port, id, D.defaultWireStyle); a.ok(joined(d, ids, s.port), s.name); }
  a.ok(square(d)); a.equal(junctions(d).length, 4);
  for (const w of d.connectors) for (const p of D.wirePoints(d, w)) for (const v of [mm(p.x), mm(p.y)]) a.ok(Math.abs(v - Math.round(v)) < .04 /* the rim of a joint */, 'whole millimetres: ' + v);
});
test('amplifiers one above the other are joined at their outputs; one alone or turned ones are not offered', () => {
  let d = part(part(D.emptyDrawing(), 'a', 'amplifier', 40, 20), 'b', 'amplifier', 40, 60); a.deepEqual(parallelSides(d, new Set(['a'])), []);
  const n = joinParallel(d, ['b', 'a'], 'out', fresh(), D.defaultWireStyle); a.ok(joined(n, ['a', 'b'], 'out')); a.ok(square(n));
  d = { ...d, shapes: d.shapes.map(s => s.id === 'b' ? { ...s, rotation: 90 } : s) }; a.deepEqual(parallelSides(d, new Set(['a', 'b'])), []);
  a.throws(() => joinParallel(part(part(D.emptyDrawing(), 'a', 'amplifier', 40, 20), 'b', 'amplifier', 40, 21), ['a', 'b'], 'out', fresh(), D.defaultWireStyle), /疊/);
});
test('a part added at a port stays on its line beside a turned part, and else goes to the nearest free place', () => {
  const near = x => { const s = spec('quarter'); let d = part(D.emptyDrawing(), 'v', 'vgg', 40, 20); d = part(d, 'q', 'quarter', x - mm(s.width) / 2, 32 - mm(s.height) / 2, { rotation: 90 }); return J.attachNext(d, { shapeId: 'v', portId: D.shapePorts(of(d, 'v'))[0].id }, 'resistor', ['r', 'w']); };
  const middle = s => mm(s.x + s.width / 2); a.ok(Math.abs(middle(of(near(49), 'r')) - 42) < .01, 'straight below'); const off = Math.abs(middle(of(near(43), 'r')) - 42); a.ok(off > 1 && off < 12, 'close by: ' + off);
});
