const test = require('node:test'), a = require('node:assert/strict');
const V = '../../build/packages/rf-visio/', { addShape, addPolyline, emptyDrawing, connect, portPosition, vectorNodes } = require(V + 'drawing'), { newShape } = require(V + 'join'), { shapeOperation, takeApart } = require(V + 'shape-ops'), { contoursOf, flat, touches, readPath, pointAt } = require(V + 'contours'), { catalog } = require(V + 'symbols'), { parseDrawing } = require(V + 'editor'), { drawingMarkup } = require(V + 'svg');
let n = 0; const id = () => 'n' + ++n, style = { stroke: '#112233', strokeWidth: 2, lineType: 'solid', fill: '#ffffff', opacity: 1, fontSize: 12, textColor: '#000000' };
const put = (d, name, kind, x, y, width, height, more = {}) => addShape(d, { id: name, kind, x, y, width, height, label: '', style: { ...style }, ...more });
const ring = p => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q.x * r.y - r.x * q.y; }, 0) / 2);
/** Area of a shape, holes taken out. */
const size = s => { const v = contoursOf(s).map(c => ring(flat(c, 200))); return v.reduce((x, y, i) => i ? x - y : y, 0); };
const near = (x, y, e = .5) => a.ok(Math.abs(x - y) < e, `${x} is not ${y}`);
const run = (d, ids, what) => { const r = shapeOperation(d, ids, what, id); a.deepEqual(parseDrawing(JSON.stringify(r.drawing)), r.drawing); return r.ids.map(i => r.drawing.shapes.find(s => s.id === i)); };
const lens = r => { const h = r / 2; return 2 * r * r * Math.acos(h / r) - h * Math.sqrt(4 * r * r - r * r); };

test('two circles: every operation has the area it must have and stays curved', () => {
  const r = 50, disc = Math.PI * r * r, both = lens(r); let d = put(emptyDrawing(), 'p', 'ellipse', 0, 0, 100, 100); d = put(d, 'q', 'ellipse', 50, 0, 100, 100);
  const [u] = run(d, ['p', 'q'], 'union'), [i] = run(d, ['p', 'q'], 'intersect'), [s] = run(d, ['p', 'q'], 'subtract'), x = run(d, ['p', 'q'], 'combine'), f = run(d, ['p', 'q'], 'fragment'), t = run(d, ['p', 'q'], 'trim');
  near(size(u), 2 * disc - both, 5); near(size(i), both, 3); near(size(s), disc - both, 5); a.equal(x.length, 2); near(size(x[0]) + size(x[1]), 2 * (disc - both), 5);
  a.equal(f.length, 3); near(f.reduce((v, q) => v + size(q), 0), 2 * disc - both, 5); a.equal(t.length, 4); a.ok(t.every(q => q.style.fill === 'none' && !vectorNodes(q).closed));
  a.ok(u.glyph.every(g => g.kind === 'cubic') && u.glyph.length <= 12, 'curves are not broken into many small lines'); a.ok(vectorNodes(u).closed);
});
test('a line through a circle cuts it into two half circles', () => {
  let d = put(emptyDrawing(), 'c', 'ellipse', 0, 0, 100, 100); d = addPolyline(d, 'l', [{ x: -20, y: 50 }, { x: 120, y: 50 }]);
  const half = run(d, ['c', 'l'], 'fragment'); a.equal(half.length, 2); for (const h of half) { near(size(h), Math.PI * 1250, 3); near(h.width, 100, .01); near(h.height, 50, .01); a.equal(h.style.fill, '#ffffff'); a.equal(h.glyph.length, 3); }
  // Trimming leaves the two bows, and the line inside and outside.
  a.equal(run(d, ['c', 'l'], 'trim').length, 5);
  // A line that ends inside cuts nothing.
  const open = addPolyline(put(emptyDrawing(), 'c', 'ellipse', 0, 0, 100, 100), 'l', [{ x: -20, y: 50 }, { x: 40, y: 50 }]); a.equal(run(open, ['c', 'l'], 'fragment').length, 1);
});
test('holes, touching edges and shapes inside others', () => {
  let d = put(emptyDrawing(), 'big', 'rectangle', 0, 0, 200, 100); d = put(d, 'hole', 'ellipse', 50, 25, 50, 50);
  const [plate] = run(d, ['big', 'hole'], 'subtract'); near(size(plate), 20000 - Math.PI * 625, 3); a.match(drawingMarkup({ ...emptyDrawing(), shapes: [plate] }), /data-vector-fill="" d="M[^"]+Z ?M[^"]+Z"/); a.ok(touches(plate, { x: 10, y: 50 }, 1));
  const parts = run(d, ['big', 'hole'], 'fragment'); a.equal(parts.length, 2); near(parts.reduce((v, s) => v + size(s), 0), 20000, 3);
  let e = put(emptyDrawing(), 'l', 'rectangle', 0, 0, 50, 40); e = put(e, 'r', 'rectangle', 50, 10, 50, 20); const [one] = run(e, ['l', 'r'], 'union'); near(size(one), 3000, .01); a.equal(one.glyph.length, 8);
  let g = put(emptyDrawing(), 'l', 'rectangle', 0, 0, 50, 40); g = put(g, 'r', 'rectangle', 50, 0, 50, 40); const [bar] = run(g, ['l', 'r'], 'union'); a.equal(bar.glyph.length, 4, 'no seam is left'); near(size(bar), 4000, .01);
  let h = put(emptyDrawing(), 'a', 'rectangle', 0, 0, 40, 40, { rotation: 45 }); h = put(h, 'b', 'rectangle', 0, 0, 40, 40); near(size(run(h, ['a', 'b'], 'intersect')[0]), 1325.5, 1);
  a.throws(() => shapeOperation(put(put(emptyDrawing(), 'a', 'rectangle', 0, 0, 9, 9), 'b', 'rectangle', 50, 0, 9, 9), ['a', 'b'], 'intersect', id), /沒有重疊/);
});
test('random overlaps: the pieces always add up to the whole', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 40; k++) {
    let d = emptyDrawing(); const count = 2 + k % 3; for (let i = 0; i < count; i++) d = put(d, 's' + i, rnd() < .5 ? 'ellipse' : 'rectangle', rnd() * 80, rnd() * 80, 30 + rnd() * 90, 30 + rnd() * 90, rnd() < .5 ? { rotation: Math.round(rnd() * 360) } : {});
    const ids = d.shapes.map(s => s.id), whole = run(d, ids, 'union').reduce((v, s) => v + size(s), 0), pieces = run(d, ids, 'fragment').reduce((v, s) => v + size(s), 0);
    // Counted on a fine raster, independent of the way the outlines were made.
    const rings = d.shapes.map(s => flat(contoursOf(s)[0], 64)), { inside } = require(V + 'contours'); let hit = 0; for (let x = -40; x < 220; x++) for (let y = -40; y < 220; y++) if (rings.some(r => inside({ x: x + .513, y: y + .487 }, r))) hit++;
    near(whole, pieces, 1); near(whole, hit, hit * .025);
  }
});
test('lines are joined by their nearest ends, and close when they meet', () => {
  let d = addPolyline(emptyDrawing(), 'a', [{ x: 0, y: 0 }, { x: 50, y: 0 }]); d = addPolyline(d, 'b', [{ x: 50, y: 40 }, { x: 50, y: 0 }]); d = addPolyline(d, 'c', [{ x: 0, y: 0 }, { x: 50, y: 40 }]);
  const [s] = run(d, ['a', 'b', 'c'], 'join'); a.ok(vectorNodes(s).closed); near(size(s), 1000, .01);
});
test('every part of the library can be taken apart: ports, wires, name and numbers stay', () => {
  for (const kind of Object.keys(catalog)) {
    if (['annotation', 'image'].includes(kind)) continue; const s = { ...newShape('p', kind, { x: 200, y: 200 }, { ...style }), label: 'U1', rotation: 90, params: { gainDb: 3 } }; let d = addShape(emptyDrawing(), s); const ports = catalog[kind].ports;
    if (ports.length) { d = addShape(d, newShape('q', 'amplifier', { x: 500, y: 200 }, { ...style })); d = connect(d, { id: 'w', from: { shapeId: 'p', portId: ports[0].id }, to: { shapeId: 'q', portId: 'in' } }); }
    const r = takeApart(d, 'p', id), box = r.drawing.shapes.find(q => q.id === 'p'); a.ok(r.ids.length, kind); a.deepEqual(parseDrawing(JSON.stringify(r.drawing)), r.drawing); a.equal(box.bare, true, kind); a.equal(box.label, 'U1'); a.deepEqual(box.params, { gainDb: 3 }); a.equal(new Set(r.drawing.shapes.filter(q => q.id !== 'q').map(q => q.groupId)).size, 1);
    if (ports.length) a.deepEqual(portPosition(r.drawing, { shapeId: 'p', portId: ports[0].id }), portPosition(d, { shapeId: 'p', portId: ports[0].id }));
  }
});
test('paths are read with every letter SVG knows', () => {
  const [p] = readPath('m10 10h20v10l-5 5q-5 5-10 0t-5-5a5 5 0 0 1 0-10z'); a.ok(p.closed); const [c] = readPath('M10 0A10 10 0 0 1 -10 0'); for (const s of c.segs) for (const t of [0, .3, .7, 1]) near(Math.hypot(pointAt(s, t).x, pointAt(s, t).y), 10, .01);
});
