// Methods side by side on boards whose answer is known: what an unused line proves, and what it does not.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, y, boards, device, grid, inv, add } = require('../support/boards.cjs');
const { fitUniformLine, uniformLine, checkLines, lineError, PASS } = require('../../build/packages/calibration/line-check'), { compareMethods, recommended, distance, withLoadFromLines } = require('../../build/packages/calibration/compare'), { runCalibration } = require('../../build/packages/calibration/workflow');
const hz = grid(1e8, 7e9, 277), jw = (w, v) => c(0, w * v), half = line(46, 90, .01), ideal = { kind: 'ideal' }, definitions = { short: ideal, open: ideal, load: ideal, thru: ideal };
const points = (hz, f) => { const n = device(hz, f); return hz.map((f, k) => ({ hz: f, s: [0, 1].map(i => [0, 1].map(j => c(n.data[8 * k + 4 * i + 2 * j], n.data[8 * k + 4 * i + 2 * j + 1]))) })); };
const near = (a, b, part) => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${a} is not ${b}`);

test('a uniform line is found whatever its impedance, delay and loss', () => {
  for (const [ohms, ps, loss] of [[41, 48, .004], [50.5, 400, .02], [75, 12, .001], [30, 1500, .08]]) { const p = points(hz, line(ohms, ps, loss)), f = fitUniformLine(p, 50); near(f.ohms, ohms, 1e-6); near(f.seconds, ps * 1e-12, 1e-6); near(f.loss, loss, 1e-4); assert.ok(lineError([p], 50, 7e9) < 1e-9); const u = uniformLine(f, hz[40], 50); near(u[0], p[40].s[0][0].re, 1e-5); }
  assert.throws(() => fitUniformLine(points(hz.slice(0, 3), line(50, 50)), 50), /太少/); assert.throws(() => checkLines([], 50), /沒有線可以驗證/);
});
test('the limit is the last frequency before the smoothed error passes 5 %, found from the low end upwards', () => {
  // An error that grows with the square of the frequency, the same size on all four parameters.
  const bad = (f, at) => points(hz, f).map((p, k) => ({ ...p, s: p.s.map(r => r.map(z => c(z.re + .05 * (p.hz / at) ** 2 * (k % 2 ? 1 : -1), z.im))) })), k = checkLines([bad(line(41, 48), 4e9), bad(line(41, 24), 4e9)], 50);
  assert.ok(!k.whole && Math.abs(k.limit - 4e9) < 1.5e8, String(k.limit)); near(k.lines[0].ohms, 41, .005); near(k.each[hz.findIndex(f => f >= 2e9)], .05 / 4, .1); assert.equal(PASS, .05);
  // One odd point is smoothed away; a line that never fits has no limit at all.
  const one = points(hz, line(41, 48)); one[100] = { ...one[100], s: one[100].s.map(r => r.map(z => c(z.re + .1, z.im))) }; const q = checkLines([one], 50); assert.ok(q.whole); assert.equal(q.limit, hz.at(-1));
  assert.equal(checkLines([points(hz, line(41, 48)).map((p, k) => ({ ...p, s: p.s.map(r => r.map(z => c(z.re + (k % 2 ? .3 : -.3), z.im))) }))], 50).limit, 0);
});
test('errors within a tenth of each other are equal, then fewer boards win; a method that needs outside values comes last', () => {
  const r = (key, error, boards, given, limit = 4e9) => ({ key, error, boards, given, limit });
  assert.equal(recommended([r('a', .0183, 3, false), r('b', .0178, 4, false)]), 'a'); assert.equal(recommended([r('a', .03, 3, false), r('b', .0178, 4, false)]), 'b'); assert.equal(recommended([r('a', .0183, 3, false), r('b', .001, 4, true)]), 'a');
  assert.equal(recommended([r('a', undefined, 3, false), r('b', .02, 4, true)]), 'b'); assert.equal(recommended([r('a', .4, 3, false, 0)]), undefined); assert.equal(recommended([]), undefined); assert.equal(recommended([r('a', 9e-5, 3, false), r('b', 1e-9, 4, false)]), 'a', 'both are nothing');
});
const world = (load, more = {}) => {
  const b = boards(hz, half, half), short = y(rlc(0, 6e-11)), open = w => c(0, w * 4e-14), dut = b.through(w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13)))), measured = { short: b.behind(short), open: b.behind(open), load: b.behind(load) }, l = [[41, 24], [41, 48]].map(v => b.through(line(...v)));
  const lines = (...n) => ({ dut, lines: [{ lengthM: 0, picks: [b.through()] }, ...n.map(k => ({ lengthM: [4e-3, 8e-3][k], picks: [l[k]] }))], reflect: [measured.short], reflectKind: 'short', plane: 'thru-midpoint' });
  return [{ key: 'solt', job: { method: 'solt', dut, measured, thru: [b.through()], definitions }, lines: l, boards: 4, given: true }, { key: 'lrm', job: { method: 'lrm', dut, measured, thru: b.through(), loadOhms: 51.3 }, lines: l, boards: 3, given: false }, { key: 'lrrm', job: { method: 'lrrm', dut, measured, thru: b.through(), loadOhms: 51.3 }, lines: l, boards: 4, given: false },
    { key: 'trl', job: { method: 'trl', ...lines(1) }, lines: [l[0]], boards: 3, given: true }, { key: 'mtrl', job: { method: 'mtrl', ...lines(0, 1) }, lines: [], boards: 4, given: true }, ...(more.entries ?? [])];
};
const simple = y(rlc(51.3, 1.8e-10));

test('with a load that is a resistor and an inductance LRM passes everywhere; ideal standards and a line taken as 50 ohm do not give the device', async () => {
  const q = await compareMethods(world(simple)), at = k => q.rows.find(r => r.key === k); assert.equal(q.best, 'lrm'); assert.equal(q.lead, 'lrm'); assert.equal(q.top, 7e9); assert.ok(at('lrm').check.whole && at('lrm').error < 1e-6 && at('lrrm').error < 1e-6);
  for (const k of ['lrm', 'lrrm']) { near(at(k).part.farads, 5.4e-12, 1e-6); near(at(k).part.henries, 4.5e-10, 1e-6); } assert.equal(at('lrm').apart, undefined); assert.ok(at('lrrm').apart < 1e-7);
  assert.ok(at('solt').error > .01 && at('solt').apart > .01, 'the reflects are not ideal'); near(at('lrm').check.lines[1].ohms, 41, 1e-5);
  // The line of TRL passes although every impedance is off by 41 / 50: that is why its assumption counts.
  assert.ok(at('trl').error < 1e-5); near(at('trl').part.farads, 5.4e-12 * 41 / 50, .02); assert.equal(at('mtrl').error, undefined); assert.equal(at('mtrl').check, undefined);
  assert.ok(q.second.apart < 1e-3, 'the lines give the same load: ' + q.second.apart);
});
test('a load that changes towards the top ends what is passed, and the second way of finding it shows how much that matters', async () => {
  // One inductance stands for the load at all frequencies, so a capacitance beside it is missed.
  const real = w => add(inv(c(51.3, w * 1.2e-9)), jw(w, 7e-14)), q = await compareMethods(world(real)), lrm = q.rows.find(r => r.key === 'lrm'); assert.ok(!lrm.check.whole && lrm.check.limit > 1.5e9 && lrm.check.limit < 6e9, String(lrm.check.limit)); assert.equal(q.best, 'lrm'); assert.equal(q.top, Math.max(lrm.check.limit, q.rows.find(r => r.key === 'lrrm').check.limit)); assert.ok(lrm.error < PASS); assert.ok(q.second.apart > .005 && q.second.apart < .1, String(q.second.apart));
  const e = world(real)[1], fixed = await withLoadFromLines(e), true1 = await runCalibration({ ...e.job, admittance: f => { const v = real(2 * Math.PI * f); return c(v.re * 50, v.im * 50); } }), plain = await runCalibration(e.job); assert.ok(distance(fixed, true1, 6e9) < distance(plain, true1, 6e9) / 5, `${distance(fixed, true1, 6e9)} ${distance(plain, true1, 6e9)}`);
});
test('without lines nothing is recommended, a method that fails says why, and the work can be stopped', async () => {
  const all = world(simple), none = await compareMethods(all.slice(0, 3).map(e => ({ ...e, lines: [] }))); assert.equal(none.best, undefined); assert.equal(none.top, 0); assert.equal(none.lead, 'lrm'); assert.ok(none.rows.every(r => r.part && r.error === undefined && (r.key === 'lrm' ? r.apart === undefined : r.apart > 0))); assert.equal(none.second, undefined);
  const lrm = all[1], broken = { ...lrm, key: 'x', job: { ...lrm.job, measured: { ...lrm.job.measured, load: lrm.job.measured.short } } }, q = await compareMethods([broken, lrm]); assert.match(q.rows[0].reason, /看起來一樣/); assert.equal(q.best, 'lrm');
  let seen = 0; assert.equal(await compareMethods(all, undefined, () => ++seen < 4), undefined); assert.equal(seen, 4); assert.equal(await withLoadFromLines(all[0]), undefined);
});
