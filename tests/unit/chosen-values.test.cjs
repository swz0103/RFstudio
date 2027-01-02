// Numbers that decide something without a published value: what they let through, and what is shown instead of a verdict.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const B = '../../build/packages/', { splitFixture, splitFixturePair, CROWDED } = require(B + 'calibration/fixture-split'), { largestPower } = require(B + 'rf-core/passivity'), { misfitOf, passivityOf, runCalibration } = require(B + 'calibration/workflow'), { equalFixtureRows } = require(B + 'analysis/two-port-workspace');
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/multiport-skrf/references.json'), 'utf8')).split, c = ([re, im]) => ({ re, im }), m = s => s.map(r => r.map(c)), z = (re, im = 0) => ({ re, im }); let id = 0;
const all = n => ({ network: n, ports: Array.from({ length: n.ports }, (_, i) => i) }), net = (hz, s) => ({ ports: s[0].length, waveDef: 'power', freqHz: Float64Array.from(hz), data: Float64Array.from(s.flat(2).flatMap(v => [v.re, v.im])), mask: new Uint8Array(hz.length * s[0].length ** 2).fill(1), z0: s[0].map(() => z(50)), sourceId: 'c' + ++id });
const size = v => Math.hypot(v.re, v.im), near = (a, b, e, t) => assert.ok(Math.abs(a - b) <= e, `${t ?? ''} ${a} ${b}`);
// A line without losses behind a small capacitor on either side: both halves are known exactly.
const halfOf = (f, farads, t) => { const y = 2 * Math.PI * f * 50 * farads, d = 4 + y * y, [r, i] = [-y * y / d, -2 * y / d], [p, q] = [4 / d, -2 * y / d], a = -2 * Math.PI * f * t, u = z(Math.cos(a), Math.sin(a)), by = (v, w) => z(v.re * w.re - v.im * w.im, v.re * w.im + v.im * w.re), through = by(z(p, q), u); return [[z(r, i), through], [through, by(z(r, i), by(u, u))]]; };
const turn = ([[a, b], [g, d]]) => [[d, g], [b, a]], mul = (v, w) => z(v.re * w.re - v.im * w.im, v.re * w.im + v.im * w.re), add = (v, w) => z(v.re + w.re, v.im + w.im), div = (v, w) => { const n = w.re ** 2 + w.im ** 2; return z((v.re * w.re + v.im * w.im) / n, (v.im * w.re - v.re * w.im) / n); };
const join = ([[a, b], [g, d]], [[e, f], [h, k]]) => { const q = add(z(1), mul(z(-1), mul(d, e))); return [[add(a, div(mul(mul(b, g), e), q)), div(mul(b, f), q)], [div(mul(g, h), q), add(k, div(mul(mul(h, f), d), q))]]; };
const board = (step, count, delay = 1e-9) => { const hz = Array.from({ length: count }, (_, k) => step * (k + 1)), left = hz.map(f => halfOf(f, 40e-15, delay / 2)), right = hz.map(f => turn(halfOf(f, 80e-15, delay / 2))); return { hz, left, right, thru: hz.map((_, k) => join(left[k], right[k])) }; };
const off = (b, r) => { const d = b.hz.map((_, k) => Math.max(...[[r.left[k], b.left[k]], [r.right[k], b.right[k]]].flatMap(([p, q]) => p.flatMap((w, i) => w.map((v, j) => Math.hypot(v.re - q[i][j].re, v.im - q[i][j].im)))))).sort((a, b) => a - b); return d[d.length >> 1]; };

test('a thru board comes apart while twice its delay fits into half the time between repeats, and is told to be too long for the step before that', () => {
  // 20 GHz, 1 ns: the error jumps where step times delay passes 1/4, and the word is given from 1/5 on.
  const at = share => { const b = board(share * 1e9, Math.round(20 / share)), r = splitFixture(b.hz, b.thru, 50); near(r.crowding, share, .03 * share, 'step times delay'); return { off: off(b, r), told: r.crowding > CROWDED }; };
  for (const share of [.02, .1, .15, .19]) { const q = at(share); assert.ok(q.off < .04, `${share}: ${q.off}`); assert.equal(q.told, false); }
  for (const share of [.21, .24]) assert.equal(at(share).told, true); for (const share of [.26, .3, .4]) { const q = at(share); assert.ok(q.off > .1, `${share}: ${q.off}`); assert.equal(q.told, true); }
});
test('the widest gap of an uneven sweep counts, and the slower mode of a pair', () => {
  const b = board(50e6, 400), keep = b.hz.map((_, k) => k).filter(k => k < 100 || k > 103), r = splitFixture(keep.map(k => b.hz[k]), keep.map(k => b.thru[k]), 50); near(r.crowding, 5 * 50e6 * r.delaySeconds, 1e-9);
  const late = splitFixture(b.hz.slice(3), b.thru.slice(3), 50); near(late.crowding, 4 * 50e6 * late.delaySeconds, 1e-9, 'from 0 Hz to the first point');
  // Lines 1-3 and 2-4. The two modes get boards of 1 ns and 0.6 ns.
  const slow = board(50e6, 200, 1e-9), fast = board(50e6, 200, .6e-9), half = (x, y, s) => z((x.re + s * y.re) / 2, (x.im + s * y.im) / 2), mix = (e, o) => [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => half(e[i >> 1][j >> 1], o[i >> 1][j >> 1], (i & 1) === (j & 1) ? 1 : -1)));
  for (const [even, odd] of [[slow, fast], [fast, slow]]) near(splitFixturePair(slow.hz, slow.hz.map((_, k) => mix(even.thru[k], odd.thru[k])), 50).crowding, .05, .003, 'pair');
});
test('the workflow hands on how crowded a split is, and the delay of a board taken as two equal halves', async () => {
  const b = board(210e6, 95), job = { method: 'split', symmetryTolerance: .5, dut: all(net(b.hz, b.thru)), thru: all(net(b.hz, b.thru)) }, time = await runCalibration({ ...job, inTime: true }); near(time.cut.crowding, .21, .01);
  const even = (delay, step, count) => { const hz = Array.from({ length: count }, (_, k) => step * (k + 1)); return hz.map(f => { const h = halfOf(f, 10e-15, delay / 2); return join(h, turn(h)); }); }, hz = step => Array.from({ length: 40 }, (_, k) => step * (k + 1));
  const equal = async (delay, step) => { const thru = net(hz(step), even(delay, step, 40)); return runCalibration({ ...job, symmetryTolerance: .05, dut: all({ ...thru, sourceId: 'd' + ++id }), thru: all(thru) }); };
  near((await equal(1e-9, 1e8)).halfSeconds, 1e-9, 2e-11); assert.equal((await equal(1e-9, 1e8)).cut, undefined);
  // Nothing was asked about the delay before the files were read, and a step of more than a quarter turn has no answer.
  assert.ok((await equal(1e-9, 2.4e8)).rows.every(r => 's' in r)); await assert.rejects(async () => { const o = await equal(1e-9, 3e8); if (o.rows.every(r => 'reason' in r)) throw Error('none'); }, /none/);
  // Between three quarters and a whole turn the phase seems to run forwards, which no board does.
  assert.ok((await equal(1e-9, 8e8)).halfSeconds < 0);
  const jump = [1e8, 2e8, 3e8, 7e8, 8e8], wide = net(jump, jump.map(f => { const h = halfOf(f, 10e-15, .5e-9); return join(h, turn(h)); })), rows = [...equalFixtureRows({ thru: wide, model: 'identical-oriented-halves', symmetryTolerance: .05 })]; assert.deepEqual(rows.map(r => r.status === 'ok'), [true, true, true, false, false], 'nothing after a gap of more than a quarter turn');
  const line = net(hz(2.4e8), even(1e-9, 2.4e8, 40)); assert.ok([...equalFixtureRows({ thru: line, model: 'identical-oriented-halves', symmetryTolerance: .05 })].every(r => r.status === 'ok'));
});
test('the largest singular value of one to four ports', () => {
  near(largestPower([[z(.6, .8)]]), 1, 1e-15); near(largestPower([[z(.3, .4)]]), .25, 1e-15); near(largestPower([[z(0)]]), 0, 0);
  const ones = n => Array.from({ length: n }, () => Array.from({ length: n }, () => z(1))); near(largestPower(ones(3)), 9, 1e-13); near(largestPower(ones(4)), 16, 1e-13);
  // Two two-ports side by side: the larger of both, whichever comes first. Phases between the ports change nothing.
  const a = m([[[.8, 0], [.5, 0]], [[.5, 0], [.8, 0]]]), b = m([[[.1, .2], [.3, 0]], [[0, .4], [.2, 0]]]), side = (p, q, t = [0, 0, 0, 0]) => [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => i >> 1 === j >> 1 ? mul((i < 2 ? p : q)[i & 1][j & 1], z(Math.cos(t[i] + t[j]), Math.sin(t[i] + t[j]))) : z(0)));
  for (const s of [side(a, b), side(b, a), side(b, a, [.3, 1.1, -2, .7])]) near(largestPower(s), 1.69, 1e-13); near(largestPower(side(b, b)), largestPower(b), 1e-14); assert.throws(() => largestPower([[z(1), z(1)]]), /方陣/);
  // Full matrices take several rounds. The same eigenvalue comes out of applying Sᴴ S to a vector again and again.
  let seed = 7; const r = () => { seed = seed * 48271 % 2147483647; return seed / 1073741823.5 - 1; };
  for (let k = 0; k < 40; k++) { const n = 3 + k % 2, s = Array.from({ length: n }, () => Array.from({ length: n }, () => z(r(), r()))); let v = s.map(() => z(r(), r())), by = 0; for (let i = 0; i < 3000; i++) { const w = s.map(row => row.reduce((t, a, j) => add(t, mul(a, v[j])), z(0))), u = v.map((_, j) => s.reduce((t, row, i) => add(t, mul(z(row[j].re, -row[j].im), w[i])), z(0))); by = Math.hypot(...u.map(size)); v = u.map(a => z(a.re / by, a.im / by)); } near(largestPower(s) / by, 1, 1e-12, 'full ' + n); }
});
test('more out than in is counted as IEEE 370 counts it, for a reflection, a two-port and four ports', () => {
  const rows = list => ({ rows: list.map((s, k) => s ? { hz: 1e9 * (k + 1), s } : { hz: 1e9 * (k + 1), reason: '' }), z0: 50, ports: 1 });
  const q = passivityOf(rows([[[z(1.05)]], [[z(.5)]], undefined, [[z(1)]], [[z(.2)]]])); near(q.share, 100 * (4 - .4999) / 4, 1e-9); near(q.power, 1.1025, 1e-12); assert.equal(q.hz, 1e9);
  assert.equal(passivityOf(rows([[[z(1)]]])).share, 100); assert.equal(passivityOf(rows([undefined])), undefined);
  // No single S-parameter is above 1 here, but two waves at once give out more than they bring.
  near(passivityOf(rows([m([[[.8, 0], [.5, 0]], [[.5, 0], [.8, 0]]])])).power, 1.69, 1e-12);
});
test('what the standards miss is told as numbers, for line methods only, and where the lines are told apart', () => {
  const o = { rows: [...[.01, .04, .02, .03, .9].map((residual, k) => ({ hz: 1e9 * (k + 1), s: [[z(0)]], residual, ...(k === 4 ? { weak: true } : {}) })), { hz: 9e9, reason: '' }], z0: 50, ports: 2 };
  assert.deepEqual(misfitOf({ method: 'trl', lines: [] }, o), { usual: .03, most: .04, hz: 2e9 }); assert.equal(misfitOf({ method: 'solt' }, o), undefined); assert.equal(misfitOf({ method: 'mtrl', lines: [] }, { ...o, rows: [] }), undefined);
});
test('boards that differ by rounding alone are refused, and a weak unknown thru is not', () => {
  const { exchange } = require(B + 'calibration/reflect-match'), { reciprocalTerms } = require(B + 'calibration/unknown-thru');
  // Two kinds of board, the second as far from the first as `by`: six digits have to be left.
  const pairs = by => [[z(.9), [z(-.9), z(1)]], [z(.9 - by), [z(-.9 + by * .3), z(1)]]]; assert.throws(() => exchange(pairs(1e-7)), /看起來一樣/); assert.equal(exchange(pairs(1e-5)).length, 3); assert.throws(() => exchange(pairs(0)), /看起來一樣/);
  const one = { directivity: z(0), sourceMatch: z(0), reflectionTracking: z(1) }, thru = (a, b) => [[z(0), z(a)], [z(b), z(0)]];
  // Error boxes without loss or reflection, but 1e-10 one way in the thru: nothing is lost.
  const q = reciprocalTerms(one, one, thru(1e-10, 1e-10)); near(size(q.thru[1][0]) / 1e-10, 1, 1e-12); near(size(q.thru[0][1]) / 1e-10, 1, 1e-12); assert.throws(() => reciprocalTerms(one, one, thru(1e-13, 1)), /直通沒有訊號/); assert.throws(() => reciprocalTerms(one, one, thru(1, 0)), /直通沒有訊號/);
});
