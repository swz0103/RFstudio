// One piece taken off and put on again: the mean of its readings, and a range that rests on their own scatter.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { c, grid, all, net, boards, line, rlc, y } = require('../support/boards.cjs');
const B = '../../build/packages/calibration/', { averaged, repeatsOf, scatter } = require(B + 'repeats'), { runCalibration } = require(B + 'workflow'), { errorRange, fewer } = require(B + 'error-range');
const { againKey, againOf, emptyCalibration, parseCalibration, storedCalibration, usesAgain } = require('../../build/packages/model/calibration-setup');
const hz = grid(1e9, 2e10, 20), REACH = Math.sqrt(Math.log(20)), ideal = { kind: 'ideal' }, near = (a, b, part, what = '') => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${what} ${a} is not ${b}`);
const one = (f, at = hz) => all(net(at, 1, (w, k) => [[f(w / 2 / Math.PI, k)]])), nets = (...v) => v.map(x => one(() => x).network), definitions = { short: ideal, open: ideal, load: ideal, thru: ideal };
const sol = (short, open, load, dut) => ({ method: 'sol', dut, measured: { short, open, load }, definitions });

test('the mean of complex readings and the variance of a single one', () => {
  const m = averaged(nets(c(.1, .2), c(.3, .2), c(.2, .5))); near(m.data[0], .2, 1e-12); near(m.data[1], .3, 1e-12); const r = repeatsOf(m); assert.equal(r.count, 3);
  // |x - mean|²: .01 + .01, .01 + .01 and 0 + .04, over two.
  near(r.spread[0], .04, 1e-12); near(scatter(m, [0]), .2, 1e-12); assert.equal(m.freqHz.length, 20);
  const [alone] = nets(c(1)); assert.equal(averaged([alone]), alone); assert.equal(repeatsOf(alone), undefined); assert.equal(scatter(alone, [0]), undefined);
  // A frequency that one of them has no reading for has no mean.
  const hole = { ...nets(c(.1))[0] }; hole.mask = Uint8Array.from(hole.mask, (_, k) => k === 4 ? 0 : 1); const h = averaged([nets(c(.3))[0], hole]); assert.equal(h.mask[4], 0); assert.equal(h.mask[5], 1); near(h.data[0], .2, 1e-12);
});
test('only readings that can be averaged point by point are', () => {
  const [a] = nets(c(.1)); assert.throws(() => averaged([a, one(() => c(.1), grid(1e9, 2e10, 21)).network]), /頻率/); assert.throws(() => averaged([a, one(() => c(.1), grid(1e9, 1.9e10, 19)).network]), /頻率/);
  assert.throws(() => averaged([a, { ...a, z0: [c(75)] }]), /參考阻抗/); assert.throws(() => averaged([a, all(net(hz, 2, () => [[c(0), c(1)], [c(1), c(0)]])).network]), /埠數/);
});
test('the range takes the scatter of the files where there are some, and the stated repeatability elsewhere', async () => {
  // A device that looks like the load moves with the load alone and with its own reading.
  const s = .002, apart = [c(s), c(-s), c(0, s), c(0, -s)], load = { ...one(() => c(0)), network: averaged(nets(...apart)) }, variance = 4 * s * s / 3, j = sol(one(() => c(-1)), one(() => c(1)), load, one(() => c(0)));
  const o = await runCalibration(j), r = await errorRange(j, o, 1e-3), rows = r.radius(1e-3), stated = 1e-6, own = variance / 4, nu = (stated + own) ** 2 / (own ** 2 / 3);
  assert.ok(nu > 9 && nu < 10); for (const q of rows) { const t = q[0][0] / Math.sqrt(stated + own); near(t, 2.262157 + (1 / 9 - 1 / nu) / (1 / 9 - 1 / 10) * (2.228139 - 2.262157), 1e-4, 'effective degrees of freedom'); }
  // With nothing but the files left, the factor is that of four readings: 3.182 (JCGM 100:2008, table G.2).
  near(r.radius(1e-9)[0][0][0], 3.182446 * Math.sqrt(own), 1e-4); near(rows[0][0][0], r.radius(1e-3, Infinity)[0][0][0], 1e-12);
  // The stated repeatability may itself come from a few files.
  const wide = r.radius(1e-3, 3)[0][0][0]; assert.ok(wide > rows[0][0][0] && wide < 4.302653 * Math.sqrt(stated + own)); near((await errorRange(sol(one(() => c(-1)), one(() => c(1)), one(() => c(0)), one(() => c(0))), o, 1e-3)).radius(1e-3, 3)[0][0][0], REACH * fewer(3) * Math.SQRT2 * 1e-3, 1e-3);
});
test('the 95 % circle holds the true value as often as it says, with four readings of each piece', async () => {
  // Along one line each, and an open seven times as much as a short: nearly what connectors were measured to do.
  let seed = 31; const even = () => (seed = seed * 48271 % 2147483647) / 2147483647, far = (s, t) => { const r = s * Math.sqrt(-2 * Math.log(even())) * Math.cos(2 * Math.PI * even()); return c(r * Math.cos(t), r * Math.sin(t)); };
  const at = (v, s, t = 0) => one(() => { const e = far(s, t); return c(v.re + e.re, v.im + e.im); }, wide).network, wide = grid(1e7, 1e10, 1000), pieces = { short: [c(-1), .0005, .4], open: [c(1), .0035, 1.7], load: [c(0), .001, 3] }, true1 = c(.4, .5);
  const pick = n => ({ network: n, ports: [0] }), mean = k => pick(averaged(Array.from({ length: 4 }, () => at(...pieces[k])))), j = { method: 'sol', dut: pick(at(true1, 1e-9)), measured: { short: mean('short'), open: mean('open'), load: mean('load') }, definitions }, o = await runCalibration(j), radius = (await errorRange(j, o, 1e-6)).radius(1e-6);
  const inside = o.rows.filter((r, k) => Math.hypot(r.s[0][0].re - true1.re, r.s[0][0].im - true1.im) <= radius[k][0][0]).length / wide.length; assert.ok(inside > .935 && inside < .975, String(inside));
});
test('where the range is drawn, the mean of n readings moves by their scatter over the root of n, with the degrees of freedom of the fewest', async () => {
  const few = grid(1e9, 2e10, 12), b = boards(few, line(47, 90, .01), line(52, 80, .01)), kinds = { short: y(rlc(.05, 6e-11)), load: y(rlc(50, 2e-11)) }, [short1, short2] = b.behind(kinds.short), s = 2e-4;
  // n readings evenly on a circle of radius r around the truth have the variance r² n / (n - 1).
  const spread = n => { const r = s * Math.sqrt((n - 1) / n); return averaged(Array.from({ length: n }, (_, i) => { const t = 2 * Math.PI * i / n, d = short1.network.data.map((v, k) => v + r * (k % 2 ? Math.sin(t) : Math.cos(t))); return { ...short1.network, data: d }; })); };
  const radii = await Promise.all([4, 9].map(async n => { const network = spread(n); near(scatter(network, [0]), s, 1e-9); const j = { method: 'lrm', dut: b.through(w => line(60, 20)(w)), thru: b.through(), measured: { short: [{ ...short1, network }, short2], load: b.behind(kinds.load) } }; return (await errorRange(j, await runCalibration(j), 1e-12)).radius(1e-12); }));
  radii[0].forEach((m, k) => near(m[0][0] / radii[1][k][0][0], 3.182446 / 2 / (2.306004 / 3), 1e-3, 'twice as few readings'));
});
test('further readings are kept in the project, which older programs then refuse', () => {
  const ids = new Set(['a', 'b', 'c']), chosen = { short0: 'a', [againKey('short0', 2)]: 'b', [againKey('short0', 3)]: 'c' }, s = { ...emptyCalibration, chosen: { 2: chosen, 4: {} } }; assert.deepEqual(againOf(chosen, 'short0'), ['b', 'c']); assert.equal(usesAgain(s), true); assert.equal(usesAgain(emptyCalibration), false);
  assert.equal(usesAgain({ ...emptyCalibration, chosen: { 2: { short0: 'a', 'match-value0': 'b', 'line1:12': 'c', 'instrument-switch0': 'a' }, 4: {} } }), false); assert.deepEqual(parseCalibration(JSON.parse(JSON.stringify(s)), ids).chosen[2], chosen); assert.deepEqual(againOf(storedCalibration(s, new Set(['a', 'c'])).chosen[2], 'short0'), ['c'], 'a file that is gone is left out');
});
