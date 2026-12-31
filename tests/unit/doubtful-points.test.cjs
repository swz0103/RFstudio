const test = require('node:test'), assert = require('node:assert/strict'), at = p => require('../../build/packages/' + p);
const { renderCurve } = at('chart/curve-render'), { renderUnder } = at('chart/extras'), { runCalibration, outcomeNetwork } = at('calibration/workflow'), { ownParsed } = at('model/parsed-ownership'), { resolveCurves } = at('app/resolve-plot'), { parseSource } = at('parsers/dispatch'), { writeTouchstone } = at('project/touchstone-writer');
const plain = s => s.replaceAll('.0000', ''), paths = s => [...plain(s).matchAll(/<path d="([^"]*)"([^>]*)>/g)].map(m => [m[1], m[2].includes('data-doubtful')]), draw = (count, doubt, frame = undefined) => paths(renderCurve(Array.from({ length: count }, (_, x) => ({ x, y: 1 })), {}, '#112233', x => x, y => y, frame, doubt));

test('doubtful points leave the solid line and join it by a dashed one; a hole breaks both', () => {
  assert.equal(draw(5).length, 1); assert.deepEqual(draw(6, { pale: Uint8Array.of(0, 0, 1, 1, 0, 0), breaks: [5] }), [['M0 1L1 1M4 1M5 1', false], ['M1 1L2 1L3 1L4 1', true]]);
  assert.deepEqual(draw(4, { pale: Uint8Array.of(1, 1, 1, 1), breaks: [2] }), [['', false], ['M0 1L1 1M2 1L3 1', true]]);
  const [solid, pale] = draw(9000, { pale: Uint8Array.from({ length: 9000 }, (_, k) => k >= 3000 && k < 4000 ? 1 : 0), breaks: [] }, { left: 0, right: 9000 }); assert.equal(solid[0].match(/M/g).length, 2); assert.ok(!/(M|L)3[1-9]\d\d /.test(solid[0])); assert.equal(pale[0].match(/M/g).length, 1);
});
test('numbers handed on as a table leave doubtful points empty', () => {
  const { figureTable } = at('chart/figure-table'); assert.equal(figureTable([{ id: 'a', name: 'S11', color: '', xLabel: 'f', points: [{ x: 1, y: 5 }, { x: 2, y: 6 }], doubt: { pale: Uint8Array.of(0, 1), breaks: [] } }]).text, '"f","S11"\n1,5\n2,\n');
});
test('an error band reaches further down than up, to the frame when the error is as large as the value', () => {
  const c = { id: 'a', name: '', color: '', errorShow: 'band', points: [{ x: 0, y: -20 }, { x: 1, y: -20 }], err: [3, 3], errLow: [5, Infinity] };
  assert.match(plain(renderUnder(c, [c], '#000000', x => x, y => -y, { left: 0, right: 1, top: 0, bottom: 100 })), /M0 17L1 17L1 100L0 25Z/);
});
test('calibration, file, project and chart carry the same verdict for every point', async () => {
  let id = 0; const hz = Float64Array.from({ length: 30 }, (_, k) => (k + 1) * 1e9), net = (ports, f) => ({ ports, waveDef: 'power', freqHz: hz, data: Float64Array.from([...hz].flatMap(f)), mask: new Uint8Array(30 * ports * ports).fill(1), z0: Array.from({ length: ports }, () => ({ re: 50, im: 0 })), sourceId: 'n' + ++id });
  // 5 mm of line: a half wave near 30 GHz·mm / 5 mm, where nothing can be solved or the error grows.
  const line = mm => net(2, f => { const p = -2 * Math.PI * f * mm * 1e-3 / 299792458, c = Math.cos(p), s = Math.sin(p); return [0, 0, c, s, c, s, 0, 0]; }), pick = network => ({ network, ports: [0, 1] }), reflect = () => ({ network: net(1, () => [-1, 0]), ports: [0] });
  const o = await runCalibration({ method: 'trl', dut: pick(line(2)), lines: [{ lengthM: 0, picks: [pick(line(0))] }, { lengthM: .005, picks: [pick(line(5))] }], reflect: [[reflect(), reflect()]], reflectKind: 'short', plane: 'thru-midpoint', permittivity: 1 });
  const weak = o.rows.filter(r => r.weak).length, lost = o.rows.filter(r => 'reason' in r).length; assert.ok(weak > 0, 'close to a half wave the error is larger');
  const n = outcomeNetwork(o); assert.equal(n.freqHz.length, 30 - lost); assert.equal([...n.quality].filter(q => q === 1).length, weak); assert.equal(n.gaps.length > 0, lost > 0);
  const marked = { ...n, quality: Uint8Array.from(n.quality, (q, k) => k === 7 ? 2 : q) }, parsed = ownParsed(parseSource('dut.s2p', new TextEncoder().encode(writeTouchstone(marked)))); assert.deepEqual([...parsed.net.quality], [...marked.quality]);
  const trace = (id, more = {}) => ({ id, sourceId: 's', param: '1,0', mode: 'db', name: id, color: '#112233', ...more }), [c, d] = resolveCurves({ id: 'p', title: '', kind: 'xy', grid: 'z', markers: [], traces: [trace('a'), trace('b', { derivation: { op: 'sub', a: { sourceId: 's', param: '1,0', mode: 'db' }, b: { sourceId: 's', param: '0,1', mode: 'db' } } })] }, () => parsed);
  for (const q of [c, d]) assert.deepEqual([...q.doubt.pale].flatMap((v, k) => v ? [k] : []), [7]);
});
