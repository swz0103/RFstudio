// Methods held against the calibration with lines (Williams, Marks and Davidson 1991), on boards whose answer is known.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, mul, sub, times, series, shunt, line, rlc, y, boards, device, grid, inv, add, all, net } = require('../support/boards.cjs');
const { closest, compareMethods, distance, floorAt, furthest, furthestTen, largest, reference, relation, shownOhms, worst } = require('../../build/packages/calibration/compare'), { runCalibration, withDevice } = require('../../build/packages/calibration/workflow'), { correctTwelveTerm, embedTwelveTerm, solveKnownThru } = require('../../build/packages/calibration/twelve-term'), { terminateSwitchTerms } = require('../../build/packages/calibration/switch-terms');
const hz = grid(1e8, 7e9, 139), jw = (w, v) => c(0, w * v), ideal = { kind: 'ideal' }, definitions = { short: ideal, open: ideal, load: ideal, thru: ideal }, size = z => Math.hypot(z.re, z.im), near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
let seed = 7; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647, some = r => { const a = 2 * Math.PI * random(); return c(r * Math.cos(a), r * Math.sin(a)); };
const scale = (z, k) => c(z.re * k, z.im * k), product = (a, b) => a.map(r => [0, 1].map(j => add(mul(r[0], b[0][j]), mul(r[1], b[1][j])))), back = ([[a, b], [d, e]]) => { const n = inv(sub(mul(a, e), mul(b, d))); return [[mul(e, n), mul(scale(b, -1), n)], [mul(scale(d, -1), n), mul(a, n)]]; };
const cascade = ([[a, b], [d, e]]) => { const n = inv(d); return [[mul(sub(mul(b, d), mul(a, e)), n), mul(a, n)], [mul(scale(e, -1), n), n]]; }, scattering = ([[a, b], [d, e]]) => { const n = inv(e); return [[mul(b, n), mul(sub(mul(a, e), mul(b, d)), n)], [n, mul(scale(d, -1), n)]]; }, turned = ([[a, b], [d, e]]) => [[e, d], [b, a]];
/** Any device that gives back no more than it gets: a matrix made smaller than one. */
const passive = part => { const m = [[some(random()), some(random())], [some(random()), some(random())]], most = Math.sqrt(m.flat().reduce((s, z) => s + size(z) ** 2, 0)); return m.map(r => r.map(z => scale(z, part / most))); };
const close = r => [[add(c(1), some(r * random())), some(r * random())], [some(r * random()), add(c(1), some(r * random()))]], reciprocal = m => { const d = sub(mul(m[0][0], m[1][1]), mul(m[0][1], m[1][0])), a = Math.atan2(d.im, d.re) / 2, n = inv(c(Math.sqrt(size(d)) * Math.cos(a), Math.sqrt(size(d)) * Math.sin(a))); return m.map(r => r.map(z => mul(z, n))); };
const apply = (x, y1, s) => scattering(product(product(x, cascade(s)), turned(back(y1))));

const IDEAL = [[c(1), c(0)], [c(0), c(1)]], NO = { forward: c(0), reverse: c(0) }, turn = (r, a) => c(r * Math.cos(a), r * Math.sin(a)), minus = z => scale(z, -1);
/** A device without losses: S11 = k e^ja, S22 = k e^jb. Its transmissions may have any angle between them. */
const lossless = (k, a, b) => { const t = Math.sqrt(1 - k * k), d = 2 * Math.PI * random(); return [[turn(k, a), turn(t, (a + b + Math.PI) / 2 + d)], [turn(t, (a + b + Math.PI) / 2 - d), turn(k, b)]]; };
const apart = (m, s) => Math.max(...[[0, 0], [1, 1]].map(([i, j]) => size(sub(m[i][j], s[i][j]))), ...[[0, 1], [1, 0]].map(([i, j]) => size(sub(m[i][j], s[i][j])) / size(s[i][j])));
/** The largest value a grid over every device without losses comes to. */
const searched = (f, n) => { let most = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k <= n / 4; k++) { const s = lossless(Math.min(1 - 1e-9, Math.cos(k * 2 * Math.PI / n)), 2 * Math.PI * i / n, 2 * Math.PI * j / n); most = Math.max(most, apart(f(s), s)); } return most; };
test('equation (3) and the largest difference: no passive device differs by more, and one without losses differs by as much', () => {
  for (const r of [1e-3, .03, .15, .4]) {
    let tight = 0; for (let n = 0; n < 40; n++) {
      const x = reciprocal(close(r)), y1 = close(r), three = [[0, 0], [.4, 0], [0, .4]].map(([a, b]) => [[add(c(a), some(.2)), c(.6, -.5)], [c(.6, -.5), add(c(b), some(.2))]]), got = relation(three.map(s => apply(x, y1, s)), three), even = k => scale(k, x[0][0].re * got.x[0][0].re < 0 ? -1 : 1); for (const [a, b] of [[got.x, x], [got.y, y1]]) a.flat().forEach((z, k) => assert.ok(size(sub(even(z), b.flat()[k])) < 1e-8));
      const most = furthest(x, y1); assert.ok(most < Infinity); for (let k = 0; k < 60; k++) { const s = passive(1), off = apart(apply(x, y1, s), s); assert.ok(off <= most, `${off} ${most}`); tight = Math.max(tight, off / most); }
      if (n < 2) { const grid = searched(s => apply(x, y1, s), 48); assert.ok(grid <= most * (1 + 1e-9) && grid > .985 * most, `${r}: ${grid} ${most}`); }
    }
    assert.ok(tight > .5, 'not far above what happens: ' + tight);
  }
});
test('a small error of one element alone counts once, as in equations (14) to (19), and large ones do not add up as there', () => {
  const e = 1e-6, unit = () => IDEAL.map(r => r.slice()), at = (...which) => { const q = [unit(), unit()]; for (const [k, i, j] of which) q[k][i][j] = add(q[k][i][j], c(e)); return furthest(q[0], q[1]) / e; }; for (const k of [0, 1]) for (const [i, j] of [[0, 0], [1, 1], [0, 1], [1, 0]]) near(at([k, i, j]), 1, 1e-4);
  // The reference impedance by itself: the paper adds its three terms to 3 g, and no device goes further than the ratio of both impedances.
  for (const z of [1.02, 1.1, 1.5]) { const g = (z - 1) / (z + 1), n = 1 / Math.sqrt(1 - g * g), m = [[c(n), c(g * n)], [c(g * n), c(n)]]; near(furthest(m, m), z - 1, 1e-9); near(shownOhms(m, m, 50).re, 50 * z, 1e-9); for (const pair of [[m, IDEAL], [IDEAL, m]]) near(shownOhms(...pair, 50).re, 25 * (1 + z), 1e-9); }
  // One box adds a reflection, the other one sends r back. That shows at the first port through S12 S21 (1 - c^2 of it), so the furthest device is neither all through nor all back.
  for (const [a, r] of [[.1, .1], [.3, .2], [.05, .3]]) { const adds = [[c(1), turn(a, random())], [c(0), c(1)]], sends = [[c(1), c(0)], [turn(r, 9 * random()), c(1)]], most = Math.max(a + 2 * (1 - Math.sqrt(1 - r * r)) / r, r / (1 - r)); near(furthest(adds, sends), most, 1e-9); near(furthest(sends, adds), most, 1e-9); }
});
test('a box that reflects everything back leaves no limit', () => {
  const sending = k => [[c(1), c(0)], [turn(k, 1), c(1)]]; assert.ok(furthest(sending(.99), IDEAL) > 50); for (const k of [1, 1.3]) { assert.equal(furthest(sending(k), IDEAL), Infinity); assert.equal(furthest(IDEAL, sending(k)), Infinity); }
});
test('a SOLT with a known thru: like two boxes when its terms belong to two boxes, and its own equations when they do not', () => {
  const port = ([[a, b], [d, e]]) => ({ directivity: mul(b, inv(e)), sourceMatch: minus(mul(d, inv(e))), reflectionTracking: mul(sub(mul(a, e), mul(b, d)), inv(mul(e, e))) }), flat = [[c(.05, .02), c(.7, -.6)], [c(.7, -.6), c(-.03, .04)]];
  for (let n = 0; n < 12; n++) {
    // The readings of the lines are behind boxes a1 and a2 and behind the reflections of the switch; the method has boxes of its own.
    const a1 = reciprocal(close(.2)), a2 = close(.2), x = reciprocal(close(.1)), y1 = close(.1), b1 = product(a1, back(x)), b2 = product(a2, back(y1)), gamma = n % 2 ? { forward: some(.2), reverse: some(.2) } : undefined, read = s => { const m = apply(a1, a2, s); return gamma ? terminateSwitchTerms(m, gamma) : m; };
    const lines = solveKnownThru(port(a1), port(a2), flat, read(flat), NO), method = solveKnownThru(port(b1), port(b2), apply(x, y1, flat), read(flat), NO), s = passive(1); near(apart(correctTwelveTerm(read(s), lines).value, s), 0, 1e-9); near(furthestTen(lines, method) / furthest(x, y1), 1, 1e-6); near(furthestTen(lines, lines), 0, 1e-9);
    // Another load match, as a wrong thru gives it: nothing that two boxes could do.
    const wrong = { forward: { ...method.forward, loadMatch: add(method.forward.loadMatch, some(.15)) }, reverse: { ...method.reverse, transmissionTracking: mul(method.reverse.transmissionTracking, add(c(1), some(.1))) } }, by = d => correctTwelveTerm(embedTwelveTerm(d, lines), wrong).value, most = furthestTen(lines, wrong);
    for (let k = 0; k < 60; k++) { const d = passive(1); assert.ok(apart(by(d), d) <= most * (1 + 1e-9)); } if (n < 2) { const grid = searched(by, 48); assert.ok(grid > .985 * most && grid <= most * (1 + 1e-9), `${grid} ${most}`); }
  }
});
test('equations (7) and (8): a line of another impedance seen from planes further out', () => {
  const zc = c(41, -1.5), way = c(.01, .3), r = reference(50, zc, way), d = sub(mul(r[0][0], r[1][1]), mul(r[0][1], r[1][0])); near(d.re, 1, 1e-12); near(d.im, 0, 1e-12); near(furthest(product(back(r), r), product(back(r), r)), 0, 1e-12);
  // A through between the planes of the lines is a piece of line, backwards, between planes that lie further out on either side.
  const s = scattering(product(product(back(r), cascade([[c(0), c(1)], [c(1), c(0)]])), turned(r))), zn = c(zc.re / 50, zc.im / 50), g = c(-2 * way.re, -2 * way.im), ch = c(Math.cosh(g.re) * Math.cos(g.im), Math.sinh(g.re) * Math.sin(g.im)), sh = c(Math.sinh(g.re) * Math.cos(g.im), Math.cosh(g.re) * Math.sin(g.im)), den = add(scale(ch, 2), mul(add(zn, inv(zn)), sh)); const t = inv(den); near(size(sub(s[1][0], scale(t, 2))), 0, 1e-12); near(size(sub(s[0][0], mul(mul(sub(zn, inv(zn)), sh), t))), 0, 1e-12);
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
  // LRM with a load that is 10 % off takes every impedance to be 1 / 1.1 of what it is, and a device that stops nearly everything differs by 10 %.
  const { b, entries } = world(y(rlc(LOAD * 1.1, 0))), q = await compareMethods([entries[0], { ...entries[4], job: { ...entries[4].job, load: undefined, lineOhms: ZC } }]), d = row(q, 'lrm').deviation; near(d.most.at(-1), .1, 1e-3); near(d.seconds * 1e12, 0, .02);
  // All of it is another reference impedance: 50 ohm are read as 45.45, and brought to the same one nothing is left.
  const last = d.hz.length - 1; near(d.shown[last].re, 50 / 1.1, .02); near(d.shown[last].im, 0, .05); assert.ok(d.rest(last) < 1e-3, String(d.rest(last))); assert.equal(worst(d, 3e9) < last, true); assert.equal(d.most[worst(d)], largest(d));
  // Any device stays below it: a mismatch, a part across the line, next to nothing through.
  for (const f of [series(c(30)), shunt(c(.03, .01)), series(c(0, 400)), times(shunt(c(.02)), series(c(20, 30)))]) { const pick = b.through(() => f), [x, z] = await Promise.all([entries[0].job, { ...entries[4].job, load: undefined, lineOhms: ZC }].map(j => runCalibration(withDevice(j, pick)))); const far = distance(x, z); assert.ok(far > .01 && far <= d.most.at(-1) * 1.001, String(far)); }
});
test('planes that lie elsewhere are told apart from errors', async () => {
  // The standards of SOLT at the far ends of pieces of line of 7 ps: its planes are further out by that much, and nothing else differs.
  const { b, entries } = world(simple), out = line(50, 7), known = (f, n) => b.behind(w => { const [[a, q], [d, e]] = out(w), t = f(w); return [add(mul(d, c(1)), mul(e, t)), add(a, mul(q, t))].reduce((n1, n2) => mul(n1, inv(n2))); }), measured = { short: known(() => c(1e9)), open: known(() => c(0)), load: known(() => c(.02)) };
  const thru = b.through(w => times(out(w), out(w))), job = { method: 'solt', dut: entries[0].job.dut, measured, thru: [thru], definitions }, q = await compareMethods([{ key: 'far', job, given: true }, { ...entries[4], job: { ...entries[4].job, load: undefined, lineOhms: ZC } }]), d = row(q, 'far').deviation;
  assert.ok(Math.abs(d.seconds * 1e12 - 7) < .5, String(d.seconds)); assert.ok(largest(d) < .2, String(largest(d))); assert.ok(distance(row(q, 'far').outcome, row(q, 'mtrl').outcome) > .5, 'the device itself moves by both');
  // The thru as it is, and only the other standards further out: the reflections say 7 ps, the transmissions nothing. Halfway both differ alike, which is the least.
  const mixed = row(await compareMethods([{ key: 'far', job: { ...job, thru: [b.through()] }, given: true }, { ...entries[4], job: { ...entries[4].job, load: undefined, lineOhms: ZC } }]), 'far').deviation; near(mixed.seconds * 1e12, 3.5, .05); assert.ok(mixed.most.at(-1) < .45, 'with the planes of the reflections alone the transmissions would be off by .6: ' + mixed.most.at(-1));
});
test('a SOLT whose standards are wrong is held against the lines by its own equations, with the switch terms of the lines in the readings', async () => {
  // Real boards stay below the value, and the value does not hang on the probes: the device of the files changes nothing.
  const { b, entries } = world(simple), q = await compareMethods([entries[2], entries[4]]), d = row(q, 'solt').deviation; assert.ok(d.most.every(v => v > 0 && v < Infinity));
  for (const f of [series(c(30)), shunt(c(.03, .01)), series(c(0, 400)), series(c(0, -60))]) { const pick = b.through(() => f), [s, t] = await Promise.all([entries[2], entries[4]].map(e => runCalibration(withDevice(e.job, pick)))); s.rows.forEach((r, k) => { const m = t.rows[k], at = d.hz.indexOf(r.hz); if (m.weak || at < 0) return; const off = Math.max(...[0, 1].map(i => size(sub(r.s[i][i], m.s[i][i])))); assert.ok(off <= d.most[at] * 1.05 + 1e-3, `${r.hz}: ${off} ${d.most[at]}`); }); }
});
test('an analyzer that is not matched on the far side: it is taken out of the readings before the ports are compared, and a SOLT that knows its standards has no difference', async () => {
  const { entries } = world(simple), [solt, lines] = [entries[2], { ...entries[4], job: { ...entries[4].job, load: undefined, lineOhms: ZC } }], gamma = { forward: c(.12, -.08), reverse: c(-.05, .1) };
  const at = (n, k) => [0, 1].map(i => [0, 1].map(j => c(n.data[2 * (4 * k + 2 * i + j)], n.data[2 * (4 * k + 2 * i + j) + 1]))), read = p => ({ ...p, network: { ...p.network, sourceId: p.network.sourceId + 's', data: Float64Array.from(hz.flatMap((_, k) => terminateSwitchTerms(at(p.network, k), gamma).flat().flatMap(z => [z.re, z.im]))) } });
  const known = f => ({ kind: 'file', picks: [0, 1].map(() => all(net(hz, 1, w => { const v = scale(f(w), 50); return [[mul(sub(c(1), v), inv(add(c(1), v)))]]; }))) }), right = { short: known(y(rlc(0, 6e-11))), open: known(w => c(0, w * 4e-14)), load: known(simple), thru: ideal };
  const switches = [gamma.reverse, gamma.forward].map(g => all(net(hz, 1, () => [[g]]))), dut = read(solt.job.dut), d = row(await compareMethods([{ ...solt, job: { ...solt.job, dut, definitions: right, thru: solt.job.thru.map(read) } }, { ...lines, job: { ...lines.job, dut, lines: lines.job.lines.map(l => ({ ...l, picks: l.picks.map(read) })), switches } }]), 'solt').deviation;
  assert.equal(d.hz.length, hz.length); assert.ok(largest(d) < 1e-3, String(largest(d))); near(d.seconds * 1e12, 0, .01);
});
/** Boards whose connections differ: every line has a little of its own in line at both ends and across. */
const few = grid(1e8, 7e9, 36), uneven = (off, count = 5, at = few, from = [0, 9, 31, 52, 74, 97]) => {
  const b = boards(at, half, half), own = () => { const u = () => off * Math.sqrt(-Math.log(random())) * Math.cos(2 * Math.PI * random()), [l, k] = [u() * 1e-9, u() * 4e-13]; return w => times(series(jw(w, l)), shunt(jw(w, k))); }, ps = from.slice(0, count);
  const lines = ps.map((t, k) => { const [p, r] = [own(), own()]; return { lengthM: t * 1e-4, picks: [b.through(w => times(p(w), line(ZC, t)(w), r(w)))] }; }), reflect = f => b.behind(f), short = reflect(y(rlc(0, 6e-11))), open = reflect(w => c(0, w * 4e-14));
  return { b, lines, short, open, job: { method: 'mtrl', dut: b.through(part), lines, reflect: [short], reflectKind: 'short', plane: 'thru-midpoint', lineOhms: ZC } };
};
test('how much the benchmark moves by itself: nothing for boards that are all alike, and about as much as another set of boards', async () => {
  const lrm = ({ b, short, open, lines }) => ({ key: 'lrm', given: false, job: { method: 'lrm', dut: b.through(part), measured: { short, open, load: b.behind(simple) }, thru: lines[0].picks[0], loadOhms: LOAD } });
  // Without the thru the planes lie elsewhere, and the reference is that of the lines; both are put right, so that nothing is left.
  const same = uneven(0, 5, hz), none = (await compareMethods([lrm(same), { key: 'm', given: false, benchmark: true, job: same.job }])).floor; assert.equal(none.lines, 5); assert.equal(none.reflect, 'open'); assert.equal(none.hz.length, 100); assert.ok(largest(none) < 1e-6, String(largest(none)));
  // The next line may be so long that the reflect lies more than a quarter turn behind the planes without the thru, where a short looks like an open.
  const far = uneven(0, 4, few, [0, 52, 74, 97]), still = (await compareMethods([lrm(far), { key: 'm', given: false, benchmark: true, job: far.job }])).floor; assert.equal(still.lines, 4); assert.ok(largest(still) < 1e-6, String(largest(still)));
  const ratio = []; for (let n = 0; n < 5; n++) {
    const [one, other] = [uneven(.02, 6), uneven(.02, 6)], m = { key: 'm', given: false, benchmark: true, job: one.job }, q = await compareMethods([m, { key: 'again', given: false, job: other.job }]), d = row(q, 'again').deviation; assert.equal(q.floor.lines, 6); assert.equal(q.floor.reflect, undefined); d.hz.forEach((f, k) => { const e = floorAt(q.floor, f); if (d.clear[k] && e !== undefined) ratio.push(d.most[k] / e); });
  }
  ratio.sort((a, b) => a - b); const middle = ratio[ratio.length >> 1]; assert.ok(middle > .6 && middle < 1.5, String(middle));
});
test('the benchmark is tried with what there is: lines from four of them on, and the other reflect', async () => {
  const held = (q, ...rest) => compareMethods([{ key: 'm', given: false, benchmark: true, job: q.job }, ...rest]), three = uneven(.02, 3); assert.equal((await held(three)).floor, undefined);
  // The reflect of port 2 differs from that of port 1 in the open only: then that is the whole floor.
  const q = uneven(0, 3), [left] = q.open, [, right] = q.b.behind(w => c(0, w * 9e-14)), lrrm = { key: 'lrrm', given: false, job: { method: 'lrrm', dut: q.b.through(part), measured: { short: q.short, open: [left, right], load: q.b.behind(simple) }, thru: q.lines[0].picks[0], loadOhms: LOAD } }, { floor } = await held(q, lrrm); assert.equal(floor.lines, 0); assert.equal(floor.reflect, 'open');
  const turned = (await compareMethods([{ key: 'm', given: false, benchmark: true, job: q.job }, { key: 'x', given: false, job: { ...q.job, reflect: [[left, right]], reflectKind: 'open' } }])).rows[1].deviation; for (const f of [2e9, 5e9, 6.9e9]) { const k = turned.hz.findIndex(h => h >= f), e = floorAt(floor, turned.hz[k]); assert.ok(turned.most[k] > .01 && Math.abs(e / turned.most[k] - 1) < .02, `${e} ${turned.most[k]}`); }
  // Between the points of the floor it goes straight, outside there is nothing, and neither next to a point that is not clear.
  const f = { hz: [1, 2, 4], most: [1, 3, 5], clear: [false, true, true], lines: 4 }; assert.equal(floorAt(f, 2), 3); assert.equal(floorAt(f, 3), 4); assert.equal(floorAt(f, 1.5), undefined); assert.equal(floorAt(f, 1), undefined); assert.equal(floorAt(f, .5), undefined); assert.equal(floorAt(f, 5), undefined); assert.equal(floorAt(undefined, 2), undefined);
});
test('without lines there is no benchmark, a method that fails says why, and the work can be stopped', async () => {
  const { entries: all } = world(simple), none = await compareMethods(all.slice(0, 3)); assert.equal(none.benchmark, undefined); assert.equal(none.lead, 'lrm'); assert.ok(none.rows.every(r => r.part && r.deviation === undefined)); assert.equal(closest(none), undefined);
  const lrm = all[0], broken = { ...lrm, key: 'x', job: { ...lrm.job, measured: { ...lrm.job.measured, load: lrm.job.measured.short } } }, q = await compareMethods([broken, lrm, all[4]]); assert.match(q.rows[0].reason, /看起來一樣/); assert.equal(q.rows[0].deviation, undefined); assert.equal(closest(q).key, 'lrm');
  const lost = { ...all[4], job: { ...all[4].job, lines: all[4].job.lines.slice(0, 2) } }, without = await compareMethods([lrm, lost]); assert.equal(without.benchmark, undefined); assert.ok(without.rows[1].reason); assert.equal(without.lead, 'lrm');
  let calls = 0; assert.equal(await compareMethods(all, undefined, () => ++calls < 4), undefined); assert.equal(calls, 4); calls = 0; assert.equal(await compareMethods(all, undefined, () => ++calls < 9), undefined); assert.equal(calls, 9);
  const other = await runCalibration(withDevice(lrm.job, { ...lrm.job.dut, network: { ...lrm.job.dut.network, freqHz: Float64Array.from(hz, f => f + 5e6) } })).catch(() => undefined); assert.equal(other, undefined);
});
test('the words: no limit, next to nothing, and an impedance with its reactance', () => {
  const { percent, atMost, reading } = require('../../build/apps/web/cal/amounts'); assert.equal(percent(Infinity), '沒有上限'); assert.equal(atMost(Infinity), '會差多少沒有上限'); assert.equal(percent(.253), '25 %'); assert.equal(atMost(.253), '最多差 25 %'); assert.equal(percent(1e-5), '小於 0.01 %');
  assert.equal(reading(c(52.71, -9.52)), '52.7 − j9.5 Ω'); assert.equal(reading(c(-4.6, 102.3)), '−4.6 + j102.3 Ω'); assert.equal(reading(c(49.3, .02)), '49.3 Ω'); assert.equal(reading(c(1234.5, -3)), '1235 − j3 Ω');
});
