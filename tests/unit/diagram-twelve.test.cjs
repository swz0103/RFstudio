'use strict';
// Twelve things that went wrong while a circuit was drawn with the mouse.
const test = require('node:test'), a = require('node:assert/strict'), V = '../../build/packages/rf-visio/';
const D = require(V + 'drawing'), { MM } = require(V + 'page-setup'), { spec } = require(V + 'symbols'), J = require(V + 'join'), { layWire, smartBends } = require(V + 'smart-route'), K = require(V + 'keep-wired'), { drawWire, looseEnd } = require(V + 'line'), N = require(V + 'neat'), { neatWire, levelParts } = N, { openEnds } = require(V + 'check'), { freePlace } = require(V + 'arrange'), S = require(V + 'svg');
const part = (d, id, kind, port, x, y, more = {}) => { const s = spec(kind), n = D.addShape(d, { id, kind, x: 0, y: 0, width: s.width, height: s.height, label: '', ...more }), p = D.portPosition(n, { shapeId: id, portId: port }); return { ...n, shapes: n.shapes.map(q => q.id === id ? { ...q, x: x * MM - p.x, y: y * MM - p.y } : q) }; };
const none = D.emptyDrawing(), e = (shapeId, portId) => ({ shapeId, portId }), at = (d, s, p) => { const q = D.portPosition(d, e(s, p)); return [q.x / MM, q.y / MM]; }, near = (p, q, m) => p.forEach((v, i) => a.ok(Math.abs(v - q[i]) < 1e-6, `${m ?? ''} ${p} / ${q}`));
const wire = (d, id, f, t) => D.connect(d, layWire(d, { id, from: e(...f), to: e(...t) })), corners = (d, id) => D.wirePoints(d, d.connectors.find(w => w.id === id)).length - 2, cut = (d, ...ids) => { const n = K.bridgeParts(d, new Set(ids)); return { ...n, shapes: n.shapes.filter(s => !ids.includes(s.id)), connectors: n.connectors.filter(w => ![w.from.shapeId, w.to.shapeId].some(i => ids.includes(i))) }; };
const box = (id, x, y, w, h, label = '') => ({ id, kind: 'rectangle', x: x * MM, y: y * MM, width: w * MM, height: h * MM, label }), over = (p, q) => p.x < q.x + q.width - 1 && q.x < p.x + p.width - 1 && p.y < q.y + q.height - 1 && q.y < p.y + p.height - 1;
test('deleting never ties the supply to ground', () => {
  let d = part(part(part(none, 'q', 'ganhemt', 'drain', 50, 50), 'v', 'vdd', 'out', 50, 40), 'g', 'ground', 'in', 50, 70); d = wire(wire(d, 'u', ['v', 'out'], ['q', 'drain']), 'w', ['q', 'source'], ['g', 'in']);
  a.equal(cut(d, 'q').connectors.length, 0); let c = part(part(part(none, 'a', 'rfport', 'out', 20, 50), 'c', 'capacitor', 'in', 30, 50), 'g', 'ground', 'in', 60, 60); c = wire(wire(c, 'u', ['a', 'out'], ['c', 'in']), 'w', ['c', 'out'], ['g', 'in']); a.equal(cut(c, 'c').connectors.length, 0, 'a shunt part');
  let s = part(part(part(part(none, 'a', 'rfport', 'out', 20, 50), 'c', 'capacitor', 'in', 30, 50), 'r', 'resistor', 'in', 50, 50), 'p', 'pa', 'in', 70, 50); s = wire(wire(wire(s, 'u', ['a', 'out'], ['c', 'in']), 'w', ['c', 'out'], ['r', 'in']), 'x', ['r', 'out'], ['p', 'in']);
  const one = cut(s, 'c', 'r').connectors; a.equal(one.length, 1, 'parts with two ends still heal'); a.deepEqual([one[0].from.shapeId, one[0].to.shapeId], ['a', 'p']);
});
test('wires that met at a port of a deleted part stay joined', () => {
  let d = part(part(part(part(none, 'q', 'ganhemt', 'drain', 50, 50), 'l', 'inductor', 'in', 65, 50), 'c', 'capacitor', 'in', 65, 40), 'r', 'resistor', 'in', 65, 60); d = wire(wire(d, 'u', ['q', 'drain'], ['l', 'in']), 'w', ['q', 'drain'], ['c', 'in']); const two = cut(d, 'q').connectors; a.equal(two.length, 1); a.deepEqual([two[0].from.shapeId, two[0].to.shapeId].sort(), ['c', 'l']);
  const three = cut(wire(d, 'x', ['q', 'drain'], ['r', 'in']), 'q'); a.equal(three.connectors.length, 3); a.equal(new Set(three.connectors.map(w => w.from.shapeId)).size, 1, 'one joint');
});
test('grounds and supplies go along with the part they hang on', () => {
  let d = part(part(part(part(none, 'q', 'ganhemt', 'drain', 50, 50), 'v', 'vdd', 'out', 50, 40), 'g', 'ground', 'in', 50, 70), 'r', 'resistor', 'in', 80, 80); d = wire(wire(d, 'u', ['v', 'out'], ['q', 'drain']), 'w', ['q', 'source'], ['g', 'in']);
  a.deepEqual(K.hangers(d, ['q']).sort(), ['g', 'v']); a.deepEqual(K.hangers(wire(d, 'x', ['r', 'in'], ['g', 'in']), ['q']), ['v'], 'a ground that others use stays'); a.deepEqual(K.hangers(d, ['r']), []);
});
test('ends without a wire are found', () => {
  let d = part(part(none, 'a', 'capacitor', 'out', 50, 50), 'b', 'resistor', 'in', 60, 50); a.equal(openEnds(d).length, 4); d = wire(d, 'w', ['a', 'out'], ['b', 'in']); a.equal(openEnds(d).length, 2);
  d = part(d, 's', 'vna', 'p1', 150, 50); a.equal(openEnds(d).length, 2 + spec('vna').ports.length); d = wire(d, 'x', ['b', 'out'], ['s', 'p1']); a.equal(openEnds(d).length, 1, 'an instrument needs no wire on every socket');
  let n = 0; const o = drawWire(d, { at: D.portPosition(d, e('a', 'in')), port: e('a', 'in') }, { at: { x: 20 * MM, y: 50 * MM } }, 'y', () => 'n' + ++n, D.defaultWireStyle); a.equal(openEnds(o).length, 1); near([openEnds(o)[0].x / MM, openEnds(o)[0].y / MM], [20, 50], 'the open end of a line');
  a.equal(openEnds(D.addShape(none, { ...box('b', 40, 40, 20, 10), kind: 'block' })).length, 2); a.equal(openEnds(D.addShape(part(none, 'a', 'capacitor', 'out', 50, 50), { ...box('b', 20, 20, 60, 60), kind: 'block' })).length, 2, 'a box round the circuit is a frame');
});
test('a transistor keeps its sign; long text does not shrink into a symbol', () => {
  const q = { id: 'q', kind: 'ganhemt', x: 0, y: 0, width: 1, height: 1, label: '' }, pa = { ...q, kind: 'pa', width: spec('pa').width, height: spec('pa').height }; a.ok(!S.writesInside(q)); a.ok(S.writesInside({ ...q, mark: 'old' })); a.ok(S.writesInside(pa)); a.ok(S.fitsInside(pa, 'DA')); a.ok(!S.fitsInside(pa, '20 W, 45 % at 3.5 GHz')); a.ok(S.fitsInside(pa, ''));
});
test('names keep clear of parts, and the name of a frame stands in its corner', () => {
  let d = D.addShape(part(part(none, 'c', 'capacitor', 'in', 60, 60), 'r', 'resistor', 'in', 80, 60), box('f', 40, 30, 80, 60, 'MMIC')); const f = S.captionOf(d, d.shapes[2]).box; a.ok(f.x < 45 * MM && f.y < 35 * MM, 'corner'); const alone = D.addShape(none, box('f', 40, 30, 80, 60, 'MMIC')); a.ok(S.captionOf(alone, alone.shapes[0]).box.x > 60 * MM, 'without parts it is in the middle');
  a.match(S.drawingMarkup(d), new RegExp(`<text x="8" y="[^"]+" text-anchor="start"[^>]*>MMIC`));
  d = none; for (const [i, k] of ['vgg', 'vdd', 'vgg'].entries()) d = part(d, 's' + i, k, 'out', 60 + i * 6, 60, { label: k.toUpperCase() }); d = part(d, 'r', 'resistor', 'in', 61, 54); const c = d.shapes.slice(0, 3).map(s => S.captionOf(d, s).box); for (const [i, p] of c.entries()) { for (const q of c.slice(i + 1)) a.ok(!over(p, q), 'names apart'); for (const s of d.shapes) a.ok(!over(p, D.shapeBounds(s)), `${i} clear of ${s.id}`); }
  const hand = { ...d, shapes: d.shapes.map(s => s.id === 's0' ? { ...s, caption: { dx: 3 } } : s) }; a.deepEqual(S.captionOf(hand, hand.shapes[0]), S.caption(hand.shapes[0]), 'a place chosen by hand is kept');
});
test('a part with two ends turns to go into an upright wire, forward along it', () => {
  const v = (y1, y2) => wire(part(part(none, 'a', 'capacitor', 'out', 50, y1, { rotation: y1 < y2 ? 90 : 270 }), 'b', 'capacitor', 'in', 50, y2, { rotation: y1 < y2 ? 90 : 270 }), 'w', ['a', 'out'], ['b', 'in']);
  for (const [y1, y2, turn] of [[30, 90, 90], [90, 30, 270]]) { const s = spec('pa'), d = D.addShape(v(y1, y2), { id: 'p', kind: 'pa', x: 51 * MM - s.width / 2, y: 60 * MM - s.height / 2, width: s.width, height: s.height, label: '' }); a.equal(J.findSplice(d, 'p', 14), undefined); const t = J.turnInto(d, 'p', 14); a.equal(t.shapes[2].rotation, turn); const n = J.applySplice(t, 'p', J.findSplice(t, 'p', 14), 'x'); a.deepEqual(n.connectors.map(w => [w.from.portId, w.to.portId]), [['out', 'in'], ['out', 'in']]); a.deepEqual([corners(n, 'w'), corners(n, 'x')], [0, 0]); }
  const q = D.addShape(v(30, 90), { id: 'q', kind: 'ganhemt', x: 45 * MM, y: 55 * MM, width: 10 * MM, height: 10 * MM, label: '' }); a.equal(J.turnInto(q, 'q', 14), undefined, 'a transistor is not turned');
});
test('a part dropped on another takes its place only when every wire finds a port', () => {
  let d = part(part(none, 'c', 'capacitor', 'in', 60, 60), 'r', 'resistor', 'in', 75, 60); d = wire(d, 'w', ['c', 'out'], ['r', 'in']); const m = { x: D.shapeBounds(d.shapes[0]).x + d.shapes[0].width / 2, y: 60 * MM };
  a.equal(J.findReplaced(d, 'inductor', m), 'c'); a.equal(J.findReplaced(d, 'inductor', { x: m.x + 6 * MM, y: m.y }), undefined); a.equal(J.findReplaced(d, 'vna', m), undefined); a.equal(J.findReplaced(d, 'vdd', m), undefined);
});
test('a copy goes to a free place', () => {
  const d = part(part(none, 'c', 'capacitor', 'in', 60, 60), 'r', 'resistor', 'in', 80, 60), b = D.selectionBounds(d, ['c']), by = freePlace(d, b, 5 * MM); a.ok(by.x || by.y); for (const s of d.shapes) a.ok(!over({ ...b, x: b.x + by.x, y: b.y + by.y }, D.shapeBounds(s))); a.deepEqual(freePlace(d, { ...b, y: 120 * MM }, 5 * MM), { x: 0, y: 0 });
  const f = D.addShape(d, box('f', 40, 30, 100, 80)); a.deepEqual(freePlace(f, { ...b, y: 90 * MM }, 5 * MM), { x: 0, y: 0 }, 'inside a frame is free'); const edge = part(none, 'c', 'pa', 'out', 290, 100), n = freePlace(edge, D.selectionBounds(edge, ['c']), 5 * MM); a.ok(n.x <= 0, 'on the paper');
});
test('small steps are taken out and joints that touch are one', () => {
  let d = part(part(none, 'a', 'capacitor', 'out', 50, 50), 'b', 'resistor', 'in', 70, 51); d = neatWire(wire(d, 'w', ['a', 'out'], ['b', 'in']), 'w'); a.equal(corners(d, 'w'), 0); a.ok(Math.abs(at(d, 'a', 'out')[1] - at(d, 'b', 'in')[1]) < 1e-6);
  const far = wire(part(part(none, 'a', 'capacitor', 'out', 50, 50), 'b', 'resistor', 'in', 70, 53), 'w', ['a', 'out'], ['b', 'in']); a.equal(neatWire(far, 'w'), far, '3 mm are meant');
  // A line across, a joint on it, and a second one drawn 2 mm beside the first.
  let n = 0; const id = () => 'n' + ++n, port = (d, s, p) => ({ at: D.portPosition(d, e(s, p)), port: e(s, p) }); let k = part(part(part(part(none, 'a', 'capacitor', 'out', 30, 50), 'b', 'capacitor', 'in', 90, 50), 'u', 'resistor', 'out', 60, 40, { rotation: 90 }), 'v', 'resistor', 'in', 62, 62, { rotation: 90 }); k = wire(k, 'w', ['a', 'out'], ['b', 'in']);
  k = drawWire(k, port(k, 'u', 'out'), { at: { x: 60 * MM, y: 50 * MM }, wire: 'w' }, 'x', id, D.defaultWireStyle); const on = k.connectors.find(w => D.wirePoints(k, w).every(p => Math.abs(p.y - 50 * MM) < .1) && Math.max(...D.wirePoints(k, w).map(p => p.x)) > 80 * MM).id; k = drawWire(k, port(k, 'v', 'in'), { at: { x: 62 * MM, y: 50 * MM }, wire: on }, 'y', id, D.defaultWireStyle);
  const joints = q => q.shapes.filter(s => s.kind === 'node').length; a.equal(joints(k), 2); const m = neatWire(k, 'y'); a.equal(joints(m), 1); a.equal(m.connectors.length, 4); a.equal(corners(m, 'y'), 0);
  let l = part(part(none, 'a', 'capacitor', 'out', 50, 50), 'b', 'resistor', 'in', 70, 49); l = levelParts(wire(l, 'w', ['a', 'out'], ['b', 'in']), ['b']); near(at(l, 'b', 'in'), [70, 50], 'a part let go beside its line');
});
test('a wire keeps away from a part that stands close to its end', () => {
  let d = part(part(part(none, 'a', 'capacitor', 'out', 50, 50), 's', 'splitter', 'in', 56, 46), 'm', 'mixer', 'in', 40, 100); const b = D.shapeBounds(d.shapes[1]), p = D.wirePoints(d, { id: 'w', from: e('a', 'out'), to: e('m', 'in'), bends: smartBends(d, { id: 'w', from: e('a', 'out'), to: e('m', 'in') }) }); for (let i = 1; i < p.length; i++) if (p[i].x === p[i - 1].x && Math.min(p[i].y, p[i - 1].y) < b.y + b.height) a.ok(p[i].x <= b.x - MM + .01 || p[i].x >= b.x + b.width + MM - .01, `${p[i].x / MM} beside ${b.x / MM}`);
});
test('a wire turns before a part that stands in front of its port', () => {
  const d = part(part(part(none, 'c', 'coupler', 'out', 68, 40), 's', 'splitter', 'in', 72, 40), 'm', 'mixer', 'in', 42, 90, { rotation: 180 }), w = { id: 'w', from: e('m', 'in'), to: e('c', 'coupled') }, left = D.shapeBounds(d.shapes[1]).x, p = D.wirePoints(d, { ...w, bends: smartBends(d, w) });
  for (let i = 1; i < p.length; i++) if (p[i].x === p[i - 1].x) a.ok(Math.abs(p[i].x - left) >= MM, `${p[i].x / MM} on the edge ${left / MM}`);
});
test('a line that ends beside the place where two lines part gets its joint there', () => {
  let n = 0; let d = part(part(part(part(none, 'c', 'capacitor', 'out', 88, 103), 'u', 'capacitor', 'in', 110, 70), 'v', 'capacitor', 'in', 110, 140), 'r', 'resistor', 'out', 104, 95, { rotation: 90 });
  const w = (id, to) => ({ id, from: e('c', 'out'), to: e(to, 'in'), autoRouteClearance: 1, bends: [{ x: 92 * MM, y: 103 * MM }, { x: 92 * MM, y: (to === 'u' ? 70 : 140) * MM }] }); d = D.connect(D.connect(d, w('x', 'u')), w('y', 'v'));
  const o = drawWire(d, { at: D.portPosition(d, e('r', 'out')), port: e('r', 'out') }, { at: { x: 92 * MM, y: 101 * MM }, wire: 'x' }, 'w', () => 'n' + ++n, D.defaultWireStyle), m = neatWire(o, 'w'), j = m.shapes.filter(s => s.kind === 'node'); a.equal(j.length, 1); a.equal(m.connectors.length, 4);
  near([(j[0].x + j[0].width / 2) / MM, (j[0].y + j[0].height / 2) / MM], [92, 103]); a.ok(m.connectors.every(q => [q.from, q.to].some(k => k.shapeId === j[0].id)), 'every line meets there'); a.equal(require(V + 'junction').junctions(m).length, 1, 'one dot');
});
test('a part let go with its port right in front of a line is wired to it', () => {
  let n = 0; const fresh = () => 'n' + ++n, base = wire(part(part(none, 'a', 'capacitor', 'out', 30, 50), 'b', 'capacitor', 'in', 90, 50), 'w', ['a', 'out'], ['b', 'in']), r = y => part(base, 'r', 'resistor', 'out', 60, y, { rotation: 90 });
  for (const y of [49, 50, 51]) { const d = r(y), m = N.findMeet(d, ['r']); a.ok(m, String(y)); const o = N.meetWire(d, ['r'], m, 'x', fresh, D.defaultWireStyle); a.equal(o.connectors.length, 3); near(at(o, 'r', 'out'), [60, 48]); a.equal(require(V + 'junction').junctions(o).length, 1); a.equal(corners(o, 'x'), 0); }
  a.equal(N.findMeet(r(48), ['r']), undefined, '2 mm off is meant'); a.equal(N.findMeet(part(base, 'r', 'resistor', 'out', 60, 49), ['r']), undefined, 'a part lying along the line does not face it');
  const free = part(part(part(none, 'a', 'capacitor', 'out', 30, 50), 'b', 'capacitor', 'in', 90, 50), 'r', 'resistor', 'out', 60, 49, { rotation: 90 }), drawn = N.meetParts(free, wire(free, 'w', ['a', 'out'], ['b', 'in']), 'w', fresh, D.defaultWireStyle); a.equal(drawn.connectors.length, 3, 'also when the line comes last'); near(at(drawn, 'r', 'out'), [60, 48]); a.deepEqual(drawn.connectors.map(q => corners(drawn, q.id)), [0, 0, 0]);
});
