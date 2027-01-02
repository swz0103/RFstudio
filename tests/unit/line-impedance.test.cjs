// The impedance of the lines of TRL, found from a load: boards whose lines are not 50 ohms, and what happens when no value can be found.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, y, all, net, boards, device, worst, grid, inv, add, sub, mul, div } = require('../support/boards.cjs'), at = p => require('../../build/packages/' + p);
const { lineOf, runCalibration, outcomeNetwork, withDevice, jobPicks } = at('calibration/workflow'), { slotsOf, autofill } = at('calibration/file-match'), { terminateSwitchTerms } = at('calibration/switch-terms'), { seriesPart } = at('calibration/series-part'), { compareMethods, largest } = at('calibration/compare'), { lineFromLoad, lineImpedance, lineLevel } = at('calibration/line-impedance');
const hz = grid(1e8, 7e9, 231), jw = (w, v) => c(0, w * v), near = (a, b, part, what = '') => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${what} ${a} is not ${b}`);
const load = (r, l = 0) => w => add(inv(c(r, w * l)), jw(w, 7e-14)), cap = w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13)));
/** `mm` are the lengths that are typed in; the delays of the lines over the thru are fixed. */
const job = ({ ohms = 46, ps = [48], mm = ps.map(p => p / 5.6), loads = [load(50.7), load(50.7)], halves = line(47, 90, .01), plane = 'thru-midpoint', f = hz, ended = x => x } = {}) => {
  const b = boards(f, halves, halves), through = g => ended(b.through(g)); return { method: ps.length > 1 ? 'mtrl' : 'trl', dut: through(cap), lines: [{ lengthM: 0, picks: [through()] }, ...ps.map((p, k) => ({ lengthM: mm[k] * 1e-3, picks: [through(line(ohms, p))] }))], reflect: [b.behind(y(rlc(.05, 6e-11)))], reflectKind: 'short', plane, load: [b.behind(loads[0])[0], b.behind(loads[1])[1]], loadOhms: 50.7 };
};
const value = j => { const v = lineOf(j); assert.equal(typeof v, 'object', String(v)); return v; };
/** A line with series losses, so that its impedance is complex and changes with the frequency. Its capacitance does not. */
const sq = z => { const m = Math.sqrt(Math.hypot(z.re, z.im)), a = Math.atan2(z.im, z.re) / 2; return c(m * Math.cos(a), m * Math.sin(a)); };
const real = (zc, ps, tan = 0) => w => { const r = 2 * zc * .0025 * ps / 24 * Math.sqrt(w / 2e9 / Math.PI), Z = c(r, w * zc * ps * 1e-12 + r), Y = c(w * ps * 1e-12 / zc * tan, w * ps * 1e-12 / zc), g = sq(mul(Z, Y)), z = sq(div(Z, Y)), ch = c(Math.cosh(g.re) * Math.cos(g.im), Math.sinh(g.re) * Math.sin(g.im)), sh = c(Math.sinh(g.re) * Math.cos(g.im), Math.cosh(g.re) * Math.sin(g.im)); return [[ch, mul(sh, z)], [div(sh, z), ch]]; };
const good = o => o.rows.filter(r => !r.weak), apart = o => worst({ rows: good(o) }, { data: device(good(o).map(r => r.hz), cap).data });

test('lines of any impedance are found from a load of known resistance, and the device comes out as it is', async () => {
  for (const ohms of [30, 46, 50, 75]) for (const ps of [[24], [48], [24, 48]]) {
    const j = job({ ohms, ps }), v = value(j), o = await runCalibration(j); near(v.ohms, ohms, 1e-3); assert.equal(o.line, v); assert.equal(o.lineLost, undefined); assert.deepEqual([v.from, v.to, v.load], [hz[0], hz.at(-1), { ohms: 50.7, assumed: false }]);
    near(v.farads * v.ohms, 5.6e-9, 1e-3, 'delay per metre:'); near(seriesPart(outcomeNetwork(o)).farads, 5.4e-12, 2e-3, `${ohms} ohms, ${ps} ps:`); assert.ok(apart(o) < 2e-3, String(apart(o)));
  }
});
test('a file that is used in two places is named', async () => {
  const j = job({ ps: [24, 48] }), twice = lines => runCalibration({ ...j, load: undefined, lineOhms: 46, lines }), [thru, a, b] = j.lines;
  await assert.rejects(twice([thru, a, { ...a }]), /^Error: 傳輸線 1和傳輸線 2是同一個檔案$/); await assert.rejects(twice([thru, a, b, { ...thru, lengthM: .05 }]), /^Error: 直通和傳輸線 3是同一個檔案$/);
  await assert.rejects(runCalibration({ ...j, dut: b.picks[0] }), /^Error: 待測件和傳輸線 2是同一個檔案$/);
  const one = job(); await assert.rejects(runCalibration({ ...one, dut: one.lines[1].picks[0] }), /^Error: 待測件和傳輸線是同一個檔案$/);
});
test('the impedance of a line with losses is complex, and every frequency is corrected with its own', async () => {
  const b = boards(hz, real(46, 45), real(46, 45)), j = { ...job(), dut: b.through(cap), lines: [{ lengthM: 0, picks: [b.through()] }, { lengthM: 8e-3, picks: [b.through(real(46, 48))] }], reflect: [b.behind(y(rlc(.05, 6e-11)))], load: b.behind(load(50.7)) }, v = value(j), o = await runCalibration(j);
  near(v.farads, 48e-12 / 46 / 8e-3, 1e-3, 'the capacitance:'); assert.ok(apart(o) < 1e-3, String(apart(o)));
  // One number for all frequencies is off where the losses raise the impedance most.
  const one = await runCalibration({ ...j, load: undefined, lineOhms: v.ohms }); assert.ok(apart(one) > 5 * apart(o), `${apart(one)} ${apart(o)}`);
  // γ / (jωC) by hand.
  const z = lineImpedance(c(.5, 30), 1e9, 1e-10), w = 2e9 * Math.PI; near(z.re, 30 / w / 1e-10, 1e-12); near(z.im, -.5 / w / 1e-10, 1e-12);
});
test('the loss tangent of the board belongs to the impedance, found from a load or typed in', async () => {
  const tan = .03, b = boards(hz, real(46, 45, tan), real(46, 45, tan)), part = { dut: b.through(cap), reflect: [b.behind(y(rlc(.05, 6e-11)))] }, both = b.behind(load(50.7)), longer = b.through(real(46, 48, tan)), j = { ...job(), ...part, lines: [{ lengthM: 0, picks: [b.through()] }, { lengthM: 8e-3, picks: [longer] }], load: both };
  const without = await runCalibration(j), o = await runCalibration({ ...j, lossTangent: tan }); near(o.line.farads, 48e-12 / 46 / 8e-3, 1e-4, 'the capacitance:'); assert.equal(o.line.tangent, tan); assert.equal(without.line.tangent, 0); assert.ok(apart(o) < 1e-3 && apart(without) > 8 * apart(o), `${apart(o)} ${apart(without)}`); assert.equal(o.level, undefined);
  // The same number typed in as the average: with the loss tangent it goes with the frequency, and alone it stays one number.
  const given = { ...j, load: undefined, lineOhms: o.line.ohms }, level = await runCalibration({ ...given, lossTangent: tan }), one = await runCalibration(given); near(level.level.farads, o.line.farads, 1e-5); assert.ok(apart(level) < 1e-3 && apart(one) > 5 * apart(level), `${apart(one)} ${apart(level)}`); assert.equal(one.level, undefined); assert.equal(level.line, undefined);
  near(lineLevel([{ hz: 1e9, weight: 1, gamma: c(.5, 30) }, { hz: 2e9, weight: 3, gamma: c(.7, 60) }, { hz: 3e9, weight: 0, gamma: c(9, 9) }], 50, 0), 30 / 2e9 / Math.PI / 50, 1e-12); assert.throws(() => lineLevel([], 50, 0), /頻率點不夠/); const z = lineImpedance(c(.5, 30), 1e9, 1e-10, .1), q = mul(z, c(.1 * 2e-1 * Math.PI, 2e-1 * Math.PI)); near(q.re, .5, 1e-12); near(q.im, 30, 1e-12);
  // The thing it is held against in a comparison is relative to the same lines.
  const held = await compareMethods([{ key: 'a', job: { ...j, lossTangent: tan }, given: false, benchmark: true }, { key: 'b', job: { ...given, lossTangent: tan }, given: true }, { key: 'c', job: given, given: true }]), most = held.rows.slice(1).map(v => largest(v.deviation, hz.at(-1))); assert.ok(most[0] < 1e-4 && most[1] > 5e-3, String(most));
  const other = await compareMethods([{ key: 'b', job: { ...given, lossTangent: tan }, given: true, benchmark: true }, { key: 'a', job: { ...j, lossTangent: tan }, given: false }]); assert.ok(largest(other.rows[1].deviation, hz.at(-1)) < 1e-4);
  // LRM with one more line finds its loads from the same impedance.
  const lrm = { method: 'lrm', dut: part.dut, thru: b.through(), measured: { short: part.reflect[0], load: both }, loadOhms: 50.7, line: longer }, right = await runCalibration({ ...lrm, lossTangent: tan }), wrong = await runCalibration(lrm); assert.equal(right.load.line.tangent, tan); assert.ok(apart(right) < 1e-3 && apart(wrong) > 3 * apart(right), `${apart(right)} ${apart(wrong)}`);
  for (const lossTangent of [-.01, 1.01, NaN]) await assert.rejects(runCalibration({ ...j, lossTangent }), /損耗正切要在 0 到 1 之間/); assert.ok((await runCalibration({ ...j, lossTangent: 1 })).rows.length);
});
test('what is not known of the load, the lengths or the plane does not matter', () => {
  near(value(job({ loads: [load(50.7, 4e-10), load(50.7, 4e-10)] })).ohms, 46, 3e-3, 'a load with an inductance:'); near(value(job({ mm: [6] })).ohms, 46, 1e-3, 'a wrong length:'); near(value(job({ plane: 'thru-ends' })).ohms, 46, 1e-3, 'another plane:');
});
test('the resistance of the load is taken at its word: the impedance follows it, and so do loads that differ', () => {
  const plain = value(job()), other = value({ ...job(), loadOhms: 50.7 * 1.02 }), none = value({ ...job(), loadOhms: undefined }); near(other.ohms, plain.ohms * 1.02, 1e-9); near(none.ohms, plain.ohms * 50 / 50.7, 1e-9); assert.deepEqual(none.load, { ohms: 50, assumed: true });
  const two = value(job({ loads: [load(46), load(55)] })); near(two.ports[0], 46 * 50.7 / 46, 2e-3); near(two.ports[1], 46 * 50.7 / 55, 2e-3); near(1 / two.ohms, (1 / two.ports[0] + 1 / two.ports[1]) / 2, .01, 'near the mean of both capacitances:'); assert.ok(two.misfit > .02 && plain.misfit < 1e-9);
});
/** What a load of 48 ohms looks like from lines of a complex impedance, 1 to 50 GHz. */
const seen = (parts, { noise = 0, top = 50, farads = 1e-10, weight = f => Math.sin(Math.PI * f / 31) ** 2 + .05 } = {}) => {
  let seed = 5; const u = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - .5) * 2 * noise;
  return Array.from({ length: top }, (_, k) => { const hz = (k + 1) * 1e9, w = 2 * Math.PI * hz, gamma = c(.9 * Math.sqrt(k + 1), w * 5e-9), zc = lineImpedance(gamma, hz, farads), g = parts.map(p => { const z = p(w); return add(div(sub(z, zc), add(z, zc)), c(u(), u())); }); return { hz, weight: weight(k + 1), gamma, s: [[g[0], c(0)], [c(0), g[1]]] }; });
};
const resistor = (l, f) => w => inv(add(inv(c(48, w * l)), c(0, w * f))), behindLine = (z0, ps, z) => w => { const t = Math.tan(w * ps * 1e-12), q = z(w); return mul(c(z0), div(add(q, c(0, z0 * t)), add(c(z0), mul(c(0, t), q)))); };
test('the capacitance comes from the whole reflection of a load: a resistor with an inductance and a capacitance, or the same behind a short line', () => {
  const known = { ohms: 48, assumed: false }, both = (a, b, more) => lineFromLoad(seen([a, b], more), known), plain = both(resistor(6e-11, 9e-15), resistor(1.1e-10, 4e-15));
  near(plain.farads, 1e-10, 1e-8); assert.equal(plain.points, 50); assert.ok(plain.misfit < 1e-7 && plain.parts.every(p => !p.line)); near(plain.parts[0].henries, 6e-11, 1e-5); near(plain.parts[0].farads, 9e-15, 1e-5); near(plain.parts[1].henries, 1.1e-10, 1e-5); near(plain.ports[0], plain.ohms, 1e-7);
  // The low end alone, with a + b ω² for the real part, was off by several per cent once the loads leave it.
  const longer = both(behindLine(70, .6, resistor(6e-11, 9e-15)), behindLine(36, .4, resistor(3e-11, 2e-14))); near(longer.farads, 1e-10, 2e-3); assert.ok(longer.parts.every(p => p.line) && longer.misfit < 1e-3);
  // Noise moves it little, and the simpler of two models is taken that do equally well.
  const noisy = both(resistor(6e-11, 9e-15), resistor(1.1e-10, 4e-15), { noise: .01 }); near(noisy.farads, 1e-10, 3e-3); assert.ok(!noisy.parts[0].line && noisy.misfit > .005 && noisy.misfit < .012, String(noisy.misfit));
  // A frequency without a weight has no say, and too few or wrong files are refused: a short, an open.
  const read = seen([resistor(6e-11, 9e-15), resistor(6e-11, 9e-15)]), odd = { ...read[3], weight: 0, s: [[c(.9), c(0)], [c(0), c(.9)]] }; near(lineFromLoad([...read.slice(0, 20), odd, ...read.slice(20)], known).farads, 1e-10, 1e-7);
  assert.throws(() => lineFromLoad(read.slice(0, 2), known), /頻率點不夠/); for (const [z, why] of [[w => c(.1, w * 1e-13), /超過 1000 Ω/], [w => c(5, -1 / (w * 1e-16)), /只有 .* Ω/]]) assert.throws(() => both(z, z), why);
});
test('switch terms are taken off the lines and the thru that the load is read through', () => {
  const [f, r] = [c(.03, .02), c(-.04, .01)], ended = p => all(net(hz, 2, (_, k) => terminateSwitchTerms([0, 1].map(i => [0, 1].map(j => c(p.network.data[8 * k + 4 * i + 2 * j], p.network.data[8 * k + 4 * i + 2 * j + 1]))), { forward: f, reverse: r }))), j = job({ ended }), switches = [r, f].map(g => all(net(hz, 1, () => [[g]])));
  near(value({ ...j, switches }).ohms, value(job()).ohms, 1e-6);
});
test('a typed value stands, and without loads on both ports nothing changes', async () => {
  const { load: both, ...j } = job(), plain = await runCalibration(j), typed = await runCalibration({ ...j, load: both, lineOhms: 46 }), own = await runCalibration({ ...j, load: both }); assert.equal(lineOf(j), undefined); assert.equal(lineOf({ ...j, load: both, lineOhms: 46 }), undefined);
  for (const o of [plain, typed]) assert.ok(!('line' in o) && !('lineLost' in o)); near(seriesPart(outcomeNetwork(plain)).farads, 5.4e-12 * 46 / 50, .02, 'taken as 50 ohms:'); near(seriesPart(outcomeNetwork(typed)).farads, seriesPart(outcomeNetwork(own)).farads, 2e-3);
  // The same files are not worked out again, whatever the device is; other files and another resistance are.
  const k = { ...j, load: both }; assert.equal(lineOf(k), own.line); assert.equal(lineOf(withDevice(k, j.lines[0].picks[0])), own.line); assert.notEqual(lineOf({ ...k, permittivity: 2.8 }), own.line); assert.notEqual(lineOf({ ...k, loadOhms: 50 }), own.line); assert.equal(lineOf({ method: 'lrm', dut: j.dut, thru: j.lines[0].picks[0], measured: { short: j.reflect[0], load: both } }), undefined);
});
test('when no value can be found the result is that without a load, and it says why', async () => {
  const fine = job(), { load: both, ...bare } = fine, plain = await runCalibration(bare), lost = async (more, why) => { const j = { ...fine, ...more }, o = await runCalibration(j); assert.match(o.lineLost, why); assert.equal(lineOf(j), o.lineLost); assert.equal(o.line, undefined); assert.deepEqual(o.rows, plain.rows); };
  const b = boards(hz, line(47, 90, .01), line(47, 90, .01)); for (const f of [y(rlc(.05, 6e-11)), y(rlc(.4, 6e-11))]) await lost({ load: b.behind(f) }, /超過 1000 Ω|不是正的/);
  await lost({ load: both.map(p => ({ ...p, network: { ...p.network, z0: [c(75)] } })) }, /參考阻抗/); const far = boards(grid(8e9, 9e9, 50), line(47, 90), line(47, 90)); await lost({ load: far.behind(load(50.7)) }, /沒有共同的頻率點/); const two = boards(hz.slice(229), line(47, 90), line(47, 90)); await lost({ load: two.behind(load(50.7)) }, /看不出傳播速度/);
  // Fewer points in the file of the load take none away from the result.
  const half = boards(hz.filter((_, k) => k % 2 === 0), line(47, 90, .01), line(47, 90, .01)), o = await runCalibration({ ...fine, load: half.behind(load(50.7)) }); near(o.line.ohms, 46, 2e-3); assert.equal(o.rows.length, hz.length); assert.ok(!jobPicks(fine).includes(both[0]));
});
test('the comparison takes the impedance that the load gives for its benchmark', async () => {
  // A resistor whose value rises towards the top: LRM takes it as fixed, TRL needs it at the low end only.
  const b = boards(hz, line(46, 90, .01), line(46, 90, .01)), rising = w => inv(c(51 * (1 + .12 * (w / 2e9 / Math.PI / 7) ** 2), w * 2e-11)), long = b.through(line(46, 48)), measured = { short: b.behind(y(rlc(.05, 6e-11))), load: b.behind(rising) }, dut = b.through(cap), trl = { method: 'trl', dut, lines: [{ lengthM: 0, picks: [b.through()] }, { lengthM: 8e-3, picks: [long] }], reflect: [measured.short], reflectKind: 'short', plane: 'thru-midpoint', load: measured.load, loadOhms: 51 };
  const q = await compareMethods([{ key: 'lrm', job: { method: 'lrm', dut, thru: b.through(), measured, loadOhms: 51 }, given: false }, { key: 'trl', job: trl, given: false, benchmark: true }]), [lrm, own] = q.rows; near(own.part.farads, 5.4e-12, 5e-3); near(lineOf(trl).ohms, 46, 5e-3);
  // At the top LRM is relative to a load that is 12 % higher, and no device differs by more than that.
  near(lrm.deviation.most.at(-1), .12, .1); near(lrm.deviation.shown.at(-1).re, 50 / 1.12, .02); assert.ok(largest(lrm.deviation, 2e9) < .05);
});
test('places for the load: two-port line methods only, found by name, and gone once the impedance is typed in', () => {
  const places = (...a) => slotsOf(...a).filter(s => s.kind === 'load'); for (const m of ['trl', 'mtrl']) { assert.deepEqual(places(m, 2).map(s => [s.key, s.ports[0], s.optional]), [['line-load0', 0, true], ['line-load1', 1, true]]); assert.deepEqual(places(m, 4), []); assert.deepEqual(places(m, 2, 1, false, true), []); }
  const j = job(), n = (id, name, p) => ({ id, name, net: p.network }), files = [n('t', 'Thru.s2p', j.lines[0].picks[0]), n('l', 'L_8mm.s2p', j.lines[1].picks[0]), n('a', 'Load.s2p', j.dut), n('b', 'Load_P1.s2p', j.dut)], c1 = autofill(slotsOf('trl', 2), files, {}); assert.equal(c1['line-load0'], 'b'); assert.equal(c1['line-load1'], 'a');
});
