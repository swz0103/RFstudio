const test = require('node:test'), assert = require('node:assert/strict');
const { textParts, richSource } = require('../../build/packages/format/rich-text.js');
const { wrapLine, wrapPulled, fitWritten, textLines, partsWidth } = require('../../build/packages/rf-visio/wrap.js');
const { bridgeParts, turnEnds, reshape } = require('../../build/packages/rf-visio/keep-wired.js');
const { addShape, connect, emptyDrawing, portPosition } = require('../../build/packages/rf-visio/drawing.js');
const { newShape } = require('../../build/packages/rf-visio/join.js');
const put = (d, id, kind, x, y, more = {}) => addShape(d, { ...newShape(id, kind, { x, y }), ...more });
const wire = (d, id, a, pa, b, pb) => connect(d, { id, from: { shapeId: a, portId: pa }, to: { shapeId: b, portId: pb } });

test('the written form of a text is read back the same', () => {
  for (const t of ['plain', 'S_{21} x^{2}', '\\b{Gain} \\i{of} \\b{\\i{all}}', 'board_2', '\\mu m', '']) assert.deepEqual(textParts(richSource(textParts(t))), textParts(t), t);
});
test('lines stay in their room, words whole, marks never first, looks kept', () => {
  const room = 100, lines = wrapLine('low noise amplifier 這是說明，會換行。 \\b{very important text here}', room, 13);
  assert.ok(lines.length > 3); for (const l of lines) { assert.ok(partsWidth(textParts(l), 13) <= room + .01, l); assert.ok(!/^[，。]/.test(l), l); }
  assert.equal(lines.map(l => textParts(l).map(p => p.text).join('')).join('').replace(/\s/g, ''), 'lownoiseamplifier這是說明，會換行。veryimportanttexthere');
  assert.ok(lines.filter(l => l.includes('\\b{')).length > 1); assert.deepEqual(wrapLine('short', room, 13), ['short']);
  const long = wrapLine('A'.repeat(60), room, 13); assert.ok(long.length > 3); assert.equal(long.join(''), 'A'.repeat(60));
});
test('only a text whose width was pulled is broken, and its box grows with it', () => {
  const d = put(emptyDrawing(), 't', 'annotation', 100, 100, { label: 'one two three four five six seven', width: 220, height: 20 }), narrow = { ...d, shapes: [{ ...d.shapes[0], width: 70 }] };
  assert.equal(textLines(d.shapes[0]).length, 1); assert.equal(wrapPulled(d, d, ['t']), d); const w = wrapPulled(d, narrow, ['t']).shapes[0];
  assert.equal(w.caption.wrap, true); assert.ok(textLines(w).length >= 3); assert.ok(w.height >= textLines(w).length * 13); assert.equal(textLines(narrow.shapes[0]).length, 1, 'old drawings look as they did');
  const f = fitWritten(d, 't').shapes[0]; assert.ok(Math.abs(f.x + f.width / 2 - d.shapes[0].x - 110) < 1e-6, 'the middle stays');
});
test('a part between two others leaves one wire that keeps its arrow and text', () => {
  let d = emptyDrawing(); for (const [i, k] of ['lna', 'attenuator', 'mixer'].entries()) d = put(d, 'p' + i, k, 100 + 150 * i, 100);
  d = wire(wire(d, 'a', 'p0', 'out', 'p1', 'in'), 'b', 'p1', 'out', 'p2', 'in'); d = { ...d, connectors: d.connectors.map(w => w.id === 'b' ? { ...w, label: 'IF', style: { stroke: '#000000', strokeWidth: 2, lineType: 'solid', opacity: 1, startArrow: false, endArrow: true } } : w) };
  const out = bridgeParts(d, new Set(['p1'])), w = out.connectors[0]; assert.equal(out.connectors.length, 1); assert.deepEqual([w.from, w.to], [{ shapeId: 'p0', portId: 'out' }, { shapeId: 'p2', portId: 'in' }]); assert.equal(w.label, 'IF'); assert.equal(w.style.endArrow, true);
  assert.equal(bridgeParts(d, new Set(['p0'])).connectors.length, 2, 'the first of a chain has nothing to join');
});
test('a box is held by the side that faces its neighbour; a real part keeps its ports', () => {
  let d = put(put(emptyDrawing(), 'a', 'rectangle', 100, 100), 'b', 'rectangle', 400, 100); d = wire(d, 'w', 'a', 'side-e', 'b', 'side-w');
  const to = (q, x, y) => ({ ...q, shapes: q.shapes.map(s => s.id === 'b' ? { ...s, x, y } : s) }), below = turnEnds(d, to(d, d.shapes[0].x, 400), new Set(['b'])).connectors[0]; assert.deepEqual([below.from.portId, below.to.portId], ['side-s', 'side-n']);
  const near = to(d, 300, 120); assert.equal(turnEnds(d, near, new Set(['b'])), near, 'nothing changes while the sides still face each other');
  let r = put(put(emptyDrawing(), 'a', 'lna', 100, 100), 'b', 'mixer', 400, 100); r = wire(r, 'w', 'a', 'out', 'b', 'in'); const left = to(r, -300, 100); assert.equal(turnEnds(r, left, new Set(['b'])), left);
  const t = reshape(d, ['b'], 'triangle'); assert.equal(t.shapes[1].kind, 'triangle'); portPosition(t, t.connectors[0].to); assert.equal(reshape(d, ['b'], 'ellipse').connectors[0].to.portId, 'side-w');
});
