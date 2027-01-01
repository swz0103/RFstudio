// Methods held against the calibration with lines (Williams, Marks and Davidson 1991), on boards whose answer is known.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, mul, sub, times, series, shunt, line, rlc, y, boards, device, grid, inv, add } = require('../support/boards.cjs');
const { bound, closest, compareMethods, distance, largest, reference, relation } = require('../../build/packages/calibration/compare'), { runCalibration, withDevice } = require('../../build/packages/calibration/workflow');
const hz = grid(1e8, 7e9, 139), jw = (w, v) => c(0, w * v), ideal = { kind: 'ideal' }, definitions = { short: ideal, open: ideal, load: ideal, thru: ideal }, size = z => Math.hypot(z.re, z.im), near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
let seed = 7; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647, some = r => { const a = 2 * Math.PI * random(); return c(r * Math.cos(a), r * Math.sin(a)); };
const scale = (z, k) => c(z.re * k, z.im * k), product = (a, b) => a.map(r => [0, 1].map(j => add(mul(r[0], b[0][j]), mul(r[1], b[1][j])))), back = ([[a, b], [d, e]]) => { const n = inv(sub(mul(a, e), mul(b, d))); return [[mul(e, n), mul(scale(b, -1), n)], [mul(scale(d, -1), n), mul(a, n)]]; };
const cascade = ([[a, b], [d, e]]) => { const n = inv(d); return [[mul(sub(mul(b, d), mul(a, e)), n), mul(a, n)], [mul(scale(e, -1), n), n]]; }, scattering = ([[a, b], [d, e]]) => { const n = inv(e); return [[mul(b, n), mul(sub(mul(a, e), mul(b, d)), n)], [n, mul(scale(d, -1), n)]]; }, turned = ([[a, b], [d, e]]) => [[e, d], [b, a]];
/** Any device that gives back no more than it gets: a matrix made smaller than one. */
const passive = part => { const m = [[some(random()), some(random())], [some(random()), some(random())]], most = Math.sqrt(m.flat().reduce((s, z) => s + size(z) ** 2, 0)); return m.map(r => r.map(z => scale(z, part / most))); };
const close = r => [[add(c(1), some(r * random())), some(r * random())], [some(r * random()), add(c(1), some(r * random()))]], reciprocal = m => { const d = sub(mul(m[0][0], m[1][1]), mul(m[0][1], m[1][0])), a = Math.atan2(d.im, d.re) / 2, n = inv(c(Math.sqrt(size(d)) * Math.cos(a), Math.sqrt(size(d)) * Math.sin(a))); return m.map(r => r.map(z => mul(z, n))); };
const apply = (x, y1, s) => scattering(product(product(x, cascade(s)), turned(back(y1))));

test('equations (3) and (14) to (19): the two matrices come back from three devices, and no passive device differs by more than the bound', () => {
  let tight = 0;
  for (let n = 0; n < 200; n++) {
    const r = 1e-3, x = reciprocal(close(r)), y1 = close(r), three = [[0, 0], [.4, 0], [0, .4]].map(([a, b]) => [[add(c(a), some(.2)), c(.6, -.5)], [c(.6, -.5), add(c(b), some(.2))]]), got = relation(three.map(s => apply(x, y1, s)), three); for (const [a, b] of [[got.x, x], [got.y, y1]]) a.flat().forEach((z, k) => assert.ok(size(sub(z, b.flat()[k])) < 1e-9));
    const most = bound(x, y1, [[c(1), c(0)], [c(0), c(1)]]);
    for (let k = 0; k < 60; k++) { const s = passive(1), m = apply(x, y1, s), off = Math.max(...[[0, 0], [1, 1]].map(([i, j]) => size(sub(m[i][j], s[i][j]))), ...[[0, 1], [1, 0]].map(([i, j]) => size(sub(m[i][j], s[i][j])) / size(s[i][j]))); assert.ok(off <= most * (1 + 20 * r), `${off} ${most}`); tight = Math.max(tight, off / most); }
  }
  assert.ok(tight > .5, 'the bound is not far above what happens: ' + tight);
  // The first-order terms themselves, one element at a time.
  const e = 1e-6, unit = () => [[c(1), c(0)], [c(0), c(1)]], at = (k, i, j) => { const q = [unit(), unit()]; q[k][i][j] = add(q[k][i][j], c(e)); return bound(q[0], q[1], unit()) / e; }; for (const [k, i, j] of [[0, 0, 0], [0, 1, 1], [0, 0, 1], [0, 1, 0], [1, 0, 0], [1, 1, 1], [1, 0, 1], [1, 1, 0]]) near(at(k, i, j), 1, 1e-5);
});
test('equations (7) and (8): a line of another impedance seen from planes further out', () => {
  const zc = c(41, -1.5), turn = c(.01, .3), r = reference(50, zc, turn), d = sub(mul(r[0][0], r[1][1]), mul(r[0][1], r[1][0])); near(d.re, 1, 1e-12); near(d.im, 0, 1e-12); near(bound(back(r), back(r), r), 0, 1e-12);
  // A through between the planes of the lines is a piece of line, backwards, between planes that lie further out on either side.
  const s = scattering(product(product(back(r), cascade([[c(0), c(1)], [c(1), c(0)]])), turned(r))), zn = c(zc.re / 50, zc.im / 50), g = c(-2 * turn.re, -2 * turn.im), ch = c(Math.cosh(g.re) * Math.cos(g.im), Math.sinh(g.re) * Math.sin(g.im)), sh = c(Math.sinh(g.re) * Math.cos(g.im), Math.cosh(g.re) * Math.sin(g.im)), den = add(scale(ch, 2), mul(add(zn, inv(zn)), sh)); const t = inv(den); near(size(sub(s[1][0], scale(t, 2))), 0, 1e-12); near(size(sub(s[0][0], mul(mul(sub(zn, inv(zn)), sh), t))), 0, 1e-12);
});
const half = line(46, 90, .01), ZC = 41, LOAD = 51.3, part = w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13)));
const world = (load, ohms = LOAD) => {
  const b = boards(hz, half, half), measured = { short: b.behind(y(rlc(0, 6e-11))), open: b.behind(w => c(0, w * 4e-14)), load: b.behind(load) }, l = [24, 48].map(ps => b.through(line(ZC, ps))), dut = b.through(part);
  const lines = (...n) => ({ dut, lines: [{ lengthM: 0, picks: [b.through()] }, ...n.map(k => ({ lengthM: [4e-3, 8e-3][k], picks: [l[k]] }))], reflect: [measured.short], reflectKind: 'short', plane: 'thru-midpoint', load: measured.load, loadOhms: LOAD });
  return { b, entries: [{ key: 'lrm', job: { method: 'lrm', dut, measured, thru: b.through(), loadOhms: ohms }, given: false }, { key: 'lrrm', job: { method: 'lrrm', dut, measured, thru: b.through(), loadOhms: ohms }, given: false }, { key: 'solt', job: { method: 'solt', dut, measured, thru: [b.through()], definitions }, given: true },
    { key: 'solr', job: { method: 'solt', dut, measured, thru: [b.through()], definitions: { ...definitions, thru: { kind: 'unknown' } } }, given: true }, { key: 'mtrl', job: { method: 'mtrl', ...lines(0, 1) }, given: false, benchmark: true }, { key: 'trl', job: { method: 'trl', ...lines(1) }, given: false, shares: true }] };
};
const simple = y(rlc(LOAD, 1.8e-10)), row = (q, k) => q.rows.find(r => r.key === k);

test('methods that are right agree with the lines; ideal standards do not, by as much as the device shows or more', async () => {
  const { entries } = world(simple), q = await compareMethods(entries); assert.equal(q.benchmark, 'mtrl'); assert.equal(q.lead, 'mtrl'); assert.equal(q.top, 7e9); assert.equal(row(q, 'mtrl').deviation, undefined);
  for (const k of ['lrm', 'lrrm', 'trl']) { const d = row(q, k).deviation; assert.equal(d.hz.length, hz.length); assert.ok(largest(d) < 1e-3, `${k} ${largest(d)}`); assert.ok(Math.abs(d.seconds) < 1e-16); near(row(q, k).part.farads * 1e12, 5.4, .01); }
  for (const k of ['solt', 'solr']) { const r = row(q, k); assert.ok(largest(r.deviation) > .01, k); assert.ok(r.deviation.seconds !== 0); }
  assert.ok(['lrm', 'lrrm'].includes(closest(q).key)); assert.equal(closest({ ...q, rows: q.rows.slice(4) }), undefined, 'one line of the benchmark is no other method'); assert.equal(closest({ ...q, rows: q.rows.filter(r => r.key === 'solt' || r.key === 'mtrl') }).key, 'solt'); assert.equal(closest({ ...q, rows: [] }), undefined);
  // The short lines say nothing at the lowest frequencies: those points are marked and do not count.
  const d = row(q, 'lrm').deviation; assert.ok(!d.clear[0] && d.clear.at(-1)); assert.equal(largest(d, 1.5e8), undefined); assert.ok(largest(d, 3e9) <= largest(d)); assert.equal(largest(undefined), undefined);
});
test('a wrong resistance of the load shows as the reflection between both impedances, for any device', async () => {
  // LRM with a load that is 10 % off measures relative to 55 ohm: Γ = 5 / 105 in both directions, and (15) adds three of them.
  const { b, entries } = world(y(rlc(LOAD * 1.1, 0))), q = await compareMethods([entries[0], { ...entries[4], job: { ...entries[4].job, load: undefined, lineOhms: ZC } }]), d = row(q, 'lrm').deviation, g = .1 / 2.1; near(d.most.at(-1), 3 * g / Math.sqrt(1 - g * g), 2e-3); near(d.seconds * 1e12, 0, .02);
  // Any device stays below it: a mismatch, a part across the line, next to nothing through.
  for (const f of [series(c(30)), shunt(c(.03, .01)), series(c(0, 400)), times(shunt(c(.02)), series(c(20, 30)))]) { const pick = b.through(() => f), [x, z] = await Promise.all([entries[0].job, { ...entries[4].job, load: undefined, lineOhms: ZC }].map(j => runCalibration(withDevice(j, pick)))); const far = distance(x, z); assert.ok(far > .01 && far <= d.most.at(-1) * 1.1, String(far)); }
});
test('planes that lie elsewhere are told apart from errors', async () => {
  // The standards of SOLT at the far ends of pieces of line of 7 ps: its planes are further out by that much, and nothing else differs.
  const { b, entries } = world(simple), out = line(50, 7), known = (f, n) => b.behind(w => { const [[a, q], [d, e]] = out(w), t = f(w); return [add(mul(d, c(1)), mul(e, t)), add(a, mul(q, t))].reduce((n1, n2) => mul(n1, inv(n2))); }), measured = { short: known(() => c(1e9)), open: known(() => c(0)), load: known(() => c(.02)) };
  const thru = b.through(w => times(out(w), out(w))), job = { method: 'solt', dut: entries[0].job.dut, measured, thru: [thru], definitions }, q = await compareMethods([{ key: 'far', job, given: true }, { ...entries[4], job: { ...entries[4].job, load: undefined, lineOhms: ZC } }]), d = row(q, 'far').deviation;
  assert.ok(Math.abs(d.seconds * 1e12 - 7) < .5, String(d.seconds)); assert.ok(largest(d) < .2, String(largest(d))); assert.ok(distance(row(q, 'far').outcome, row(q, 'mtrl').outcome) > .5, 'the device itself moves by both');
});
test('without lines there is no benchmark, a method that fails says why, and the work can be stopped', async () => {
  const { entries: all } = world(simple), none = await compareMethods(all.slice(0, 3)); assert.equal(none.benchmark, undefined); assert.equal(none.lead, 'lrm'); assert.ok(none.rows.every(r => r.part && r.deviation === undefined)); assert.equal(closest(none), undefined);
  const lrm = all[0], broken = { ...lrm, key: 'x', job: { ...lrm.job, measured: { ...lrm.job.measured, load: lrm.job.measured.short } } }, q = await compareMethods([broken, lrm, all[4]]); assert.match(q.rows[0].reason, /看起來一樣/); assert.equal(q.rows[0].deviation, undefined); assert.equal(closest(q).key, 'lrm');
  const lost = { ...all[4], job: { ...all[4].job, lines: all[4].job.lines.slice(0, 2) } }, without = await compareMethods([lrm, lost]); assert.equal(without.benchmark, undefined); assert.ok(without.rows[1].reason); assert.equal(without.lead, 'lrm');
  let calls = 0; assert.equal(await compareMethods(all, undefined, () => ++calls < 4), undefined); assert.equal(calls, 4); calls = 0; assert.equal(await compareMethods(all, undefined, () => ++calls < 9), undefined); assert.equal(calls, 9);
  const other = await runCalibration(withDevice(lrm.job, { ...lrm.job.dut, network: { ...lrm.job.dut.network, freqHz: Float64Array.from(hz, f => f + 5e6) } })).catch(() => undefined); assert.equal(other, undefined);
});
