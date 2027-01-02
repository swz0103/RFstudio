const { test } = require('node:test'), assert = require('node:assert/strict'), B = '../../build/packages/';
const { kitLine, standardResponse, guidedHz } = require(B + 'calibration/kit-fit'), { runCalibration, spareSummary, cutoffOf } = require(B + 'calibration/workflow'), { errorRange } = require(B + 'calibration/error-range'), W = require(B + 'calibration/worked');
/* A kit of WR-15, 3.7592 mm wide and half as high. Everything that the program is held against is worked out here from the phase
 * constant sqrt((2 pi f / c)² - (pi / a)²), not from the program's own way of writing it. */
const C = 299792458, a = 3.7592e-3, fc = C / 2 / a, hz = Float64Array.from({ length: 51 }, (_, k) => 50e9 + k * 5e8), beta = f => Math.sqrt((2 * Math.PI * f / C) ** 2 - (Math.PI / a) ** 2);
const c = (re, im = 0) => ({ re, im }), mul = (x, y) => c(x.re * y.re - x.im * y.im, x.re * y.im + x.im * y.re), turn = (r, p) => c(r * Math.cos(p), r * Math.sin(p)), far = (x, y) => Math.hypot(x.re - y.re, x.im - y.im);
let made = 0; const net = (list, n, of) => { const data = new Float64Array(2 * n * n * list.length); list.forEach((f, k) => of(f).flat().forEach((z, q) => { data[2 * (k * n * n + q)] = z.re; data[2 * (k * n * n + q) + 1] = z.im; })); return { ports: n, waveDef: 'power', freqHz: list, data, mask: new Uint8Array(n * n * list.length).fill(1), z0: Array.from({ length: n }, () => c(50)), sourceId: 'w' + made++ }; };
const one = (of, list = hz) => ({ network: net(list, 1, f => [[of(f)]]), ports: [0] }), two = (of, list = hz) => ({ network: net(list, 2, of), ports: [0, 1] });
const pass = l => f => turn(1, -beta(f) * l), short = l => f => turn(-1, -2 * beta(f) * l), line = l => f => [[c(0), pass(l)(f)], [pass(l)(f), c(0)]];
const model = (l, more = {}) => ({ kind: 'model', offset: { delayPs: l / C * 1e12, lossGohmPerS: 0, offsetZ0: 1, cutoffHz: fc, ...more }, parameters: {} }), ideal = { kind: 'ideal' }, L = { short: .7e-3, open: 2e-3, thru: 1.1e-3 }, kit = { short: model(L.short), open: model(L.open), load: ideal, thru: model(L.thru) };
const device = f => [[c(.2), turn(.9, -2)], [turn(.9, -2), c(-.1, .1)]], read = (k, n = 2, list = hz) => Array.from({ length: n }, () => one(k === 'load' ? () => c(0) : short(L[k]), list));
const solt = (thru, definitions = kit, more = {}) => ({ method: 'solt', dut: two(device), measured: { short: read('short'), open: read('open'), load: read('load') }, thru: [two(thru)], definitions, ...more });
const worst = (o, want = device) => Math.max(...o.rows.map(r => Math.max(...r.s.flatMap((row, i) => row.map((v, j) => far(v, want(r.hz)[i][j]))))));

test('an offset of waveguide turns with the phase constant of the guide and loses what the guide loses', () => {
  const loss = 21.094, t = 1e-11, o = { delayPs: 10, lossGohmPerS: loss, offsetZ0: 1, cutoffHz: fc };
  for (const f of [45e9, 60e9, 75e9]) {
    // Loss of the lowest mode: surface resistance, which grows with the root of f, times (1 + 2 b/a (fc/f)²), over the slowing of the waves.
    const x = (fc / f) ** 2, lost = loss * 1e9 * t / 376.730313 * Math.sqrt(f / fc) * (1 + x) / Math.sqrt(1 - x), e = turn(Math.exp(-lost), -beta(f) * t * C);
    const s = kitLine(f, o, 50); assert.ok(far(s[1], e) < 1e-9 && far(s[2], e) < 1e-9); assert.deepEqual([s[0], s[3]], [c(0), c(0)], 'nothing is reflected where the guide begins, whatever the files are referred to');
    const back = mul(mul(e, e), c(-1)); for (const kind of ['short', 'open']) assert.ok(far(standardResponse(kind, o, {}, f, 50)[0], back) < 1e-9, 'the second short is in the place of the open'); assert.ok(far(standardResponse('load', o, {}, f, 50)[0], c(0)) < 1e-15);
    const round = kitLine(f, { ...o, aspect: 1.195 }, 50)[1], more = loss * 1e9 * t / 376.730313 * Math.sqrt(f / fc) * (1 + 2.39 * x) / Math.sqrt(1 - x); assert.ok(Math.abs(Math.hypot(round.re, round.im) - Math.exp(-more)) < 1e-9);
  }
  for (const f of [0, 30e9, fc]) assert.throws(() => kitLine(f, o, 50), /低於波導的截止頻率/); assert.throws(() => kitLine(60e9, { ...o, cutoffHz: -1 }, 50)); assert.throws(() => kitLine(60e9, { ...o, aspect: NaN }, 50));
});
test('without a cut-off frequency, or with 0, a standard is coaxial as before', () => {
  const o = { delayPs: 30, lossGohmPerS: 2, offsetZ0: 51 }, p = { C0: 5e-14, L0: 1e-11, loadRealOhm: 49, loadImagOhm: 1 };
  for (const kind of ['short', 'open', 'load', 'thru']) for (const f of [0, 1e9, 3e10]) assert.deepEqual(standardResponse(kind, { ...o, cutoffHz: 0, aspect: 1 }, p, f, 50), standardResponse(kind, o, p, f, 50));
  assert.equal(guidedHz(5e9, undefined), 5e9); assert.equal(guidedHz(5e9, 0), 5e9); assert.equal(cutoffOf(solt(line(1e-3), { ...kit, short: ideal, open: ideal, thru: ideal })), undefined); assert.equal(cutoffOf(solt(line(1e-3))), fc);
});
test('a kit of waveguide corrects one port and two ports, and gives nothing at and below its cut-off', async () => {
  const o = await runCalibration(solt(line(L.thru))); assert.equal(o.rows.length, 51); assert.ok(worst(o) < 1e-12); assert.equal(o.cutoffHz, fc);
  const list = Float64Array.from([20e9, 39e9, fc, 41e9, 50e9]), g = f => c(.3, f / 1e12), low = f => f > fc ? short(L.short)(f) : c(-1), high = f => f > fc ? short(L.open)(f) : c(.5), j = { method: 'sol', dut: one(g, list), measured: { short: one(low, list), open: one(high, list), load: one(() => c(0), list) }, definitions: kit }, q = await runCalibration(j);
  assert.deepEqual(q.rows.map(r => r.reason), ['低於波導的截止頻率', '低於波導的截止頻率', '低於波導的截止頻率', undefined, undefined]); for (const r of q.rows.slice(3)) assert.ok(far(r.s[0][0], g(r.hz)) < 1e-12);
  for (const f of [52e9, 71e9]) { assert.ok(far(W.workedTwoPort(solt(line(L.thru)), f).corrected[1][0], device(f)[1][0]) < 1e-12); assert.ok(far(W.workedOnePort(j, 41e9).corrected, g(41e9)) < 1e-12); }
});
test('the sign of a thru that is not known is followed to the cut-off, also when files say what the standards are', async () => {
  const files = Object.fromEntries(['short', 'open', 'load'].map(k => [k, { kind: 'file', picks: read(k) }])), lengths = [4, 13, 22, 28, 31, 40]; let wrong = 0;
  for (const mm of lengths) {
    for (const definitions of [{ ...kit, thru: { kind: 'unknown' } }, { ...files, thru: { kind: 'unknown' } }]) { const j = solt(line(mm / 1e3), definitions, { cutoffHz: fc }), o = await runCalibration(j); assert.ok(worst(o) < 1e-12, mm + ' mm'); assert.ok(Math.abs(o.thruSigns[0].seconds - mm / 1e3 / C) < 1e-16); assert.ok(far(W.workedTwoPort(j, 60e9).corrected[1][0], device(60e9)[1][0]) < 1e-9); }
    wrong += worst(await runCalibration(solt(line(mm / 1e3), { ...files, thru: { kind: 'unknown' } }))) > 1;
  }
  assert.ok(wrong >= 4, 'taken for coaxial, the phase points elsewhere: ' + wrong);
  const t = solt(line(.013), { ...kit, thru: { kind: 'unknown', delayPs: .013 / C * 1e12 } }); assert.ok(worst(await runCalibration(t)) < 1e-12, 'a typed delay is that of the length in free space as well');
});
test('a tolerance of length, and a delay that is too much, count with the phase of the guide', async () => {
  const at = async cut => { const j = solt(f => cut ? line(L.thru)(f) : [[c(0), turn(1, -2 * Math.PI * f * L.thru / C)], [turn(1, -2 * Math.PI * f * L.thru / C), c(0)]], { short: ideal, open: { kind: 'file', picks: read('open') }, load: ideal, thru: { kind: 'model', offset: { delayPs: L.thru / C * 1e12, lossGohmPerS: 0, offsetZ0: 50, ...(cut ? { cutoffHz: fc } : {}) }, parameters: {} } }); const job = { ...j, measured: { ...j.measured, short: [one(() => c(-1)), one(() => c(-1))] } }; return (await errorRange(job, await runCalibration(job), 1e-9, { lengthM: 1e-5 })).radius(1e-9); };
  const coax = await at(false), guide = await at(true); [...hz].forEach((f, k) => assert.ok(Math.abs(guide[k][1][0] / coax[k][1][0] - Math.sqrt(1 - (fc / f) ** 2)) < 1e-4, String(guide[k][1][0] / coax[k][1][0])));
  const o = await runCalibration(solt(line(L.thru), { ...kit, thru: model(L.thru + 2e-5) })); assert.ok(Math.abs(spareSummary(o).seconds - 2e-5 / C) < 1e-18, 'the thru was typed in 0.02 mm too long');
  const unknown = solt(line(.013), { ...kit, thru: { kind: 'unknown' } }), base = await runCalibration(unknown), r = (await errorRange(unknown, base, 1e-4, { lengthM: 1e-6 })).radius(1e-4); assert.ok(Math.max(...r.flat(2)) < .01, 'the sign does not change under the tolerance');
});
