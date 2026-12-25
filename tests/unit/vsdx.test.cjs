const test = require('node:test'), a = require('node:assert/strict');
const { parseVsdx } = require('../../build/packages/rf-visio/vsdx'), { parseDrawing } = require('../../build/packages/rf-visio/editor'), { wirePoints } = require('../../build/packages/rf-visio/drawing');
const { outlines } = require('../../build/packages/rf-visio/vsdx-path'), { parseXml } = require('../../build/packages/format/xml'), { wearLooks } = require('../../build/packages/model/trace-style');
const { vsdx, files } = require('../fixtures/visio/sample.cjs');
const read = b => parseVsdx(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), near = (x, y, e = .01) => a.ok(Math.abs(x - y) < e, `${x} is not ${y}`);
const cells = o => new Map(Object.entries(o).map(([k, v]) => [k, { name: 'Cell', at: typeof v === 'object' ? v : { V: String(v) }, nodes: [] }]));
const draw = (rows, w = 1, h = 1) => outlines({ cells: new Map(), rows: rows.map(([type, o]) => ({ type, cells: cells(o) })) }, w, h, () => a.fail('not drawn'));
const on = (p, from, t) => { const u = 1 - t, [c, d] = p.c; return { x: u ** 3 * from.x + 3 * u * u * t * c.x + 3 * u * t * t * d.x + t ** 3 * p.to.x, y: u ** 3 * from.y + 3 * u * u * t * c.y + 3 * u * t * t * d.y + t ** 3 * p.to.y }; };

test('a Visio page becomes shapes, text and wires that can be edited', async () => {
  const { pages: [{ name, drawing: d }], notes } = await read(vsdx()); a.equal(name, '接收機'); a.deepEqual(notes, ['隱藏圖層裡的圖形沒有帶入']);
  a.deepEqual(parseDrawing(JSON.stringify(d)), d, 'it can be saved and opened again');
  const lna = d.shapes.find(s => s.label === 'LNA & 濾波'), mixer = d.shapes.find(s => s.label === 'Mixer');
  // One inch is 96 units; the page is 10 inches high and starts 40 units in.
  a.deepEqual([lna.x, lna.y, lna.width, lna.height, lna.style.fill], [40 + 96, 40 + 1.5 * 96, 192, 96, '#ff8000']); a.equal(mixer.style.fill, '#336699', 'colour of the theme'); a.equal(lna.style.fontSize, 12);
  a.equal(d.connectors.length, 1); const [w] = d.connectors; a.deepEqual([w.from.shapeId, w.to.shapeId, w.label, w.style.endArrow, w.style.stroke], [lna.id, mixer.id, 'IF', true, '#0000ff']);
  const ends = wirePoints(d, w); near(ends[0].x, 40 + 3 * 96); near(ends.at(-1).x, 40 + 5 * 96); near(ends[0].y, 40 + 2 * 96);
  const turned = d.shapes.find(s => s.glyph?.[0].kind === 'cubic'); near(turned.width, 96, .1); near(turned.height, 192, .1);
  const lo = d.shapes.find(s => s.label === 'LO'), half = d.shapes.find(s => s.style.fill === '#808080'); a.equal(lo.kind, 'ellipse'); a.equal(lo.style.fill, '#00ff00'); near(lo.x, 40 + 5 * 96); near(lo.y, 40 + 5 * 96); a.ok(lo.groupId && lo.groupId === half.groupId);
});
test('arcs, ellipses and splines run through the points they must', () => {
  let [p] = draw([['MoveTo', { X: 0, Y: 0 }], ['ArcTo', { X: 2, Y: 0, A: 1 }]]); let from = p.from; for (const q of p.pieces) { for (const t of [.25, .5, .75]) near(Math.hypot(on(q, from, t).x - 1, on(q, from, t).y), 1, .001); from = q.to; } near(p.pieces[0].to.y, -1, 1e-9);
  [p] = draw([['MoveTo', { X: 3, Y: 0 }], ['EllipticalArcTo', { X: -3, Y: 0, A: 0, B: 1, C: 0, D: 3 }]]); from = p.from; for (const q of p.pieces) { const v = on(q, from, .5); near((v.x / 3) ** 2 + v.y ** 2, 1, .002); a.ok(v.y > 0); from = q.to; }
  [p] = draw([['Ellipse', { X: 1, Y: 1, A: 3, B: 1, C: 1, D: 2 }]]); a.equal(p.pieces.length, 4); near(p.pieces[1].to.x, -1);
  // A cubic NURBS with end knots repeated and weights of one is the Bezier curve of the same points.
  [p] = draw([['MoveTo', { X: 0, Y: 0 }], ['NURBSTo', { X: 3, Y: 0, A: 0, B: 1, C: 0, D: 1, E: { F: 'NURBS(1,3,1,1, 1,2,0,1, 2,2,0,1)', V: '' } }]]); const mid = p.pieces[p.pieces.length / 2 - 1].to; near(mid.x, 1.5, 1e-9); near(mid.y, 1.5, 1e-9);
});
test('damaged and foreign files are refused in words', async () => {
  await a.rejects(read(Buffer.from('nothing')), /ZIP/); await a.rejects(read(require('../fixtures/visio/zip.cjs').zipSync({ 'a.xml': '<a/>' })), /不是 Visio/);
  await a.rejects(read(vsdx({ 'visio/pages/page1.xml': files['visio/pages/page1.xml'].replace('</Shapes><Connects>', '<Connects>') })), /成對/); await a.rejects(read(vsdx({ 'visio/pages/page1.xml': '<!DOCTYPE a [<!ENTITY b "c">]><PageContents/>' })), /不支援/);
  const bad = vsdx(); bad[60] ^= 255; await a.rejects(read(bad));
  const x = parseXml('<a:b c="1 &lt; 2" d=\'&#x4e2d;\'>x<e/>y<![CDATA[<z>]]></a:b>'); a.deepEqual([x.name, x.at.c, x.at.d, x.nodes.filter(n => typeof n === 'string').join('')], ['b', '1 < 2', '中', 'xy<z>']);
});
test('curves of another chart take the look by their place and keep their data', () => {
  const to = [{ id: 'a', color: '#111111', width: 3, axis: 'right' }, { id: 'b', color: '#222222' }], from = [{ id: 'q', color: '#ff0000', dash: '5 3', symbol: 'square', pointCount: 5 }];
  a.deepEqual(wearLooks(to, from), [{ id: 'a', color: '#ff0000', axis: 'right', dash: '5 3', symbol: 'square', pointCount: 5 }, to[1]]);
});
