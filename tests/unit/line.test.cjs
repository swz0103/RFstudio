'use strict';
const { test } = require('node:test'), a = require('node:assert/strict'), B = '../../build/packages/rf-visio/';
const { emptyDrawing, addShape, wirePoints, defaultWireStyle, addPolyline } = require(B + 'drawing'), { drawWire, moveEnd, tidyLines, holdLine } = require(B + 'line'), { junctions, isLoose, middleOf, healNodes } = require(B + 'junction'), { isOpenLine } = require(B + 'line-touch'), { drawingMarkup } = require(B + 'svg');
const base = () => [['a', 0, 0], ['b', 300, 0]].reduce((d, [id, x, y]) => addShape(d, { id, kind: 'filter', x, y, width: 60, height: 60, label: '' }), emptyDrawing()), ids = () => { let n = 0; return () => 'n' + ++n; }, A = { at: { x: 60, y: 30 }, port: { shapeId: 'a', portId: 'out' } }, C = { at: { x: 300, y: 30 }, port: { shapeId: 'b', portId: 'in' } }, st = { ...defaultWireStyle };
test('an end in the open stays where it is and has no picture', () => {
  const d = drawWire(base(), A, { at: { x: 200, y: 130 } }, 'w', ids(), st), end = d.shapes.at(-1); a.ok(isLoose(end)); a.deepEqual(middleOf(end), { x: 200, y: 130 }); const p = wirePoints(d, d.connectors[0]); a.equal(p.length, 3, 'one corner'); a.doesNotMatch(drawingMarkup(d), /data-joint/);
  const straight = drawWire(base(), A, { at: { x: 200, y: 30 } }, 'w', ids(), st); a.equal(wirePoints(straight, straight.connectors[0]).length, 2);
});
test('a line from one wire to another gets a dot at both', () => {
  const n = ids(); let d = drawWire(base(), A, C, 'w', n, st); d = drawWire(d, { at: { x: 150, y: 30 }, wire: 'w' }, { at: { x: 150, y: 200 } }, 'v', n, st); a.equal(d.connectors.length, 3); a.deepEqual(junctions(d).map(j => [j.x, j.y]), [[150, 30]]); a.match(drawingMarkup(d), /data-joint/);
  const gone = tidyLines(healNodes(d, { ...d, connectors: d.connectors.filter(w => w.id !== 'v') })); a.equal(gone.connectors.length, 1); a.equal(gone.shapes.length, 2);
});
test('letting go of the last hold makes a plain line, taking hold makes a wire, and the look stays', () => {
  const n = ids(), red = { ...st, stroke: '#aa0000', strokeWidth: 3, endArrow: true }, d = drawWire(base(), A, { at: { x: 200, y: 30 } }, 'w', n, red), free = moveEnd(d, 'w', 'from', { at: { x: 100, y: 30 } }, n); a.equal(free.connectors.length, 0); a.equal(free.shapes.length, 3);
  const line = free.shapes.at(-1); a.ok(isOpenLine(line)); a.equal(line.style.stroke, '#aa0000'); a.ok(line.style.endHead); const back = holdLine(free, line.id, true, A, 'z', n), w = back.connectors[0]; a.deepEqual([w.style.stroke, w.style.strokeWidth, w.style.endArrow, w.from.shapeId], ['#aa0000', 3, true, 'a']); a.equal(back.shapes.length, 3);
  const slant = addPolyline(base(), 'l', [{ x: 100, y: 100 }, { x: 200, y: 180 }], false); a.equal(holdLine(slant, 'l', true, A, 'z', n).connectors[0].path, 'straight', 'the angle that was drawn stays');
});
test('an open end can be moved and leaves nothing behind', () => { const n = ids(), d = drawWire(base(), A, { at: { x: 200, y: 30 } }, 'w', n, st), m = moveEnd(d, 'w', 'to', C, n); a.equal(m.shapes.length, 2); a.equal(m.connectors[0].to.shapeId, 'b'); });
test('joints and open ends are kept in the project, and in a Visio file the wires hold on to the dot', async () => {
  const { writeVsdx } = require(B + 'vsdx-write'), { parseVsdx } = require(B + 'vsdx'), { bookOf, parseDrawingBook } = require(B + 'book'), n = ids(); let d = drawWire(base(), A, C, 'w', n, st); d = drawWire(d, { at: { x: 150, y: 30 }, wire: 'w' }, { at: { x: 220, y: 200 } }, 'v', n, st);
  a.deepEqual(parseDrawingBook(JSON.stringify(bookOf([{ id: 'p', name: 'x', drawing: d }], 'p'))).pages[0].drawing.shapes, d.shapes);
  const b = writeVsdx([{ id: 'p', name: 'x', drawing: d }]).bytes, r = (await parseVsdx(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))).pages[0].drawing, dot = r.shapes.find(s => s.width < 8); a.equal(r.connectors.length, 2); a.ok(r.connectors.every(w => [w.from.shapeId, w.to.shapeId].includes(dot.id))); a.ok(Math.abs(dot.x + dot.width / 2 - 150) < .1);
});
