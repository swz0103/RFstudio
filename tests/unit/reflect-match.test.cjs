// LRM and LRRM on boards whose answer is known, seen through error boxes that the methods are not told about.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, y, boards, device, worst, grid, all, net } = require('../support/boards.cjs');
const { runCalibration, loadOf } = require('../../build/packages/calibration/workflow'), { loadInductance } = require('../../build/packages/calibration/reflect-match'), { terminateSwitchTerms } = require('../../build/packages/calibration/switch-terms'), { errorRange } = require('../../build/packages/calibration/error-range');
const hz = grid(1e8, 7e9, 139), jw = (w, v) => c(0, w * v), half = line(46, 90, .01);
// Two halves that are neither alike nor symmetric.
const left = w => times(line(50, 400, .03)(w), shunt(jw(w, 3e-13)), series(c(.4, w * 5e-10)), line(44, 35, .01)(w)), right = w => times(line(47, 28, .012)(w), series(c(.2, w * 3e-10)), shunt(c(2e-4, w * 2e-13)), line(50, 310, .02)(w));
const short = y(rlc(.05, 6e-11)), open = w => c(1e-6, w * 4e-14), load = w => c(1 / 51.3, w * 7e-14), part = w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13)));
const job = (method, b, dut, more = {}) => ({ method, dut: b.through(dut), thru: b.through(), measured: { short: b.behind(short), load: b.behind(load), open: b.behind(open) }, ...more }), known = w => c(50 / 51.3, w * 7e-14 * 50);

test('LRM and LRRM give the device back without being told what the short and the open are', async () => {
  const b = boards(hz, left, right);
  for (const method of ['lrm', 'lrrm']) for (const dut of [part, w => line(38, 60, .01)(w), w => times(shunt(c(.01)), series(c(30)))]) {
    const o = await runCalibration(job(method, b, dut, { admittance: f => known(2 * Math.PI * f) }));
    assert.ok(worst(o, device(hz, dut)) < 1e-9, method + ' ' + worst(o, device(hz, dut))); assert.ok(o.rows.every(r => !r.weak));
  }
});
test('a device that lets nothing through is still corrected on both sides', async () => {
  const b = boards(hz, left, right), one = b.behind(w => c(.004, w * 1e-13)), dut = all(net(hz, 2, (w, k) => [0, 1].map(i => [0, 1].map(j => i === j ? c(one[i].network.data[2 * k], one[i].network.data[2 * k + 1]) : c(0))))), o = await runCalibration({ ...job('lrm', b), dut, admittance: f => known(2 * Math.PI * f) });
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
  near(loadInductance([{ hz: 1e9, seen: p.seen }, { hz: 2.5e9, seen: q.seen }], R).henries, (p.h * w1 * p.x + q.h * w2 * q.x) / (p.h * w1 * w1 + q.h * w2 * w2), 1e-9);
  // That is what the variance is: readings that are all equally uncertain, drawn many times.
  let seed = 7; const draw = () => { const u = () => (seed = seed * 48271 % 2147483647) / 2147483647; return Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); }; for (const [g, b] of [[.02, -3], [.01, .8], [.3, -1.2]]) {
    const t = at(g, b), n = 40000, e = 1e-4; let sum = 0; for (let i = 0; i < n; i++) sum += (loadInductance([{ hz: 1e9, seen: c(t.seen.re + e * draw(), t.seen.im + e * draw()) }], R).henries * w1 - t.x) ** 2; near(Math.sqrt(sum / n), e * R / (2 * Math.sqrt(t.h)), .02, `y = ${g} + ${b}j:`);
  }
  // An ideal short or open tells nothing, whatever the load is, and neither does 0 Hz.
  assert.deepEqual(loadInductance([{ hz: 1e9, seen: c(-1) }, { hz: 2e9, seen: c(1) }, { hz: 0, seen: p.seen }], R), { henries: 0, from: 0, to: 0, points: 0 });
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
test('a short beyond an eighth of a wave is followed from below; LRRM marks where short and open look alike', async () => {
  const far = f => w => { const [[a, b], [e, d]] = line(50, 55)(w), v = f(w), n = { re: a.re + b.re * v.re - b.im * v.im, im: a.im + b.re * v.im + b.im * v.re }, m = { re: e.re + d.re * v.re - d.im * v.im, im: e.im + d.re * v.im + d.im * v.re }, q = n.re ** 2 + n.im ** 2; return c((m.re * n.re + m.im * n.im) / q, (m.im * n.re - m.re * n.im) / q); };
  const b = boards(hz, left, right), measured = { short: b.behind(far(short)), open: b.behind(far(open)), load: b.behind(load) }, run = method => runCalibration({ ...job(method, b, part), measured, admittance: f => known(2 * Math.PI * f) });
  const lrm = await run('lrm'); assert.ok(worst(lrm, device(hz, part)) < 1e-8, String(worst(lrm, device(hz, part)))); assert.ok(lrm.rows.every(r => !r.weak));
  const lrrm = await run('lrrm'), odd = lrrm.rows.filter(r => r.weak || r.reason).map(r => r.hz); assert.ok(odd.length > 3 && odd.length < 60, String(odd.length)); assert.ok(Math.min(...odd) < 4.5e9 && Math.max(...odd) > 3.5e9, odd.join());
  // A sweep that only starts there cannot tell a short from an open, so nothing in it is called good.
  const high = grid(2.4e9, 7e9, 41), h = boards(high, left, right), o = await runCalibration({ ...job('lrm', h, part), measured: { short: h.behind(far(short)), load: h.behind(load) }, admittance: f => known(2 * Math.PI * f) }); assert.ok(o.rows.every(r => r.weak));
});
test('switch terms are taken off the thru and the device', async () => {
  const b = boards(hz, left, right), f = c(.03, .02), r = c(-.04, .01), one = z => all(net(hz, 1, () => [[z]])), m = p => all(net(hz, 2, (_, k) => terminateSwitchTerms([0, 1].map(i => [0, 1].map(j => c(p.network.data[8 * k + 4 * i + 2 * j], p.network.data[8 * k + 4 * i + 2 * j + 1]))), { forward: f, reverse: r })));
  const base = job('lrm', b, part, { admittance: q => known(2 * Math.PI * q) }), raw = { ...base, thru: m(base.thru), dut: m(base.dut) }, right1 = await runCalibration({ ...raw, switches: [one(r), one(f)] });
  assert.deepEqual(loadOf({ ...raw, switches: [one(r), one(f)] }), right1.load); assert.ok(worst(right1, device(hz, part)) < 1e-9, String(worst(right1, device(hz, part)))); assert.ok(worst(await runCalibration(raw), device(hz, part)) > 1e-3);
});
test('the reach of repeat errors can be found for LRM as for the other methods', async () => {
  const few = grid(1e8, 3e9, 24), b = boards(few, half, half), j = told('lrm', b, 4e-11), o = await runCalibration(j), r = await errorRange(j, o, 1e-3); assert.ok(r.radius.every(m => m.flat().every(v => v > 0 && v < .1))); assert.ok(r.readings >= 12);
});
