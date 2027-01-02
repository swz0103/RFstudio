const { test } = require('node:test'), assert = require('node:assert/strict'), B = '../../build/packages/';
const { runCalibration, definitionFiles, prepared } = require(B + 'calibration/workflow'), { workedOnePort } = require(B + 'calibration/worked'), { parseCiti } = require(B + 'parsers/citi');
/* Files that say what the standards are, with points of their own. The reading of the short is the short itself, so a result is right when the device comes out as it went in. */
const c = (re, im = 0) => ({ re, im }), turn = (r, t) => c(r * Math.cos(2 * Math.PI * t), r * Math.sin(2 * Math.PI * t)), list = (from, step, n) => Float64Array.from({ length: n }, (_, k) => from + k * step);
let made = 0; const one = (hz, g) => ({ network: { ports: 1, waveDef: 'power', freqHz: hz, data: Float64Array.from([...hz].flatMap(f => { const z = g(f); return [z.re, z.im]; })), mask: new Uint8Array(hz.length).fill(1), z0: [c(50)], sourceId: 'd' + made++ }, ports: [0] });
const ideal = { kind: 'ideal' }, file = p => ({ kind: 'file', picks: [p] }), device = f => turn(.5, .3 - f * 1e-11), REASON = '已知值的檔案點太疏，相位轉了幾圈分不出來';
const sol = (hz, short, own) => ({ method: 'sol', dut: one(hz, device), measured: { short: one(hz, short), open: one(hz, () => c(1)), load: one(hz, () => c(0)) }, definitions: { short: file(one(own, short)), open: ideal, load: ideal, thru: ideal } });
const off = o => Math.max(0, ...o.rows.map(r => r.s ? Math.hypot(r.s[0][0].re - device(r.hz).re, r.s[0][0].im - device(r.hz).im) : 0));

test('between points of a definition that are half a turn apart or more there is no value, and the reason is given', async () => {
  const hz = list(1e9, 1e8, 191), own = list(1e9, 1e9, 20);
  for (const [turns, right] of [[.1, true], [.4, true], [.49, true], [.55, false], [.7, false], [.9, false], [1.6, false], [1.85, false]]) {
    const o = await runCalibration(sol(hz, f => turn(-.99, -turns * f / 1e9), own)), lost = o.rows.filter(r => r.reason);
    assert.equal(o.rows.length, 191); assert.ok(off(o) < 1e-9, turns + ' turns a step: ' + off(o));
    if (right) { assert.equal(lost.length, 0, turns + ''); assert.equal(o.between, 171); assert.equal(o.bridged, 1e9); }
    else { assert.equal(lost.length, 171, turns + ''); assert.deepEqual([...new Set(lost.map(r => r.reason))], [REASON]); assert.equal(o.between, undefined); assert.ok(o.rows.filter(r => r.s).every(r => Math.abs(r.hz / 1e9 % 1) < 1e-9), 'the points of the file itself stay'); }
  }
  // One turn and a little more looks like a little. Nothing in the file says otherwise, so the page names the longest step that was bridged.
  const o = await runCalibration(sol(hz, f => turn(-.99, -1.1 * f / 1e9), own)); assert.equal(o.between, 171); assert.equal(o.bridged, 1e9); assert.ok(off(o) > .1);
});
test('a file that is fine at first and coarse later loses the coarse part alone', async () => {
  // As a list with a few low points and one at the top of the band, 2.7 turns away.
  const short = f => turn(-.99, -f * 3.9e-11), fine = [...list(1e8, 2e8, 50)], hz = list(5e8, 5e8, 139), o = await runCalibration(sol(hz, short, Float64Array.from([...fine, 7e10])));
  const lost = o.rows.filter(r => r.reason).map(r => r.hz); assert.deepEqual([Math.min(...lost), Math.max(...lost)], [1e10, 6.95e10]); assert.equal(o.rows.filter(r => r.s).length, 139 - lost.length); assert.ok(off(o) < 1e-9); const own = new Set(fine.map(f => Math.round(f / 1e6))); assert.equal(o.between, o.rows.filter(r => r.s && !own.has(Math.round(r.hz / 1e6))).length); assert.ok(Math.abs(o.bridged - 2e8) < 1);
  const j = sol(hz, short, Float64Array.from([...fine, 7e10])); assert.throws(() => workedOnePort(j, 4e10), /沒有有效資料/); assert.ok(Math.abs(workedOnePort(j, 5e9).corrected.re - device(5e9).re) < 1e-9);
});
test('a list with equal steps per decade is followed by its own low points, however far the high ones turn', async () => {
  const hz = list(1e7, 5e7, 1341);
  for (const ps of [30, 60, 200]) for (const many of [5, 10, 20]) { // round trips
    const own = Float64Array.from({ length: Math.floor(3.8 * many) + 1 }, (_, k) => 1e7 * 10 ** (k / many)), short = f => turn(-.98, -f * ps * 1e-12), o = await runCalibration(sol(hz, short, own)), edge = f => { const q = own.findLastIndex(x => x < f); return (own[q + 1] - own[q]) * ps * 1e-12; };
    assert.ok(o.rows.length > 1000); assert.ok(off(o) < 1e-9, `${ps} ps, ${many} per decade: ${off(o)}`); for (const r of o.rows) if (r.reason) assert.ok(edge(r.hz) > .5, 'nothing is refused that was clear');
  }
});
test('what turns forwards for a good reason is still filled in', async () => {
  const hz = list(1e9, 5e8, 219), own = list(1e9, 1e10, 12);
  // Open of a wafer whose reference plane lies behind it: -9.3 fF.
  const open = f => { const b = 2 * Math.PI * f * -9.3e-15 * 50; return turn(1, -2 * Math.atan(b) / 2 / Math.PI); }, o = await runCalibration(sol(hz, f => { const z = open(f); return c(-z.re, -z.im); }, own)); assert.equal(o.rows.filter(r => r.s).length, 219); assert.ok(off(o) < .002);
  // Two points a hertz apart say nothing of the delay: their hundredth of a radian is noise.
  const near = Float64Array.from([1e9, 1e9 + 1, ...list(2e9, 1e9, 19)]), noisy = f => turn(-.99, -.1 * f / 1e9 + (f === 1e9 + 1 ? .0016 : 0)), few = list(1e9, 1e8, 191), n = await runCalibration(sol(few, noisy, near)); assert.equal(n.rows.filter(r => r.s).length, 191); assert.ok(off(n) < .02);
  // A load is close to the centre and may circle it either way.
  const load = f => turn(.03, .3 * f / 1e10), j = { ...sol(hz, () => c(-1), hz), measured: { short: one(hz, () => c(-1)), open: one(hz, () => c(1)), load: one(hz, load) }, definitions: { short: ideal, open: ideal, load: file(one(own, load)), thru: ideal } }, q = await runCalibration(j); assert.ok(q.rows.every(r => r.s)); assert.ok(off(q) < 1e-9);
});
test('in waveguide nothing is known at and below the cut-off frequency', () => {
  const model = { kind: 'model', offset: { delayPs: 5, lossGohmPerS: 0, offsetZ0: 1, cutoffHz: 4e10 }, parameters: {} }, hz = Float64Array.from([3e10, 4e10, 5e10]), j = { ...sol(hz, () => c(-1), hz), definitions: { short: model, open: model, load: model, thru: model } };
  for (const picks of definitionFiles(j, hz).values()) assert.deepEqual([...picks[0].network.mask], [0, 0, 1]);
  assert.equal(prepared(j), j);
});
test('the uncertainties in a file of a standard are named and never taken for what it reflects', () => {
  const text = (data, body) => `CITIFILE A.01.01\n#PNA Rev A.01.00\n#PNA STDTYPE DATABASED\n#PNA STDLABEL "SHORT 1 -M-"\nNAME DATA\n#PNA COVERAGEFACTOR 2\nVAR Freq MAG 2\n${data}\nVAR_LIST_BEGIN\n1e9\n2e9\nVAR_LIST_END\n${body.map(b => `BEGIN\n${b}\nEND\n`).join('')}`, s = '-1,0\n-0.99,0.02';
  const plain = parseCiti(text('DATA S[1,1] RI', [s])); assert.equal(plain.note, '檔案沒寫參考阻抗，當作 50 Ω');
  for (const [data, body, note] of [['DATA S[1,1] RI\nDATA U[1,1] MAG', [s, '0.00028\n0.005'], '（最大 0.005）'], ['DATA U[1,1] MAG\nDATA S[1,1] RI', ['0.00028\n0.005', s], '（最大 0.005）'], ['DATA S[1,1] RI\nDATA U[1,1] RI', [s, '0.1,0.2\n0.1,0.3'], '']]) {
    const q = parseCiti(text(data, body)); assert.deepEqual([...q.net.data], [-1, 0, -.99, .02], data); assert.equal(q.net.ports, 1); assert.equal(q.note, `檔案沒寫參考阻抗，當作 50 Ω、檔案附的不確定度${note}沒有使用`);
  }
});
