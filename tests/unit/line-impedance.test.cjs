// The impedance of the lines of TRL, found from a load: boards whose lines are not 50 ohms, and what happens when no value can be found.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, y, all, net, boards, device, worst, grid, inv, add, mul, div } = require('../support/boards.cjs'), at = p => require('../../build/packages/' + p);
const { lineOf, runCalibration, outcomeNetwork, withDevice, jobPicks } = at('calibration/workflow'), { slotsOf, autofill } = at('calibration/file-match'), { terminateSwitchTerms } = at('calibration/switch-terms'), { seriesPart } = at('calibration/series-part'), { checkLines } = at('calibration/line-check'), { compareMethods } = at('calibration/compare');
const hz = grid(1e8, 7e9, 231), jw = (w, v) => c(0, w * v), near = (a, b, part, what = '') => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${what} ${a} is not ${b}`);
const load = (r, l = 0) => w => add(inv(c(r, w * l)), jw(w, 7e-14)), cap = w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13)));
/** `mm` are the lengths that are typed in; the delays of the lines over the thru are fixed. */
const job = ({ ohms = 46, ps = [48], mm = ps.map(p => p / 5.6), loads = [load(50.7), load(50.7)], halves = line(47, 90, .01), plane = 'thru-midpoint', f = hz, ended = x => x } = {}) => {
  const b = boards(f, halves, halves), through = g => ended(b.through(g)); return { method: ps.length > 1 ? 'mtrl' : 'trl', dut: through(cap), lines: [{ lengthM: 0, picks: [through()] }, ...ps.map((p, k) => ({ lengthM: mm[k] * 1e-3, picks: [through(line(ohms, p))] }))], reflect: [b.behind(y(rlc(.05, 6e-11)))], reflectKind: 'short', plane, load: [b.behind(loads[0])[0], b.behind(loads[1])[1]] };
};
const value = j => { const v = lineOf(j); assert.equal(typeof v, 'object', String(v)); return v; };

test('lines of any impedance are found from a load, and the device comes out as it is', async () => {
  for (const ohms of [30, 46, 50, 75]) for (const ps of [[24], [48], [24, 48]]) {
    const j = job({ ohms, ps }), v = value(j), o = await runCalibration(j); near(v.ohms, ohms, 2e-4); assert.equal(o.line, v); assert.equal(o.lineLost, undefined); assert.ok(v.from < v.to && v.points >= 8); near(v.loads[0].ohms, 50.7, 2e-3);
    const part = seriesPart(outcomeNetwork(o)); near(part.farads, 5.4e-12, 2e-3, `${ohms} ohms, ${ps} ps:`); assert.ok(worst({ rows: o.rows.filter(r => !('s' in r) || !r.weak) }, { data: device(o.rows.filter(r => !('s' in r) || !r.weak).map(r => r.hz), cap).data }) < 1e-3);
  }
});
test('what is not known of the load, the lengths or the plane does not matter', () => {
  near(value(job({ loads: [load(50.7, 8e-10), load(50.7, 8e-10)] })).ohms, 46, 3e-3, 'a load with an inductance:');
  const two = value(job({ loads: [load(46), load(55)] })); near(two.ports[0], 46, 5e-4, 'loads that differ:'); near(two.ports[1], 46, 5e-4); near(two.loads[1].ohms, 55, 2e-3);
  near(value(job({ mm: [6] })).ohms, 46, 2e-4, 'a wrong length:'); near(value(job({ plane: 'thru-ends' })).ohms, 46, 2e-4, 'another plane:');
  // The load stands behind two more millimetres of the same line.
  const behind = w => { const [[a, b], [d, e]] = line(46, 12)(w), g = load(50.7)(w); return div(add(d, mul(e, g)), add(a, mul(b, g))); }; near(value(job({ loads: [behind, behind] })).ohms, 46, 3e-3, 'a load further out:');
  // One number for a line whose losses raise its impedance at the low end, by 2 % at 1 GHz.
  const sq = z => { const m = Math.sqrt(Math.hypot(z.re, z.im)), a = Math.atan2(z.im, z.re) / 2; return c(m * Math.cos(a), m * Math.sin(a)); }, real = (zc, ps) => w => { const r = 2 * zc * .0025 * ps / 24 * Math.sqrt(w / 2e9 / Math.PI), Z = c(r, w * zc * ps * 1e-12 + r), Y = jw(w, ps * 1e-12 / zc), g = sq(mul(Z, Y)), z = sq(div(Z, Y)), ch = c(Math.cosh(g.re) * Math.cos(g.im), Math.sinh(g.re) * Math.sin(g.im)), sh = c(Math.sinh(g.re) * Math.cos(g.im), Math.cosh(g.re) * Math.sin(g.im)); return [[ch, mul(sh, z)], [div(sh, z), ch]]; };
  const b = boards(hz, real(46, 45), real(46, 45)), v = value({ ...job(), lines: [{ lengthM: 0, picks: [b.through()] }, { lengthM: 8e-3, picks: [b.through(real(46, 48))] }], reflect: [b.behind(y(rlc(.05, 6e-11)))], load: b.behind(load(50.7)) }); assert.ok(v.ohms > 46 && v.ohms < 47, String(v.ohms));
});
test('switch terms are taken off the lines and the thru that the load is read through', () => {
  const [f, r] = [c(.03, .02), c(-.04, .01)], ended = p => all(net(hz, 2, (_, k) => terminateSwitchTerms([0, 1].map(i => [0, 1].map(j => c(p.network.data[8 * k + 4 * i + 2 * j], p.network.data[8 * k + 4 * i + 2 * j + 1]))), { forward: f, reverse: r }))), j = job({ ended }), switches = [r, f].map(g => all(net(hz, 1, () => [[g]])));
  near(value({ ...j, switches }).ohms, 46, 3e-4);
});
test('a typed value stands, and without loads on both ports nothing changes', async () => {
  const { load: both, ...j } = job(), plain = await runCalibration(j), typed = await runCalibration({ ...j, load: both, lineOhms: 46 }), own = await runCalibration({ ...j, load: both }); assert.equal(lineOf(j), undefined); assert.equal(lineOf({ ...j, load: both, lineOhms: 46 }), undefined);
  for (const o of [plain, typed]) assert.ok(!('line' in o) && !('lineLost' in o)); near(seriesPart(outcomeNetwork(plain)).farads, 5.4e-12 * 46 / 50, .02, 'taken as 50 ohms:'); near(seriesPart(outcomeNetwork(typed)).farads, seriesPart(outcomeNetwork(own)).farads, 1e-3);
  // The same files are not worked out again, whatever the device is; other files are.
  assert.equal(lineOf({ ...j, load: both }), own.line); assert.equal(lineOf(withDevice({ ...j, load: both }, j.lines[0].picks[0])), own.line); assert.notEqual(lineOf({ ...j, load: both, permittivity: 2.8 }), own.line); assert.equal(lineOf({ method: 'lrm', dut: j.dut, thru: j.lines[0].picks[0], measured: { short: j.reflect[0], load: both } }), undefined);
});
test('when no value can be found the result is that without a load, and it says why', async () => {
  const good = job(), { load: both, ...bare } = good, plain = await runCalibration(bare), lost = async (more, why) => { const j = { ...good, ...more }, o = await runCalibration(j); assert.match(o.lineLost, why); assert.equal(lineOf(j), o.lineLost); assert.equal(o.line, undefined); assert.deepEqual(o.rows, plain.rows); };
  const b = boards(hz, line(47, 90, .01), line(47, 90, .01)); await lost({ load: b.behind(y(rlc(.05, 6e-11))) }, /不像匹配/);
  // A load that is resonant right above the low end, and one with a bad contact on one side.
  await lost({ load: b.behind(w => inv(c(50.7 + 30 * Math.sin(w / 2e9), 0))) }, /不像電阻|差太多/); await lost({ load: [both[0], b.behind(w => inv(c(50.7 + 9 * Math.min(1, w / 4e9), 0)))[1]] }, /差太多，46\.\d 和 \d+\.\d Ω|不像電阻/);
  await lost({ load: both.map(p => ({ ...p, network: { ...p.network, z0: [c(75)] } })) }, /參考阻抗/); const far = boards(grid(8e9, 9e9, 50), line(47, 90), line(47, 90)); await lost({ load: far.behind(load(50.7)) }, /沒有共同的頻率點/); const top = boards(hz.slice(200), line(47, 90), line(47, 90)); await lost({ load: top.behind(load(50.7)) }, /頻率點不夠/);
  // Fewer points in the file of the load take none away from the result.
  const half = boards(hz.filter((_, k) => k % 2 === 0), line(47, 90, .01), line(47, 90, .01)), o = await runCalibration({ ...good, load: half.behind(load(50.7)) }); near(o.line.ohms, 46, 1e-3); assert.equal(o.rows.length, hz.length); assert.ok(!jobPicks(good).includes(both[0]));
});
test('the comparison can recommend TRL once its impedance comes from the files, and an unused line is described by the low end', async () => {
  // A load with an inductance: LRM carries its low value upwards, TRL does not need it there.
  const b = boards(hz, line(46, 90, .01), line(46, 90, .01)), real = load(51, 1.2e-9), [l1, l2] = [24, 48].map(p => b.through(line(46, p))), measured = { short: b.behind(y(rlc(.05, 6e-11))), load: b.behind(real) }, dut = b.through(cap), trl = { method: 'trl', dut, lines: [{ lengthM: 0, picks: [b.through()] }, { lengthM: 8e-3, picks: [l2] }], reflect: [measured.short], reflectKind: 'short', plane: 'thru-midpoint', load: measured.load };
  const q = await compareMethods([{ key: 'lrm', job: { method: 'lrm', dut, thru: b.through(), measured }, lines: [l1, l2], boards: 3, given: false }, { key: 'trl', job: trl, lines: [l1], boards: 4, given: false }]), [lrm, own] = q.rows; assert.equal(q.best, 'trl'); near(own.part.farads, 5.4e-12, 5e-3); near(own.check.low[0].ohms, 46, 5e-3);
  const off = k => Math.abs(k.ohms / 46 - 1), { low, lines } = lrm.check; assert.ok(off(low[1]) < off(lines[1]) / 3 && off(low[1]) < .03, `${low[1].ohms} ${lines[1].ohms}`);
  const exact = checkLines([outcomeNetwork(await runCalibration(withDevice(trl, l1)))].map(n => Array.from(n.freqHz, (f, k) => ({ hz: f, s: [0, 1].map(i => [0, 1].map(m => c(n.data[8 * k + 4 * i + 2 * m], n.data[8 * k + 4 * i + 2 * m + 1]))) }))), 50); assert.equal(exact.low.length, 1);
});
test('places for the load: two-port line methods only, found by name, and gone once the impedance is typed in', () => {
  const places = (...a) => slotsOf(...a).filter(s => s.kind === 'load'); for (const m of ['trl', 'mtrl']) { assert.deepEqual(places(m, 2).map(s => [s.key, s.ports[0], s.optional]), [['line-load0', 0, true], ['line-load1', 1, true]]); assert.deepEqual(places(m, 4), []); assert.deepEqual(places(m, 2, 1, false, true), []); }
  const j = job(), n = (id, name, p) => ({ id, name, net: p.network }), files = [n('t', 'Thru.s2p', j.lines[0].picks[0]), n('l', 'L_8mm.s2p', j.lines[1].picks[0]), n('a', 'Load.s2p', j.dut), n('b', 'Load_P1.s2p', j.dut)], c1 = autofill(slotsOf('trl', 2), files, {}); assert.equal(c1['line-load0'], 'b'); assert.equal(c1['line-load1'], 'a');
});
