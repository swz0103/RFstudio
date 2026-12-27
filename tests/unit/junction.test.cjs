'use strict';
const { test } = require('node:test'), a = require('node:assert/strict'), B = '../../build/packages/rf-visio/';
const { emptyDrawing, addShape, connect, wirePoints } = require(B + 'drawing'), { junctions, tapWire, healNodes, wireNear, withDots, dotRadius } = require(B + 'junction'), { drawingMarkup } = require(B + 'svg'), { newShape } = require(B + 'join');
const draw = list => list.reduce((d, [id, x, y]) => addShape(d, { id, kind: 'filter', x, y, width: 60, height: 60, label: '' }), emptyDrawing()), style = w => ({ stroke: '#123456', strokeWidth: w, lineType: 'solid', opacity: 1, startArrow: false, endArrow: false });
const wire = (d, id, p, q, w = 2, bends) => connect(d, { id, from: { shapeId: p[0], portId: p[1] }, to: { shapeId: q[0], portId: q[1] }, style: style(w), ...(bends ? { bends } : {}) });
const parts = draw([['a', 0, 0], ['b', 300, 0], ['c', 300, 200], ['e', 0, 200]]);
test('two wires from one port that part get a dot where they part, as thick as the thicker one', () => {
  const one = wire(parts, 'w', ['a', 'out'], ['b', 'in']); a.equal(junctions(one).length, 0);
  for (const w of [1, 2, 6]) { const d = wire(one, 'v', ['a', 'out'], ['c', 'in'], w, [{ x: 150, y: 30 }, { x: 150, y: 230 }]), l = junctions(d); a.equal(l.length, 1); a.deepEqual([l[0].x, l[0].y, l[0].r, l[0].color], [150, 30, dotRadius(Math.max(2, w)), '#123456']); a.match(drawingMarkup(d), /data-joint/); const s = withDots(d).shapes.at(-1); a.equal(s.kind, 'ellipse'); a.ok(Math.abs(s.x + s.width / 2 - 150) < .01); }
});
test('wires that only cross are not joined; a drawn dot is not doubled', () => {
  const d = wire(wire(parts, 'w', ['a', 'out'], ['c', 'in'], 2, [{ x: 200, y: 30 }, { x: 200, y: 230 }]), 'v', ['e', 'out'], ['b', 'in'], 2, [{ x: 100, y: 230 }, { x: 100, y: 120 }, { x: 260, y: 120 }, { x: 260, y: 30 }]); a.equal(junctions(d).length, 0);
  const t = wire(wire(parts, 'w', ['a', 'out'], ['b', 'in']), 'v', ['a', 'out'], ['c', 'in'], 2, [{ x: 150, y: 30 }, { x: 150, y: 230 }]); a.equal(junctions(addShape(t, { id: 'dot', kind: 'ellipse', x: 146, y: 26, width: 8, height: 8, label: '', style: { ...require(B + 'drawing').defaultStyle, fill: '#000000' } })).length, 0);
});
test('a wire let go on another joins it; without the third wire the two are one again', () => {
  const d = wire(parts, 'w', ['a', 'out'], ['c', 'in'], 2, [{ x: 150, y: 30 }, { x: 150, y: 230 }]), hit = wireNear(d, { x: 153, y: 121 }, 9); a.deepEqual([hit.id, hit.at.x, hit.at.y], ['w', 150, 121]); a.equal(wireNear(d, { x: 170, y: 121 }, 9), undefined);
  const t = tapWire(d, hit, { ...newShape('n', 'node', hit.at), label: '' }, 'w2'); a.equal(t.connectors.length, 2); a.equal(junctions(t).length, 0, 'two ways need no dot');
  const j = wire(t, 'x', ['n', 'out'], ['b', 'in']), l = junctions(j); a.equal(l.length, 1); a.equal(l[0].node, 'n'); a.ok(Math.abs(l[0].x - 150) < .01 && Math.abs(l[0].y - 121) < .01);
  const thick = { ...j, connectors: j.connectors.map(w => ({ ...w, style: { ...w.style, strokeWidth: 5 } })) }; a.match(drawingMarkup(j), new RegExp(`r="${dotRadius(2)}"`)); a.match(drawingMarkup(thick), new RegExp(`r="${dotRadius(5)}"`));
  const gone = healNodes(j, { ...j, connectors: j.connectors.filter(w => w.id !== 'x') }); a.equal(gone.shapes.some(s => s.id === 'n'), false); a.equal(gone.connectors.length, 1); a.deepEqual(wirePoints(gone, gone.connectors[0]), wirePoints(d, d.connectors[0]));
  a.equal(healNodes(t, t).connectors.length, 2, 'a node somebody placed between two wires stays');
});
