// LRM and LRRM on boards whose answer is known, seen through error boxes that the methods are not told about.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, y, boards, device, worst, grid, all, net } = require('../support/boards.cjs');
const { runCalibration, loadOf } = require('../../build/packages/calibration/workflow'), { loadFromThru } = require('../../build/packages/calibration/reflect-match'), { terminateSwitchTerms } = require('../../build/packages/calibration/switch-terms'), { errorRange } = require('../../build/packages/calibration/error-range');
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
test('the value of the load is worked out from the load and thru files, and the band it came from is told', async () => {
  const b = boards(hz, half, half);
  for (const method of ['lrm', 'lrrm']) {
    const o = await runCalibration(job(method, b, part)); assert.ok(Math.abs(o.load.ohms - 51.3) < 1e-6, String(o.load.ohms)); assert.ok(Math.abs(o.load.farads - 7e-14) < 1e-20, String(o.load.farads)); assert.ok(o.load.misfit < 1e-9);
    assert.deepEqual([o.load.from, o.load.to, o.load.points], [1e8, hz[9], 10]); assert.ok(worst(o, device(hz, part)) < 1e-8, method); assert.deepEqual(loadOf(job(method, b, part)), o.load);
  }
  // Three times the lowest frequency, once that is more than ten points; 0 Hz does not count.
  const fine = [0, ...grid(1e8, 7e9, 801)], f = boards(fine.slice(1), half, half), l = f.behind(load), t = f.through().network, at = (n, i, p, q) => c(n.data[2 * ((i - 1) * n.ports ** 2 + p * n.ports + q)], n.data[2 * ((i - 1) * n.ports ** 2 + p * n.ports + q) + 1]);
  const v = loadFromThru(fine, i => [0, 1].map(p => [0, 1].map(q => at(t, i, p, q))), (i, p) => at(l[p].network, i, 0, 0), 50); assert.equal(v.from, 1e8); assert.equal(v.points, 24); assert.ok(v.to <= 3e8 && v.to > 2.9e8); assert.ok(Math.abs(v.ohms - 51.3) < 1e-6);
});
test('halves that are not alike move the load a little at the low end, and the result says by how much it does not fit', async () => {
  const o = await runCalibration(job('lrm', boards(hz, w => times(line(50, 60)(w), shunt(jw(w, 5e-14))), w => line(47, 70)(w)), part)); assert.ok(Math.abs(o.load.ohms - 51.3) < .1, String(o.load.ohms)); assert.ok(o.load.misfit < .02);
});
test('a file that is no load is refused, and so are too few readings', async () => {
  const b = boards(hz, half, half), bad = f => runCalibration({ ...job('lrm', b, part), measured: { short: b.behind(short), load: b.behind(f) } });
  await assert.rejects(bad(open), /不像匹配/); await assert.rejects(bad(() => c(1 / 900)), /不像匹配/);
  const few = grid(1e9, 1.2e9, 2), q = boards(few, half, half); await assert.rejects(runCalibration(job('lrm', q, part)), /低頻沒有足夠/);
  await assert.rejects(runCalibration({ ...job('lrrm', b, part), measured: { short: b.behind(short), load: b.behind(load) } }), /開路/);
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
  const few = grid(1e8, 3e9, 24), b = boards(few, half, half), j = job('lrm', b, part), o = await runCalibration(j), r = await errorRange(j, o, 1e-3); assert.ok(r.radius.every(m => m.flat().every(v => v > 0 && v < .1))); assert.ok(r.readings >= 12);
});
