const test = require('node:test'), assert = require('node:assert/strict'), at = p => require('../../build/packages/' + p);
const { cascade, gainRange } = at('rf-tools/budget'), { noiseCircle, noiseFactorAt, gainCircle, availableGain, inputMismatch, possibleNoise, quietestAt, topGain } = at('rf-tools/circles'), { lineOf, permittivityAt, planes, widthFor } = at('rf-tools/line-size');
const { judge, repeatability, worstOf } = at('rf-tools/limits'), { studentFactor } = at('rf-core/student'), { filterMetrics } = at('rf-tools/filter-metrics'), { bentAt } = at('rf-tools/curve'), { componentModel, componentImpedance, mounting, partPassivity, valueAt } = at('rf-core/component-model'), { parseTouchstone, readNoise } = at('parsers/touchstone');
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
test('copper of any thickness, off the middle or not, stays near the field solution', () => {
  const field = require('../fixtures/rf-tools/field.json'), off = (a, b) => 100 * Math.abs(a / b - 1);
  for (const c of field.microstrip) { const r = lineOf({ kind: 'microstrip', height: c.h, er: c.er, thickness: c.t, gap: 0 }, c.w); assert.ok(off(r.z0, c.z0) < .7 && off(r.eeff, c.eeff) < 2.2, JSON.stringify(c)); }
  let taken = 0; for (const c of field.coplanar) {
    const s = { kind: 'cpwg', height: c.h, er: c.er, thickness: c.t, gap: c.gap }, r = lineOf(s, c.w), flat = lineOf({ ...s, thickness: 0 }, c.w), thin = lineOf({ ...s, kind: 'microstrip' }, c.w);
    assert.ok(off(r.z0, c.z0) <= off(flat.z0, c.z0) && off(r.eeff, c.eeff) <= off(flat.eeff, c.eeff) + 1e-9, 'never worse than copper without thickness ' + JSON.stringify(c)); if (c.w < .2 && c.t > .03) assert.ok(off(flat.z0, c.z0) > 5);
    if (c.gap <= c.h) { taken++; assert.ok(off(r.z0, c.z0) < 4.2 && off(r.eeff, c.eeff) < 2.5, JSON.stringify(c)); }
    else if (c.gap > 1.5 * c.h) assert.ok(off(thin.z0, c.z0) < off(r.z0, c.z0) && r.z0 > c.z0, 'a gap wider than the board is thick: too high, and the microstrip is nearer');
  }
  assert.ok(taken > 60);
  for (const c of field.offset) { const s = { kind: 'stripline', height: +(c.near + c.far + c.t).toFixed(6), er: c.er, thickness: c.t, gap: 0, near: c.near }, e = off(lineOf(s, c.w).z0, c.z0); near(planes(s)[1], c.far, 1e-9); assert.ok(e < (c.far <= 2 * c.near ? 1.3 : c.far <= 3.001 * c.near ? 3.3 : 6.5), JSON.stringify(c)); }
  // Without the distance it is the line in the middle, the same as before; the nearer plane is the one that is asked for.
  const mid = { kind: 'stripline', height: .5, er: 4, thickness: .035, gap: 0 }; near(lineOf({ ...mid, near: .2325 }, .2).z0, lineOf(mid, .2).z0, 1e-9); for (const d of [0, -.1, .3, NaN]) assert.throws(() => lineOf({ ...mid, near: d }, .2), /離地/);
});
test('a coplanar line with copper goes over smoothly, for any shape a board can have', () => {
  for (const er of [2.2, 10]) for (const gap of [.05, .2, 1]) for (const t of [1e-9, 1e-6, 1e-4, .005, .035, .07]) { let last = Infinity; for (let k = 0; k < 24; k++) { const z = lineOf({ kind: 'cpwg', height: .254, er, thickness: t, gap }, .03 * 1.25 ** k).z0; assert.ok(z > 0 && z < last, [er, gap, t, k].join()); last = z; } }
  const s = { kind: 'cpwg', height: .254, er: 3.66, thickness: 0, gap: .2 }; near(lineOf({ ...s, thickness: 1e-5 }, .5).z0, lineOf(s, .5).z0, .005); near(lineOf({ ...s, thickness: .035 }, widthFor({ ...s, thickness: .035 }, 50)).z0, 50, 1e-9);
  assert.throws(() => lineOf({ ...s, gap: .05, thickness: .5 }, .3), /間隙比銅箔窄太多/);
});
test('the permittivity follows the frequency, as Kirschning and Jansen and as Hasnain give it', () => {
  const board = { kind: 'microstrip', height: 1.55, er: 4.42, thickness: .05, gap: 0 }, low = lineOf(board, 3).eeff, at = f => permittivityAt(board, 3, f);
  near(at(0).eeff, low, 1e-12); near(at(1e6).eeff, 4.42, .01, 'all of it in the board at last'); let last = low; for (let f = 1; f < 60; f += 1) { const e = at(f).eeff; assert.ok(e > last && e < 4.42); last = e; }
  assert.ok(at(9.5).known && !at(40).known && !permittivityAt(board, .1, 1).known); assert.throws(() => at(-1), /頻率/);
  for (const er of [1, 4.42]) { const s = { kind: 'stripline', height: 1, er, thickness: 0, gap: 0 }; assert.deepEqual(permittivityAt(s, 1, 30), { eeff: er, known: true }); }
  const side = { kind: 'cpwg', height: 1.55, er: 4.42, thickness: .05, gap: .5 }, wave = f => permittivityAt(side, 1.7, f); near(wave(0).eeff, lineOf(side, 1.7).eeff, 1e-12); near(wave(1e-3).eeff, lineOf(side, 1.7).eeff, 1e-4); assert.ok(wave(9.5).eeff > wave(5).eeff && wave(1e6).eeff < 4.42 && wave(9.5).known && !permittivityAt(side, .1, 9.5).known);
  // scikit-rf has the formula for the microstrip as well.
  for (const m of ref.dispersion) near(permittivityAt({ kind: 'microstrip', height: m.h, er: m.er, thickness: m.t, gap: 0 }, m.w, m.f).eeff, m.eeff, 1e-6 * m.eeff);
});
test('noise and gain circles', () => {
  for (const a of ref.amps) {
    const c = ([re, im]) => ({ re, im }), s = a.s.map(r => r.map(c)), n = { freqHz: 1e9, fminDb: a.fmin, gopt: c(a.gopt), rn: a.rn }, t = topGain(s);
    near(t.k, a.k, 1e-9); near(t.stable ? t.mag : t.msg, t.stable ? a.mag : a.msg, 1e-9); assert.equal(t.stable, a.k > 1 && a.delta < 1); near(t.circles, t.stable ? a.mag : a.msg + Math.min(0, db(2 * a.k)), 1e-9);
    near(db(noiseFactorAt(n, c(a.probe))), a.nf, 1e-9); near(db(availableGain(s, c(a.probe))), a.ga, 1e-9);
    for (const more of [.2, .5, 1.5]) { const q = noiseCircle(n, a.fmin + more), g = gainCircle(s, t.circles - more); for (let i = 0; i < 12; i++) { const on = (z, r = z.radius) => ({ re: z.center.re + r * Math.cos(i * .52), im: z.center.im + r * Math.sin(i * .52) }), p = on(q), v = on(g); if (Math.hypot(p.re, p.im) < .999) near(db(noiseFactorAt(n, p)), a.fmin + more, 1e-9); if (Math.hypot(v.re, v.im) < .999) near(db(availableGain(s, v)), t.circles - more, 1e-9); } }
    assert.equal(noiseCircle(n, a.fmin - .1), undefined);
  }
  assert.ok(ref.amps.some(a => a.k > 1) && ref.amps.some(a => a.k < 1), 'both a stable and an unstable device');
});
const complex = { mul: (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }), div: (a, b) => { const d = b.re ** 2 + b.im ** 2; return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d }; }, size: a => Math.hypot(a.re, a.im) };
test('mismatch of the input on a gain circle, and the lowest noise at a wanted gain', () => {
  const { mul, div, size } = complex, plus = (a, b) => ({ re: a.re + b.re, im: a.im + b.im }), minus = (a, b) => ({ re: a.re - b.re, im: a.im - b.im }), one = { re: 1, im: 0 }, conj = a => ({ re: a.re, im: -a.im });
  const seen = (own, loop, other, g) => plus(own, div(mul(loop, g), minus(one, mul(other, g))));
  for (const a of ref.amps) {
    const c = ([re, im]) => ({ re, im }), s = a.s.map(r => r.map(c)), loop = mul(s[0][1], s[1][0]), n = { freqHz: 1e9, fminDb: a.fmin, gopt: c(a.gopt), rn: a.rn }, t = topGain(s), at0 = db(availableGain(s, n.gopt));
    for (const more of [.3, 1, 3]) {
      const q = gainCircle(s, t.circles - more), want = inputMismatch(s, t.circles - more); assert.ok(want < 1, 'a passive source reaches it');
      for (let i = 0; i < 12; i++) {
        const g = { re: q.center.re + q.radius * Math.cos(i * .5), im: q.center.im + q.radius * Math.sin(i * .5) }; if (size(g) > .99) continue;
        const load = conj(seen(s[1][1], loop, s[0][0], g)), into = seen(s[0][0], loop, s[1][1], load); near(size(div(minus(into, conj(g)), minus(one, mul(into, g)))), want, 1e-8);
      }
    }
    for (const more of [.2, .5]) {
      const g = quietestAt(n, s, at0 + more); if (!g) { assert.ok(t.stable && at0 + more > t.mag); continue; }
      near(db(availableGain(s, g)), at0 + more, 1e-5); const f = noiseFactorAt(n, g), ring = gainCircle(s, at0 + more); let least = Infinity;
      for (let i = 0; i < 20000; i++) { const p = { re: ring.center.re + ring.radius * Math.cos(i * Math.PI / 1e4), im: ring.center.im + ring.radius * Math.sin(i * Math.PI / 1e4) }; if (size(p) < 1) least = Math.min(least, noiseFactorAt(n, p)); }
      assert.ok(f <= least * (1 + 1e-9) && f > least * (1 - 1e-6), `${f} ${least}`);
    }
    assert.deepEqual(quietestAt(n, s, at0 - 1), n.gopt); if (t.stable) assert.equal(quietestAt(n, s, t.mag + .01), undefined);
    assert.ok(possibleNoise(n)); assert.ok(!possibleNoise({ ...n, rn: n.rn / 50 }));
  }
  // K below 0: whatever the source is, the input gives back more than it gets, and there is no circle to offer.
  const bad = [[{ re: .9, im: 0 }, { re: .35, im: 0 }], [{ re: 2, im: 0 }, { re: .8, im: 0 }]], b = topGain(bad); assert.ok(b.k < 0 && !b.stable && b.circles === undefined && b.msg > 0);
  // No reverse transmission: the circles are still there.
  const alone = [[{ re: .5, im: 0 }, { re: 0, im: 0 }], [{ re: 3, im: 0 }, { re: .4, im: 0 }]], u = topGain(alone); near(u.mag, db(9 / .75 / .84), 1e-12); assert.equal(u.msg, undefined); near(inputMismatch(alone, u.mag), 0, 1e-7); assert.ok(gainCircle(alone, u.circles - 1));
});
test('noise rows of a version 2 file are in ohms, and refer to the option line', () => {
  const file = ref => `[Version] 2.0\n# GHz S RI R 50\n[Number of Ports] 2\n[Two-Port Data Order] 21_12\n[Number of Frequencies] 2\n[Number of Noise Frequencies] 2\n${ref}[Network Data]\n1 .1 0 2 0 .03 0 .4 0\n2 .1 0 2 0 .03 0 .4 0\n[Noise Data]\n1 .5 .4 30 10 ! ohms\n1.5 .6 .3 45 12\n[End]\n`;
  const plain = readNoise('a.ts', file('')); assert.equal(plain.length, 2); near(plain[0].rn, .2, 1e-12); near(plain[1].freqHz, 1.5e9, 1); near(plain[0].gopt.im, .2, 1e-12);
  const other = readNoise('a.ts', file('[Reference] 75 75\n')), z = (g, r) => complex.div({ re: r * (1 + g.re), im: r * g.im }, { re: 1 - g.re, im: -g.im }), x = z(plain[0].gopt, 50), y = z(other[0].gopt, 75); near(x.re, y.re, 1e-9); near(x.im, y.im, 1e-9); near(other[0].rn * 75, 10, 1e-12);
  assert.deepEqual(readNoise('a.ts', file('').replace(/\[Number of Noise Frequencies\] 2\n|\[Noise Data\][^[]*/g, '')), []);
  const notes = []; assert.equal(parseTouchstone('a.ts', file('').replace('1.5 .6 .3 45 12', '1.5 .6 .3 45'), '', notes).ports, 2); assert.match(notes.join(), /雜訊資料沒有使用/);
});
test('S between two samples turns the shorter way and keeps its size in dB', () => {
  const { scatteringAt } = at('analysis/termination'), polar = (m, a) => [m * Math.cos(a * Math.PI / 180), m * Math.sin(a * Math.PI / 180)], n = net([[1e9, ...polar(.8, 170), 0, 0, ...polar(4, 90), ...polar(.5, -20)], [3e9, ...polar(.2, -170), ...polar(.1, 0), ...polar(1, 30), ...polar(.5, -60)]]);
  const s = scatteringAt(n, 2e9), is = (v, m, a) => { const [re, im] = polar(m, a); near(v.re, re, 1e-12); near(v.im, im, 1e-12); }; is(s[0][0], .4, 180); is(s[1][0], 2, 60); is(s[1][1], .5, -40); is(s[0][1], .05, 0);
  const first = scatteringAt(n, 1e9); near(first[1][0].im, 4, 1e-12); assert.throws(() => scatteringAt(n, .9e9), /沒有量到/); assert.throws(() => scatteringAt(n, 3.1e9), /沒有量到/);
});
test('cascade follows Friis and the intercept sum', () => {
  const r = cascade([{ name: 'a', gainDb: 20, nfDb: 2, oip3Dbm: 30 }, { name: 'b', gainDb: -7, nfDb: 7, oip3Dbm: 10 }], 1e6);
  near(r.rows[1].nfDb, db(10 ** .2 + (10 ** .7 - 1) / 100), 1e-12); near(r.rows[1].gainDb, 13, 1e-12); near(r.rows[1].iip3Dbm, -db(10 ** -1 + 100 / 10 ** 1.7), 1e-12);
  near(r.floorDbm, -173.975 + 60 + r.rows[1].nfDb, .01); near(r.sfdrDb, 2 / 3 * (r.rows[1].iip3Dbm - r.floorDbm), 1e-12);
  near(r.rows[0].noise + r.rows[1].noise, 1, 1e-12); near(r.rows[1].noise, (10 ** .7 - 1) / 100 / (10 ** (r.rows[1].nfDb / 10) - 1), 1e-12); near(r.rows[0].distortion, .1 / (.1 + 100 / 10 ** 1.7), 1e-12); near(r.rows[0].distortion + r.rows[1].distortion, 1, 1e-12);
  assert.equal(cascade([{ name: 'x', gainDb: 1, nfDb: 1 }], 1e6).rows[0].iip3Dbm, Infinity); assert.equal(cascade([{ name: 'x', gainDb: 0, nfDb: 0 }], 1e6).rows[0].noise, 0); assert.throws(() => cascade([], 1)); assert.throws(() => cascade([{ name: 'x', gainDb: 1, nfDb: -1 }], 1e6));
});
test('the gain of a chain with reflecting ports stays inside its range, and reaches it', () => {
  const { mul, div, size } = complex, one = { re: 1, im: 0 }, turn = a => ({ re: Math.cos(a), im: Math.sin(a) }), times = (a, k) => ({ re: a.re * k, im: a.im * k });
  const chain = [-1.5, 20, -2, -7, 15].map((gainDb, i) => ({ name: String(i), gainDb, nfDb: 1 })), loss = 15, r = gainRange(chain, loss), x = 10 ** (-loss / 20); near(r.high, 1.40, .01); near(r.low, -1.35, .01);
  // Signal flow with any phases: |S21|² of each part over |1 − Γ S11|², Γ being what the part looks back into.
  const change = angles => { let g = { re: 0, im: 0 }, sum = 0; chain.forEach((s, i) => { const a = times(turn(angles[3 * i]), x), b = times(turn(angles[3 * i + 1]), x), loop = times(turn(angles[3 * i + 2]), s.gainDb > 0 ? 0 : 10 ** (s.gainDb / 10)), ag = mul(a, g), d = { re: 1 - ag.re, im: -ag.im }; sum -= 20 * Math.log10(size(d)); const back = div(mul(loop, g), d); g = { re: b.re + back.re, im: b.im + back.im }; }); return sum; };
  let seed = 3, low = 0, high = 0; const u = () => (seed = seed * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 20000; i++) { const c = change(Array.from({ length: 15 }, () => u() * 2 * Math.PI)); low = Math.min(low, c); high = Math.max(high, c); }
  assert.ok(high <= r.high && low >= r.low); near(change(Array(15).fill(0)), r.high, 1e-9); assert.ok(r.high - high < .3 && low - r.low < .3);
  assert.deepEqual(gainRange(chain, Infinity), { low: 0, high: 0 }); assert.equal(gainRange([{ name: 'a', gainDb: 0, nfDb: 0 }, { name: 'b', gainDb: 0, nfDb: 0 }, { name: 'c', gainDb: 0, nfDb: 0 }], .1).high, Infinity); assert.throws(() => gainRange(chain, 0), /回波損耗/);
});
test('limits look between the samples and never pass a range that was not measured', () => {
  const rows = [[1e9, -20], [2e9, -10], [3e9, -20]].map(([f, v]) => [f, 10 ** (v / 20), 0]), n = net(rows, 1), lim = (from, to, side, v) => ({ i: 0, j: 0, from, to, side, db: v });
  const [a, b, c, d, e] = judge(n, [lim(1e9, 3e9, 'max', -9), lim(1e9, 1.5e9, 'max', -16), lim(2.5e9, 4e9, 'max', -5), lim(5e9, 6e9, 'max', 0), lim(1e9, 2e9, 'min', -15)]);
  assert.deepEqual([a, b, c, d, e].map(v => v.state), ['pass', 'fail', 'partial', 'none', 'fail']); near(a.margin, 1, 1e-9); near(b.worst, -15, 1e-9); assert.equal(b.at, 1.5e9); near(e.margin, -5, 1e-9);
  assert.throws(() => judge(n, [lim(2e9, 1e9, 'max', 0)]), /結束頻率/);
});
test('with an uncertainty there are four answers, with the limits of the guard band on the right side', () => {
  const n = net([[1e9, .1, 0], [2e9, .1, 0]], 1), ask = (db, U, side = 'max') => judge(n, [{ i: 0, j: 0, from: 1e9, to: 2e9, side, db }], U === undefined ? undefined : () => U)[0].state;
  assert.deepEqual([-19.4, -19.6, -20.4, -20.6].map(db => ask(db, .5)), ['pass', 'near-pass', 'near-fail', 'fail']); assert.deepEqual([-20.6, -20.4, -19.6, -19.4].map(db => ask(db, .5, 'min')), ['pass', 'near-pass', 'near-fail', 'fail']);
  assert.deepEqual([-19.9, -20, -20.1].map(db => ask(db)), ['pass', 'pass', 'fail']); assert.deepEqual([-19.9, -20, -20.1].map(db => ask(db, 0)), ['pass', 'pass', 'fail']); assert.equal(ask(-10, NaN), 'partial', 'an uncertainty that is asked for but not known decides nothing');
  const half = judge(n, [{ i: 0, j: 0, from: 1e9, to: 3e9, side: 'max', db: -19.9 }, { i: 0, j: 0, from: 1e9, to: 3e9, side: 'max', db: -20.1 }], () => .5); assert.deepEqual(half.map(v => v.state), ['partial', 'near-fail']);
  assert.deepEqual([['pass', 'near-pass'], ['near-pass', 'near-fail', 'pass'], ['none', 'near-fail'], ['partial', 'fail'], ['pass', 'pass'], []].map(worstOf), ['near-pass', 'near-fail', 'partial', 'fail', 'pass', undefined]);
});
test('repeated measurements give the uncertainty of one reading, with the factor for so few of them', () => {
  // scipy.stats.t.ppf(0.5 + 0.9545 / 2, n); table G.2 of JCGM 100:2008 gives 13.97, 4.53, 3.31, 2.87, 2.65, 2.32, 2.14.
  for (const [n, t] of [[1, 13.96781148750255], [2, 4.526550760081986], [3, 3.306829920720108], [4, 2.8693151696963826], [5, 2.6486542542831177], [9, 2.3198094410224304], [19, 2.1404966299111416], [49, 2.0523231581424732], [200, 2.012579405071285]]) near(studentFactor(n), t, 1e-11 * t); near(studentFactor(7, .95), 2.364624251592784, 1e-11); for (const bad of [0, 1.5, -1, NaN]) assert.throws(() => studentFactor(bad)); assert.throws(() => studentFactor(3, 1));
  const at = (...db) => net(db.map((v, k) => [(k + 1) * 1e9, 10 ** (v / 20), 0]), 1), files = [at(-20, -10), at(-20.2, -10), at(-19.8, -10)], l = { i: 0, j: 0, from: 1e9, to: 2e9, side: 'max', db: -9 }, U = repeatability(files);
  near(U(l, 1e9), 4.526550760081986 * .2, 1e-9); near(U(l, 2e9), 0, 1e-9); near(U(l, 1.5e9), 4.526550760081986 * .1, 1e-9); assert.equal(U(l, 3e9), undefined); assert.equal(repeatability([files[0]])(l, 1e9), undefined); assert.equal(U({ ...l, i: 1 }, 1e9), undefined);
});
test('missing, doubtful and zero values never make a pass, and a trusted miss still fails', () => {
  const at = (v, more = {}) => ({ ...net(v.map((x, k) => [(k + 1) * 1e9, x === 0 ? 0 : 10 ** (x / 20), 0]), 1), ...more }), one = (n, side, db, from = 1e9, to = 5e9) => judge(n, [{ i: 0, j: 0, from, to, side, db }])[0];
  const flat = [-20, -20, -5, -20, -20], q = (...v) => ({ quality: Uint8Array.from(v) });
  assert.equal(one(at(flat), 'max', -10).state, 'fail'); assert.equal(one(at(flat), 'max', -4).state, 'pass');
  // The bad point is doubtful: neither a failure nor a pass, and the hole is named.
  const d = one(at(flat, q(0, 0, 2, 0, 0)), 'max', -10); assert.equal(d.state, 'partial'); assert.deepEqual(d.missing, [2e9, 4e9]); assert.equal(one(at(flat, q(0, 0, 2, 0, 0)), 'max', -25).state, 'fail');
  assert.equal(one(at(flat, q(0, 0, 2, 0, 0)), 'max', -10, 1e9, 2e9).state, 'pass', 'the hole is outside the limit'); assert.equal(one(at(flat, q(0, 0, 2, 0, 0)), 'max', -10, 2.4e9, 3.4e9).state, 'none');
  const m = at(flat); m.mask[2] = 0; assert.equal(one(m, 'max', -10).state, 'partial'); assert.equal(one(at(flat, { gaps: [[2.5e9, 2.6e9]] }), 'max', -4).state, 'partial');
  const w = one(at(flat, q(1, 1, 0, 0, 0)), 'max', -4); assert.equal(w.state, 'pass'); assert.equal(w.weak, 2);
  // Exactly zero is a reading: as low as can be.
  const z = at([-20, 0, -20, -20, -20]); z.data[2] = 0; assert.equal(one(z, 'max', -10).state, 'pass'); const low = one(z, 'min', -30); assert.equal(low.state, 'fail'); assert.equal(low.at, 2e9); assert.equal(low.worst, -Infinity); near(one(z, 'min', -30, 1e9, 1.5e9).worst, -26.02, .01);
  assert.equal(one(at([-20]), 'max', -10, 1e9, 1e9).state, 'pass', 'a file of one point');
  const many = 250000, long = { ...net([[1, 0, 0]], 2), freqHz: Float64Array.from({ length: many }, (_, k) => (k + 1) * 1e4), data: new Float64Array(8 * many).fill(.5), mask: new Uint8Array(4 * many).fill(1) }; near(filterMetrics(long).rippleDb, 0, 1e-12);
  const notch = filterMetrics(net(Array.from({ length: 11 }, (_, k) => { const g = k === 5 ? 0 : .9; return [(k + 1) * 1e9, .1, 0, g, 0, g, 0, .1, 0]; }))); assert.equal(notch.shape, 'stop'); assert.equal(notch.rejectionDb, Infinity); assert.equal(notch.centerHz, 6e9); assert.ok(notch.widthHz > 0 && notch.widthHz < 2e9);
});
test('what a calibration knows about its points survives the file', () => {
  const { writeTouchstone } = at('project/touchstone-writer'), { doubts } = at('model/network'), n = { ...net(Array.from({ length: 40 }, (_, k) => [1e8 / 3 * (k + 1), .1 * (k % 3), 0]), 1), quality: Uint8Array.from({ length: 40 }, (_, k) => k % 4 === 1 ? 2 : k % 4 === 2 ? 1 : 0), gaps: [[1e7 / 3 * 95, 1e7 / 3 * 96]] };
  const text = writeTouchstone(n), notes = [], back = parseTouchstone('a.s1p', text, '', notes); assert.deepEqual([...back.quality], [...n.quality]); assert.deepEqual(back.gaps, n.gaps); assert.match(notes.join(), /10 個頻率點/); assert.equal(writeTouchstone(back), text);
  assert.deepEqual(doubts(back).breaks, [9]); assert.equal(doubts(parseTouchstone('a.s1p', '# Hz S RI R 50\n1 0 0\n')), undefined); assert.ok(!('quality' in parseTouchstone('a.s1p', '! RF-Studio is a program\n# Hz S RI R 50\n1 0 0\n')));
  const odd = []; parseTouchstone('a.s1p', '! RF-Studio unreliable Hz: 5..1 x 1..1\n# Hz S RI R 50\n1 0 0\n2 0 0\n', '', odd); assert.match(odd.join('；'), /1 個頻率點.*讀不懂/);
});
test('ripple is read over the band that is given, to its very ends, and a band broken by ripple above 3 dB is said', () => {
  // Chebyshev: |S21|² = 1/(1 + ε² Tn²(x)), x = (f − f0)/(half the equal-ripple band).
  const T = (n, x) => Math.abs(x) <= 1 ? Math.cos(n * Math.acos(x)) : Math.sign(x) ** n * Math.cosh(n * Math.acosh(Math.abs(x))), f0 = 2e9, half = 2e7;
  const cheb = (n, dB, points, widths, shift = 0) => net(Array.from({ length: points }, (_, k) => { const f = f0 + (k / (points - 1) - .5) * widths * 2 * half + shift, e2 = 10 ** (dB / 10) - 1, g = 1 / Math.sqrt(1 + e2 * T(n, (f - f0) / half) ** 2), r = Math.sqrt(1 - g * g); return [f, r, 0, g, 0, g, 0, r, 0]; }));
  // The ends of the band fall between two samples. Over its −3 dB band a Butterworth filter has 3.01 dB from top to end: the
  // samples inside alone lose what lies beyond the last of them, the curve through the samples finds it.
  const butter = (points, shift) => net(Array.from({ length: points }, (_, k) => { const f = f0 + (k / (points - 1) - .5) * 8 * half + shift, g = 1 / Math.sqrt(1 + ((f - f0) / half) ** 6); return [f, 0, 0, g, 0, g, 0, 0, 0]; }));
  const given = [f0 - half, f0 + half], coarse = butter(51, 1.3e6), m = filterMetrics(coarse, { flat: given }); assert.deepEqual([m.flatFrom, m.flatTo], given);
  const inside = Array.from(coarse.freqHz).flatMap((f, k) => f >= given[0] && f <= given[1] ? [20 * Math.log10(coarse.data[8 * k + 2])] : []); near(m.rippleSeenDb, Math.max(...inside) - Math.min(...inside), 1e-12);
  assert.ok(m.rippleSeenDb < 2.6, `samples alone read ${m.rippleSeenDb}`); near(m.rippleDb, 10 * Math.log10(2), .03);
  // At the corner of a steep filter the curve through the samples reads too much, never less than the samples, and no more than the first samples outside allow.
  const steep = cheb(5, .5, 101, 4, 1.3e6), s5 = filterMetrics(steep, { flat: given }), around = Array.from(steep.freqHz).flatMap((f, k) => f >= given[0] - 8 * half / 100 && f <= given[1] + 8 * half / 100 ? [20 * Math.log10(steep.data[8 * k + 2])] : []);
  near(s5.rippleSeenDb, .5, .01); assert.ok(s5.rippleDb >= s5.rippleSeenDb && s5.rippleDb <= Math.max(...around) - Math.min(...around)); assert.ok(s5.returnLossDb <= s5.returnLossSeenDb);
  const fine = filterMetrics(cheb(3, .6, 2001, 4), { flat: given }); near(fine.rippleDb, .6, 1e-3); near(fine.rippleSeenDb, .6, 1e-3); near(fine.returnLossDb, -10 * Math.log10(1 - 10 ** -.06), .01);
  // Nothing given: the middle 80 % of the −3 dB band, as before.
  const own = filterMetrics(cheb(3, .6, 2001, 4)); near(own.flatFrom, own.from + .1 * own.widthHz, 1); near(own.flatTo, own.to - .1 * own.widthHz, 1); assert.equal(own.outer, undefined);
  for (const bad of [[f0 + half, f0 - half], [f0, f0], [1, f0], [f0, 1e12]]) assert.throws(() => filterMetrics(coarse, { flat: bad }), /漣波的頻率範圍/);
  // Between the samples: exact at a sample, the straight line beside a hole or an end, never outside its two neighbours.
  const c = [0, -1, -1.2, -6, -30, -31].map((db, k) => ({ f: k, db })); assert.equal(bentAt(c, 2), -1.2); near(bentAt(c, .5), -.5, 1e-12); near(bentAt(c, 4.5), -30.5, 1e-12); for (let f = 2.05; f < 3; f += .05) { const v = bentAt(c, f); assert.ok(v < -1.2 && v > -6 && v > -1.2 - 4.8 * (f - 2), `${f}: ${v}`); }
  near(bentAt(c.map((p, k) => k === 3 ? { ...p, hole: true } : p), 3.5), -18, 1e-12); assert.equal(bentAt(c.map((p, k) => k === 3 ? { ...p, hole: true } : p), 2.5), undefined); assert.equal(bentAt(c, 9), undefined);
  // Ripple of 3.5 dB: from the peak outward the search stops at the first valley.
  const deep = cheb(5, 3.5, 2001, 4), near3 = filterMetrics(deep), far = filterMetrics(deep, { outer: true });
  assert.ok(near3.widthHz < .5 * 2 * half, `from the peak ${near3.widthHz}`); assert.ok(near3.outer && near3.outer.holes >= 2, JSON.stringify(near3.outer)); near(near3.outer.from, far.from, 1); near(near3.outer.to, far.to, 1);
  assert.ok(far.widthHz > .9 * 2 * half && far.widthHz < 2 * half, `outermost ${far.widthHz}`); assert.ok(far.shapeFactor > 1 && far.shapeFactor < 1.5, `${far.shapeFactor}`); assert.ok(near3.shapeFactor > 3);
  // Asking for the outermost edges changes nothing where there is one band.
  assert.deepEqual(filterMetrics(cheb(3, .6, 2001, 4), { outer: true }), own);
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
test('the loss of a coil is a resistance and a part that grows with the root of the frequency', () => {
  const hz = Array.from({ length: 200 }, (_, k) => (k + 1) * 2e7), R = f => .8 + 2.5 * Math.sqrt(f / 1e9), inv = ([a, b]) => { const d = a * a + b * b; return [a / d, -b / d]; };
  for (const noise of [0, .0005]) { const m = componentModel(net(hz.map((f, k) => { const w = 2 * Math.PI * f, y = inv([R(f), w * 6.8e-9]), [r, x] = inv([y[0], y[1] + w * 8e-14]), q = inv([r + 100, x]), t = [100 * q[0] + noise * Math.cos(7 * k), 100 * q[1] + noise * Math.sin(5 * k)], g = [1 - 100 * q[0], -100 * q[1]]; return [f, ...g, ...t, ...t, ...g]; })), 'series');
    near(m.value * 1e9, 6.8, .02); near(m.parasitic * 1e15, 80, 1); near(m.ohms, .8, noise ? .15 : .005); near(m.skin * Math.sqrt(1e9), 2.5, noise ? .2 : .005); const last = m.rows.at(-1); near(last.model.im / last.z.im, 1, .01); }
});
test('how a part is mounted is read from S11 and S21, and its value from the reactance', () => {
  const div = ([a, b], [c, d]) => [(a * c + b * d) / (c * c + d * d), (b * c - a * d) / (c * c + d * d)], hz = Array.from({ length: 60 }, (_, k) => (k + 1) * 5e7), z = (f, l, c, r) => [r, 2 * Math.PI * f * l - 1 / (2 * Math.PI * f * c)];
  const line = q => { const d = [q[0] + 100, q[1]], s = div(q, d), t = div([100, 0], d); return [...s, ...t, ...t, ...s]; }, ground = q => { const d = [q[0] + 25, q[1]], s = div([-25, 0], d), t = div(q, d); return [...s, ...t, ...t, ...s]; };
  // A capacitor and an inductor each way, with a little of the error a calibration leaves.
  for (const [l, c, kind, value] of [[4e-10, 5.7e-12, 'capacitor', 5.7e-12], [8e-9, 1, 'inductor', 8e-9]]) for (const [f, mount] of [[line, 'series'], [ground, 'shunt']]) {
    const n = net(hz.map(h => [h, ...f(z(h, l, c, .3)).map((v, i) => v + .01 * Math.cos(h / 1e8 + i))])); assert.equal(mounting(n).mount, mount); const m = componentModel(n, mount, mounting(n).lead); assert.equal(m.kind, kind); near(m.value / value, 1, .05);
  }
  // Read the other way round, a part in line leaves nothing to ground that could be one; S21 alone would have called it a coil.
  const inLine = net(hz.map(h => [h, ...line(z(h, 4e-10, 5.7e-12, .3))])); assert.throws(() => componentModel(inLine, 'shunt'), /確認接法/);
  const onlyS21 = { ...inLine, mask: inLine.mask.map((_, i) => i % 4 === 2 ? 1 : 0) }; assert.equal(componentModel(onlyS21, 'shunt').kind, 'inductor'); near(componentImpedance(onlyS21, 20, 'series').im, z(hz[20], 4e-10, 5.7e-12, .3)[1], 1e-9);
  assert.equal(mounting(net(hz.map(h => [h, .5, .5, 0, 0, 0, 0, .1, 0]))).mount, 'one'); assert.equal(mounting(net(hz.map(h => [h, .5, .5]), 1)).mount, 'one');
  assert.throws(() => mounting(net(hz.map(h => [h, ...Array(18).fill(0)]), 3)), /一埠或二埠/);
  // What gives out more than it takes in is no part: one point of sixty at twice the allowed excess of IEEE 370.
  assert.ok(partPassivity(inLine) > 99.99); near(partPassivity(net(hz.map((h, k) => [h, k ? .5 : 1.20001, 0]), 1)), 100 * (1 - 2 / 60), 1e-9); assert.equal(partPassivity({ ...inLine, mask: new Uint8Array(240) }), undefined);
  const w = 2 * Math.PI * 1e9; near(valueAt('capacitor', 1e9, -1 / (w * 3e-12)) * 1e12, 3, 1e-9); near(valueAt('inductor', 1e9, w * 2e-9) * 1e9, 2, 1e-9); assert.ok(Number.isNaN(valueAt('capacitor', 1e9, 5)) && Number.isNaN(valueAt('inductor', 1e9, -5)), 'beyond the resonance there is no such value');
});
test('a two-port file with noise rows opens, and its noise is read', () => {
  const s = '# MHz S MA R 50\n! data\n400 .5 -99 15 120 .04 52 .6 -42\n500 .5 -99 15 120 .04 52 .6 -42\n', noise = '! noise\n400 .95 .01 134 .116\n500 .89 .05 160 .097\n';
  const n = parseTouchstone('a.s2p', s + noise); assert.deepEqual([...n.freqHz], [4e8, 5e8]); assert.deepEqual([...n.data], [...parseTouchstone('a.s2p', s).data]);
  const r = readNoise('a.s2p', s + noise); assert.equal(r.length, 2); assert.equal(r[1].freqHz, 5e8); near(Math.hypot(r[1].gopt.re, r[1].gopt.im), .05, 1e-12); assert.equal(r[0].rn, .116);
  assert.deepEqual(readNoise('a.s2p', s), []); assert.throws(() => parseTouchstone('a.s2p', s + '400 .95 .01 134 .116\n500 1 2\n')); assert.throws(() => parseTouchstone('a.s2p', s + '400 .5 -99 15 120 .04 52 .6 -42\n'));
});
