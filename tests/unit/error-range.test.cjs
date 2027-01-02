// How far a calibration can move: by how well readings repeat, and by how well the standards are known.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { c, times, series, shunt, line, rlc, y, boards, grid, all, net, mul } = require('../support/boards.cjs');
const B = '../../build/packages/calibration/', { runCalibration, spareSummary, prepared } = require(B + 'workflow'), { errorRange, inProportion, magnitudeBand, repeatability, fewer } = require(B + 'error-range'), { frequenciesOf } = require(B + 'worked');
const LIGHT = 299792458, REACH = Math.sqrt(Math.log(20)), turn = a => c(Math.cos(a), Math.sin(a)), ideal = { kind: 'ideal' }, file = (...p) => ({ kind: 'file', picks: p }), near = (a, b, part, what = '') => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${what} ${a} is not ${b}`);
const one = (hz, f) => all(net(hz, 1, w => [[f(w / 2 / Math.PI)]])), two = (hz, f) => all(net(hz, 2, w => f(w / 2 / Math.PI))), hz = grid(1e9, 2e10, 20);
/** A perfect analyzer: a reading is the value itself. */
const sol = (dut, definitions = { short: ideal, open: ideal, load: ideal, thru: ideal }) => ({ method: 'sol', dut: one(hz, () => dut), measured: { short: one(hz, () => c(-1)), open: one(hz, () => c(1)), load: one(hz, () => c(0)) }, definitions });

test('a tolerance of a standard moves what looks like that standard by its whole size', async () => {
  const at = async (dut, tolerance) => { const j = sol(dut), o = await runCalibration(j); return (await errorRange(j, o, 1e-6, tolerance)).radius(1e-9); };
  const open = await at(c(1), { lengthM: 1e-4 }); hz.forEach((f, k) => near(open[k][0][0], REACH * 4 * Math.PI * f * 1e-4 / Math.sqrt(3) / LIGHT, 1e-3, 'an open'));
  // Halfway round nothing but both lengths and the load count, with weights that follow from the three values.
  const load = await at(c(0), { reflection: .01 }); for (const r of load) near(r[0][0], REACH * .01, 1e-3, 'a load');
  const half = await at(c(.5), { reflection: .01 }); for (const r of half) near(r[0][0], REACH * .01 * .75, 1e-2, 'a load matters by 1 − Γ²');
  const exact = await at(c(1), { reflection: .01 }); for (const r of exact) assert.ok(r[0][0] < 1e-6, 'and not at all for an open');
});
test('a transmission repeats in proportion to its size', async () => {
  const thru = f => [[c(0), turn(-2 * Math.PI * f * 2e-11)], [turn(-2 * Math.PI * f * 2e-11), c(0)]], pair = v => [one(hz, () => v), one(hz, () => v)];
  const j = a => ({ method: 'solt', dut: two(hz, () => [[c(0), c(a)], [c(a), c(0)]]), thru: [two(hz, thru)], measured: { short: pair(c(-1)), open: pair(c(1)), load: pair(c(0)) }, definitions: { short: ideal, open: ideal, load: ideal, thru: file(two(hz, thru)) } });
  // The device and the thru count once each.
  for (const a of [1, .1, .001]) { const o = await runCalibration(j(a)), e = await errorRange(j(a), o, 1e-3); for (const r of e.radius(1e-3)) near(r[1][0], REACH * Math.SQRT2 * 1e-3 * a, .02, 'size ' + a); }
});
test('the band of a length is narrower than the circle, and open below once the circle holds zero', () => {
  const [lo, hi] = magnitudeBand(1, .1); near(hi - 1, .1 * 1.959964 / Math.sqrt(2 * Math.log(20)), 1e-9); near(1 - lo, hi - 1, 1e-9); assert.equal(magnitudeBand(.1, .1)[0], 0); assert.ok(magnitudeBand(.1, .1)[1] > .17);
});
/** Every reading with noise of its own, as often as wanted, and the share of what comes out that lies in the circles. */
let seed = 7919; const even = () => (seed = seed * 16807 % 2147483647) / 2147483647, normal = () => { const r = Math.sqrt(-2 * Math.log(even())), t = 2 * Math.PI * even(); return [r * Math.cos(t), r * Math.sin(t)]; };
const noisy = (p, rep) => { const n = p.network, d = Float64Array.from(n.data), k = n.ports; for (let i = 0; i < d.length / 2; i++) { const own = Math.floor(i % (k * k) / k) === i % (k * k) % k, s = rep * (own ? 1 : Math.hypot(d[2 * i], d[2 * i + 1])) / Math.SQRT2, [a, z] = normal(); d[2 * i] += s * a; d[2 * i + 1] += s * z; } return { ...p, network: { ...n, data: d } }; };
const inside = async (o, radius, rep, times, again) => { let held = 0, count = 0; for (let k = 0; k < times; k++) { const r = await runCalibration(again(p => noisy(p, rep))); r.rows.forEach((row, i) => { if (o.rows[i].weak) return; o.rows[i].s.forEach((q, x) => q.forEach((w, z) => { count++; if (row.s && Math.hypot(row.s[x][z].re - w.re, row.s[x][z].im - w.im) <= radius[i][x][z]) held++; })); }); } return held / count; };
test('the 95 % circle of LRM and LRRM holds what fresh noise does', async () => {
  const few = grid(1e8, 7e9, 20), left = w => times(line(50, 400, .03)(w), shunt(c(0, w * 3e-13)), series(c(.4, w * 5e-10)), line(44, 35, .01)(w)), right = w => times(line(47, 28, .012)(w), series(c(.2, w * 3e-10)), line(50, 310, .02)(w)), b = boards(few, left, right);
  const part = w => times(shunt(c(0, w * 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(c(0, w * 1.2e-13))), behind = f => b.behind(f), rep = 1e-2;
  const given = { dut: b.through(part), thru: b.through(), measured: { short: behind(y(rlc(0, 6e-11))), load: behind(y(rlc(51.3, 9e-11))), open: behind(w => c(0, w * 4e-14)) }, loadOhms: 51.3 };
  for (const method of ['lrm', 'lrrm']) {
    const j = { method, ...given }, o = await runCalibration(j), e = await errorRange(j, o, rep), radius = e.radius(rep); assert.equal(e.only, rep); assert.ok(e.runs >= 100);
    const held = await inside(o, radius, rep, 60, n => ({ ...j, dut: n(j.dut), thru: n(j.thru), measured: Object.fromEntries(Object.entries(j.measured).map(([k, v]) => [k, v.map(n)])) })); assert.ok(held > .92 && held < .98, method + ' ' + held);
  }
  // What is not known of the load moves the impedances by the same part.
  const j = { method: 'lrm', ...given }, o = await runCalibration(j), plain = (await errorRange(j, o, 1e-6)).radius(1e-6), wide = (await errorRange(j, o, 1e-6, { ohms: .01 })).radius(1e-6); assert.ok(wide[3][0][0] > 20 * plain[3][0][0]);
  // So does a tolerance when files say what the loads are. Both values move together, so a device equal to the load moves by half of it over the root of 3.
  const same = y(rlc(50, 0)), f = { ...j, dut: all(net(few, 2, (w, k) => { const r = behind(same); return [0, 1].map(i => [0, 1].map(z => i === z ? c(r[i].network.data[2 * k], r[i].network.data[2 * k + 1]) : c(0))); })), measured: { ...given.measured, load: behind(same) }, value: [one(few, () => c(0)), one(few, () => c(0))] };
  const q = (await errorRange(f, await runCalibration(f), 1e-6, { ohms: .01 })).radius(1e-6); for (const r of q) near(r[0][0], 1.96 * .01 / 2 / Math.sqrt(3), .25, 'the load itself');
});
test('the 95 % circle holds what fresh noise does when one more line tells the loads', async () => {
  const few = grid(5e8, 2e10, 24), left = w => times(line(50, 120, .03)(w), shunt(c(0, w * 4e-14)), series(c(.4, w * 5e-11)), line(44, 15, .01)(w)), right = w => times(line(47, 18, .012)(w), series(c(.2, w * 3e-11)), line(50, 110, .02)(w)), b = boards(few, left, right), part = w => times(shunt(c(0, w * 3e-14)), series(c(4, w * 1e-10)), shunt(c(0, w * 2e-14)));
  const load = (r, l, q) => w => { const v = y(rlc(r, l))(w); return c(v.re, v.im + w * q); }, l1 = b.behind(load(50, 6e-11, 1e-14)), l2 = b.behind(load(50, 2e-11, 3e-14)), rep = 3e-3;
  const j = { method: 'lrrm', dut: b.through(part), thru: b.through(), line: b.through(line(53, 20)), measured: { short: b.behind(y(rlc(0, 2e-11))), load: [l1[0], l2[1]], open: b.behind(w => c(0, w * 1e-14)) }, loadOhms: 50 };
  let seed = 4711; const even = () => (seed = seed * 16807 % 2147483647) / 2147483647, two = () => { const r = Math.sqrt(-2 * Math.log(even())), t = 2 * Math.PI * even(); return [r * Math.cos(t), r * Math.sin(t)]; };
  const noisy = p => { const n = p.network, d = Float64Array.from(n.data), k = n.ports; for (let i = 0; i < d.length / 2; i++) { const own = Math.floor(i % (k * k) / k) === i % (k * k) % k, s = rep * (own ? 1 : Math.hypot(d[2 * i], d[2 * i + 1])) / Math.SQRT2, [a, z] = two(); d[2 * i] += s * a; d[2 * i + 1] += s * z; } return { ...p, network: { ...n, data: d } }; };
  const o = await runCalibration(j); assert.ok(o.load.line, o.load.lost); const range = await errorRange(j, o, rep), radius = range.radius(rep); let inside = 0, count = 0, lost = 0;
  for (let k = 0; k < 40; k++) { const r = await runCalibration({ ...j, dut: noisy(j.dut), thru: noisy(j.thru), line: noisy(j.line), measured: Object.fromEntries(Object.entries(j.measured).map(([n, v]) => [n, v.map(noisy)])) }); if (!r.load.line) lost++; r.rows.forEach((row, i) => row.s?.forEach((q, x) => q.forEach((v, z) => { const w = o.rows[i].s[x][z]; count++; if (Math.hypot(v.re - w.re, v.im - w.im) <= radius[i][x][z]) inside++; }))); }
  assert.equal(lost, 0); assert.ok(inside / count > .9 && inside / count < .985, String(inside / count));
  // Held against the range that leaves the line out of the noise, the circle would be too small.
  const quiet = (await errorRange({ ...j, line: undefined }, await runCalibration({ ...j, line: undefined }), rep)).radius(rep); assert.ok(radius.some((r, i) => r[0][0] > 1.2 * quiet[i][0][0]));
});
test('with large noise no method is in proportion to it: then the calibration is solved with noise there as well', async () => {
  // Cables that lose half of the wave at 1 GHz: what is read of a reflect gets small, and the noise large beside it.
  const few = grid(1e8, 7e9, 32), half = w => times(line(50, 200, .6)(w), shunt(c(0, w * 6e-13)), series(c(1, w * 1.2e-9)), line(44, 35, .02)(w)), b = boards(few, half, half), reflect = b.behind(w => c(0, w * 4e-14)), dut = b.through(w => times(series(c(20, w * 4e-10)), shunt(c(0, w * 1.5e-13)))), pair = k => b.behind(() => c([1e9, 0, .02][k]));
  const trl = { method: 'trl', dut, lines: [{ lengthM: 0, picks: [b.through()] }, { lengthM: 25e-3, picks: [b.through(line(41, 150))] }], reflect: [reflect], reflectKind: 'open', plane: 'thru-midpoint' }, solr = { method: 'solt', dut, thru: [b.through()], measured: { short: pair(0), open: pair(1), load: pair(2) }, definitions: { short: ideal, open: ideal, load: ideal, thru: { kind: 'unknown' } } };
  const fresh = { trl: n => ({ ...trl, dut: n(dut), lines: trl.lines.map(l => ({ ...l, picks: l.picks.map(n) })), reflect: [reflect.map(n)] }), solr: n => ({ ...solr, dut: n(dut), thru: solr.thru.map(n), measured: Object.fromEntries(Object.entries(solr.measured).map(([k, v]) => [k, v.map(n)])) }) };
  assert.ok(inProportion(.01) && inProportion(1e-6) && !inProportion(.0101));
  for (const [name, j] of [['trl', trl], ['solr', solr]]) {
    const o = await runCalibration(j), small = await errorRange(j, o, .01), other = await errorRange(j, o, 1e-4); assert.equal(small.only, undefined); small.radius(.005).forEach((m, k) => m.flat().forEach((v, i) => near(v, other.radius(.005)[k].flat()[i], 1e-9, 'one range for all small ones')));
    const rep = .03, large = await errorRange(j, o, rep); assert.equal(large.only, rep); const [was, now] = [small.radius(rep), large.radius(rep)], [before, after] = [await inside(o, was, rep, 40, fresh[name]), await inside(o, now, rep, 40, fresh[name])]; assert.ok(after > .92 && after < .98, `${name} ${after}`); assert.ok(before < .87, `${name}: small steps hold ${before}`);
  }
});
test('a run that gives no value counts as one without limit: the range is left out where too many of them fail', async () => {
  // A reading is missing at the third frequency, so no run has a value there, though the result it is held against does.
  const j = sol(c(.3)), o = await runCalibration(j), n = j.dut.network, mask = Uint8Array.from(n.mask); mask[2] = 0; const gap = { ...j, dut: { ...j.dut, network: { ...n, mask } } }; assert.ok(!('s' in (await runCalibration(gap)).rows[2]));
  for (const rep of [.03, .1]) { const r = (await errorRange(gap, o, rep)).radius(rep); assert.equal(r[2], undefined); r.forEach((m, k) => assert.ok(k === 2 || m[0][0] > rep && m[0][0] < 9 * rep, `${k} ${m}`)); }
});
test('the spare equation of a known thru is one, and tells how long the thru was given wrongly', async () => {
  const at = (delay, known, n = 2) => { const way = (f, t) => turn(-2 * Math.PI * f * t), pairs = Array.from({ length: n }, () => one(hz, f => c(0))), m = v => pairs.map(() => one(hz, () => v)), s = t => f => [[c(0), way(f, t)], [way(f, t), c(0)]];
    return { method: 'solt', dut: n === 2 ? two(hz, s(3e-11)) : all(net(hz, n, () => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => c(i === j ? 0 : .5))))), thru: Array.from({ length: n - 1 }, () => two(hz, s(delay))), measured: { short: m(c(-1)), open: m(c(1)), load: m(c(0)) }, definitions: { short: ideal, open: ideal, load: ideal, thru: known === undefined ? ideal : file(two(hz, s(known))) } }; };
  const right = spareSummary(await runCalibration(at(2e-11, 2e-11))); assert.ok(right.worst < 1e-12);
  for (const n of [2, 4]) { const o = await runCalibration(at(2e-11, 2.05e-11, n)); assert.equal(o.spare.length, n - 1); near(spareSummary(o).seconds, 5e-13, 1e-9, n + ' ports'); }
  assert.equal(spareSummary(await runCalibration(at(3e-11))).seconds, undefined, 'too far off to tell by how much'); assert.equal(spareSummary(await runCalibration(sol(c(0)))), undefined);
  const j = at(2e-11, 2.01e-11), o = await runCalibration(j), e = await errorRange(j, o, 1e-6, { lengthM: 3e-5 }); o.spare[0].forEach((q, i) => assert.ok(Math.hypot(q.re - 1, q.im) < e.spare(1e-6)[i][0], 'three hundredths of a millimetre are a tenth of a picosecond')); assert.equal(e.radius(1e-6)[0].length, 2);
});
test('a file that says what a standard is may have other frequencies, readings may not', async () => {
  const value = k => f => mul(c(k === 'load' ? .02 : k === 'short' ? -.99 : .98), turn(-4 * Math.PI * f * 3e-11)), fine = grid(1e9, 2e10, 20), coarse = grid(5e8, 2.05e10, 41), KINDS = ['short', 'open', 'load'], dut = f => mul(c(.4, .3), turn(-2 * Math.PI * f * 1e-11));
  const j = list => ({ method: 'sol', dut: one(fine, dut), measured: Object.fromEntries(KINDS.map(k => [k, one(fine, value(k))])), definitions: { ...Object.fromEntries(KINDS.map(k => [k, file(one(list, value(k)))])), thru: ideal } });
  const same = j(fine); assert.equal(prepared(same), same, 'nothing to do'); const exact = await runCalibration(same); assert.equal(exact.between, undefined);
  const o = await runCalibration(j(coarse)); assert.equal(o.rows.length, 20); assert.equal(o.between, undefined, 'the coarse list has them all'); const odd = coarse.map(f => f + 2.5e8), q = await runCalibration(j(odd)); assert.equal(q.rows.length, 20); assert.equal(q.between, 20);
  q.rows.forEach((r, i) => assert.ok(Math.hypot(r.s[0][0].re - exact.rows[i].s[0][0].re, r.s[0][0].im - exact.rows[i].s[0][0].im) < 1e-12, 'a delay is straight in phase'));
  const short = j(grid(2.5e9, 1.05e10, 9)), part = await runCalibration(short); assert.deepEqual(part.rows.map(r => r.hz / 1e9), [3, 4, 5, 6, 7, 8, 9, 10], 'nothing outside the file'); assert.deepEqual([...frequenciesOf(short)], part.rows.map(r => r.hz));
  await assert.rejects(runCalibration({ ...same, measured: { ...same.measured, load: one(odd, value('load')) } }), /沒有共同的頻率點/);
});
test('repeatability comes from files of the same piece, and counts for more when they are few', () => {
  const at = (...v) => v.map(x => one(hz, () => x).network), q = repeatability(at(c(.1), c(.1, .02))); near(q.rms, .02 / Math.SQRT2, 1e-12); assert.equal(q.points, 20);
  // 95 % points of F(2, 2(n-1)) from SciPy, for 2, 3, 5, 10 files.
  for (const [n, F] of [[2, 19], [3, 6.944271909999154], [5, 4.458970107524511], [10, 3.554557145661787]]) near(fewer(n), Math.sqrt(F) / REACH, 1e-6, n + ' files');
  assert.ok(Math.abs(fewer(1e6) - 1) < 1e-4); assert.throws(() => repeatability(at(c(0))), /兩個/); assert.throws(() => repeatability([...at(c(0)), two(hz, () => [[c(0), c(0)], [c(0), c(0)]]).network]), /埠數/);
});
