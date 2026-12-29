'use strict';
// Where wires hold on, equal spaces, and rows and columns made even.
const test = require('node:test'), a = require('node:assert/strict'), V = '../../build/packages/rf-visio/';
const D = require(V + 'drawing'), { MM } = require(V + 'page-setup'), { places, nearestPlace } = require(V + 'places'), { junctions, wireNear } = require(V + 'junction'), L = require(V + 'line'), { evenOut } = require(V + 'even'), { guidedDrag } = require(V + 'guides'), { parseDrawing } = require(V + 'editor');
const page = (...list) => list.reduce((d, [id, kind, x, y, w = 20, h = 10, more]) => D.addShape(d, { id, kind, x: x * MM, y: y * MM, width: w * MM, height: h * MM, label: '', ...more }), D.emptyDrawing()), style = D.defaultWireStyle;
const ids = () => { let n = 0; return () => 'n' + ++n; }, near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6, mm = (x, y) => ({ x: x * MM, y: y * MM });
test('drawn shapes, pictures and lines have places for a wire, texts have none', () => {
  const of = (kind, more) => places({ id: 'a', kind, x: 0, y: 0, width: 100, height: 60, label: '', ...more }).map(p => p.id);
  a.deepEqual(of('rectangle'), ['side-w', 'side-e', 'side-n', 'side-s']); a.deepEqual(of('triangle'), ['side-n', 'side-s']); a.deepEqual(of('annotation'), []); a.deepEqual(of('lna').some(p => p.startsWith('side')), false);
  a.deepEqual(of('block', { ports: [], glyph: [{ kind: 'line', x1: 0, y1: 0, x2: 100, y2: 100 }] }), ['side-nw', 'side-se']);
});
test('a wire holds on to a rectangle, follows it, and is still there after saving', () => {
  const d = page(['r', 'rectangle', 10, 10], ['q', 'ellipse', 60, 10]), from = nearestPlace(d, mm(30.5, 15), MM), to = nearestPlace(d, mm(60, 15), MM); a.deepEqual([from.portId, to.portId], ['side-e', 'side-w']);
  const w = L.drawWire(d, { at: D.portPosition(d, from), port: from }, { at: D.portPosition(d, to), port: to }, 'w', ids(), style), back = parseDrawing(JSON.stringify(w)); a.deepEqual(back.connectors[0].from, from);
  const moved = { ...back, shapes: back.shapes.map(s => s.id === 'q' ? { ...s, y: s.y + 20 * MM } : s) }; a.ok(near(D.wirePoints(moved, moved.connectors[0]).at(-1), mm(60, 35)));
});
test('a line can start on a short wire, on its corner, on a curved one and on a drawn line, and a dot shows it', () => {
  const d = page(['r', 'rectangle', 0, 0], ['q', 'rectangle', 22.5, 0]), e = (s, p) => ({ shapeId: s, portId: p }), wire = (more, x = d) => D.connect(x, { id: 'w', from: e('r', 'side-e'), to: e('q', 'side-w'), style, ...more });
  const join = (base, at, spot, to) => { const n = L.drawWire(base, { at, ...spot }, { at: to }, 'z', ids(), style); a.equal(junctions(n).length, 1); a.ok(near(junctions(n)[0], at), JSON.stringify(junctions(n))); return n; };
  a.ok(wireNear(wire({}), mm(21, 5), 1), 'a stretch of 2.5 mm'); join(wire({}), mm(21, 5), { wire: 'w' }, mm(21, 30));
  const far = page(['r', 'rectangle', 0, 0], ['q', 'rectangle', 60, 40]), bent = wire({ bends: [mm(40, 5), mm(40, 45)] }, far), hit = wireNear(bent, mm(40.2, 4.9), 2); a.ok(near(hit.at, mm(40, 5)), 'the corner itself');
  const n = join(bent, mm(40, 5), { wire: 'w' }, mm(60, 5)); a.ok(n.connectors.every(w => D.wirePoints(n, w).length > 1));
  const bow = wire({ path: 'curved' }, far), way = D.wirePoints(bow, bow.connectors[0]), h = wireNear(bow, way[9], 3), cut = L.drawWire(bow, { at: h.at, wire: 'w' }, { at: mm(80, 10) }, 'z', ids(), style);
  a.equal(cut.connectors.length, 3); for (const w of cut.connectors.filter(w => w.id !== 'z')) for (const p of D.wirePoints(cut, w)) a.ok(way.some((q, i) => i && Math.hypot(q.x - p.x, q.y - p.y) < 12), 'both halves lie on the old bow');
  const line = D.addPolyline(D.emptyDrawing(), 'l', [mm(0, 0), mm(50, 0)], false), t = L.lineNear(line, mm(20, 1), 3 * MM); a.equal(t.id, 'l'); join(line, mm(20, 0), { line: 'l' }, mm(20, 30)); const end = L.drawWire(line, { at: mm(50, 0), line: 'l' }, { at: mm(50, 30) }, 'z', ids(), style); a.equal(end.connectors.length, 2); a.equal(junctions(end).length, 0);
});
test('things that are dragged stop at a space as wide as the one beside it, on whole millimetres', () => {
  const d = page(['p', 'rectangle', 0, 0], ['q', 'rectangle', 27, 0], ['r', 'rectangle', 90, 3]), r = guidedDrag({ ids: ['r'], id: 'r', start: { x: 0, y: 0 }, origin: { x: 90 * MM, y: 3 * MM }, base: d, zero: { x: 0, y: 0 } }, mm(-35.4, -2.6), 5 * MM, 1.5 * MM), s = r.drawing.shapes[2];
  a.ok(near(s, mm(54, 0))); const wide = r.gaps.filter(g => g.even); a.equal(wide.length, 2); for (const g of wide) a.ok(Math.abs(g.to - g.from - 7 * MM) < 1e-6); a.ok(r.guides.some(g => g.axis === 'y'));
});
test('rows, columns and spaces become even; what is locked and the order stay', () => {
  const d = page(['a', 'rectangle', 0, 0], ['b', 'rectangle', 27.4, 1.2], ['c', 'rectangle', 58.3, -1], ['d', 'rectangle', 1.1, 40], ['e', 'rectangle', 28.9, 41.3], ['l', 'rectangle', 200.3, 1, 20, 10, { locked: true }], ['t', 'annotation', 27.4, 12, 20, 4]), n = evenOut(d), x = Object.fromEntries(n.shapes.map(s => [s.id, s]));
  a.equal(x.a.y, x.b.y); a.equal(x.b.y, x.c.y); a.equal(x.d.y, x.e.y); a.ok(Math.abs(x.a.x - x.d.x) < 1e-6 && Math.abs(x.b.x - x.e.x) < 1e-6, 'columns');
  const gap = (p, q) => (q.x - p.x - p.width) / MM; a.ok(Math.abs(gap(x.a, x.b) - gap(x.b, x.c)) < 1e-6); a.ok(Math.abs(gap(x.a, x.b) - Math.round(gap(x.a, x.b))) < 1e-6); a.equal(x.l.x, 200.3 * MM); a.ok(Math.abs(x.t.x - x.b.x) < 1e-6, 'a text goes with its part');
  a.deepEqual(evenOut(n).shapes, n.shapes, 'done once is done'); a.throws(() => evenOut(page(['a', 'rectangle', 0, 0])));
});
test('a picture made of single lines moves as one, whatever frame is around it', () => {
  const line = (d, id, p, q) => D.addPolyline(d, id, [p, q], false); let d = page(['f', 'rectangle', -5, -5, 120, 60], ['a', 'rectangle', 0, 0], ['b', 'rectangle', 60, 1.3]);
  d = line(line(line(d, 'l1', mm(20, 5), mm(28.3, 5)), 'l2', mm(28.3, 5), mm(28.3, 17.4)), 'l3', mm(24, 17.4), mm(33, 17.4)); const n = evenOut(d), by = id => { const [p, q] = [d, n].map(v => D.shapeBounds(v.shapes.find(s => s.id === id))); return [q.x - p.x, q.y - p.y]; };
  for (const id of ['l1', 'l2', 'l3']) by('a').forEach((v, i) => a.ok(Math.abs(v - by(id)[i]) < 1e-6, id)); a.deepEqual(by('f'), [0, 0]);
});
