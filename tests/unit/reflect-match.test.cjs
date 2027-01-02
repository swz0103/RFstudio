// LRM and LRRM on boards whose answer is known, seen through error boxes that the methods are not told about.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, y, boards, device, worst, grid, all, net } = require('../support/boards.cjs');
const { runCalibration, loadOf } = require('../../build/packages/calibration/workflow'), { exchange, loadInductance, reflectMatch } = require('../../build/packages/calibration/reflect-match'), { partsAdmittance } = require('../../build/packages/calibration/line-impedance'), { terminateSwitchTerms } = require('../../build/packages/calibration/switch-terms'), { errorRange } = require('../../build/packages/calibration/error-range');
const hz = grid(1e8, 7e9, 139), jw = (w, v) => c(0, w * v), half = line(46, 90, .01);
// Two halves that are neither alike nor symmetric.
const left = w => times(line(50, 400, .03)(w), shunt(jw(w, 3e-13)), series(c(.4, w * 5e-10)), line(44, 35, .01)(w)), right = w => times(line(47, 28, .012)(w), series(c(.2, w * 3e-10)), shunt(c(2e-4, w * 2e-13)), line(50, 310, .02)(w));
const short = y(rlc(.05, 6e-11)), open = w => c(1e-6, w * 4e-14), load = w => c(1 / 51.3, w * 7e-14), part = w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13)));
const job = (method, b, dut, more = {}) => ({ method, dut: b.through(dut), thru: b.through(), measured: { short: b.behind(short), load: b.behind(load), open: b.behind(open) }, ...more }), known = w => c(50 / 51.3, w * 7e-14 * 50);
/** Files that say what the load of port 1 and of port 2 is, from its admittance relative to 50 ohms. */
const value = (f1 = known, f2 = f1, at = hz) => [f1, f2].map(f => all(net(at, 1, w => { const v = f(w), d = (1 + v.re) ** 2 + v.im ** 2; return [[c((1 - v.re ** 2 - v.im ** 2) / d, -2 * v.im / d)]]; })));

test('LRM and LRRM give the device back without being told what the short and the open are', async () => {
  const b = boards(hz, left, right);
  for (const method of ['lrm', 'lrrm']) for (const dut of [part, w => line(38, 60, .01)(w), w => times(shunt(c(.01)), series(c(30)))]) {
    const o = await runCalibration(job(method, b, dut, { value: value() }));
    assert.ok(worst(o, device(hz, dut)) < 1e-9, method + ' ' + worst(o, device(hz, dut))); assert.ok(o.rows.every(r => !r.weak));
  }
});
test('a device that lets nothing through is still corrected on both sides', async () => {
  const b = boards(hz, left, right), one = b.behind(w => c(.004, w * 1e-13)), dut = all(net(hz, 2, (w, k) => [0, 1].map(i => [0, 1].map(j => i === j ? c(one[i].network.data[2 * k], one[i].network.data[2 * k + 1]) : c(0))))), o = await runCalibration({ ...job('lrm', b), dut, value: value() });
  o.rows.forEach((r, k) => { const w = 2 * Math.PI * hz[k], v = c(.2, w * 5e-12), d = (1 + v.re) ** 2 + v.im ** 2, g = c((1 - v.re ** 2 - v.im ** 2) / d, -2 * v.im / d); for (const i of [0, 1]) assert.ok(Math.hypot(r.s[i][i].re - g.re, r.s[i][i].im - g.im) < 1e-9); assert.equal(Math.hypot(r.s[0][1].re, r.s[0][1].im), 0); });
});
// The load of the literature: a resistor known at 0 Hz in series with an inductance, and reflects without losses.
const R = 51.3, real = (l, r = R) => y(rlc(r, l)), pure = { short: y(rlc(0, 6e-11)), open: w => c(0, w * 4e-14) }, near = (a, b, part, what = '') => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${what} ${a} is not ${b}`);
const told = (method, b, l, more = {}, f = pure) => ({ method, dut: b.through(part), thru: b.through(), measured: { short: b.behind(f.short), load: b.behind(real(l)), open: b.behind(f.open) }, loadOhms: R, ...more });
test('the inductance of the load comes from a reflect without losses, and the device comes back', async () => {
  const b = boards(hz, left, right); // Halves that are not alike do not matter.
  for (const method of ['lrm', 'lrrm']) for (const l of [4e-11, 9e-10, -3e-10]) {
    const j = told(method, b, l), o = await runCalibration(j); near(o.load.henries, l, 1e-6, method); assert.equal(o.load.ohms, R); assert.equal(o.load.assumed, false); assert.deepEqual([o.load.from, o.load.to, o.load.points], [hz[0], hz.at(-1), hz.length]);
    assert.ok(worst(o, device(hz, part)) < 1e-8, `${method} ${worst(o, device(hz, part))}`); assert.equal(loadOf(j), o.load, 'worked out once'); assert.equal(loadOf({ ...j, dut: b.through() }), o.load, 'whatever the device is'); assert.notEqual(loadOf({ ...j, loadOhms: 50 }), o.load);
  }
  // The frequencies of the boards count, also those that the device was not measured at.
  const j = told('lrm', b, 4e-11), few = await runCalibration({ ...j, dut: boards(hz.slice(0, 9), left, right).through(part) }); assert.equal(few.rows.length, 9); assert.equal(few.load.points, hz.length);
});
test('a resistance that nobody gave is that of the files, and every impedance is off by the same factor', async () => {
  const b = boards(hz, left, right), by = 50 / R, scaled = w => { const [[a, q], [d, e]] = part(w); return [[a, c(q.re * by, q.im * by)], [c(d.re / by, d.im / by), e]]; };
  for (const method of ['lrm', 'lrrm']) { const o = await runCalibration(told(method, b, 9e-10, { loadOhms: undefined })); assert.equal(o.load.ohms, 50); assert.equal(o.load.assumed, true); near(o.load.henries, 9e-10 * by, 1e-6); assert.ok(worst(o, device(hz, scaled)) < 1e-8, method); assert.ok(worst(o, device(hz, part)) > 1e-3); }
  for (const loadOhms of [0, -5, NaN]) await assert.rejects(runCalibration(told('lrm', b, 0, { loadOhms })), /直流電阻要大於 0/);
});
test('the line through the origin counts every frequency by the inverse of its variance', () => {
  // By hand: two points, y = G + jB, X = -R G / B, weight B⁴ / (|1 + y|⁴ |y|²).
  const at = (g, b) => { const d = (1 + g) ** 2 + b ** 2; return { seen: c((1 - g * g - b * b) / d, -2 * b / d), x: -R * g / b, h: b ** 4 / (d * d * (g * g + b * b)) }; }, [p, q] = [at(.02, -3), at(-.01, .8)], [w1, w2] = [1e9, 2.5e9].map(f => 2 * Math.PI * f);
  near(loadInductance([{ hz: 1e9, seen: [p.seen] }, { hz: 2.5e9, seen: [q.seen] }], R).henries, (p.h * w1 * p.x + q.h * w2 * q.x) / (p.h * w1 * w1 + q.h * w2 * w2), 1e-9);
  // Both ports count alike, and one frequency stays one.
  const both = loadInductance([{ hz: 1e9, seen: [p.seen, q.seen] }], R); near(both.henries, (p.h * w1 * p.x + q.h * w1 * q.x) / ((p.h + q.h) * w1 * w1), 1e-9); assert.equal(both.points, 1);
  // That is what the variance is: readings that are all equally uncertain, drawn many times.
  let seed = 7; const draw = () => { const u = () => (seed = seed * 48271 % 2147483647) / 2147483647; return Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); }; for (const [g, b] of [[.02, -3], [.01, .8], [.3, -1.2]]) {
    const t = at(g, b), n = 40000, e = 1e-4; let sum = 0; for (let i = 0; i < n; i++) sum += (loadInductance([{ hz: 1e9, seen: [c(t.seen.re + e * draw(), t.seen.im + e * draw())] }], R).henries * w1 - t.x) ** 2; near(Math.sqrt(sum / n), e * R / (2 * Math.sqrt(t.h)), .02, `y = ${g} + ${b}j:`);
  }
  // An ideal short or open tells nothing, whatever the load is, and neither does 0 Hz.
  assert.deepEqual(loadInductance([{ hz: 1e9, seen: [c(-1)] }, { hz: 2e9, seen: [c(1)] }, { hz: 0, seen: [p.seen] }], R), { henries: 0, from: 0, to: 0, points: 0 });
});
test('losses of the reflect turn up as an inductance: of the short in LRM, of the open in LRRM', async () => {
  const b = boards(hz, left, right), r = .05, l = 6e-11, lossy = { short: y(rlc(r, l)), open: pure.open };
  assert.ok(loadOf(told('lrm', b, 4e-11, {}, lossy)).henries - 4e-11 > 1e-11); near(loadOf(told('lrrm', b, 4e-11, {}, lossy)).henries, 4e-11, 1e-6, 'LRRM looks at the open:');
  // At one frequency the error is R r / (ω² l).
  const f = 5e9, o = boards([f], left, right); near(loadOf(told('lrm', o, 0, {}, lossy)).henries, R * r / ((2 * Math.PI * f) ** 2 * l), 1e-6);
});
test('boards that are the same are refused, and so is LRRM without an open', async () => {
  const b = boards(hz, half, half), k = told('lrm', b, 0), twice = await runCalibration({ ...k, measured: { ...k.measured, load: k.measured.short } }); assert.ok(twice.rows.every(r => /看起來一樣/.test(r.reason))); assert.equal(twice.load.points, 0); const j = told('lrrm', b, 0); await assert.rejects(runCalibration({ ...j, measured: { short: j.measured.short, load: j.measured.load } }), /開路/);
});
test('boards at the end of a line: no frequency is lost where short and open look alike, and the short is told wherever the sweep starts', async () => {
  const far = f => w => { const [[a, b], [e, d]] = line(50, 55)(w), v = f(w), n = { re: a.re + b.re * v.re - b.im * v.im, im: a.im + b.re * v.im + b.im * v.re }, m = { re: e.re + d.re * v.re - d.im * v.im, im: e.im + d.re * v.im + d.im * v.re }, q = n.re ** 2 + n.im ** 2; return c((m.re * n.re + m.im * n.im) / q, (m.im * n.re - m.re * n.im) / q); };
  const run = (b, method, more, at = hz) => runCalibration({ ...job(method, b, part), measured: { short: b.behind(far(short)), open: b.behind(far(open)), load: b.behind(load), ...more }, value: value(known, known, at) });
  for (const at of [hz, grid(2.4e9, 7e9, 41)]) { const b = boards(at, left, right); for (const method of ['lrm', 'lrrm']) { const o = await run(b, method, {}, at); assert.ok(worst(o, device(at, part)) < 1e-8, `${method} ${worst(o, device(at, part))}`); assert.ok(o.rows.every(r => r.s && !r.weak)); assert.ok(Math.abs(o.shortSign.left) < 10, String(o.shortSign.left)); } }
  // Even two shorts of one kind and the load are enough.
  const b = boards(hz, left, right), same = b.behind(far(short)); const o = await run(b, 'lrrm', { short: same, open: same }); assert.ok(worst(o, device(hz, part)) < 1e-8, String(worst(o, device(hz, part))));
});
test('three kinds of board are solved for the smallest residual in all equations', () => {
  // By hand on rows that fit no relation: the smallest singular direction of the 3 x 3 matrix, found here from RᴴR by inverse iteration.
  let seed = 11; const u = () => (seed = seed * 48271 % 2147483647) / 2147483647 - .5, z = () => c(u(), u()), mul = (a, b) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re), plus = (...v) => c(v.reduce((s, q) => s + q.re, 0), v.reduce((s, q) => s + q.im, 0)), size = v => Math.hypot(...v.flatMap(q => [q.re, q.im]));
  for (let n = 0; n < 20; n++) {
    const pairs = [0, 1, 2].map(() => [z(), [z(), c(1)]]), rows = pairs.map(([p, [q]]) => { const r = [mul(p, q), plus(p, q), c(1)], s = size(r); return r.map(v => c(v.re / s, v.im / s)) }), off = x => size(rows.map(r => plus(...r.map((v, i) => mul(v, x[i]))))), x = exchange(pairs), best = off(x);
    assert.ok(Math.abs(size(x) - 1) < 1e-12); for (let k = 0; k < 300; k++) { const y = x.map(v => plus(v, c(u() * 10 ** (-k % 6), u() * 10 ** (-k % 6)))), s = size(y); assert.ok(off(y.map(v => c(v.re / s, v.im / s))) >= best - 1e-12) }
  }
});
test('switch terms are taken off the thru and the device', async () => {
  const b = boards(hz, left, right), f = c(.03, .02), r = c(-.04, .01), one = z => all(net(hz, 1, () => [[z]])), m = p => all(net(hz, 2, (_, k) => terminateSwitchTerms([0, 1].map(i => [0, 1].map(j => c(p.network.data[8 * k + 4 * i + 2 * j], p.network.data[8 * k + 4 * i + 2 * j + 1]))), { forward: f, reverse: r })));
  const base = job('lrm', b, part, { value: value() }), raw = { ...base, thru: m(base.thru), dut: m(base.dut) }, right1 = await runCalibration({ ...raw, switches: [one(r), one(f)] });
  assert.deepEqual(loadOf({ ...raw, switches: [one(r), one(f)] }), right1.load); assert.ok(worst(right1, device(hz, part)) < 1e-9, String(worst(right1, device(hz, part)))); assert.ok(worst(await runCalibration(raw), device(hz, part)) > 1e-3);
});
test('the reach of repeat errors can be found for LRM as for the other methods', async () => {
  const few = grid(1e8, 3e9, 24), b = boards(few, half, half), j = told('lrm', b, 4e-11), o = await runCalibration(j), r = await errorRange(j, o, 1e-3); assert.ok(r.radius(1e-3).every(m => m.flat().every(v => v > 0 && v < .1))); assert.ok(r.readings >= 12);
});
// Loads that are not alike: a resistor with an inductance on port 1, one behind a short line and with a capacitance across it on port 2.
const ONE = { henries: 9e-11, farads: 2e-14 }, TWO = { henries: -4e-11, farads: 9e-14, line: { ohms: 38, seconds: 6e-12 } }, siemens = (p, ohms = R) => w => { const v = partsAdmittance(p, ohms, w / 2 / Math.PI, 50); return c(v.re / 50, v.im / 50); }, relative = (p, ohms = R) => w => partsAdmittance(p, ohms, w / 2 / Math.PI, 50);
const uneven = (method, b, more = {}) => { const j = told(method, b, 0), l1 = b.behind(siemens(ONE)), l2 = b.behind(siemens(TWO)); return { ...j, measured: { ...j.measured, load: [l1[0], l2[1]] }, ...more }; };
test('the parts of a load: a resistor and an inductance, a capacitance across both, behind a short line', () => {
  for (const f of [1e9, 4e10]) { const w = 2 * Math.PI * f, t = Math.tan(w * 6e-12), z = (() => { const g = { re: R, im: w * -4e-11 }, d = g.re ** 2 + g.im ** 2, q = c(g.re / d, -g.im / d + w * 9e-14), e = q.re ** 2 + q.im ** 2; return c(q.re / e, -q.im / e); })(), n = c(z.re * 38, (z.im + 38 * t) * 38), m = c(38 - z.im * t, z.re * t), e = m.re ** 2 + m.im ** 2, zin = c((n.re * m.re + n.im * m.im) / e, (n.im * m.re - n.re * m.im) / e), v = partsAdmittance(TWO, R, f, 50), d = zin.re ** 2 + zin.im ** 2; near(v.re, 50 * zin.re / d, 1e-12); near(v.im, -50 * zin.im / d, 1e-9); }
  const plain = partsAdmittance({ henries: 0, farads: 0 }, 25, 1e9, 50); assert.deepEqual([plain.re, Math.abs(plain.im)], [2, 0]);
});
test('files that say what the loads are hold for either port by itself, and for frequencies between their own', async () => {
  const b = boards(hz, left, right);
  for (const method of ['lrm', 'lrrm']) {
    const o = await runCalibration(uneven(method, b, { value: value(relative(ONE), relative(TWO)) })); assert.ok(worst(o, device(hz, part)) < 1e-9, `${method} ${worst(o, device(hz, part))}`); assert.equal(o.load.given, true); assert.ok(o.rows.every(r => r.s)); assert.equal(o.between, undefined);
    // Taken for the same, they are wrong by what they differ.
    assert.ok(worst(await runCalibration(uneven(method, b, { value: value(relative(ONE)) })), device(hz, part)) > .05);
    const fine = grid(5e7, 7.1e9, 1411), some = await runCalibration(uneven(method, b, { value: value(relative(ONE), relative(TWO), fine.filter((_, i) => i % 7 === 0)) })); assert.ok(some.between > 50); assert.ok(worst(some, device(hz, part)) < 1e-3, String(worst(some, device(hz, part))));
  }
  const short = value(() => c(1e30)), none = await runCalibration(uneven('lrm', b, { value: short })); assert.ok(none.rows.every(r => r.reason));
});
// X(w) has its zero at the load of port 1 and its pole at the load of port 2 as port 1 would read it, which is the admittance -y2. A short is t on port 1 and -t
// as carried over, so X(short 1) / X(short 2) = (t - y1)(t - y2) / ((t + y1)(t + y2)). That is a quadratic for t, which nothing has to be repeated for.
test('loads that differ: the short is a root of a quadratic, and either root gives a whole calibration', () => {
  const K = require('../../build/packages/rf-core/complex'), { add, sub, mul, div, magnitude, scale } = K, one = c(1), b = boards(hz, left, right), at = (q, k, i = 0) => c(q.network.data[2 * (k * q.network.ports ** 2 + i)], q.network.data[2 * (k * q.network.ports ** 2 + i) + 1]), thru = b.through(), boardsOf = j => [j.measured.short, j.measured.load];
  const sizes = [[ONE, TWO], [{ henries: 0, farads: 0 }, { henries: 2e-10, farads: 1e-12 }]];
  for (const [p1, p2] of sizes) { const j = { short: b.behind(short), load: [b.behind(siemens(p1))[0], b.behind(siemens(p2))[1]] };
    hz.forEach((f, k) => {
      const w = 2 * Math.PI * f, y1 = relative(p1)(w), y2 = relative(p2)(w), t = [0, 1, 2, 3].map(i => at(thru, k, i)), carry = r => div(add(sub(mul(t[1], t[2]), mul(t[0], t[3])), mul(t[0], r)), sub(r, t[3]));
      const pair = v => [at(v[0], k), at(v[1], k)], [s1, s2] = pair(j.short), [l1, l2] = pair(j.load), X = v => div(sub(v, l1), sub(v, carry(l2))), r = div(X(s1), X(carry(s2)));
      const A = sub(one, r), B = mul(add(one, r), add(y1, y2)), C = mul(A, mul(y1, y2)), disc = sub(mul(B, B), scale(mul(A, C), 4)), m = Math.sqrt(magnitude(disc)), a = Math.atan2(disc.im, disc.re) / 2, root = c(m * Math.cos(a), m * Math.sin(a)), roots = [add(B, root), sub(B, root)].map(n => div(n, scale(A, 2)));
      const both = [false, true].map(turned => reflectMatch([[t[0], t[1]], [t[2], t[3]]], { short: [s1, s2], load: [l1, l2] }, [y1, y2], turned)), G = y => div(sub(one, y), add(one, y)), found = both.map(q => G(q.short[0]));
      // Either answer is a complete one: the loads are what they were said to be and the short is the same on both ports. Only the sign of `side` tells them apart.
      for (const q of both) for (const [v, of] of [[q.load[0], G(y1)], [q.load[1], G(y2)], [q.short[1], q.short[0]]]) assert.ok(magnitude(sub(v, of)) < 1e-9 * Math.max(1, magnitude(of)), `${f} ${magnitude(sub(v, of))}`);
      assert.ok(magnitude(add(both[0].side, both[1].side)) < 1e-9 * Math.max(1, magnitude(both[0].side)));
      const away = Math.min(...found.map(v => Math.min(...roots.map(q => magnitude(sub(div(v, q), one)))))), truth = short(w); assert.ok(away < 1e-8, f + ' ' + away); assert.ok(Math.min(...found.map(v => magnitude(sub(div(v, c(truth.re * 50, truth.im * 50)), one)))) < 1e-8);
    }); }
});
test('the reading of the load of port 1 as port 2 would give it takes the place of its own, and LRRM goes on until it fits all three pairs', () => {
  const { add, sub, mul, div, magnitude } = require('../../build/packages/rf-core/complex'), at = (q, k, i = 0) => c(q.network.data[2 * (k * q.network.ports ** 2 + i)], q.network.data[2 * (k * q.network.ports ** 2 + i) + 1]);
  let seed = 5; const u = () => ((seed = seed * 48271 % 2147483647) / 2147483647 - .5) * 6e-3, b = boards(hz, left, right), thru = b.through(), [l1, l2] = [b.behind(siemens(ONE)), b.behind(siemens(TWO))], s = b.behind(short), o = b.behind(open);
  hz.forEach((f, k) => {
    const w = 2 * Math.PI * f, y1 = relative(ONE)(w), y2 = relative(TWO)(w), t = [0, 1, 2, 3].map(i => at(thru, k, i)), T = [[t[0], t[1]], [t[2], t[3]]], pair = (v, n = 0) => v.map(q => add(at(q, k), c(n * u(), n * u()))), carry = r => div(add(sub(mul(t[1], t[2]), mul(t[0], t[3])), mul(t[0], r)), sub(r, t[3])), back = x => div(add(mul(t[3], x), sub(mul(t[1], t[2]), mul(t[0], t[3]))), sub(x, t[0]));
    for (const third of [undefined, pair(o)]) { const q = reflectMatch(T, { short: pair(s), ...(third ? { open: third } : {}), load: [at(l1[0], k), at(l2[1], k)] }, [y1, y2]), want = carry(at(l1[1], k)); assert.ok(magnitude(sub(div(q.carried, want), c(1))) < 1e-8, `${f} ${magnitude(sub(div(q.carried, want), c(1)))}`); }
    // With noise the three pairs do not agree, and the answer has to be that of the equal pair which it says.
    const boardsNow = { short: pair(s, 1), open: pair(o, 1), load: pair([l1[0], l2[1]], 1) }, q = reflectMatch(T, boardsNow, [y1, y2]), terms = ['forward', 'reverse'].flatMap(way => ['directivity', 'sourceMatch', 'reflectionTracking'].map(term => [way, term]));
    const off = Math.min(...[false, true].map(turned => { const e = reflectMatch(T, { ...boardsNow, load: [boardsNow.load[0], back(q.carried)] }, [y1, y1], turned); return Math.max(...terms.map(([way, term]) => magnitude(sub(q.terms[way][term], e.terms[way][term])))); })); assert.ok(off < 1e-8, `${f} ${off}`);
  });
});
test('loads that have nothing in common are solved as well, in LRRM from what the short says', async () => {
  const b = boards(hz, left, right), at = (method, r) => { const j = told(method, b, 0), l1 = b.behind(() => c(1 / 50)), l2 = b.behind(w => c(1 / r, w * 1e-13)); return runCalibration({ ...j, measured: { ...j.measured, load: [l1[0], l2[1]] }, value: value(() => c(1), w => c(50 / r, w * 5e-12)) }); };
  for (const method of ['lrm', 'lrrm']) for (const r of [5, 20, 130, 900]) { const o = await at(method, r); assert.ok(worst(o, device(hz, part)) < 1e-7, `${method} ${r} ${worst(o, device(hz, part))}`); }
});
test('one more line tells what the load of either port is, and the device comes back', async () => {
  const wide = grid(1e8, 4e10, 200), b = boards(wide, left, right), of = { lrm: 'short', lrrm: 'open' }, far = b.through(line(53, 45));
  for (const method of ['lrm', 'lrrm']) {
    const j = uneven(method, b, { line: far }), o = await runCalibration(j), q = o.load.line; assert.ok(q, o.load.lost); assert.equal(o.load.lost, undefined); near(q.ohms, 53, 1e-3, 'line'); assert.ok(worst(o, device(wide, part)) < 2e-4, `${method} ${worst(o, device(wide, part))}`);
    assert.ok(worst(await runCalibration({ ...j, line: undefined }), device(wide, part)) > .05, 'without the line both loads are one resistor with one inductance'); assert.notEqual(loadOf(j), loadOf({ ...j, line: undefined })); assert.equal(loadOf(j), o.load, 'worked out once');
  }
  // A line that tells nothing is said so, and the load is found as without it.
  const j = uneven('lrrm', b), plain = loadOf(j); for (const [pick, why] of [[j.thru, /一樣長|同一個檔案/], [b.through(w => line(53, -20)(w)), /要比直通長/]]) { const l = loadOf({ ...j, line: pick }); assert.match(l.lost, why); assert.equal(l.line, undefined); near(l.henries, plain.henries, 1e-12); }
});
test('the ports are compared with the equation that LRRM has to spare', async () => {
  const b = boards(hz, left, right), j = told('lrrm', b, 4e-11), same = await runCalibration(j); for (const k of ['short', 'open', 'load']) assert.ok(same.apart[k].most < 1e-9, k); assert.equal((await runCalibration(told('lrm', b, 4e-11))).apart, undefined);
  const other = b.behind(w => c(0, w * 9e-14)), o = await runCalibration({ ...j, measured: { ...j.measured, open: [j.measured.open[0], other[1]] } }); assert.ok(['short', 'open', 'load'].every(k => o.apart[k].most > .02 && hz.includes(o.apart[k].hz)), JSON.stringify(o.apart));
  // Loads that are known to differ are no fault.
  const known2 = await runCalibration(uneven('lrrm', b, { value: value(relative(ONE), relative(TWO)) })); assert.ok(known2.apart.load.most < 1e-9, String(known2.apart.load.most));
});
