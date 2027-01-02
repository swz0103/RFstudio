const { test } = require('node:test'), assert = require('node:assert/strict'), at = p => require('../../build/packages/' + p);
const { parseSource } = at('parsers/dispatch'), { AdapterCheck, findAdapter, forgotten, largestGain, switchTermsFrom, switchTermsOf, switchTermsOfState } = at('calibration/adapter'), { embedTwelveTerm, solveKnownThru } = at('calibration/twelve-term'), { ownParsed } = at('model/parsed-ownership');
const { c, mul, grid, device, line, series, rlc, net, times } = require('../support/boards.cjs'), { analyzer, ends, adapter, forgot, forgotWhole, seen, stateFile, block } = require('../support/state-file.cjs');
const hz = grid(1e8, 7e9, 139), right = hz.map(analyzer), late = (ps, loss, terms = right, at = hz) => terms.map((e, k) => forgot(e, adapter(ps, loss)(at[k])));
const read = b => parseSource('x.csa', b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), state = (terms, more) => read(stateFile(hz, terms, more)).instrument;
const through = device(hz, line(47, 190, .01)), part = device(hz, w => times(line(47, 95, .01)(w), series(rlc(.1, 4e-10, 5e-12)(w)), line(47, 95, .01)(w))), far = (a, b) => Math.max(...a.data.map((v, i) => Math.abs(v - b.data[i])));

test('the state file is told by its content and shows the error terms as a table', () => {
  const p = read(stateFile(hz, right)); assert.equal(p.net, undefined); assert.equal(p.table.columns.length, 13); assert.equal(p.table.rows.length, hz.length); assert.equal(p.table.rows[138][0], 7); assert.match(p.table.columns[1], /正向方向性/); assert.match(p.note, /校正的誤差項/);
  const d = right[20].forward.directivity; assert.ok(Math.abs(p.table.rows[20][1] - 20 * Math.log10(Math.hypot(d.re, d.im))) < 1e-5); assert.equal(p.table.rows[20][6], null, 'no isolation has no level in dB');
  p.instrument.freqHz.forEach((f, k) => assert.ok(Math.abs(f - hz[k]) < 1e-3)); assert.equal(p.instrument.terms.length, 24 * hz.length); assert.equal(p.instrument.thru.length, 8 * hz.length);
  const own = ownParsed(p); assert.deepEqual(Array.from(own.instrument.terms), Array.from(p.instrument.terms)); p.instrument.terms[0] = 9; assert.notEqual(own.instrument.terms.at(0), 9);
});
test('a text in UTF-16 that begins with the same bytes stays a table', () => {
  const p = read(Buffer.from('\ufeff仿真頻率,增益\n1,2\n3,4\n', 'utf16le')); assert.deepEqual(p.table.columns, ['仿真頻率', '增益']); assert.deepEqual(p.table.rows, [[1, 2], [3, 4]]); assert.equal(p.instrument, undefined);
});
test('files that are not a whole two-port calibration are refused with the reason', () => {
  const terms = right, no = (more, say) => assert.throws(() => read(stateFile(hz, terms, more)), say), three = v => hz.map(() => c(v));
  no({ skip: ['LoadMatch(2,1)'] }, /少了 LoadMatch\(2,1\)/); no({ skip: ['Directivity(1,1)', 'Directivity(2,2)'] }, /沒有校正資料/); no({ skip: ['Directivity(2,2)'] }, /有 1 埠/); no({ extra: [block('Directivity(3,3)', three(.1))] }, /有 3 埠/);
  no({ extra: [block('SourceMatch(1,1)', three(.1))] }, /兩組以上/); no({ ranges: 2 }, /頻率範圍/); no({ skip: ['SourceMatch(1,1)'], extra: [block('SourceMatch(1,1)', three(NaN))] }, /不是數字/);
  no({ skip: ['SourceMatch(1,1)'], extra: [block('SourceMatch(1,1)', three(.1), 7)] }, /點數不同/); no({ skip: ['SourceMatch(1,1)'], extra: [block('SourceMatch(1,1)', three(.1), 1e5)] }, /格式和已知的不同/);
  const whole = stateFile(hz, terms), at = whole.indexOf(Buffer.from('LoadMatch(1,2)', 'utf16le')) + 28; whole.writeUInt32LE(5, at + 16); assert.throws(() => read(whole), /格式和已知的不同/);
  const cut = stateFile(hz, terms); assert.throws(() => read(cut.subarray(0, Math.round(cut.length * .6))), /格式和已知的不同|少了/); assert.throws(() => read(Buffer.concat([block('Something else', three(1)), Buffer.alloc(9)])), /沒有校正資料/); assert.equal(state(terms, { skip: ['Thru(1,2)'] }).thru, undefined);
});
test('the forgotten adapter comes out of the terms alone', () => {
  for (const [ps, loss] of [[53.7, .002], [8, 0], [160, .01], [900, 0]]) {
    const a = findAdapter(state(late(ps, loss))); assert.equal(a.none, false); assert.equal(a.odd, undefined); assert.ok(Math.abs(a.seconds * 1e12 - ps) < 1e-3 * ps, `${ps}: ${a.seconds}`); assert.ok(Math.abs(a.lossDb - loss * Math.sqrt(7) * 20 / Math.LN10) < 1e-3); assert.ok(a.bend < 1e-3);
    hz.forEach((f, k) => { const t = adapter(ps, loss)(f); assert.ok(Math.hypot(a.t[2 * k] - t.re, a.t[2 * k + 1] - t.im) < 1e-4); }); assert.ok(Math.abs(a.assumed) < 1e-15, 'the analyzer took its thru for one without length');
  }
  const fine = findAdapter(state(right)); assert.ok(fine.none); assert.equal(fine.odd, undefined); assert.ok(Math.abs(fine.seconds) < 1e-15);
});
test('what the derivation does not settle is left alone', () => {
  const bent = right.map((e, k) => forgot(e, adapter(50)(hz[k]) && c(Math.cos(1.5 * Math.sin(k / 9)), Math.sin(1.5 * Math.sin(k / 9))))), odd = findAdapter(state(bent)); assert.equal(odd.none, true, 'the delay is smaller than what is left without it'); assert.ok(odd.apart > 1, 'but the two directions do not agree');
  const short = findAdapter(state(late(-40, 0))); assert.ok(Math.abs(short.seconds * 1e12 + 40) < 1e-3 && !short.none && !short.odd, 'the analyzer may also take its thru for too long'); assert.ok(Math.abs(findAdapter(state(late(50, .4))).lossDb - .4 * Math.sqrt(7) * 20 / Math.LN10) < 1e-3);
  // An analyzer whose own reflections are so large that both solutions are possible.
  const poor = right.map(e => ({ forward: { ...e.forward, directivity: c(.9), loadMatch: c(.9) }, reverse: { ...e.reverse, directivity: c(.9), loadMatch: c(.9), sourceMatch: c(0) } })), unsure = findAdapter(state(poor)); assert.match(unsure.odd, /個頻率點兩個解都說得通/); assert.equal(unsure.none, false); assert.ok(unsure.other <= 1);
  const s = new AdapterCheck(state(bent)), [q] = s.judge([through]); assert.equal(q.fate, 'free'); assert.equal(q.network, through);
});
test('each file is judged by itself: as measured, already right, only reflection, other frequencies', () => {
  const wrong = late(53.7, .002), check = new AdapterCheck(state(wrong)), raw = [through, part].map(n => seen(n, right, wrong)), apart = device(hz, () => [[c(1), c(1e5)], [c(1e-9), c(1)]]), short = net(hz, 1, () => [[c(-1)]]), other = device(grid(1e8, 7e9, 140), line(47, 190, .01)), four = net(hz, 4, () => Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => c(i === j ? 0 : .3))));
  const said = check.judge([...raw, apart, short, other, four]); assert.deepEqual(said.map(q => q.fate), ['taken', 'taken', 'right', 'free', 'other', 'other']);
  assert.ok(far(raw[0], through) > .1, 'the files were really wrong'); assert.ok(far(said[0].network, through) < 1e-5); assert.ok(far(said[1].network, part) < 1e-5); assert.ok(said[0].before > .01 && said[0].after < 1e-6); assert.notEqual(said[0].network.sourceId, raw[0].sourceId); assert.equal(said[2].network, apart, 'this one was not made wrong, and its two directions say so'); assert.ok(said[0].uneven[0] > 1e-3 && said[0].uneven[1] < 1e-5); assert.ok(said[2].change < .003 && said[0].change > .1, 'next to nothing goes through, so next to nothing changes'); assert.equal(said[3].network, short); assert.equal(said[4].network, other);
  assert.deepEqual(raw[0].data, seen(through, right, wrong).data, 'the measured file is not touched'); assert.equal(check.judge(raw)[0].network, said[0].network, 'worked out once');
  const again = check.judge([said[0].network, part]); assert.deepEqual(again.map(q => q.fate), ['right', 'right']); assert.equal(again[0].network, said[0].network, 'the adapter is not taken twice');
});
test('a file that does not show it goes with the others', () => {
  const wrong = late(53.7, 0), check = new AdapterCheck(state(wrong)), lossy = device(hz, () => { const a = 1.2; return [[c(Math.cosh(a)), c(50 * Math.sinh(a))], [c(Math.sinh(a) / 50), c(Math.cosh(a))]]; }), raw = seen(lossy, right, wrong), clear = seen(through, right, wrong);
  assert.deepEqual(check.judge([raw]).map(q => [q.fate, q.follows, q.network === raw]), [['unclear', true, true]], 'nothing is changed without evidence'); assert.deepEqual(check.judge([raw], true).map(q => [q.fate, q.follows]), [['taken', true]], 'unless somebody says so'); assert.deepEqual(check.judge([raw, clear]).map(q => q.fate), ['taken', 'taken']); const [q] = check.judge([lossy, through]); assert.equal(q.fate, 'right'); assert.equal(q.follows, true);
});
test('missing points stay missing, and the largest gain is that of the matrix', () => {
  const wrong = late(53.7, 0), n = seen(through, right, wrong), mask = new Uint8Array(n.mask); mask[4 * 7 + 1] = 0; const [q] = new AdapterCheck(state(wrong)).judge([{ ...n, mask, gaps: [[1, 2]], quality: new Uint8Array(hz.length) }]);
  assert.deepEqual([...q.network.mask.slice(28, 32)], [0, 0, 0, 0]); assert.equal(q.gains.hz.length, hz.length - 1); assert.deepEqual(q.network.gaps, [[1, 2]]); assert.equal(q.network.quality.length, hz.length);
  assert.equal(largestGain([[c(0), c(.5)], [c(0, 2), c(0)]]), 2); assert.ok(Math.abs(largestGain([[c(.6), c(.8)], [c(.8), c(-.6)]]) - 1) < 1e-12); assert.ok(embedTwelveTerm([[c(0), c(1)], [c(1), c(0)]], right[0]));
});
test('a delay as small as the errors of the standards changes no file', () => {
  // The one-port terms are a little wrong, as with any real standards: that looks like a very short adapter.
  const turned = right.map((e, k) => { const r = c(Math.cos(2e-4 * k), -Math.sin(2e-4 * k) + 1e-3 * Math.sin(k / 5)), off = d => ({ ...d, reflectionTracking: mul(d.reflectionTracking, r) }); return { forward: off(e.forward), reverse: off(e.reverse) }; }), check = new AdapterCheck(state(turned));
  assert.equal(check.adapter.none, false); assert.ok(Math.abs(check.adapter.seconds) < 2e-12); const files = [through, part].map(n => seen(n, right, turned)), said = check.judge(files); assert.ok(said.every((q, k) => q.fate !== 'taken' && q.network === files[k]), JSON.stringify(said.map(q => q.fate)));
});
// A part with a gain that does nothing backwards but leak, and one that hardly reflects.
const amplifier = g => net(hz, 2, () => [[c(.3, .1), c(.02 / g)], [c(g, -.4 * g), c(-.2, .2)]]), turnedBy = (ohms, ps, loss) => f => { const n = device([f], line(ohms, ps, loss)).data; return [[c(n[0], n[1]), c(n[2], n[3])], [c(n[4], n[5]), c(n[6], n[7])]]; };
test('an amplifier tells nothing by its gain', () => {
  const wrong = late(53.7, .002), check = new AdapterCheck(state(wrong));
  for (const g of [3, 20]) for (const n of [amplifier(g), seen(amplifier(g), right, wrong)]) { const [q] = check.judge([n]); assert.equal(q.fate, 'unclear', `gain ${g}`); assert.ok(Math.min(q.before, q.after) > check.adapter.bend); assert.equal(q.network, n); }
  assert.deepEqual(check.judge([seen(amplifier(3), right, wrong), seen(part, right, wrong)]).map(q => q.fate), ['taken', 'taken'], 'it goes with the files that tell');
});
test('with the switch terms the reflections of the adapter come out as well', () => {
  const thru = turnedBy(70, 53.7, .002), wrong = right.map((e, k) => forgotWhole(e, thru(hz[k]))), s = state(wrong), gammas = hz.map(ends), one = p => net(hz, 1, (_, k) => [[p ? gammas[k].forward : gammas[k].reverse]]), both = net(hz, 2, (_, k) => [[gammas[k].reverse, c(0)], [c(0), gammas[k].forward]]);
  const raw = [through, part].map(n => seen(n, right, wrong)), worst = (check, asked) => Math.max(...check.judge(raw, asked).map((q, i) => { assert.equal(q.fate, 'taken'); return far(q.network, [through, part][i]); })), plain = new AdapterCheck(s); assert.equal(plain.adapter.whole, undefined); assert.ok(worst(plain, true) > .05, 'taken for one without reflection');
  for (const terms of [gammas, switchTermsFrom(s, [[one(0), 0], [one(1), 0]]), switchTermsFrom(s, [[both, 0], [both, 1]]), switchTermsOfState(s, state(right))]) {
    const check = new AdapterCheck(s, terms), { adapter: a } = check; assert.ok(worst(check) < 2e-5); assert.ok(!a.none && !a.odd); assert.ok(Math.abs(a.assumed) < 1e-15);
    hz.forEach((f, k) => { const [[r, t]] = thru(f); assert.ok(Math.hypot(a.t[2 * k] - t.re, a.t[2 * k + 1] - t.im) < 1e-5); assert.ok(a.whole.reflects.every(v => v > Math.hypot(r.re, r.im) - 1e-5)); }); const most = Math.max(...hz.map(f => { const [[r]] = thru(f); return Math.hypot(r.re, r.im); })); assert.ok(a.whole.reflects.every(v => Math.abs(v - most) < 1e-5));
  }
  hz.forEach((f, k) => { const g = switchTermsOf(right[k]); for (const way of ['forward', 'reverse']) assert.ok(Math.hypot(g[way].re - gammas[k][way].re, g[way].im - gammas[k][way].im) < 1e-12); });
  // The wrong way round, or from a file that does not fit.
  assert.ok(worst(new AdapterCheck(s, gammas.map(g => ({ forward: g.reverse, reverse: g.forward }))), true) > 1e-3); assert.throws(() => new AdapterCheck(s, gammas.slice(1)), /頻率/); assert.throws(() => switchTermsFrom(s, [[one(0), 0], [net(hz.slice(1), 1, () => [[c(0)]]), 0]]), /每個頻率/);
  const hole = one(1), mask = new Uint8Array(hole.mask); mask[3] = 0; assert.throws(() => switchTermsFrom(s, [[one(0), 0], [{ ...hole, mask }, 0]]), /缺值/); assert.throws(() => switchTermsOfState(s, { ...state(right), freqHz: Float64Array.from(hz, f => f + 1e6) }), /頻率不同/);
});
test('a loss without a delay is something forgotten as well', () => {
  const pad = f => [[c(0), c(.7)], [c(.7), c(0)]], wrong = right.map((e, k) => forgotWhole(e, pad(hz[k]))), a = findAdapter(state(wrong)); assert.equal(a.none, false); assert.ok(Math.abs(a.lossDb + 20 * Math.log10(.7)) < 1e-4); assert.ok(Math.abs(a.seconds) < 1e-15);
  const check = new AdapterCheck(state(wrong)), [q] = check.judge([seen(part, right, wrong)]); assert.equal(q.fate, 'taken'); assert.ok(far(q.network, part) < 2e-5); assert.equal(findAdapter(state(right)).none, true);
});
test('a thru that the analyzer took for a line: what comes out is the rest', () => {
  // The analyzer was told 20 ps, and there were 53.7 ps with reflections.
  const thru = turnedBy(60, 53.7, .002), told = f => [[c(0), adapter(20)(f)], [adapter(20)(f), c(0)]], sol = d => ({ directivity: d.directivity, sourceMatch: d.sourceMatch, reflectionTracking: d.reflectionTracking }), none = { forward: c(0), reverse: c(0) };
  const raw = right.map((e, k) => embedTwelveTerm(thru(hz[k]), e)), wrong = right.map((e, k) => solveKnownThru(sol(e.forward), sol(e.reverse), told(hz[k]), raw[k], none)), a = findAdapter(state(wrong, { thru: raw }), hz.map(ends)); assert.ok(Math.abs(a.assumed * 1e12 - 20) < 1e-3);
  hz.forEach((f, k) => { const t = mul(thru(f)[1][0], adapter(-20)(f)); assert.ok(Math.hypot(a.t[2 * k] - t.re, a.t[2 * k + 1] - t.im) < 1e-5); }); const [q] = new AdapterCheck(state(wrong, { thru: raw }), hz.map(ends)).judge([seen(part, right, wrong)]); assert.equal(q.fate, 'taken'); assert.ok(far(q.network, part) < 2e-5);
});
test('a file may have some of the frequencies, written with fewer digits', () => {
  const wrong = late(53.7, .002), some = hz.filter((_, k) => k % 7 === 3), n = device(some, line(47, 190, .01)), cut = { ...seen(n, some.map(analyzer), wrong.filter((_, k) => k % 7 === 3)), freqHz: Float64Array.from(some, f => Number(f.toPrecision(7))) }, [q] = new AdapterCheck(state(wrong)).judge([cut]);
  assert.equal(q.fate, 'taken'); assert.ok(far(q.network, n) < 1e-5);
});
test('the error that reflections of the adapter make is as large as it says', () => {
  const e = right[60], r = 1e-4, tell = forgotten(e).reflect, one = c(1), t = adapter(53.7, .002)(hz[60]), real = [[c(r), t], [t, c(r)]], read = embedTwelveTerm(real, e), sol = d => ({ directivity: d.directivity, sourceMatch: d.sourceMatch, reflectionTracking: d.reflectionTracking });
  const wrong = solveKnownThru(sol(e.forward), sol(e.reverse), [[c(0), one], [one, c(0)]], read, { forward: c(0), reverse: c(0) }), got = forgotten(wrong), u = mul(t, t), off = Math.hypot(got.value.re - u.re, got.value.im - u.im) / Math.hypot(u.re, u.im) / 2;
  assert.ok(off > 0 && off <= 1.001 * r * got.reflect, `${off} ${r * got.reflect}`); assert.ok(tell > 0);
});
test('the switch terms of a state file as a file of their own', () => {
  const off = n => Math.max(...hz.map((f, k) => { const g = ends(f); return Math.max(Math.hypot(n.data[8 * k] - g.reverse.re, n.data[8 * k + 1] - g.reverse.im), Math.hypot(n.data[8 * k + 6] - g.forward.re, n.data[8 * k + 7] - g.forward.im)); }));
  // A state file holds seven digits. A forgotten adapter comes off first, with its reflections when the switch terms are known from elsewhere.
  const thru = turnedBy(70, 53.7, .002), bent = state(right.map((e, k) => forgotWhole(e, thru(hz[k]))));
  for (const check of [new AdapterCheck(state(right)), new AdapterCheck(state(late(53.7, .002))), new AdapterCheck(bent, hz.map(ends))]) { const n = check.switchFile(75); assert.ok(off(n) < 1e-5, `${off(n)}`); assert.deepEqual([n.ports, n.z0[0].re, n.z0[1].re], [2, 75, 75]); assert.deepEqual(Array.from(n.mask.slice(0, 4)), [1, 0, 0, 1]); assert.ok(n.freqHz.every((f, k) => f === hz[k])); }
  assert.ok(off(new AdapterCheck(bent).switchFile(50)) > .01, 'its reflections stay in when they are not known');
  const odd = new AdapterCheck(state(late(53.7, .002, right.map(e => ({ forward: { ...e.forward, loadMatch: c(1.4) }, reverse: { ...e.reverse, loadMatch: c(1.4) } }))))); if (odd.adapter.odd) assert.throws(() => odd.switchFile(50), /看不出來/);
});
