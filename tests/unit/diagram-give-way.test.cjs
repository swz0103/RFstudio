'use strict';
// Wires that do not look joined when they are not, antennas in a row, room for a part, letters inside symbols, and the words parts are found by.
const test = require('node:test'), a = require('node:assert/strict'), V = '../../build/packages/rf-visio/';
const D = require(V + 'drawing'), { MM } = require(V + 'page-setup'), { spec, findSymbols, symbols } = require(V + 'symbols'), { smartBends, squareWires } = require(V + 'smart-route'), J = require(V + 'join'), { evenOut } = require(V + 'even'), { exportSvg, drawingBox, innerText } = require(V + 'svg');
const style = D.defaultWireStyle, part = (d, id, kind, x, y, more) => { const s = spec(kind); return D.addShape(d, { id, kind, x: x * MM - s.width / 2, y: y * MM - s.height / 2, width: s.width, height: s.height, label: '', ...more }); };
const draw = (...list) => list.reduce((d, q) => part(d, ...q), D.emptyDrawing()), wire = (d, id, from, to) => { const w = { id, from: { shapeId: from[0], portId: from[1] }, to: { shapeId: to[0], portId: to[1] }, style }; return D.connect(d, { ...w, bends: smartBends(d, w) }); };
const of = (d, id) => d.shapes.find(s => s.id === id), path = (d, id) => D.wirePoints(d, d.connectors.find(w => w.id === id));
test('two wires that cross over keep apart, and pass no free port that they do not join', () => {
  let d = draw(['f', 'filter', 40, 50], ['p', 'amplifier', 120, 50], ['m', 'mixer', 120, 110], ['t', 'attenuator', 40, 110]); d = wire(d, 'w', ['f', 'out'], ['m', 'in']); d = wire(d, 'z', ['t', 'out'], ['p', 'in']);
  const legs = id => path(d, id).slice(1).map((b, i) => [path(d, id)[i], b]), run = (p, q, r, s) => { for (const [k, l] of [['x', 'y'], ['y', 'x']]) if ([q, r, s].every(v => Math.abs(v[k] - p[k]) < 1)) return Math.min(Math.max(p[l], q[l]), Math.max(r[l], s[l])) - Math.max(Math.min(p[l], q[l]), Math.min(r[l], s[l])); return 0; };
  for (const [p, q] of legs('w')) for (const [r, s] of legs('z')) a.ok(run(p, q, r, s) <= 0, 'no stretch lies on the other wire');
  const free = D.portPosition(d, { shapeId: 't', portId: 'out' }); for (const [p, q] of legs('w')) a.ok(!(Math.abs(p.y - q.y) < 1 && Math.abs(p.y - free.y) < 1 && Math.min(p.x, q.x) < free.x + 1));
});
test('an antenna beside a row stands on its line', () => {
  let d = draw(['a', 'antenna', 40, 60], ['f', 'filter', 80, 60]); d = wire(d, 'w', ['a', 'in'], ['f', 'in']); a.ok(path(d, 'w').length <= 4, 'no loop below');
  const n = evenOut(d), from = D.portPosition(n, { shapeId: 'a', portId: 'in' }), to = D.portPosition(n, { shapeId: 'f', portId: 'in' }); a.ok(Math.abs(from.y - to.y) < 1e-6); a.ok(Math.abs(of(n, 'f').y - of(d, 'f').y) < 1.01 * MM);
});
test('oscillators have a place above and below for a mixer', () => {
  for (const kind of ['source', 'vco', 'pll']) a.deepEqual(symbols[kind].filter(p => p.x === .5).map(p => p.y), [0, 1], kind); a.ok(symbols.positioner.length === 2);
});
test('ports that differ in the last digit only still make a level wire, which takes a part', () => {
  let d = draw(['a', 'lna', 60, 60], ['m', 'mixer', 105, 60]); d = { ...d, shapes: d.shapes.map(s => s.id === 'm' ? { ...s, y: s.y + 1.2e-13 } : s) }; d = J.autoWire(d, 'w', { shapeId: 'a', portId: 'out' }, { shapeId: 'm', portId: 'in' });
  const p = path(d, 'w'); a.equal(p.length, 2); a.equal(p[0].y, p[1].y); a.equal(J.findSplice(part(d, 'b', 'bandpass', 82, 60), 'b', 2 * MM), 'w');
});
test('drawings from before the parts became smaller keep their size, and their wires stay square', () => {
  const old = { width: 16 * MM, height: 18 * MM }, from = { shapeId: 'a', portId: 'out' }, to = { shapeId: 'o', portId: 'in' }; let d = part(part(D.emptyDrawing(), 'a', 'lna', 40, 60, old), 'o', 'opamp', 90, 64, old);
  d = D.connect(d, { id: 'w', from, to, autoRouteClearance: 3 * MM, bends: [{ x: 65 * MM, y: D.portPosition(d, from).y }, { x: 65 * MM, y: D.portPosition(d, to).y - 3 }] });
  const q = squareWires(d), p = path(q, 'w'); a.ok(p.every((v, i) => !i || v.x === p[i - 1].x || v.y === p[i - 1].y), 'square'); a.deepEqual(q.shapes, d.shapes); a.equal(squareWires(q), q, 'only once');
});
test('a part goes into a wire too short for it: what follows gives way by whole millimetres, its own wires and texts along', () => {
  let d = draw(['f', 'filter', 40, 50], ['m', 'mixer', 56, 50], ['v', 'vco', 56, 80], ['n', 'lna', 48, 50.4]); d = D.addShape(d, { id: 't', kind: 'annotation', x: 50 * MM, y: 57 * MM, width: 12 * MM, height: 5 * MM, label: 'Mixer' }); d = wire(d, 'w', ['f', 'out'], ['m', 'in']); d = wire(d, 'l', ['v', 'up'], ['m', 'lo']);
  const hit = J.findSplice(d, 'n', 2 * MM); a.equal(hit, 'w'); const n = J.applySplice(d, 'n', 'w', 'x'), by = (of(n, 'm').x - of(d, 'm').x) / MM; a.ok(by >= 6 && Math.abs(by - Math.round(by)) < 1e-6, String(by)); a.equal(n.connectors.length, 3);
  for (const id of ['v', 't']) a.ok(Math.abs((of(n, id).x - of(d, id).x) / MM - by) < 1e-6, id); a.equal(of(n, 'f').x, of(d, 'f').x); const s = of(n, 'n'), q = of(n, 'f'), r = of(n, 'm'); a.ok(s.x - q.x - q.width > 1.9 * MM && r.x - s.x - s.width > 1.9 * MM);
  a.equal(J.findSplice({ ...d, shapes: d.shapes.map(o => o.id === 'm' ? { ...o, locked: true } : o) }, 'n', 2 * MM), undefined, 'a locked part gives no way');
});
test('letters inside a symbol keep their size while there is room', () => {
  const size = mark => { const d = draw(['d', 'dut', 40, 40, mark === undefined ? {} : { mark }]); return Math.max(...[...exportSvg(d, drawingBox(d)).matchAll(/<text[^>]*font-size="([\d.]+)"/g)].map(m => +m[1])); }; a.ok(size() > 0); a.ok(Math.abs(size('PA 1') - size()) < 1e-6); a.ok(size('a rather long name here') < size());
  a.equal(innerText(of(draw(['d', 'dut', 40, 40]), 'd')), 'DUT'); a.equal(innerText(of(draw(['d', 'filter', 40, 40]), 'd')), undefined);
});
test('usual names find their part first', () => {
  for (const [word, kind] of [['移相器', 'phaseshifter'], ['環行器', 'circulator'], ['tia', 'tia'], ['混波器', 'mixer'], ['功率分配器', 'splitter'], ['頻譜儀', 'sa'], ['網分', 'vna'], ['功放', 'pa']]) a.equal(findSymbols(word)[0], kind, word);
});
