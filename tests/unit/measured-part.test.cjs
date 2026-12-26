const test = require('node:test'), assert = require('node:assert/strict'), root = '../../build/packages/';
const { mountOf, matchWithParts, gainAt, partValue } = require(root + 'rf-tools/measured-part'), { synthesizeLMatch, finiteQMatchPower } = require(root + 'rf-core/l-match'), { parseTouchstone } = require(root + 'parsers/touchstone');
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
      const parts = [q.series, q.shunt].map(e => { const net = file(part(e, e.kind === 'L' ? 30 : 80), how), mount = mountOf(net); assert.equal(mount, how); return { net, mount }; });
      const got = matchWithParts(both, parts, load, hz, 50);
      near(got.reflection, want.reflection, 1e-9, how + ' reflection'); near(got.toLoad, want.transducerGain, 1e-9, how + ' power');
      const v = partValue(parts[0], 'series', hz); assert.equal(v.kind, q.series.kind); near(v.value / q.series.value, 1, 1e-9, 'value'); near(v.q, q.series.kind === 'L' ? 30 : 80, 1e-6, 'Q');
    }
    // One measured part and one with a constant Q.
    near(matchWithParts(both, [{ net: file(part(q.series, q.series.kind === 'L' ? 30 : 80), 'series'), mount: 'series' }], load, hz, 50, 30, 80).toLoad, want.transducerGain, 1e-9, 'mixed');
  }
});
test('nothing is made up outside the file, in a stretch without a result, or from a doubtful point', () => {
  const q = synthesizeLMatch(50, load, hz)[0], both = { first: q, second: { ...q, series: none, shunt: none } }, net = file(part(q.series, 30), 'series'), at = (n, f) => matchWithParts(both, [{ net: n, mount: 'series' }], load, f, 50);
  assert.equal(at(net, 6e9), undefined); assert.equal(at(net, 1e7), undefined); assert.ok(at(net, 2.42e9));
  assert.equal(at({ ...net, gaps: [[2.41e9, 2.43e9]] }, 2.42e9), undefined);
  const quality = new Uint8Array(freq.length); quality[47] = 2; assert.equal(at({ ...net, quality }, 2.42e9), undefined); assert.equal(gainAt({ ...net, quality }, 2.4e9), undefined);
});
test('gain between two points follows the decibels, and a part without transmission has none', () => {
  const n = parseTouchstone('g.s2p', '# GHz S RI R 50\n1 0 0 10 0 0 0 0 0\n2 0 0 0 1 0 0 0 0\n3 0 0 0 0 0 0 0 0');
  near(gainAt(n, 1e9), 20, 1e-12, 'at a point'); near(gainAt(n, 1.5e9), 10, 1e-12, 'between'); assert.equal(gainAt(n, 3e9), undefined); assert.equal(gainAt(n, 4e9), undefined);
});
