const test = require('node:test'), assert = require('node:assert/strict'), root = '../../build/packages/';
const { matchWithParts, gainAt, partValue } = require(root + 'rf-tools/measured-part'), { synthesizeLMatch, finiteQMatchPower } = require(root + 'rf-core/l-match'), { parseTouchstone } = require(root + 'parsers/touchstone'), { mounting } = require(root + 'rf-core/component-model');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`), C = (re, im = 0) => ({ re, im }), mul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re), div = (a, b) => { const d = b.re ** 2 + b.im ** 2; return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
const freq = Array.from({ length: 101 }, (_, k) => (k + 1) * 5e7), text = v => `${v.re} ${v.im}`;
/** Files of one impedance: across the two ports, to ground from a through line, or alone. */
const file = (z, how, f = freq) => parseTouchstone('part.s' + (how === 'one' ? 1 : 2) + 'p', '# Hz S RI R 50\n' + f.map(x => {
  const v = z(x), [r, t] = how === 'series' ? [div(v, C(v.re + 100, v.im)), div(C(100), C(v.re + 100, v.im))] : how === 'shunt' ? [div(C(-50), C(2 * v.re + 50, 2 * v.im)), div(C(2 * v.re, 2 * v.im), C(2 * v.re + 50, 2 * v.im))] : [div(C(v.re - 50, v.im), C(v.re + 50, v.im))];
  return [x, text(r), ...(t ? [text(t), text(t), text(r)] : [])].join(' ');
}).join('\n'));
const none = { kind: 'none', value: 0 }, load = C(25, 10), hz = 2.4e9, w = x => 2 * Math.PI * x;
const part = (e, Q) => x => { const X = e.kind === 'L' ? w(x) * e.value : -1 / (w(x) * e.value); return C(Math.abs(X) / Q, X); };

test('a measured part behaves in the circuit as the same part with that Q, however it was measured', () => {
  for (const q of synthesizeLMatch(50, load, hz)) {
    const both = { first: q, second: { ...q, series: none, shunt: none } }, want = finiteQMatchPower([q], load, hz, 50, 30, 80);
    for (const how of ['series', 'shunt', 'one']) {
      const parts = [q.series, q.shunt].map(e => { const net = file(part(e, e.kind === 'L' ? 30 : 80), how), found = mounting(net); assert.deepEqual(found, { mount: how, lead: 0 }); return { net, ...found }; });
      const got = matchWithParts(both, parts, load, hz, 50);
      near(got.reflection, want.reflection, 1e-9, how + ' reflection'); near(got.toLoad, want.transducerGain, 1e-9, how + ' power');
      const v = partValue(parts[0], 'series', hz); assert.equal(v.kind, q.series.kind); near(v.value / q.series.value, 1, 1e-9, 'value'); near(v.q, q.series.kind === 'L' ? 30 : 80, 1e-6, 'Q');
    }
    // One measured part and one with a constant Q.
    near(matchWithParts(both, [{ net: file(part(q.series, q.series.kind === 'L' ? 30 : 80), 'series'), mount: 'series', lead: 0 }], load, hz, 50, 30, 80).toLoad, want.transducerGain, 1e-9, 'mixed');
  }
});
/** The same file with a line of some delay at either end. */
const withLine = (net, seconds) => { const data = new Float64Array(net.data); net.freqHz.forEach((f, k) => { const a = 4 * Math.PI * f * seconds, c = Math.cos(a), s = Math.sin(a); for (let i = 8 * k; i < 8 * k + 8; i += 2) { const x = net.data[i], y = net.data[i + 1]; data[i] = x * c + y * s; data[i + 1] = y * c - x * s; } }); return { ...net, data }; };
test('a line before and behind the part neither hides how it was measured nor changes the match', () => {
  const q = synthesizeLMatch(50, load, hz)[0], both = { first: q, second: { ...q, series: none, shunt: none } }, Q = q.series.kind === 'L' ? 30 : 80, z = part(q.series, Q), want = matchWithParts(both, [{ net: file(z, 'series'), mount: 'series', lead: 0 }], load, hz, 50);
  for (const how of ['series', 'shunt']) for (const ps of [5, 20, 60]) { const m = mounting(withLine(file(z, how), ps * 1e-12)); assert.equal(m.mount, how, ps + ' ps ' + how); near(m.lead, 2 * ps * 1e-12, 1e-16, 'line'); }
  const net = withLine(file(z, 'shunt'), 2e-11), m = mounting(net), got = matchWithParts(both, [{ net, ...m }], load, hz, 50), v = partValue({ net, ...m }, 'shunt', hz);
  near(got.reflection, want.reflection, 1e-4, 'reflection'); near(got.toLoad, want.toLoad, 1e-4, 'power'); near(v.value / q.series.value, 1, 1e-4, 'value'); near(v.q / Q, 1, 1e-3, 'Q');
  // The line taken for part of the component is another component.
  assert.ok(Math.abs(matchWithParts(both, [{ net, mount: 'shunt', lead: 0 }], load, hz, 50).reflection - want.reflection) > .05);
});
test('pads that take over at high frequencies do not hide how the part was measured', () => {
  // 100 pF and 0.3 nH in line between two pads of 0.2 pF, up to 20 GHz: I = (A + B/Z0 + C·Z0 + D), two over it is S21.
  const rows = Array.from({ length: 100 }, (_, k) => {
    const x = (k + 1) * 2e8, z = C(.2, w(x) * 3e-10 - 1 / (w(x) * 1e-10)), y = C(0, w(x) * 2e-13), a = C(1 - y.im * z.im, y.im * z.re), both = mul(y, C(1 + a.re, a.im));
    const sum = C(2 * a.re + z.re / 50 + 50 * both.re, 2 * a.im + z.im / 50 + 50 * both.im), r = div(C(z.re / 50 - 50 * both.re, z.im / 50 - 50 * both.im), sum), t = div(C(2), sum);
    return [x, text(r), text(t), text(t), text(r)].join(' ');
  });
  assert.equal(mounting(parseTouchstone('pads.s2p', '# Hz S RI R 50\n' + rows.join('\n'))).mount, 'series');
});
test('a part with a negative resistance has no Q', () => {
  const net = file(f => C(-.4, 2 * Math.PI * f * 3e-9), 'series'), m = { net, ...mounting(net) }, v = partValue(m, 'series', 1e9);
  assert.equal(v.kind, 'L'); near(v.value * 1e9, 3, 1e-9, 'value'); assert.ok(Number.isNaN(v.q));
});
test('nothing is made up outside the file, in a stretch without a result, or from a doubtful point', () => {
  const q = synthesizeLMatch(50, load, hz)[0], both = { first: q, second: { ...q, series: none, shunt: none } }, net = file(part(q.series, 30), 'series'), at = (n, f) => matchWithParts(both, [{ net: n, mount: 'series', lead: 0 }], load, f, 50);
  assert.equal(at(net, 6e9), undefined); assert.equal(at(net, 1e7), undefined); assert.ok(at(net, 2.42e9));
  assert.equal(at({ ...net, gaps: [[2.41e9, 2.43e9]] }, 2.42e9), undefined);
  const quality = new Uint8Array(freq.length); quality[47] = 2; assert.equal(at({ ...net, quality }, 2.42e9), undefined); assert.equal(gainAt({ ...net, quality }, 2.4e9), undefined);
});
test('gain between two points follows the decibels, and a part without transmission has none', () => {
  const n = parseTouchstone('g.s2p', '# GHz S RI R 50\n1 0 0 10 0 0 0 0 0\n2 0 0 0 1 0 0 0 0\n3 0 0 0 0 0 0 0 0');
  near(gainAt(n, 1e9), 20, 1e-12, 'at a point'); near(gainAt(n, 1.5e9), 10, 1e-12, 'between'); assert.equal(gainAt(n, 3e9), undefined); assert.equal(gainAt(n, 4e9), undefined);
});
