const test = require('node:test'), assert = require('node:assert/strict'), at = p => require('../../build/packages/' + p);
const { cascade } = at('rf-tools/budget'), { noiseCircle, noiseFactorAt, gainCircle, availableGain, topGain } = at('rf-tools/circles'), { lineOf, widthFor } = at('rf-tools/line-size');
const { judge } = at('rf-tools/limits'), { filterMetrics } = at('rf-tools/filter-metrics'), { componentModel } = at('rf-tools/component-model'), { parseTouchstone, readNoise } = at('parsers/touchstone');
const ref = require('../fixtures/rf-tools/reference.json'), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m ?? ''} ${a} vs ${b}`), db = x => 10 * Math.log10(x);
const net = (rows, ports = 2, z = 50) => ({ ports, waveDef: 'power', freqHz: Float64Array.from(rows, r => r[0]), data: Float64Array.from(rows.flatMap(r => r.slice(1))), mask: new Uint8Array(rows.length * ports * ports).fill(1), z0: Array.from({ length: ports }, () => ({ re: z, im: 0 })), sourceId: 'x' });

test('line sizes equal scikit-rf, and the width search is the inverse', () => {
  for (const m of ref.micro) { const s = { kind: 'microstrip', height: m.h, er: m.er, thickness: m.t, gap: 0 }, r = lineOf(s, m.w); near(r.z0, m.z0, 1e-6 * m.z0, 'Z0'); near(r.eeff, m.eeff, 1e-6 * m.eeff, 'eeff'); near(widthFor(s, r.z0), m.w, 1e-9); }
  for (const m of ref.cpwg) { const r = lineOf({ kind: 'cpwg', height: m.h, er: m.er, thickness: 0, gap: m.gap }, m.w); near(r.z0, m.z0, 1e-9 * m.z0, 'cpwg Z0'); near(r.eeff, m.eeff, 1e-9 * m.eeff); }
  // Exact zero-thickness stripline: Z0·√εr = 30π·K(k')/K(k), k = tanh(πw/2b); Wheeler is within 0.5 %.
  const K = k => { let a = 1, b = Math.sqrt(1 - k * k); for (let i = 0; i < 30; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)]; return Math.PI / 2 / a; };
  for (const w of [.1, .4, 1, 2.5]) { const k = Math.tanh(Math.PI * w / 2); near(lineOf({ kind: 'stripline', height: 1, er: 4, thickness: 0, gap: 0 }, w).z0, 15 * Math.PI * K(Math.sqrt(1 - k * k)) / K(k), .3, 'stripline'); }
  assert.equal(widthFor({ kind: 'microstrip', height: 1, er: 4, thickness: 0, gap: 0 }, 900), undefined); assert.throws(() => lineOf({ kind: 'microstrip', height: 1, er: .5, thickness: 0, gap: 0 }, 1));
});
test('noise and gain circles', () => {
  for (const a of ref.amps) {
    const c = ([re, im]) => ({ re, im }), s = a.s.map(r => r.map(c)), n = { freqHz: 1e9, fminDb: a.fmin, gopt: c(a.gopt), rn: a.rn }, t = topGain(s);
    near(t.k, a.k, 1e-9); near(t.db, t.stable ? a.mag : a.msg, 1e-9); assert.equal(t.stable, a.k > 1 && a.delta < 1);
    near(db(noiseFactorAt(n, c(a.probe))), a.nf, 1e-9); near(db(availableGain(s, c(a.probe))), a.ga, 1e-9);
    for (const more of [.2, .5, 1.5]) { const q = noiseCircle(n, a.fmin + more), g = gainCircle(s, t.db - more); for (let i = 0; i < 12; i++) { const on = (z, r = z.radius) => ({ re: z.center.re + r * Math.cos(i * .52), im: z.center.im + r * Math.sin(i * .52) }), p = on(q), v = on(g); if (Math.hypot(p.re, p.im) < .999) near(db(noiseFactorAt(n, p)), a.fmin + more, 1e-9); if (Math.hypot(v.re, v.im) < .999) near(db(availableGain(s, v)), t.db - more, 1e-9); } }
    assert.equal(noiseCircle(n, a.fmin - .1), undefined);
  }
  assert.ok(ref.amps.some(a => a.k > 1) && ref.amps.some(a => a.k < 1), 'both a stable and an unstable device');
});
test('cascade follows Friis and the intercept sum', () => {
  const r = cascade([{ name: 'a', gainDb: 20, nfDb: 2, oip3Dbm: 30 }, { name: 'b', gainDb: -7, nfDb: 7, oip3Dbm: 10 }], 1e6);
  near(r.rows[1].nfDb, db(10 ** .2 + (10 ** .7 - 1) / 100), 1e-12); near(r.rows[1].gainDb, 13, 1e-12); near(r.rows[1].iip3Dbm, -db(10 ** -1 + 100 / 10 ** 1.7), 1e-12);
  near(r.floorDbm, -173.975 + 60 + r.rows[1].nfDb, .01); near(r.sfdrDb, 2 / 3 * (r.rows[1].iip3Dbm - r.floorDbm), 1e-12);
  assert.equal(cascade([{ name: 'x', gainDb: 1, nfDb: 1 }], 1e6).rows[0].iip3Dbm, Infinity); assert.throws(() => cascade([], 1)); assert.throws(() => cascade([{ name: 'x', gainDb: 1, nfDb: -1 }], 1e6));
});
test('limits look between the samples and never pass a range that was not measured', () => {
  const rows = [[1e9, -20], [2e9, -10], [3e9, -20]].map(([f, v]) => [f, 10 ** (v / 20), 0]), n = net(rows, 1), lim = (from, to, side, v) => ({ i: 0, j: 0, from, to, side, db: v });
  const [a, b, c, d, e] = judge(n, [lim(1e9, 3e9, 'max', -9), lim(1e9, 1.5e9, 'max', -16), lim(2.5e9, 4e9, 'max', -5), lim(5e9, 6e9, 'max', 0), lim(1e9, 2e9, 'min', -15)]);
  assert.deepEqual([a, b, c, d, e].map(v => v.state), ['pass', 'fail', 'partial', 'none', 'fail']); near(a.margin, 1, 1e-9); near(b.worst, -15, 1e-9); assert.equal(b.at, 1.5e9); near(e.margin, -5, 1e-9);
  assert.throws(() => judge(n, [lim(2e9, 1e9, 'max', 0)]), /結束頻率/);
});
test('filter numbers equal the ladder made by scikit-rf', () => {
  const m = filterMetrics(net(ref.filter.rows)); assert.equal(m.shape, 'band'); near(m.from, ref.filter.low, 2e6); near(m.to, ref.filter.high, 2e6); near(m.rippleDb, .5, .02); near(m.lossDb, 0, .01); near(m.returnLossDb, 9.6, .3); assert.ok(m.shapeFactor > 1.5 && m.shapeFactor < 3); assert.ok(m.rejectionDb > 60); assert.ok(m.delayS > 1e-9 && m.delayS < 1e-8);
  const shaped = f => net(Array.from({ length: 101 }, (_, i) => { const x = (i + 1) * 1e8, g = f(x); return [x, 0, 0, g, 0, g, 0, 0, 0]; }));
  const low = filterMetrics(shaped(x => 1 / Math.sqrt(1 + (x / 5e9) ** 6))); assert.equal(low.shape, 'low'); near(low.to, 5e9, 3e7); assert.equal(low.widthHz, undefined);
  assert.equal(filterMetrics(shaped(x => 1 / Math.sqrt(1 + (5e9 / x) ** 6))).shape, 'high'); assert.equal(filterMetrics(shaped(() => .9)).shape, 'all');
  const notch = filterMetrics(shaped(x => Math.abs(x - 5e9) < 1 ? .01 : Math.min(.95, Math.abs(x - 5e9) / 1e9))); assert.equal(notch.shape, 'stop'); near(notch.centerHz, 5e9, 1); near(notch.rejectionDb, 39.55, .1);
});
test('component models recover known parts, with and without the resonance in range', () => {
  const part = (z, mount, top) => net(Array.from({ length: 200 }, (_, i) => { const f = (i + 1) * top / 200, [r, x] = z(2 * Math.PI * f), c = (a, b) => { const d = b[0] ** 2 + b[1] ** 2; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
    if (mount === 'one') return [f, ...c([r - 50, x], [r + 50, x])]; const t = mount === 'series' ? c([100, 0], [r + 100, x]) : c([2 * r, 2 * x], [2 * r + 50, 2 * x]), g = mount === 'series' ? c([r, x], [r + 100, x]) : c([-50, 0], [2 * r + 50, 2 * x]); return [f, ...g, ...t, ...t, ...g]; }), mount === 'one' ? 1 : 2);
  const coil = w => { const a = [1, 0], d = [2 - w * w * 1e-8 * 1e-13 * 2, w * 1e-13 * 2]; void a; const den = [1 - w * w * 1e-8 * 1e-13, w * 1e-13 * 2], m = den[0] ** 2 + den[1] ** 2; void d; return [(2 * den[0] + w * 1e-8 * den[1]) / m, (w * 1e-8 * den[0] - 2 * den[1]) / m]; }, cap = w => [.3, w * 5e-10 - 1 / (w * 1e-11)];
  for (const mount of ['one', 'series', 'shunt']) for (const top of [3e9, 8e9]) {
    const l = componentModel(part(coil, mount, top), mount); assert.equal(l.kind, 'inductor'); near(l.value * 1e9, 10, .05); near(l.parasitic * 1e12, .1, .005); near(l.ohms, 2, .1); near(l.resonanceHz / 1e9, 5.033, .05); assert.equal(l.measured, top > 5.1e9); assert.ok(l.error < .01);
    const c = componentModel(part(cap, mount, top), mount); assert.equal(c.kind, 'capacitor'); near(c.value * 1e12, 10, .05); near(c.parasitic * 1e9, .5, .005); near(c.ohms, .3, .01); assert.ok(c.measured);
  }
});
test('a two-port file with noise rows opens, and its noise is read', () => {
  const s = '# MHz S MA R 50\n! data\n400 .5 -99 15 120 .04 52 .6 -42\n500 .5 -99 15 120 .04 52 .6 -42\n', noise = '! noise\n400 .95 .01 134 .116\n500 .89 .05 160 .097\n';
  const n = parseTouchstone('a.s2p', s + noise); assert.deepEqual([...n.freqHz], [4e8, 5e8]); assert.deepEqual([...n.data], [...parseTouchstone('a.s2p', s).data]);
  const r = readNoise('a.s2p', s + noise); assert.equal(r.length, 2); assert.equal(r[1].freqHz, 5e8); near(Math.hypot(r[1].gopt.re, r[1].gopt.im), .05, 1e-12); assert.equal(r[0].rn, .116);
  assert.deepEqual(readNoise('a.s2p', s), []); assert.throws(() => parseTouchstone('a.s2p', s + '400 .95 .01 134 .116\n500 1 2\n')); assert.throws(() => parseTouchstone('a.s2p', s + '400 .5 -99 15 120 .04 52 .6 -42\n'));
});
