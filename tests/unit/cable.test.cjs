// Cables, what the library offers, and parts that are pulled in one direction.
const { test } = require('node:test'), a = require('node:assert/strict'), V = '../../build/packages/rf-visio/';
const { addShape, emptyDrawing, connect, copySelection, pasteSelection, portPosition, shapePorts } = require(V + 'drawing'), { newShape } = require(V + 'join'), { parseDrawing } = require(V + 'editor'), { bookOf } = require(V + 'book'), { drawWire, moveEnd, tidyLines } = require(V + 'line');
const { asCable, CABLE_STYLE, looseEnds, moveCable } = require(V + 'cable'), { drawingMarkup } = require(V + 'svg'), { junctions, wireNear } = require(V + 'junction'), { stretchShape } = require(V + 'interaction'), { catalog, findSymbols, offered, spec, symbols, MM } = require(V + 'symbols'), { contoursOf } = require(V + 'contours');
let n = 0; const id = () => 'n' + ++n, part = (d, name, kind, x, y) => addShape(d, { ...newShape(name, kind, { x: x * MM, y: y * MM }), label: '' }), at = (d, shapeId, portId) => { const e = { shapeId, portId }; return { at: portPosition(d, e), port: e }; };
const bench = () => part(part(emptyDrawing(), 'v', 'vna', 50, 30), 'd', 'dut', 50, 90), lay = (d, from, to, kind = 'coax') => drawWire(d, from, to, 'c' + ++n, id, { ...CABLE_STYLE[kind] }, { path: 'curved', cable: kind });

test('a cable holds on to any port and is kept, copied and drawn with its plugs', () => {
  let d = bench(); d = lay(d, at(d, 'v', 'p1'), at(d, 'd', 'in')); const w = d.connectors[0]; a.equal(w.cable, 'coax'); a.equal(w.path, 'curved');
  a.deepEqual(parseDrawing(JSON.stringify(d)), d); a.equal(bookOf([{ id: 'p', name: 'p', drawing: d }], 'p').version, 3);
  const c = pasteSelection(d, copySelection(d, ['v', 'd']), id, 10, 10).drawing; a.equal(c.connectors.length, 2); a.equal(c.connectors[1].cable, 'coax');
  const svg = drawingMarkup(d); a.match(svg, /data-cable="coax"/); a.doesNotMatch(svg, /NaN|undefined|"fine"|"hair"|"tone"|"shade"/);
  a.throws(() => connect(d, { ...w, id: 'x', cable: 'rope' }));
});
test('a cable lies in the open, moves as a whole and is pulled to a port later', () => {
  let d = lay(bench(), { at: { x: 400, y: 40 } }, { at: { x: 550, y: 40 } }, 'power'); const w = d.connectors[0]; a.equal(looseEnds(d, w).length, 2); a.equal(tidyLines(d).connectors.length, 1, 'stays a cable');
  const m = moveCable(d, w, { x: 10, y: 20 }), p = portPosition(m, w.from); a.ok(Math.abs(p.x - 410) < .2 && Math.abs(p.y - 60) < .2);
  d = moveEnd(m, w.id, 'to', at(m, 'd', 'out'), id); a.equal(d.connectors[0].cable, 'power'); a.equal(looseEnds(d, d.connectors[0]), undefined); a.equal(d.shapes.length, 3);
});
test('cables make no joints with lines, and turn into a line and back', () => {
  let d = bench(); for (const q of ['p1', 'p2', 'p1']) d = lay(d, at(d, 'v', q), at(d, 'd', 'in')); a.deepEqual(junctions(d), []); a.equal(wireNear({ ...d, connectors: d.connectors.map(({ path, ...w }) => w) }, portPosition(d, d.connectors[0].from), 50), undefined);
  const w = d.connectors[0], plain = asCable(w, '', { ...CABLE_STYLE.power, strokeWidth: 2 }); a.equal('cable' in plain, false); a.equal(plain.path, 'curved'); a.equal(asCable({ ...plain, path: undefined }, 'power', plain.style).cable, 'power');
});
test('parts taken out of the library still open, and are no longer offered', () => {
  const gone = Object.keys(catalog).filter(k => catalog[k].retired); a.ok(gone.length && gone.every(k => !offered.includes(k) && symbols[k])); a.deepEqual(findSymbols(''), offered);
  for (const k of gone) { a.ok(!findSymbols(spec(k).name).includes(k), k); const d = part(emptyDrawing(), 's', k, 50, 50); a.deepEqual(parseDrawing(JSON.stringify(d)), d); }
  for (const k of ['dcprobe', 'dcprobe3', 'dcprobe6']) a.ok(findSymbols('dc probe').includes(k), k);
  a.deepEqual([1, 3, 6].map((v, i) => shapePorts({ kind: ['dcprobe', 'dcprobe3', 'dcprobe6'][i] }).filter(p => /^tip/.test(p.id)).length), [1, 3, 6]);
});
test('some parts grow in one direction, with ports still on whole steps', () => {
  for (const rotation of [0, 90]) for (const kind of ['resistor', 'inductor', 'coupled', 'choke', 'bend']) {
    const d = addShape(emptyDrawing(), { ...newShape('s', kind, { x: 100 * MM, y: 50 * MM }), label: '', rotation }), s = d.shapes[0], long = rotation ? { x: 0, y: 11.3 * MM } : { x: 11.3 * MM, y: 0 }, r = stretchShape(d, 's', 'e', long, MM).shapes[0];
    a.ok(Math.abs(r.height - s.height) < 1e-6, kind); a.ok(r.width > s.width + 9 * MM, kind);
    const wide = stretchShape(d, 's', 'se', rotation ? { x: -7.4 * MM, y: 11.3 * MM } : { x: 11.3 * MM, y: 7.4 * MM }, MM).shapes[0]; a.ok(wide.height > s.height + 5 * MM, kind);
    for (const q of [r, wide]) for (const p of shapePorts(q)) for (const v of [p.x * q.width, p.y * q.height]) a.ok(Math.abs(v / MM - Math.round(v / MM)) < 1e-6, `${kind} ${rotation}: ${v / MM}`);
  }
});
test('tones and thin lines follow the look of the part, also where shapes are taken apart', () => {
  const d = part(emptyDrawing(), 's', 'scope', 50, 50), s = d.shapes[0], look = { ...(s.style ?? {}), stroke: '#ff0000', textColor: '#000000', strokeWidth: 2, lineType: 'solid', fill: '#ffffff', opacity: 1, fontSize: 12 }, list = contoursOf({ ...s, style: look });
  a.ok(list.some(c => c.style?.strokeWidth === 1.1 && c.style.stroke === '#ff0000')); a.ok(list.some(c => c.style?.fill === '#ffecec')); a.ok(contoursOf({ ...s, style: { ...look, fill: 'none' } }).every(c => !c.style || c.style.fill === 'none'));
});
test('instruments have their sockets on the face, one where the real one has one; older ones keep both', () => {
  const ids = kind => shapePorts({ kind }).map(p => p.id); a.deepEqual([ids('sg'), ids('sa'), ids('pmeter'), ids('counter')], [['out'], ['in'], ['in'], ['in']]);
  for (const kind of ['vna', 'vna4', 'sa', 'sg', 'scope', 'awg', 'pmeter', 'psu', 'supply2', 'smu', 'dmm', 'lcr', 'counter', 'benchamp']) for (const p of shapePorts({ kind })) a.ok(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1, kind);
  for (const kind of ['spectrum', 'siggen']) { a.equal(ids(kind).length, 2); let d = part(part(emptyDrawing(), 'v', kind, 50, 30), 'd', 'dut', 120, 30); d = connect(d, { id: 'w', from: { shapeId: 'v', portId: ids(kind)[1] }, to: { shapeId: 'd', portId: 'in' } }); a.deepEqual(parseDrawing(JSON.stringify(d)), d); a.ok(!offered.includes(kind)); }
  // A cable and a line to a socket on the face lie over the instrument, any other line behind the parts.
  let d = part(part(emptyDrawing(), 'v', 'sg', 50, 30), 'd', 'dut', 120, 30); d = connect(d, { id: 'w', from: { shapeId: 'v', portId: 'out' }, to: { shapeId: 'd', portId: 'in' } }); const svg = drawingMarkup(d); a.ok(svg.indexOf('data-wire="w"') > svg.indexOf('data-shape="v"'));
  const { smartBends } = require(V + 'smart-route'), low1 = d.shapes[0].y + d.shapes[0].height, bends = smartBends(d, d.connectors[0]); a.ok(Math.max(...bends.map(q => q.y)) > low1 + 5, 'a line leaves the instrument before it turns');
  let e = part(part(emptyDrawing(), 'v', 'amplifier', 50, 30), 'd', 'dut', 120, 30); e = connect(e, { id: 'w', from: { shapeId: 'v', portId: 'out' }, to: { shapeId: 'd', portId: 'in' } }); const low = drawingMarkup(e); a.ok(low.indexOf('data-wire="w"') < low.indexOf('data-shape="v"'));
});
