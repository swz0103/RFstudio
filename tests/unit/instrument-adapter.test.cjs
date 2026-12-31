const { test } = require('node:test'), assert = require('node:assert/strict'), at = p => require('../../build/packages/' + p);
const { parseSource } = at('parsers/dispatch'), { AdapterCheck, findAdapter, largestGain } = at('calibration/adapter'), { embedTwelveTerm } = at('calibration/twelve-term'), { ownParsed } = at('model/parsed-ownership');
const { c, grid, device, line, series, rlc, net, times } = require('../support/boards.cjs'), { analyzer, adapter, forgot, seen, stateFile, block } = require('../support/state-file.cjs');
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
test('terms that do not look like a forgotten adapter are left alone', () => {
  const bent = right.map((e, k) => forgot(e, adapter(50)(hz[k]) && c(Math.cos(1.5 * Math.sin(k / 9)), Math.sin(1.5 * Math.sin(k / 9))))), odd = findAdapter(state(bent)); assert.match(odd.odd, /不像一段延遲/);
  assert.match(findAdapter(state(late(-40, 0))).odd, /負的/); assert.match(findAdapter(state(late(50, .4))).odd, /大小/);
  const s = new AdapterCheck(state(bent)), [q] = s.judge([through]); assert.equal(q.fate, 'free'); assert.equal(q.network, through);
});
test('each file is judged by itself: as measured, already right, only reflection, other frequencies', () => {
  const wrong = late(53.7, .002), check = new AdapterCheck(state(wrong)), raw = [through, part].map(n => seen(n, right, wrong)), apart = device(hz, () => [[c(1), c(1e5)], [c(1e-9), c(1)]]), short = net(hz, 1, () => [[c(-1)]]), other = device(grid(1e8, 7e9, 140), line(47, 190, .01)), four = net(hz, 4, () => Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => c(i === j ? 0 : .3))));
  const said = check.judge([...raw, apart, short, other, four]); assert.deepEqual(said.map(q => q.fate), ['taken', 'taken', 'free', 'free', 'other', 'other']);
  assert.ok(far(raw[0], through) > .1, 'the files were really wrong'); assert.ok(far(said[0].network, through) < 1e-5); assert.ok(far(said[1].network, part) < 1e-5); assert.ok(said[0].before > .01 && said[0].after < 1e-6); assert.notEqual(said[0].network.sourceId, raw[0].sourceId); assert.equal(said[3].network, short); assert.equal(said[4].network, other);
  assert.deepEqual(raw[0].data, seen(through, right, wrong).data, 'the measured file is not touched'); assert.equal(check.judge(raw)[0].network, said[0].network, 'worked out once');
  const again = check.judge([said[0].network, part]); assert.deepEqual(again.map(q => q.fate), ['right', 'right']); assert.equal(again[0].network, said[0].network, 'the adapter is not taken twice');
});
test('a file that does not show it goes with the others', () => {
  const wrong = late(53.7, 0), check = new AdapterCheck(state(wrong)), lossy = device(hz, () => { const a = 1.2; return [[c(Math.cosh(a)), c(50 * Math.sinh(a))], [c(Math.sinh(a) / 50), c(Math.cosh(a))]]; }), raw = seen(lossy, right, wrong), clear = seen(through, right, wrong);
  assert.deepEqual(check.judge([raw]).map(q => [q.fate, q.follows]), [['taken', true]]); assert.deepEqual(check.judge([raw, clear]).map(q => q.fate), ['taken', 'taken']); const [q] = check.judge([lossy, through]); assert.equal(q.fate, 'right'); assert.equal(q.follows, true);
});
test('missing points stay missing, and the largest gain is that of the matrix', () => {
  const wrong = late(53.7, 0), n = seen(through, right, wrong), mask = new Uint8Array(n.mask); mask[4 * 7 + 1] = 0; const [q] = new AdapterCheck(state(wrong)).judge([{ ...n, mask, gaps: [[1, 2]], quality: new Uint8Array(hz.length) }]);
  assert.deepEqual([...q.network.mask.slice(28, 32)], [0, 0, 0, 0]); assert.equal(q.gains.hz.length, hz.length - 1); assert.deepEqual(q.network.gaps, [[1, 2]]); assert.equal(q.network.quality.length, hz.length);
  assert.equal(largestGain([[c(0), c(.5)], [c(0, 2), c(0)]]), 2); assert.ok(Math.abs(largestGain([[c(.6), c(.8)], [c(.8), c(-.6)]]) - 1) < 1e-12); assert.ok(embedTwelveTerm([[c(0), c(1)], [c(1), c(0)]], right[0]));
});
