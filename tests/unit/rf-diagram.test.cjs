const test = require('node:test');
const assert = require('node:assert/strict');
const { moveShape } = require('../support/drawing-tools.cjs');
const D = require('../../build/packages/rf-visio/drawing.js');
const { catalog, findSymbols, GROUPS, spec } = require('../../build/packages/rf-visio/symbols.js');
const { smartBends, refreshSmart, moveWirePiece } = require('../../build/packages/rf-visio/smart-route.js');
const J = require('../../build/packages/rf-visio/join.js');
const { findChain } = require('../../build/packages/rf-visio/chain.js');
const { findText, replaceText, pickLook, paintLook, paramText } = require('../../build/packages/rf-visio/text.js');
const { drawingBox, exportSvg, wireHops, caption, stretchGlyph } = require('../../build/packages/rf-visio/svg.js');
const {bookOf,parseDrawingBook}=require('../../build/packages/rf-visio/book.js');
const { parseDrawing } = require('../../build/packages/rf-visio/editor.js');
const { packBinary, unpackProject } = require('../../build/packages/project/binary.js');
const { chainResult, writeLevels, chainRows } = require('../../build/apps/web/diagram/chain.js');

const draw = (...parts) => parts.reduce((d, [id, kind, x, y, more = {}]) => D.addShape(d, { id, kind, x, y, width: spec(kind).width, height: spec(kind).height, label: spec(kind).name, ...more }), D.emptyDrawing());
const MM = 96 / 25.4;
const e = (shapeId, portId) => ({ shapeId, portId });

test('every part has a Chinese name, a known group and ports on its edge, or for an instrument on its face', () => {
  assert.ok(Object.keys(catalog).length >= 120);
  for (const [k, c] of Object.entries(catalog)) {
    assert.ok(GROUPS.includes(c.group), k); assert.ok(c.name, k);
    for (const p of c.ports) assert.ok(p.x === 0 || p.x === 1 || p.y === 0 || p.y === 1 || c.group === '儀器' && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1, `${k} ${p.id}`);
    for (const [a, b] of c.through ?? []) assert.ok(c.ports.some(p => p.id === a) && c.ports.some(p => p.id === b), k);
  }
  assert.equal(findSymbols('LNA')[0], 'lna'); assert.equal(findSymbols('混頻')[0], 'mixer', 'the name counts more than the description'); assert.ok(findSymbols('氮化鎵').includes('ganhemt')); assert.ok(findSymbols('微帶線').includes('tline'));
});

test('a HEMT gate is one bar on the channel, a MOSFET gate is insulated', () => {
  // Upright strokes left of the drain lead: the bars of the gate and the channel.
  const bars = k => new Set([...spec(k).glyph.matchAll(/M([\d.]+) [\d.]+V/g)].map(m => +m[1]).filter(x => x < 60)).size;
  for (const k of ['ganhemt', 'phemt', 'dualgate', 'cascode']) assert.equal(bars(k), 1, k);
  for (const k of ['nmos', 'pmos']) assert.equal(bars(k), 2, k);
});

test('automatic wires never slant, double back or run through their own parts', () => {
  for (const ra of [0, 90, 180, 270]) for (const rb of [0, 90, 180, 270]) for (const dx of [-300, -130, 0, 3, 130, 300]) for (const dy of [-300, -130, 0, 3, 130, 300]) {
    if (Math.abs(dx) < 90 && Math.abs(dy) < 90) continue;
    const d = draw(['a', 'amplifier', 500, 500, { rotation: ra }], ['b', 'amplifier', 500 + dx, 500 + dy, { rotation: rb }]), w = { id: 'w', from: e('a', 'out'), to: e('b', 'in') };
    const p = [D.portPosition(d, w.from), ...smartBends(d, w), D.portPosition(d, w.to)], at = `${ra} ${rb} ${dx} ${dy}`;
    for (let i = 1; i < p.length; i++) {
      const u = p[i - 1], v = p[i]; assert.ok(Math.abs(u.x - v.x) < 1e-6 || Math.abs(u.y - v.y) < 1e-6, at);
      for (const s of d.shapes) assert.ok(!(Math.max(u.x, v.x) > s.x + .5 && Math.min(u.x, v.x) < s.x + s.width - .5 && Math.max(u.y, v.y) > s.y + .5 && Math.min(u.y, v.y) < s.y + s.height - .5), 'through ' + s.id + ' at ' + at);
      if (i > 1) assert.ok((v.x - u.x) * (u.x - p[i - 2].x) >= -1e-9 && (v.y - u.y) * (u.y - p[i - 2].y) >= -1e-9, 'back at ' + at);
    }
  }
});

test('only wires of moved parts, or wires now blocked, are laid again; a hand-laid piece stays by hand', () => {
  let d = draw(['a', 'amplifier', 0, 0], ['b', 'filter', 200, 0], ['c', 'amplifier', 0, 300], ['f', 'filter', 200, 340]);
  d = J.autoWire(d, 'w1', e('a', 'out'), e('b', 'in')); d = J.autoWire(d, 'w2', e('c', 'out'), e('f', 'in'));
  const moved = refreshSmart(d, moveShape(d, 'b', 220, 80)); assert.notDeepEqual(moved.connectors[0].bends, d.connectors[0].bends); assert.equal(moved.connectors[1], d.connectors[1]);
  const hand = moveWirePiece(d, 'w2', 2, { x: 20, y: 0 }); assert.equal(hand.connectors[1].autoRouteClearance, undefined); assert.equal(hand.connectors[1].bends[0].x, d.connectors[1].bends[0].x + 20);
});

test('a part let go close to a free facing port is wired where it stands; one a little further away is not', () => {
  const base = draw(['a', 'lna', 0, 0], ['b', 'filter', 0, 0]), out = D.portPosition(base, e('a', 'out')), into = D.portPosition(base, e('b', 'in')), put = (gap, off = 0) => moveShape(base, 'b', out.x - into.x + gap * MM, out.y - into.y + off * MM);
  const near = put(5, .8), j = J.findJoin(near, ['b']); assert.ok(j);
  const d = J.applyJoin(near, ['b'], j, 'w'), gap = D.portPosition(d, e('b', 'in')).x - out.x; assert.ok(Math.abs(gap - 5 * MM) < 1e-9, 'not pushed away'); assert.equal(D.portPosition(d, e('b', 'in')).y, out.y); assert.deepEqual([d.connectors[0].from, d.connectors[0].to], [e('a', 'out'), e('b', 'in')]);
  assert.equal(J.findJoin(d, ['b']), undefined, 'already wired'); for (const [g, o] of [[14, 0], [5, 3], [.2, 0]]) assert.equal(J.findJoin(put(g, o), ['b']), undefined, `${g} ${o}`);
});

test('a part dropped on a wire goes into it where it was dropped, and nothing else moves', () => {
  const make = far => { const d = J.autoWire(draw(['a', 'lna', 0, 0], ['c', 'mixer', far, 0]), 'w', e('a', 'out'), e('c', 'in')); return D.addShape(d, draw(['b', 'attenuator', 100, 6]).shapes[0]); }, base = make(260);
  assert.equal(J.findSplice(base, 'b', 14), 'w'); const d = J.applySplice(base, 'b', 'w', 'n'), at = id => d.shapes.find(s => s.id === id), was = id => base.shapes.find(s => s.id === id);
  assert.equal(d.connectors.length, 2); assert.deepEqual([at('a'), at('c')], [was('a'), was('c')]); assert.equal(at('b').x, 100); assert.equal(D.portPosition(d, e('b', 'in')).y, D.portPosition(d, e('a', 'out')).y);
  assert.equal(J.findSplice(make(80), 'b', 14), undefined, 'the wire ends before it');
});

test('the next part is placed in front of a port, turned if needed', () => {
  const d = J.attachNext(draw(['a', 'pa', 0, 0]), e('a', 'out'), 'antenna', ['b', 'w']), s = d.shapes[1]; assert.equal(s.rotation, 90); assert.ok(Math.abs(D.portPosition(d, e('b', d.connectors[0].to.portId)).y - D.portPosition(d, e('a', 'out')).y) < .001);
  const up = draw(['a', 'antenna', 0, 0]), port = D.portPosition(up, e('a', 'in'));
  for (const [kind, way] of [['lna', 1], ['bandpass', 1], ['pa', -1]]) { const n = J.attachNext(up, e('a', 'in'), kind, ['b', 'w']), at = p => D.portPosition(n, e('b', p)), near = at(way > 0 ? 'in' : 'out'), far = at(way > 0 ? 'out' : 'in'); assert.ok((far.x - near.x) * way > 0 && near.y === far.y && (near.x - port.x) * way > 0, kind + ' lies flat beside the antenna'); assert.deepEqual([n.connectors[0].from.portId, n.connectors[0].to.portId], way > 0 ? ['in', 'in'] : ['out', 'in']); }
  const back = J.attachNext(draw(['a', 'pa', 300, 0]), e('a', 'in'), 'lna', ['b', 'w']); assert.deepEqual(back.connectors[0].from, e('b', 'out')); assert.ok(back.shapes[1].x < 300);
});

test('chain: gain and noise follow Friis, missing numbers are named and never invented', () => {
  let d = draw(['s', 'antenna', 0, 0], ['a', 'lna', 130, 0, { params: { gainDb: 20, nfDb: 1 } }], ['f', 'bandpass', 260, 0, { params: { gainDb: -3 } }], ['m', 'mixer', 390, 0, { params: { gainDb: -7, nfDb: 8 } }]);
  d = J.autoWire(d, 'w0', e('s', D.shapePorts(d.shapes[0])[0].id), e('a', 'in')); d = J.autoWire(d, 'w1', e('a', 'out'), e('f', 'in')); d = J.autoWire(d, 'w2', e('f', 'out'), e('m', 'in'));
  const r = chainResult(d, []), F = v => 10 ** (v / 10), f = F(1) + (F(3) - 1) / F(20) + (F(8) - 1) / F(17);
  assert.deepEqual(r.missing, []); assert.ok(Math.abs(r.gainDb - 10) < 1e-9); assert.ok(Math.abs(r.nfDb - 10 * Math.log10(f)) < 1e-9);
  const levels = writeLevels(d, r.chain, -50); assert.deepEqual(levels.connectors.map(w => w.label), ['−50.0 dBm', '−30.0 dBm', '−33.0 dBm']);
  assert.deepEqual(chainRows(r.chain)[1], { name: '帶通濾波器', gain: '-3', nf: '3', oip3: '' });
  // What limits only the linearity is a stage too, and a part beside the chain is named.
  const more = draw(['p', 'lna', 0, 0, { params: { gainDb: 10, nfDb: 1 } }], ['l', 'bandpass', 130, 0, { params: { gainDb: 0, nfDb: 0, oip3Dbm: 20 } }], ['x', 'pa', 130, 200, { params: { gainDb: 30, nfDb: 5 }, label: 'PA2' }]), lone = chainResult(J.autoWire(more, 'w', e('p', 'out'), e('l', 'in')), []);
  assert.equal(chainRows(lone.chain).length, 2); assert.equal(chainRows(lone.chain)[1].oip3, '20'); assert.deepEqual(lone.chain.others, ['PA2']); assert.deepEqual(r.chain.others, []);
  const bare = D.setParams(d, ['a'], { gainDb: undefined, nfDb: undefined }), q = chainResult(bare, []); assert.deepEqual(q.missing, ['低雜訊放大器']); assert.equal(q.gainDb, undefined); assert.equal(q.nfDb, undefined); assert.throws(() => writeLevels(bare, q.chain, 0), /低雜訊放大器/);
  assert.equal(findChain(draw(['r', 'rectangle', 0, 0])), undefined);
});

test('wires bridge over wires they do not belong to, and not over their own junction', () => {
  let d = draw(['a', 'lna', 0, 100], ['b', 'filter', 300, 100], ['c', 'inductor', 150, 0, { rotation: 90 }], ['g', 'ground', 160, 260]);
  d = J.autoWire(d, 'w', e('a', 'out'), e('b', 'in')); d = D.connect(d, { id: 'v', from: e('a', 'in'), to: e('b', 'out'), bends: [{ x: -20, y: 130 }, { x: -20, y: 60 }, { x: 200, y: 60 }, { x: 200, y: 200 }, { x: 380, y: 200 }, { x: 380, y: 130 }] });
  const hops = wireHops(d); assert.deepEqual([...hops.keys()], ['w']); assert.equal(hops.get('w')[0].x, 200); assert.match(exportSvg(d, drawingBox(d, 10)), /A5 5 0 0 1/);
  let t = draw(['n', 'node', 200, 126], ['a', 'lna', 0, 100], ['b', 'filter', 300, 100], ['g', 'ground', 184, 260]); t = J.autoWire(t, '1', e('a', 'out'), e('n', 'in')); t = J.autoWire(t, '2', e('n', 'out'), e('b', 'in')); t = J.autoWire(t, '3', e('n', 'bottom'), e('g', D.shapePorts(t.shapes[3])[0].id)); assert.equal(wireHops(t).size, 0);
});

test('names stand clear of the ports and the picture holds all of them', () => {
  for (const k of Object.keys(catalog)) {
    const d = draw(['a', k, 100, 100, { params: { gainDb: 12, nfDb: 2, oip3Dbm: 30, freqGHz: 2.4 } }]), s = d.shapes[0], c = caption(s), b = drawingBox(d);
    for (const l of c.lines) assert.ok(l.y <= b.y + b.height + 1e-9 && l.y - l.size >= b.y - 1e-9, k);
    if (!['annotation', 'block', 'rectangle', 'ellipse'].includes(k)) for (const p of D.shapePorts(s)) { const q = D.transformPoint(s, p.x * s.width, p.y * s.height); assert.ok(!(q.x > c.box.x && q.x < c.box.x + c.box.width && q.y > c.box.y && q.y < c.box.y + c.box.height), `${k} ${p.id}`); }
  }
  assert.equal(stretchGlyph('<path d="M0 50H100A10 20 0 0 1 50 0"/>', 2, .5), '<path d="M0 25H200A20 10 0 0 1 100 0"/>');
  assert.equal(paramText({ gainDb: -3, freqGHz: .915, value: 'X1' }), 'X1 · 915 MHz · −3 dB');
});

test('find, replace and paint leave locked parts alone', () => {
  let d = draw(['a', 'lna', 0, 0, { label: 'Stage 1' }], ['b', 'pa', 130, 0, { label: 'stage 2', locked: true }]); d = J.autoWire(d, 'w', e('a', 'out'), e('b', 'in')); d = D.labelWire(d, 'w', 'stage link');
  assert.equal(findText(d, 'STAGE').length, 3); const r = replaceText(d, 'stage', '$1级'); assert.equal(r.count, 2); assert.deepEqual([r.drawing.shapes[0].label, r.drawing.shapes[1].label, r.drawing.connectors[0].label], ['$1级 1', 'stage 2', '$1级 link']);
  const styled = D.styleShapes(d, ['a'], { stroke: '#ff0000', strokeWidth: 3 }), look = pickLook(styled, { kind: 'shape', id: 'a' }), painted = paintLook(styled, look, [{ kind: 'shape', id: 'b' }, { kind: 'wire', id: 'w' }]);
  assert.equal(painted.shapes[1], styled.shapes[1]); assert.equal(painted.connectors[0].style.stroke, '#ff0000');
});

test('numbers, links and pictures survive a file and are checked when read', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=', d = D.linkPlot(D.setParams(draw(['a', 'lna', 0, 0], ['i', 'image', 100, 0, { image: png }]), ['a'], { gainDb: 15, value: 'X' }), ['a'], 'p1');
  assert.deepEqual(parseDrawing(JSON.stringify(d)), d); const change = f => { const c = structuredClone(d); f(c); return () => parseDrawing(JSON.stringify(c)); };
  assert.throws(change(c => { c.shapes[0].params.gainDb = 'x'; })); assert.throws(change(c => { c.shapes[1].image = 'https://example.com/a.png'; })); assert.throws(change(c => { c.shapes[1].image = 'data:image/svg+xml;base64,AAAA'; })); assert.throws(change(c => { c.shapes[0].kind = 'constructor'; }));
});

test('books are written in the lowest version that says everything', () => {
  const plain = draw(['a', 'amplifier', 0, 0]), rich = draw(['a', 'phemt', 0, 0]); assert.equal(bookOf([{ id: 'p', name: 'P', drawing: plain }], 'p').version, 2); const book = bookOf([{ id: 'p', name: 'P', drawing: rich }], 'p'); assert.equal(book.version, 3); assert.deepEqual(parseDrawingBook(JSON.stringify(book)), book);
});

test('a project keeps its diagrams in format 6; without diagrams its format does not change', async () => {
  const book = bookOf([{ id: 'p', name: '接收機', drawing: draw(['a', 'ganhemt', 0, 0]) }], 'p'), back = await unpackProject(await packBinary([], [], null, undefined, undefined, book)); assert.deepEqual(back.diagram, book);
  const text = async blob => Buffer.from(await blob.arrayBuffer()).toString('latin1'), full = await text(await packBinary([], [], null, undefined, undefined, book)), none = await text(await packBinary([], [], null)), blank = await text(await packBinary([], [], null, undefined, undefined, bookOf([{ id: 'p', name: 'P', drawing: D.emptyDrawing() }], 'p')));
  assert.match(full, /"version":6/); assert.doesNotMatch(none, /"version":6|diagram/); assert.doesNotMatch(blank, /diagram/);
});
