const test = require('node:test'), a = require('node:assert/strict');
const B = '../../build/packages/rf-visio/', { adopt } = require(B + 'adopt'), { emptyDrawing, addShape, addPolyline, portPosition, transformPoint, groupShapes } = require(B + 'drawing');
const MM = 96 / 25.4, STEP = MM, on = v => Math.abs(v / STEP - Math.round(v / STEP)) < .01;
const style = { stroke: '#112233', strokeWidth: 1.5, lineType: 'solid', fill: '#ffffff', opacity: 1 };
/** A page as it comes from another program: [kind, id, x, y, width, height] or [line, id, x1, y1, x2, y2]. */
const page = (...items) => items.reduce((d, [kind, id, x, y, u, v]) => {
  d = kind === 'line' ? addPolyline(d, id, [{ x, y }, { x: u, y: v }]) : addShape(d, { id, kind, x, y, width: u, height: v, label: '' });
  return { ...d, shapes: d.shapes.map(s => s.id === id ? { ...s, style: { ...s.style, ...style, ...(kind === 'line' ? { fill: 'none' } : {}) } } : s) };
}, emptyDrawing());
const go = d => { let n = 0; return adopt(d, () => 'w' + ++n); }, get = (d, id) => d.shapes.find(s => s.id === id);
const ends = (d, id) => { const s = get(d, id), g = s.glyph[0]; return [[g.x1, g.y1], [g.x2, g.y2]].map(([x, y]) => transformPoint(s, x * s.width / 100, y * s.height / 100)); };
const near = (p, q, by = .01) => a.ok(Math.hypot(p.x - q.x, p.y - q.y) < by, JSON.stringify([p, q]));

test('a loose line from part to part becomes a wire that meets both; parts keep their size and form', () => {
  const d = page(['rectangle', 'a', 10.3, 20.4, 40, 20], ['rectangle', 'b', 101.1, 20.9, 40, 20], ['line', 'l', 51.5, 30.2, 100.2, 30.6]), r = go(d);
  a.equal(get(r, 'l'), undefined); a.equal(r.connectors.length, 1);
  const w = r.connectors[0], p = portPosition(r, w.from), q = portPosition(r, w.to); a.ok(Math.abs(p.y - q.y) < .01, 'level'); a.ok(on(p.y), 'on the grid');
  near(p, { x: get(r, 'a').x + get(r, 'a').width, y: p.y }); near(q, { x: get(r, 'b').x, y: q.y }); a.equal(w.style.stroke, '#112233'); a.equal(w.style.strokeWidth, 1.5);
  for (const id of ['a', 'b']) { const s = get(r, id), o = get(d, id); for (const [v, was] of [[s.width, 40], [s.height, 20]]) { a.ok(on(v * 2), 'whole or half steps'); a.ok(Math.abs(v - was) < .56 * MM + .01); } a.ok(on(s.x * 2) && on(s.y * 2)); a.ok(Math.hypot(s.x - o.x, s.y - o.y) < 2 * MM); }
  const again = go(r); a.equal(again.connectors.length, 1); near(portPosition(again, again.connectors[0].from), p);
});
test('a run round a corner becomes one wire with one bend, with its arrowhead', () => {
  let d = page(['rectangle', 'a', 0, 0, 40, 20], ['rectangle', 'b', 90, 60, 40, 20], ['line', 'l', 40, 10, 110.4, 10.1], ['line', 'm', 110, 10.6, 110, 60]);
  d = { ...d, shapes: d.shapes.map(s => s.id === 'm' ? { ...s, style: { ...s.style, endHead: { kind: 'triangle', size: 1.5 } } } : s) }; const r = go(d), w = r.connectors[0];
  a.equal(r.connectors.length, 1); a.equal(w.bends.length, 1); a.equal(w.style.endArrow, true); a.deepEqual(w.style.endHead, { kind: 'triangle', size: 1.5 }); a.equal(!!w.style.startArrow, false);
  near(w.bends[0], { x: portPosition(r, w.to).x, y: portPosition(r, w.from).y });
});
test('a line that others hang on stays a line and they meet it exactly', () => {
  const r = go(page(['rectangle', 'a', 0, 0, 40, 20], ['rectangle', 'b', 100, 0, 40, 20], ['line', 'l', 40, 10, 100, 10], ['line', 't', 70.2, 11.4, 70.2, 50])), l = ends(r, 'l'), t = ends(r, 't');
  a.equal(r.connectors.length, 0); a.ok(Math.abs(l[0].y - l[1].y) < .01); a.ok(Math.abs(t[0].y - l[0].y) < .01, 'the gap is closed');
  const s = go(page(['line', 'side', 0, 0, 100, 60], ['line', 'in', 20, 30, 50.8, 30])), e = ends(s, 'side'), i = ends(s, 'in')[1], at = e[0].x + (e[1].x - e[0].x) * (i.y - e[0].y) / (e[1].y - e[0].y); a.ok(Math.abs(i.x - at) < .05, 'nor does it reach over a slanted one');
});
test('what is drawn on top of a filled part stays there; the plates of a capacitor stay apart', () => {
  const r = go(page(['rectangle', 'back', 0, 0, 200, 100], ['rectangle', 'a', 20, 40, 30, 20], ['rectangle', 'b', 120, 40, 30, 20], ['line', 'l', 50, 50, 120, 50])); a.equal(r.connectors.length, 0, 'a wire would lie behind it'); a.ok(get(r, 'l'));
  const c = go(page(['line', 'p', 10, 10, 10, 20], ['line', 'q', 12, 10, 12, 20])), p = ends(c, 'p')[0], q = ends(c, 'q')[0]; a.ok(q.x - p.x > 1.2);
});
test('groups move as one, hidden and locked things not at all', () => {
  let d = page(['rectangle', 'a', 3.3, 4.4, 20, 10], ['ellipse', 'b', 24.1, 5.2, 9, 9], ['rectangle', 'c', 60.7, 9.1, 10, 10]); d = groupShapes(d, ['a', 'b'], 'g'); d = { ...d, shapes: d.shapes.map(s => s.id === 'c' ? { ...s, locked: true } : s) };
  const r = go(d), by = id => ({ x: get(r, id).x - get(d, id).x, y: get(r, id).y - get(d, id).y }); const k = get(r, 'a').width / 20; a.ok(k >= .98 && k < 1.17); a.ok(Math.abs(get(r, 'b').x - get(r, 'a').x - 20.8 * k) < .01 && Math.abs(get(r, 'b').y - get(r, 'a').y - .8 * k) < .01, 'as one'); a.ok(Math.hypot(by('a').x, by('a').y) < MM); a.deepEqual(get(r, 'c'), get(d, 'c')); a.ok(Math.abs(r.page.snap - MM) < .001); a.equal(go(emptyDrawing()).shapes.length, 0);
});
test('small parts are rounded alike to whole steps, both ways; round ones stay round; equal distances stay equal', () => {
  const w = 3.6 * MM, h = 1.6 * MM, items = []; for (let i = 0; i < 3; i++) items.push(['rectangle', 'p' + i, 10 * MM, (5.2 + 3.9 * i) * MM, w, h], ['line', 'l' + i, 4 * MM, (6 + 3.9 * i) * MM, 10 * MM, (6 + 3.9 * i) * MM], ['line', 'r' + i, 13.6 * MM, (6 + 3.9 * i) * MM, 20 * MM, (6 + 3.9 * i) * MM]);
  const r = go(page(...items)), at = [0, 1, 2].map(i => ends(r, 'l' + i)[1]), y = at.map(p => p.y);
  for (let i = 0; i < 3; i++) { const s = get(r, 'p' + i), e = ends(r, 'r' + i); a.ok(Math.abs(s.width - 4 * MM) < .01 && Math.abs(s.height - 2 * MM) < .01, '3.6 × 1.6 becomes 4 × 2'); a.ok(on(s.x) && on(s.y), 'all four sides'); a.ok(on(at[i].x) && on(e[0].x)); near(at[i], { x: s.x, y: at[i].y }); near(e[0], { x: s.x + s.width, y: e[0].y }); }
  a.ok(Math.abs(y[2] - 2 * y[1] + y[0]) < .01); a.ok(Math.abs((y[1] - y[0]) / MM - 4) < .01);
  const o = get(go(page(['ellipse', 'o', 10, 10, 5.3 * MM, 5.3 * MM], ['line', 'l', 10 + 5.3 * MM, 10 + 2.65 * MM, 60, 10 + 2.65 * MM])), 'o'); a.ok(Math.abs(o.width - o.height) < .01 && on(o.width * 2));
});
test('a dot sits on the crossing of its lines, short leads keep a whole step, and a dot needs no bridge', () => {
  const { wireHops } = require(B + 'svg'), r = go(page(['line', 'x', 0, 50.3, 100, 50.3], ['line', 'y', 40.4, 51.9, 40.4, 90], ['ellipse', 'dot', 38.6, 48.4, 3, 3], ['line', 's', 100, 50.3, 100, 70], ['line', 'k', 100, 60, 103.78, 60])), s = get(r, 'dot'), c = { x: s.x + s.width / 2, y: s.y + s.height / 2 }, y = ends(r, 'y')[0];
  near(c, y); a.ok(Math.abs(ends(r, 'x')[0].y - c.y) < .01); const k = ends(r, 'k'); a.ok(Math.abs(k[1].x - k[0].x - MM) < .01); a.ok(Math.abs(k[0].x - ends(r, 's')[0].x) < .01); a.equal(wireHops(r).size, 0);
});
