// The calculation as the page 「原理」 writes it out, held against the solvers and against boards whose answer is known.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, one, times, series, shunt, line, rlc, y, boards, device, grid, all, net, add, sub, mul, div } = require('../support/boards.cjs'), at = p => require('../../build/packages/' + p);
const W = at('calibration/worked'), { runCalibration } = at('calibration/workflow'), { terminateSwitchTerms } = at('calibration/switch-terms'), { parseSource } = at('parsers/dispatch');
const { analyzer, adapter, forgot, stateFile } = require('../support/state-file.cjs');
const hz = grid(1e8, 7e9, 70), jw = (w, v) => c(0, w * v), far = (a, b) => Math.hypot(a.re - b.re, a.im - b.im), worst = (a, b) => Math.max(...a.flat().map((z, i) => far(z, b.flat()[i]))), row = (o, f) => o.rows.find(r => r.hz === f).s;
const left = w => times(line(50, 400, .03)(w), shunt(jw(w, 3e-13)), series(c(.4, w * 5e-10)), line(44, 35, .01)(w)), right = w => times(line(47, 28, .012)(w), series(c(.2, w * 3e-10)), shunt(c(2e-4, w * 2e-13)), line(50, 310, .02)(w));
const short = y(rlc(.05, 6e-11)), open = w => c(1e-6, w * 4e-14), load = w => c(1 / 51.3, w * 7e-14), part = w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13))), knownFiles = [0, 1].map(() => all(net(hz, 1, w => { const v = c(50 / 51.3, w * 7e-14 * 50), d = (1 + v.re) ** 2 + v.im ** 2; return [[c((1 - v.re ** 2 - v.im ** 2) / d, -2 * v.im / d)]]; })));
const b = boards(hz, left, right), ideal = { short: { kind: 'ideal' }, open: { kind: 'ideal' }, load: { kind: 'ideal' }, thru: { kind: 'ideal' } };
/** Files of a set-up whose two directions end differently. */
const f = c(.03, .02), r = c(-.04, .01), one1 = z => all(net(hz, 1, () => [[z]])), ended = p => all(net(hz, 2, (_, k) => terminateSwitchTerms([0, 1].map(i => [0, 1].map(j => c(p.network.data[8 * k + 4 * i + 2 * j], p.network.data[8 * k + 4 * i + 2 * j + 1]))), { forward: f, reverse: r })));
const infinite = w => c(1e12), none = () => c(0), match = () => c(1 / 50);

test('S to waves and back, and parts in a row multiply', () => {
  const s = [[c(.1, .2), c(.3, -.4)], [c(-.5, .2), c(.05, -.3)]]; assert.ok(worst(W.fromWaves(W.toWaves(s)), s) < 1e-15);
  const box = W.boxOf([[c(.9, .1), c(.05, .02)], [c(-.1, .2), c(1.1)]]), g = c(.3, -.6), want = div(add(mul(c(.9, .1), g), c(.05, .02)), add(mul(c(-.1, .2), g), c(1.1)));
  const got = add(box.directivity, div(mul(box.tracking, g), sub(one, mul(box.match, g)))); assert.ok(far(got, want) < 1e-15); assert.ok(far(W.behind(got, box), g) < 1e-14);
});
test('a part that lets nothing through still has its reflections, and a weak S12 keeps its digits', () => {
  const before = [[c(.9, .1), c(.05, .02)], [c(-.1, .2), c(1.1)]], after = [[c(.8, -.3), c(.02, .04)], [c(.03, -.06), c(1, .1)]], join = s => W.fromWaves(times(W.inverse(before), W.toWaves(s), W.inverse(after)));
  for (const size of [0, 1e-8, 1e-6, 1e-3, .5]) {
    const s = [[c(.5, .2), c(.3 * size, -.4 * size)], [c(-.5 * size, .2 * size), c(.05, -.7)]], got = W.between(before, join(size ? s : [[s[0][0], c(1e-300)], [c(1e-150), s[1][1]]]), after);
    assert.ok(far(got[0][0], s[0][0]) < 1e-14 && far(got[1][1], s[1][1]) < 1e-14, `reflections at ${size}`); if (size >= 1e-3) { assert.ok(far(got[1][0], s[1][0]) < 1e-13 * size); assert.ok(far(got[0][1], s[0][1]) < 1e-9 * size); }
  }
  // Both directions nothing: two boards that do not touch.
  const apart = W.between(before, [[c(.2, .1), c(0)], [c(0), c(-.3, .4)]], after), g = (m, [[p, q], [r, s]]) => div(add(mul(p, m), q), add(mul(r, m), s)); assert.ok(far(apart[0][0], g(c(.2, .1), before)) < 1e-15); assert.deepEqual([apart[0][1], apart[1][0]].map(z => Math.hypot(z.re, z.im)), [0, 0]);
});
test('a thru of exactly half a wave has no half that could be told', () => {
  assert.throws(() => W.halfOf([[c(0), c(-1)], [c(-1), c(0)]]), /半個波長/); const t = -3.1, h = W.halfOf([[c(0), c(Math.cos(t), Math.sin(t))], [c(Math.cos(t), Math.sin(t)), c(0)]]); assert.ok(far(h[1][0], c(Math.cos(t / 2), Math.sin(t / 2))) < 1e-14);
});
test('LRM and LRRM: every step leads to the result of the solver, at the bottom and at the top of the band', async () => {
  for (const method of ['lrm', 'lrrm']) for (const switches of [undefined, [one1(r), one1(f)]]) {
    const own = p => switches ? ended(p) : p, job = { method, dut: own(b.through(part)), thru: own(b.through()), measured: { short: b.behind(short), open: b.behind(open), load: b.behind(load) }, value: knownFiles, ...(switches ? { switches } : {}) }, o = await runCalibration(job);
    for (const q of [1e8, 1.1e9, 3.1e9, 6.9e9]) {
      const w = W.workedReflects(job, q), at = hz[hz.reduce((m, v, i) => Math.abs(v - q) < Math.abs(hz[m] - q) ? i : m, 0)], omega = 2 * Math.PI * at; assert.equal(w.hz, at);
      assert.ok(worst(w.corrected, row(o, at)) < 1e-9, method + ' ' + q); assert.ok(worst(w.corrected, [0, 1].map(i => [0, 1].map(j => { const n = device([at], part).data, k = 4 * i + 2 * j; return c(n[k], n[k + 1]); }))) < 1e-8);
      // Both pairs fulfil the relation, and the two points are its fixed points.
      const miss = (p, m) => add(add(mul(w.alpha, mul(p, m)), mul(w.beta, add(p, m))), w.gamma); for (const [p, m] of [[w.short.left, w.short.moved], [w.other.left, w.other.moved], [w.open, w.open], [w.closed, w.closed]]) assert.ok(Math.hypot(miss(p, m).re, miss(p, m).im) < 1e-12);
      // What nobody typed in comes out: the boards themselves.
      assert.ok(far(w.shortAdmittance, mul(short(omega), c(50))) < 1e-6 * Math.hypot(w.shortAdmittance.re, w.shortAdmittance.im)); assert.ok(far(w.otherAdmittance, mul((method === 'lrm' ? load : open)(omega), c(50))) < 1e-9);
    }
  }
  assert.throws(() => W.workedReflects({ method: 'lrrm', dut: b.through(part), thru: b.through(), measured: { short: b.behind(short), load: b.behind(load) } }, 1e9), /開路/);
});
test('SOL: the three errors and the device, with ideal and with described standards', async () => {
  const measured = { short: b.behind(infinite)[0], open: b.behind(none)[0], load: b.behind(match)[0] }, job = { method: 'sol', dut: b.behind(load)[0], measured, definitions: ideal }, o = await runCalibration(job), w = W.workedOnePort(job, 1.1e9);
  assert.ok(far(w.corrected, row(o, w.hz)[0][0]) < 1e-12); assert.ok(far(w.corrected, W.reflectionOf(mul(load(2 * Math.PI * w.hz), c(50)))) < 1e-9);
  // With ideal standards the three errors can be written down at once.
  const [s, n, l] = [w.standards.short.read, w.standards.open.read, w.standards.load.read], p = sub(n, l), q = sub(l, s), sum = sub(n, s);
  assert.ok(far(w.box.directivity, l) < 1e-12); assert.ok(far(w.box.match, div(sub(p, q), sum)) < 1e-9); assert.ok(far(w.box.tracking, div(mul(c(2), mul(p, q)), sum)) < 1e-9);
  // The boards as they are, given by parameters for the open and by files for the others.
  const file = q => { const n = net(hz, 1, v => [[W.reflectionOf(mul(q(v), c(50)))]]); return { kind: 'file', picks: [all(n)] }; }, real = { ...job, measured: { short: b.behind(short)[0], open: b.behind(w => jw(w, 4e-14))[0], load: b.behind(load)[0] }, definitions: { short: file(short), open: { kind: 'model', offset: { delayPs: 0, lossGohmPerS: 0, offsetZ0: 50 }, parameters: { C0: 4e-14, C1: 0, C2: 0, C3: 0 } }, load: file(load), thru: ideal.thru } };
  assert.ok(far(W.workedOnePort(real, 3.1e9).corrected, W.reflectionOf(mul(load(2 * Math.PI * 3.1e9), c(50)))) < 1e-8);
});
test('SOLT and SOLR: load match, transmission and the device, with leakage and with switch terms', async () => {
  const leak = all(net(hz, 2, () => [[c(0), c(2e-3, 1e-3)], [c(-1e-3, 2e-3), c(0)]])), seeps = p => all(net(hz, 2, (_, k) => [0, 1].map(i => [0, 1].map(j => { const a = 8 * k + 4 * i + 2 * j, q = a % 8; return c(p.network.data[a] + (i === j ? 0 : leak.network.data[8 * k + q]), p.network.data[a + 1] + (i === j ? 0 : leak.network.data[8 * k + q + 1])); }))));
  const measured = { short: b.behind(infinite), open: b.behind(none), load: b.behind(match) }, job = { method: 'solt', dut: seeps(ended(b.through(part))), measured, thru: [seeps(ended(b.through()))], definitions: ideal, isolation: leak }, o = await runCalibration(job);
  for (const q of [1e8, 3.1e9]) { const w = W.workedTwoPort(job, q); assert.ok(worst(w.corrected, row(o, w.hz)) < 1e-10); assert.ok(far(w.forward.seen, w.forward.loadMatch) < 1e-12, 'a thru without length shows the other port as it is'); assert.equal(w.thru, undefined); }
  // A thru with a length and with its own reflection, known from its model or from a file.
  const long = w => line(50, 80)(w), plain = { ...job, thru: [seeps(ended(b.through(long)))] }, thru = { kind: 'model', offset: { delayPs: 80, lossGohmPerS: 0, offsetZ0: 50 }, parameters: {} };
  for (const definitions of [{ ...ideal, thru }, { ...ideal, thru: { kind: 'file', picks: [all(device(hz, long))] } }]) { const j = { ...plain, definitions }, w = W.workedTwoPort(j, 3.1e9); assert.ok(worst(w.corrected, row(await runCalibration(j), w.hz)) < 1e-10); }
  const solr = { method: 'solt', dut: ended(b.through(part)), measured, thru: [ended(b.through(w => times(long(w), series(c(3, w * 2e-10)))))], definitions: { ...ideal, thru: { kind: 'unknown' } }, switches: [one1(r), one1(f)] }, back = await runCalibration(solr);
  for (const q of [1e8, 3.1e9, 6.9e9]) { const w = W.workedTwoPort(solr, q), t = device([w.hz], v => times(long(v), series(c(3, v * 2e-10)))).data; assert.ok(worst(w.corrected, row(back, w.hz)) < 1e-9); assert.ok(far(w.thru[1][0], c(t[4], t[5])) < 1e-8 && far(w.thru[0][1], w.thru[1][0]) < 1e-9, 'the thru comes out as well'); }
});
test('TRL and multiline TRL: propagation, reflect and the device', async () => {
  const cut = mm => w => line(50, mm / .155, mm * .0004)(w), lines = l => l.map(mm => ({ lengthM: mm * 1e-3, picks: [b.through(cut(mm))] })), ps = 1 / 1.55e8;
  for (const [l, method] of [[[0, 15], 'trl'], [[4, 19], 'trl'], [[0, 15, 37], 'mtrl']]) for (const kind of ['short', 'open']) {
    // The reflect stands in the middle of the thru, which carries half of its length on either side.
    const half = boards(hz, w => times(left(w), cut(l[0] / 2)(w)), w => times(cut(l[0] / 2)(w), right(w))), job = { method, dut: half.through(part), lines: lines(l), reflect: [half.behind(kind === 'short' ? short : open)], reflectKind: kind, plane: 'thru-midpoint' }, o = await runCalibration(job);
    for (const q of [1.1e9, 3.1e9]) {
      const w = W.workedLine(job, q), s = row(o, w.hz), omega = 2 * Math.PI * w.hz; assert.ok(worst(w.corrected, s) < 1e-7, `${method} ${q} ${worst(w.corrected, s)}`); assert.ok(far(mul(w.transmission, w.other), one) < 1e-9);
      assert.ok(Math.abs(w.gamma.im - omega * ps) < 1e-6 * w.gamma.im); assert.ok(Math.abs(w.degrees - w.longer * ps * w.hz * 360) < 1e-4); assert.ok(Math.abs(W.permittivityOf(w.gamma, w.hz) - (299792458 * ps) ** 2) < 1e-5);
      assert.ok(far(w.reflect, W.reflectionOf(mul((kind === 'short' ? short : open)(omega), c(50)))) < 1e-7);
      // What the page shows for either side follows from its own formulas (6) and (7), where both directions have Q12 on top.
      const chain = pick => W.toWaves([0, 1].map(i => [0, 1].map(j => { const d = 8 * hz.indexOf(w.hz) + 4 * i + 2 * j; return c(pick.network.data[d], pick.network.data[d + 1]); }))), ends = [...job.lines].sort((x, y) => x.lengthM - y.lengthM), thru = chain(ends[0].picks[0]), Q = times(chain(ends[1].picks[0]), W.inverse(thru)), seen = job.reflect[0].map(x => { const d = 2 * hz.indexOf(w.hz); return c(x.network.data[d], x.network.data[d + 1]); });
      const [u, v] = [w.transmission, w.other].map(l => [Q[0][1], sub(l, Q[0][0])]), m0 = seen[0], back = times(W.inverse([[u[0], v[0]], [u[1], v[1]]]), thru, [[one, c(0)], [seen[1], c(0)]]);
      const near = (x, want) => far(x, want) < 1e-6 * Math.hypot(want.re, want.im); assert.ok(near(w.leftReflect, div(sub(v[0], mul(m0, v[1])), sub(mul(m0, u[1]), u[0]))), `left ${q}`); assert.ok(near(w.rightReflect, div(back[1][0], back[0][0])), `right ${q}`);
      if (method === 'trl') continue; const m = W.workedLines(job, q); assert.ok(far(m.pair.trace, m.pair.expected) < 1e-7); assert.ok(far(m.gamma, w.gamma) < 1e-6); assert.ok(far(m.reflect, w.reflect) < 1e-6); assert.ok(worst(m.corrected, s) < 1e-7); assert.equal(m.misses.length, l.length); assert.ok(Math.max(...m.misses) < 1e-7);
    }
  }
  assert.throws(() => W.workedLine({ method: 'trl', dut: b.through(part), lines: [{ lengthM: 0, picks: [all(net(hz, 2, () => [[c(1), c(1e-12)], [c(1e-12), c(1)]]))] }, { lengthM: .01, picks: [all(net(hz, 2, () => [[c(1), c(1e-12)], [c(1e-12), c(1)]]))] }], reflect: [b.behind(short)], reflectKind: 'short', plane: 'thru-midpoint' }, 1e9));
});
test('a long line in a long file: the turns are counted although only some of the points are looked at', () => {
  // The speed falls by a third on the way up, so a point far below says too little about the next one.
  const many = grid(1e7, 2e10, 2000), b = boards(many, left, right), ps = hz => 968 * (1 + .3 * (hz / 2e10) ** 2), long = w => line(50, ps(w / 2 / Math.PI), .05)(w), job = { method: 'trl', dut: b.through(), lines: [{ lengthM: 0, picks: [b.through()] }, { lengthM: .15, picks: [b.through(long)] }], reflect: [b.behind(short)], reflectKind: 'short', plane: 'thru-midpoint', permittivity: (299792458 * 968e-12 / .15) ** 2 };
  for (const q of [4.9e9, 1.23e10, 2e10]) { const w = W.workedLine(job, q); assert.ok(Math.abs(w.degrees - ps(w.hz) * 1e-12 * w.hz * 360) < .01, `${q} ${w.degrees}`); }
});
test('fixtures: taken off by their files, and a thru board cut in two', async () => {
  const file = h => all(device(hz, w => h(w))), job = { method: 'deembed', dut: b.through(part), left: file(left), right: file(right) }, w = W.workedFixture(job, 3.1e9); assert.ok(worst(w.corrected, row(await runCalibration(job), w.hz)) < 1e-9);
  const same = line(46, 90, .01), e = boards(hz, same, same), split = { method: 'split', dut: e.through(part), thru: e.through(), symmetryTolerance: .05 }, o = await runCalibration(split);
  for (const q of [1e8, 3.1e9, 6.9e9]) { const s = W.workedFixture(split, q), want = device([s.hz], same).data; assert.ok(worst(s.corrected, row(o, s.hz)) < 1e-9, String(q)); assert.ok(far(s.left[1][0], c(want[4], want[5])) < 1e-9); assert.equal(s.cut, undefined); }
  const fine = grid(1e7, 4e10, 4000), wide = boards(fine, line(49, 150, .01), line(51, 150, .01)), timed = { method: 'split', dut: wide.through(part), thru: wide.through(), symmetryTolerance: .05, inTime: true }, t = W.workedFixture(timed, 5e9), run = await runCalibration(timed); assert.ok(Math.abs(t.cut.seconds - 3e-10) < 2e-11); assert.equal(t.cut.ohms, run.cut.ohms); assert.ok(worst(t.corrected, row(run, t.hz)) < 1e-9);
});
test('the calibration of the analyzer: both directions agree once the adapter is put back', () => {
  const bytes = stateFile(hz, hz.map(analyzer).map((e, k) => forgot(e, adapter(53.7, .002)(hz[k])))), state = parseSource('x.csa', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)).instrument, w = W.workedAdapter(state, 3e9), t = adapter(53.7, .002)(w.hz);
  assert.ok(far(w.square, mul(t, t)) < 1e-4); assert.ok(far(w.tracks, w.paths) > 1e-2, 'as the file stands they do not'); assert.ok(far(add(add(mul(w.a, mul(w.square, w.square)), mul(w.b, w.square)), w.c), c(0)) < 1e-9);
});
test('a part: impedance, and the capacitance a single frequency would suggest', () => {
  const n = device(hz, w => series(rlc(.14, 4.5e-10, 5.4e-12)(w))), w = W.workedPart(n, 1.1e9), omega = 2 * Math.PI * w.hz; assert.ok(far(w.impedance, rlc(.14, 4.5e-10, 5.4e-12)(omega)) < 1e-9); assert.ok(Math.abs(w.farads - 5.4e-12 / (1 - omega ** 2 * 4.5e-10 * 5.4e-12)) < 1e-18); assert.ok(W.workedPart(n, 6.9e9).farads < 0);
  assert.equal(W.frequenciesOf({ method: 'deembed', dut: all(n), left: all(n), right: all(n) }).length, hz.length);
});

test('an unknown thru that reflects nothing gives the switch terms when nobody measured them', async () => {
  const measured = { short: b.behind(infinite), open: b.behind(none), load: b.behind(match) }, thru = ended(b.through(line(50, 24, .002))), dut = ended(b.through(part));
  const job = { method: 'solt', dut, measured, thru: [thru], definitions: { ...ideal, thru: { kind: 'unknown', matched: true } } }, want = device(hz, part).data, at2 = (i, k) => c(want[8 * k + 2 * i], want[8 * k + 2 * i + 1]), off = o => Math.max(...o.rows.map((r, k) => Math.max(...r.s.flat().map((z, i) => far(z, at2(i, k))))));
  const o = await runCalibration(job), without = await runCalibration({ ...job, definitions: { ...ideal, thru: { kind: 'unknown' } } }), told = { ...job, switches: [one1(r), one1(f)] }, files = await runCalibration(told);
  assert.ok(off(o) < 1e-9, `${off(o)}`); assert.ok(off(files) < 1e-9); assert.ok(off(without) > .02); assert.ok(Math.abs(o.thruSwitch - Math.hypot(r.re, r.im)) < 1e-9); assert.equal(without.thruSwitch, undefined); assert.equal(files.thruSwitch, undefined, 'files come first'); assert.equal(o.switching.verdict, 'fine');
  for (const q of [1e8, 3.1e9, 6.9e9]) for (const j of [job, told]) { const w = W.workedTwoPort(j, q), t = device([w.hz], line(50, 24, .002)).data; assert.ok(worst(w.corrected, row(o, w.hz)) < 1e-9); assert.ok(far(w.thru[1][0], c(t[4], t[5])) < 1e-9 && far(w.thru[0][0], c(0)) < 1e-9); assert.equal(!!w.square, j === job); }
  // One that reflects a fiftieth or a tenth spoils the result by about that much. At a fifth the two directions of the device show it.
  for (const [siemens, least, most, verdict] of [[.001, .01, .04, 'fine'], [.004, .05, .2, undefined], [.01, .2, .6, 'worse']]) { const bent = await runCalibration({ ...job, thru: [ended(b.through(w => times(line(50, 24, .002)(w), shunt(c(siemens)))))] }); assert.ok(off(bent) > least && off(bent) < most, `${off(bent)}`); assert.equal(bent.switching.verdict, verdict); assert.ok(bent.thruSwitch > .06); }
  const { matchedThru } = at('calibration/adapter'), own = { directivity: c(0), sourceMatch: c(0), reflectionTracking: c(1) }; assert.throws(() => matchedThru(own, own, [[c(0), c(0)], [c(1), c(0)]]), /沒有訊號/); // A thru that reflects .7 would need a load match of 1.2.
  const { embedTwelveTerm } = at('calibration/twelve-term'), behind = (reflect, load) => { const e = { ...own, loadMatch: c(load), transmissionTracking: c(1), isolation: c(0) }, t = c(0, Math.sqrt(1 - reflect ** 2)); return embedTwelveTerm([[c(reflect), t], [t, c(reflect)]], { forward: e, reverse: e }); };
  assert.ok(far(matchedThru(own, own, behind(0, .2)).terms.forward.loadMatch, c(.2)) < 1e-12); assert.throws(() => matchedThru(own, own, behind(.7, .05)), /反射太大/);
});
