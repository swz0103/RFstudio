// One line with a bad contact among good ones. Made-up boxes and lines: the equations only. Measured lines are in tests/reference.
const test = require('node:test'), assert = require('node:assert/strict');
const B = '../../build/packages/', { prepareMultilineTrl, lightLines } = require(B + 'calibration/trl-multiline'), { runCalibration } = require(B + 'calibration/workflow');
const { cascadeScattering } = require(B + 'rf-core/two-port');
const c = (re, im = 0) => ({ re, im }), v = 2e8, far = (a, b) => Math.max(...a.flatMap((r, i) => r.map((x, j) => Math.hypot(x.re - b[i][j].re, x.im - b[i][j].im))));
const line = (l, f = 1e9) => { const a = -2 * Math.PI * f * l / v, t = c(Math.exp(-.3 * l) * Math.cos(a), Math.exp(-.3 * l) * Math.sin(a)); return [[c(0), t], [t, c(0)]] };
const left = [[c(.35, .2), c(.6, .35)], [c(.55, .4), c(-.4, .1)]], right = [[c(-.3, .25), c(.7, -.2)], [c(.72, -.15), c(.2, -.4)]], box = s => cascadeScattering(cascadeScattering(left, s), right);
/** Something across the connection, y (and jb) times the reference admittance, in front of the line. */
const across = (y, s, b = 0) => { const n = (2 + y) ** 2 + b * b, t = c(2 * (2 + y) / n, -2 * b / n), r = c(t.re - 1, t.im); return cascadeScattering([[r, t], [t, r]], s) };
const reflect = s => { const m = box([[c(-.9, .02), c(1e-9)], [c(1e-9), c(-.9, .02)]]); return s ? m[1][1] : m[0][0] };
const LENGTHS = [0, .011, .026, .043, .061], input = (lines, more) => ({ lines, expectedPerM: c(0, 1.05 * 2 * Math.PI * 1e9 / v), measurementState: 'common-error-boxes-switch-terms-resolved', isolation: 'explicit-zero-assumption', measuredPort1Reflect: reflect(0), measuredPort2Reflect: reflect(1), reflectOffsetM: 0, expectedReflectPhaseRad: Math.PI, outputPlane: 'thru-midpoint', ...more });
const made = (bad, y, lengths = LENGTHS) => lengths.map((lengthM, i) => ({ lengthM, measured: box(i === bad ? across(y, line(lengthM)) : line(lengthM)) }));
const dut = [[c(.2, .1), c(.3, -.4)], [c(-.5, .6), c(-.1, .35)]], equal = LENGTHS.map(() => 1), miss = p => far(p.apply(box(dut)), dut), weights = p => p.diagnostics.perLine.map(l => l.weight);

test('a line with a bad contact does not spoil the result, whichever line it is', () => {
  for (let bad = 0; bad < 5; bad++) for (const y of [.02, .1, .5, 2, 10]) {
    const q = made(bad, y), now = prepareMultilineTrl(input(q)), before = prepareMultilineTrl(input(q, { weights: equal })), w = weights(now);
    const says = `line ${bad} ${y}: ${miss(before)} to ${miss(now)}, ${w}`, loss = p => Math.abs(p.diagnostics.gammaPerM.re - .3); assert.ok(miss(before) > y / 20, says);
    // The longest line has the most say in the loss per metre, and the others follow it: a smaller fault there is only made smaller, or stays.
    if (bad === 4 && y < 1) { assert.ok(miss(now) < miss(before) * (y < .3 ? .5 : 1.02), says); continue }
    // The other lines are exact, so all that is left of the error is what the limit lets through. A line that stays out lets nothing through.
    assert.ok(miss(now) < miss(before) / 30 && loss(now) < loss(before) / 30, says); assert.ok(w[bad] < .02 && w.every((x, i) => i === bad || x > .5), says); if (y > 1) assert.ok(miss(now) < 2e-5 && w[bad] < 1e-5, says);
  }
});
test('lines that agree all count the same, and give what equal shares give', () => {
  const q = made(-1, 0), now = prepareMultilineTrl(input(q)), before = prepareMultilineTrl(input(q, { weights: equal })); assert.deepEqual(weights(now), equal); assert.deepEqual(now.apply(box(dut)), before.apply(box(dut))); assert.ok(miss(now) < 1e-11);
});
test('with three lines nobody can say which one is off, so all count the same', () => {
  const p = prepareMultilineTrl(input(made(1, .1).slice(0, 3))); assert.deepEqual(weights(p), [1, 1, 1]); assert.ok(weights(prepareMultilineTrl(input(made(1, .1).slice(0, 4))))[1] < .5, 'four are enough');
});
test('a weight of two is the same as the line measured twice', () => {
  // Every line is a little off, and not the same in both directions, so that nothing cancels by being exact.
  const q = LENGTHS.map((lengthM, i) => { const s = across(.01 * (i % 3 + 1), line(lengthM)), by = 1 + .02 * (i % 2 - i % 3); return { lengthM, measured: box([s[0], [c(s[1][0].re * by, s[1][0].im / by), s[1][1]]]) } }), twice = [...q.slice(0, 3), q[2], ...q.slice(3)];
  const a = prepareMultilineTrl(input(q, { weights: [1, 1, 2, 1, 1] })), b = prepareMultilineTrl(input(twice, { weights: twice.map(() => 1) })), plain = prepareMultilineTrl(input(q, { weights: equal }));
  assert.ok(far(a.apply(box(dut)), b.apply(box(dut))) < 1e-11); assert.ok(Math.hypot(a.diagnostics.gammaPerM.re - b.diagnostics.gammaPerM.re, a.diagnostics.gammaPerM.im - b.diagnostics.gammaPerM.im) < 1e-9); assert.ok(far(a.apply(box(dut)), plain.apply(box(dut))) > 1e-4);
  // Only how they compare matters.
  assert.ok(far(a.apply(box(dut)), prepareMultilineTrl(input(q, { weights: [3, 3, 6, 3, 3] })).apply(box(dut))) < 1e-11);
  for (const bad of [[1, 1, 1], [1, 1, 0, 1, 1], [1, 1, NaN, 1, 1], [1, 1, Infinity, 1, 1]]) assert.throws(() => prepareMultilineTrl(input(q, { weights: bad })), /weight/);
});
test('the weights are those of Huber and Campbell for what is left of each line', () => {
  const q = LENGTHS.map((lengthM, i) => ({ lengthM, measured: box(across([.01, -.02, .015, .12, -.008][i], line(lengthM))) })), p = prepareMultilineTrl(input(q)), w = weights(p);
  const sizes = (q, p) => q.map(l => { const g = p.diagnostics.gammaPerM, s = p.apply(l.measured), e = Math.exp(-g.re * l.lengthM), t = c(e * Math.cos(g.im * l.lengthM), -e * Math.sin(g.im * l.lengthM)); return Math.hypot(s[0][0].re, s[0][0].im, s[1][1].re, s[1][1].im, s[1][0].re - t.re, s[1][0].im - t.im, s[0][1].re - t.re, s[0][1].im - t.im) }), size = sizes(q, p);
  // 7.344 is the median of chi squared with eight degrees of freedom.
  const limit = (Math.sqrt(8) + 2 / Math.SQRT2) / Math.sqrt(7.344) * [...size].sort((a, b) => a - b)[2]; size.forEach((x, i) => assert.ok(Math.abs(w[i] - Math.min(1, limit / x)) < 2e-3, `${i}: ${w[i]} ${limit / x}`)); assert.ok(w[3] < .5);
  // A line that stays out is not one of those that the median is taken from.
  const r = LENGTHS.map((lengthM, i) => ({ lengthM, measured: box(across([.01, 10, .06, .012, -.02][i], line(lengthM))) })), z = prepareMultilineTrl(input(r)), v = weights(z), rest = sizes(r, z), mid = rest.filter((_, i) => i !== 1).sort((a, b) => a - b), most = (Math.sqrt(8) + 2 / Math.SQRT2) / Math.sqrt(7.344) * (mid[1] + mid[2]) / 2;
  assert.ok(v[1] < 1e-5 && v[2] < .9, String(v)); rest.forEach((x, i) => i === 1 || assert.ok(Math.abs(v[i] - Math.min(1, most / x)) < 2e-3, `${i}: ${v[i]} ${most / x}`));
});
test('a line that leaves no answer at all, or makes a good line look bad, is the one that is left out', () => {
  const q = made(-1, 0); q[0].measured = box(across(.126, line(0), -4.46)); assert.throws(() => prepareMultilineTrl(input(q, { weights: equal })), /did not settle/);
  const p = prepareMultilineTrl(input(q)); assert.ok(weights(p)[0] < 1e-5 && miss(p) < 2e-5, `${weights(p)} ${miss(p)}`);
  // The last of four is off, and without the one before it the other three go together within .1 as well: the one that leaves the least is taken.
  const few = made(-1, 0, LENGTHS.slice(0, 4)); few[3].measured = box(across(-.65, line(LENGTHS[3]), -.33)); const four = prepareMultilineTrl(input(few)); assert.ok(weights(four)[3] < 1e-5 && miss(four) < 2e-5, `${weights(four)} ${miss(four)}`);
});
test('a line stays out only if the others agree without it, and of four lines the result still says how badly all went together', () => {
  // Two bad ones of five. Without the worse one .147 is left of .26, which is more than half, and .212 of .51, which is still much.
  for (const [a, b] of [[1, .5], [2, .8]]) { const two = made(1, a); two[3].measured = box(across(b, line(LENGTHS[3]))); const p = prepareMultilineTrl(input(two)); assert.ok(weights(p).every(w => w > .5) && p.diagnostics.residual > .25, `${weights(p)} ${p.diagnostics.residual}`) }
  const pair = made(1, 2); pair[3].measured = box(across(.3, line(LENGTHS[3]))); assert.ok(weights(prepareMultilineTrl(input(pair)))[1] < 1e-5, 'little enough, and less than half');
  const of = n => { const q = prepareMultilineTrl(input(made(1, 10, LENGTHS.slice(0, n)))); assert.ok(weights(q)[1] < 1e-5 && miss(q) < 5e-5, String(n)); return q.diagnostics };
  // By itself the line is off by 10/12. Together with it nothing fits.
  assert.ok(of(5).residual < 5e-5); const four = of(4), alone = Math.max(...four.perLine.map(l => l.maxComplexSResidual)); assert.ok(Math.abs(alone - 10 / 12) < 1e-3 && four.residual > 2, `${four.residual} ${alone}`);
});
test('a line is named with the part of the band where it hardly counted', () => {
  const rows = Array.from({ length: 100 }, (_, i) => [1, i >= 40 && i < 70 && i % 10 ? .1 : 1, i === 5 || i === 90 ? .05 : .4]);
  assert.deepEqual(lightLines(rows), [{ line: 1, from: 41, to: 69 }]);
  // Frequencies without a result neither count nor cut the part in two.
  assert.deepEqual(lightLines(rows.map((r, i) => i > 50 && i < 55 ? undefined : r)), [{ line: 1, from: 41, to: 69 }]);
  assert.deepEqual(lightLines(rows.map((r, i) => i > 44 && i < 61 ? undefined : r)), [{ line: 1, from: 41, to: 69 }]);
  const short = n => Array.from({ length: 100 }, (_, i) => [1, i < n ? .1 : 1]); assert.deepEqual(lightLines(short(9)), []); assert.deepEqual(lightLines(short(10)), [{ line: 1, from: 0, to: 9 }]);
  assert.deepEqual(lightLines([]), []); assert.deepEqual(lightLines([undefined]), []);
});

const hz = Float64Array.from({ length: 100 }, (_, i) => 5e7 * (i + 1)), take = (name, rows, n = 2) => ({ network: { sourceId: name, ports: n, waveDef: 'power', z0: Array(n).fill({ re: 50, im: 0 }), freqHz: hz, data: Float64Array.from(rows.flatMap(m => m.flat().flatMap(z => [z.re, z.im]))), mask: new Uint8Array(n * n * hz.length).fill(1) }, ports: Array.from({ length: n }, (_, i) => i) });
const at = make => Array.from(hz, (f, i) => make(f, i)), one = (name, p) => take(name, at(() => [[reflect(p)]]), 1);
let seed = 11; const chance = () => .004 * ((seed = seed * 16807 % 2147483647) / 2147483647 - .5);
test('the result says which line of the job it was and where, whatever the order, and is not called doubtful for it', async () => {
  // Shorted over the upper half of the band: the line by itself is as far off as a wrong file. The contacts of all lines differ a little,
  // by chance, as they do from one contact to the next.
  const order = [0, 3, 1, 4, 2], lines = bad => order.map(k => ({ lengthM: LENGTHS[k], picks: [take('l' + k + bad, at((f, i) => box(across(bad && k === 3 && i >= 50 ? 4 : chance(), line(LENGTHS[k], f)))))] }));
  const job = { method: 'mtrl', dut: take('dut', at(() => box(dut))), lines: lines(true), reflect: [[one('m', 0), one('n', 1)]], reflectKind: 'short', plane: 'thru-midpoint' }, o = await runCalibration(job), error = q => Math.max(...q.rows.map(r => far(r.s, dut)));
  assert.deepEqual(o.light, [{ line: 1, from: hz[50], to: hz[99] }]); assert.ok(o.rows.every(r => 's' in r && !r.suspect)); assert.ok(error(o) < .01, String(error(o)));
  // The line is not taken to be longer for it.
  o.lengths.forEach((l, i) => assert.ok(Math.abs(l - LENGTHS[order[i]]) < 5e-5, String(l - LENGTHS[order[i]])));
  const good = await runCalibration({ ...job, lines: lines(false) }); assert.deepEqual(good.light, []); assert.ok(error(good) < .01);
});
test('four ports: the line counts as little as in the worse one of its pairs', async () => {
  // Three pairs with the same boxes; the second one has a bad contact at line 2 over the lower 40 points.
  const whole = take('board', at(() => Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => c(i === j ? .1 : .2)))), 4);
  const lines = LENGTHS.map((lengthM, k) => ({ lengthM, picks: [0, 1, 2].map(q => take(`p${k}${q}`, at((f, i) => box(across(q === 1 && k === 2 && i < 40 ? .5 : chance(), line(lengthM, f)))))) }));
  const o = await runCalibration({ method: 'mtrl', dut: whole, lines, reflect: [0, 1, 2].map(q => [one('m' + q, 0), one('n' + q, 1)]), reflectKind: 'short', plane: 'thru-midpoint' });
  assert.equal(o.light.length, 1, JSON.stringify(o.light)); assert.equal(o.light[0].line, 2); assert.ok(Math.abs(o.light[0].from - hz[0]) <= 1e8 && Math.abs(o.light[0].to - hz[39]) <= 1e8, JSON.stringify(o.light));
});
test('on a measured board the line that is spoiled is named, whichever it is, and none of the sound ones', async () => {
  const fs = require('node:fs'), path = require('node:path'), { parseTouchstone } = require(B + 'parsers/touchstone'), { sampleScattering } = require(B + 'rf-core/network-matrix');
  const read = f => parseTouchstone(f, fs.readFileSync(path.join(__dirname, '../fixtures/measured/pcb-sma-multiline', f), 'utf8'), f), all = network => ({ network, ports: [0, 1] }), one = (network, p) => ({ network, ports: [p] }), short = read('short_0_0mm.s2p'), sizes = ['0_0', '2_5', '10_0', '15_0', '50_0'];
  /** The reading with one time the reference admittance across its first port up to 8 GHz. */
  const spoil = n => { const data = Float64Array.from(n.data); n.freqHz.forEach((f, i) => { if (f <= 8e9) across(1, sampleScattering(n, i).value).flat().forEach((z, k) => { data[8 * i + 2 * k] = z.re; data[8 * i + 2 * k + 1] = z.im }) }); return { ...n, data, sourceId: 'spoiled' } };
  const light = async bad => (await runCalibration({ method: 'mtrl', dut: all(read('step_line.s2p')), lines: sizes.map((k, i) => ({ lengthM: Number(k.replace('_', '.')) / 1e3, picks: [all(i === bad ? spoil(read(`line_${k}mm.s2p`)) : read(`line_${k}mm.s2p`))] })), reflect: [[one(short, 0), one(short, 1)]], reflectKind: 'short', plane: 'thru-midpoint', switches: [one(read('Gamma_12.s1p'), 0), one(read('Gamma_21.s1p'), 0)] })).light;
  assert.deepEqual(await light(-1), []); for (let bad = 0; bad < 5; bad++) { const q = await light(bad); assert.equal(q.length, 1, bad + JSON.stringify(q)); assert.equal(q[0].line, bad); assert.ok(q[0].from < 2e9 && q[0].to > 6e9 && q[0].to <= 8e9, JSON.stringify(q)) }
});
