const test = require('node:test'), a = require('node:assert/strict');
const { MM, gridAt, scaleAt, validatePageSetup } = require('../../build/packages/rf-visio/page-setup');
const whole = v => Math.abs(v - Math.round(v)) < 1e-9;

test('grid, numbers and marks share one scale at every zoom', () => {
  let last = Infinity;
  for (let z = .1; z <= 6; z *= 1.01) {
    const px = MM * z, s = scaleAt(px), g = gridAt(undefined, z);
    a.ok(whole(s.step / s.line) && whole(s.line / s.tick), `at ${z}`); a.ok(s.step * px >= 48 && s.line * px >= 9.5 && s.tick * px >= 3.2, `room at ${z}`);
    a.ok(s.step > s.line, `lines between the numbers at ${z}`); a.ok(s.line * px < 30, `not too far apart at ${z}`); a.ok(s.line <= last); last = s.line;
    a.deepEqual([g.gap, g.strong, g.snap], [s.line * MM, s.step * MM, Math.max(1, s.line) * MM]);
  }
  a.deepEqual(scaleAt(MM), { step: 20, line: 5, tick: 1 });
});
test('a distance typed in stays; the grid of earlier Visio files follows the view again', () => {
  const own = { gap: 10 * MM, x: 3 }; a.deepEqual([.5, 3].map(z => gridAt(own, z).gap), [own.gap, own.gap]); a.equal(gridAt(own, 1).snap, 10 * MM); a.equal(gridAt(own, 1).x, 3);
  a.equal(gridAt({ snap: 7 }, 1).snap, 7); const old = validatePageSetup({ gap: 18.898, snap: 3.78, y: 48 }); a.ok(gridAt(old, 1).auto); a.equal(gridAt(old, 3).gap, scaleAt(MM * 3).line * MM); a.equal(gridAt(old, 1).y, 48);
});
const { snapEach, snapPage, snapTogether, stepTo, anchorOf } = require('../../build/packages/rf-visio/snap'), { addShape, emptyDrawing } = require('../../build/packages/rf-visio/drawing'), { guidedDrag } = require('../../build/packages/rf-visio/guides');
const page = (...list) => list.reduce((d, [id, x, y, more]) => addShape(d, { id, kind: 'rectangle', x, y, width: 20, height: 20, label: '', ...more }), emptyDrawing()), at = d => d.shapes.map(s => [s.x, s.y]), net = { step: 10, x: 0, y: 0 };
test('a dragged thing goes to the grid, also next to things that are off it', () => {
  const d = page(['a', 3, 4], ['b', 103, 4]), g = { id: 'a', ids: ['a'], start: { x: 0, y: 0 }, origin: { x: 3, y: 4 }, base: d }, r = guidedDrag(g, { x: 98, y: 1 }, 10, 8);
  a.deepEqual(at(r.drawing)[0], [100, 10]); a.equal(r.guides.length, 0); a.deepEqual(at(guidedDrag({ ...g, lines: [{ axis: 'x', position: 104 }] }, { x: 98, y: 1 }, 10, 8).drawing)[0], [104, 10], 'a line of the ruler still counts');
  const line = guidedDrag({ ...g, base: page(['a', 3, 4], ['b', 100, 60]) }, { x: 98, y: 1 }, 10, 8); a.ok(line.guides.some(q => q.axis === 'x' && q.position === 100 && q.from <= 10 && q.to >= 80), 'being in line is shown, from one to the other');
});
test('chosen things each go to the grid, a group or a whole choice as one; locked ones stay', () => {
  const d = page(['a', 3, 4], ['b', 27, 44, { groupId: 'g' }], ['c', 31, 47, { groupId: 'g' }], ['l', 66, 66, { locked: true }]);
  a.deepEqual(at(snapEach(d, ['a', 'b', 'c', 'l'], net)), [[0, 0], [30, 47], [34, 50], [66, 66]], "a group stands on a line with its lower edge"); a.deepEqual(at(snapTogether(d, ['a', 'b'], net)), [[0, 7], [24, 47], [28, 50], [66, 66]]);
  const amp = addShape(emptyDrawing(), { id: 'p', kind: 'amplifier', x: 13, y: 8, width: 90, height: 53, label: '' }), q = anchorOf(snapEach(amp, ['p'], net), ['p']); a.ok(whole(q.x / 10) && whole(q.y / 10), 'the port of a symbol is on the grid');
});
test('a page goes to the grid in pieces that stay whole', () => {
  // Three that touch (two of them share one offset), and one far away.
  const d = page(['a', 3, 4], ['b', 23, 4], ['c', 31, 24], ['far', 208, 207]), r = snapPage(d, net);
  a.deepEqual(at(r), [[0, 0], [20, 0], [28, 20], [210, 210]]); a.equal(snapPage(r, net), r, 'nothing left to do'); a.equal(d.shapes[0].x, 3);
  const amps = ['p', 'q'].reduce((v, id, i) => addShape(v, { id, kind: 'amplifier', x: 3 + 205 * i, y: 8, width: 90, height: 60, label: '' }), emptyDrawing()), apart = v => +(at(v)[1][0] - at(v)[0][0]).toFixed(6);
  a.equal(apart(snapPage(amps, net)), 210); a.equal(apart(snapPage({ ...amps, connectors: [{ id: 'w', from: { shapeId: 'p', portId: 'out' }, to: { shapeId: 'q', portId: 'in' } }] }, net)), 205, 'wired things move as one');
});
test('an arrow key goes to the next line', () => { a.deepEqual([stepTo(13, 0, 10, 1), stepTo(13, 0, 10, -1), stepTo(20, 0, 10, 1), stepTo(20, 0, 10, -1), stepTo(13, 0, 10, 0)], [7, -3, 10, -10, 0]); });

const { resizePaper } = require('../../build/packages/rf-visio/snap'), { setPage } = require('../../build/packages/rf-visio/drawing');
test('Y is zero at the lower edge of the paper, and the grid runs through it', () => {
  a.ok(Math.abs(gridAt(undefined, 1).y - 210 * MM) < 1e-9); a.equal(gridAt({ width: 210 * MM, height: 297 * MM }, 1).y, 297 * MM);
  const H = 2285.102, turn = 10 * MM, y = H % turn; a.ok(Math.abs(gridAt({ width: 1122.52, height: H, y }, 1).y - H) < .03, 'a Visio page'); const low = H - gridAt({ width: 1122.52, height: H, y: y - 7 * MM + turn }, 1).y; a.ok(Math.abs(low - 7 * MM) < .03, 'its lines stay where they were');
});
test('a drawing stays on the grid when the paper changes its height', () => {
  const g = p => gridAt(p, 1), on = (d, i) => { const v = (d.shapes[i].y - g(d.page).y) / (5 * MM); return Math.abs(v - Math.round(v)) < 1e-6; }, d = setPage(page(['a', 100, g(undefined).y - 50 * MM], ['b', 200, 33]), { width: 297 * MM, height: 210 * MM }), r = resizePaper(d, 210 * MM, 297 * MM);
  a.ok(on(d, 0) && on(r, 0)); a.ok(Math.abs(r.shapes[0].y - d.shapes[0].y) <= 2.5 * MM + 1e-6); a.ok(Math.abs(r.shapes[1].y - r.shapes[0].y - d.shapes[1].y + d.shapes[0].y) < 1e-9, 'as one');
  const s = resizePaper(d, 297 * MM, 250 * MM); a.equal(s.shapes[0].y, d.shapes[0].y);
});

require('node:test')('every part of the library is whole mm in size and has its joints on whole mm', () => {
  const a = require('node:assert/strict'), { catalog, spec, MM } = require('../../build/packages/rf-visio/symbols'), { newShape } = require('../../build/packages/rf-visio/join'), { addShape, emptyDrawing, portPosition } = require('../../build/packages/rf-visio/drawing');
  const whole = (v, why) => a.ok(Math.abs(v / MM - Math.round(v / MM)) < .001, `${why}: ${v / MM} mm`);
  for (const kind of Object.keys(catalog)) {
    const c = spec(kind); whole(c.width, kind); whole(c.height, kind);
    const at = { x: 100 * MM + c.width / 2, y: 50 * MM + c.height / 2 }, s = newShape('s', kind, at), d = addShape(emptyDrawing(), s); whole(s.x, kind); whole(s.y, kind);
    for (const p of c.ports) { const q = portPosition(d, { shapeId: 's', portId: p.id }); whole(q.x, `${kind} ${p.id}`); whole(q.y, `${kind} ${p.id}`); }
  }
});
