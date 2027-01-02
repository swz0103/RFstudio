const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { parseTouchstone } = require('../../build/packages/parsers/touchstone'), { switchCheck } = require('../../build/packages/calibration/switch-check'), { runCalibration } = require('../../build/packages/calibration/workflow');
const read = f => parseTouchstone(f, fs.readFileSync(path.join(__dirname, '../fixtures/measured', f), 'utf8'), f);
const pcb = n => read('pcb-sma-multiline/' + n), board = n => read('pcb-15mm-trl/' + n);

const say = (lines, ...g) => switchCheck([{ lines, ...(g.length ? { gammas: g } : {}) }]);

test('measured lines tell whether their switch terms are right, swapped or used twice', () => {
  const g = ['Gamma_12.s1p', 'Gamma_21.s1p'].map(pcb), all = ['0_0', '2_5', '10_0', '15_0'].map(n => pcb(`line_${n}mm.s2p`));
  // Every choice of two or more lines.
  for (let pick = 1; pick < 16; pick++) { const lines = all.filter((_, i) => pick >> i & 1); if (lines.length < 2) continue; assert.equal(say(lines, ...g).verdict, 'fine'); assert.equal(say(lines, g[1], g[0]).verdict, 'swapped'); }
  // A better matched analyzer: the swapped files still show.
  const lines = [board('thru.s2p'), board('line_15mm.s2p')], b = [board('sw_reverse.s1p'), board('sw_forward.s1p')];
  assert.ok(say(lines, ...b).spread < 1e-4); assert.equal(say(lines, ...b).verdict, 'fine'); assert.equal(say(lines, b[1], b[0]).verdict, 'swapped');
});
test('readings that are already corrected are noticed when switch terms are used on them again', () => {
  const g = ['Gamma_12.s1p', 'Gamma_21.s1p'].map(pcb), { unterminateMultiport } = require('../../build/packages/calibration/multiport'), { sampleScattering } = require('../../build/packages/rf-core/network-matrix');
  const clean = ['0_0', '2_5', '10_0'].map(n => { const q = pcb(`line_${n}mm.s2p`), data = new Float64Array(q.data.length);
    for (let i = 0; i < q.freqHz.length; i++) unterminateMultiport(sampleScattering(q, i).value, g.map(t => sampleScattering(t, i).value[0][0])).flat().forEach((v, k) => { data[i * 8 + 2 * k] = v.re; data[i * 8 + 2 * k + 1] = v.im });
    return { ...q, data } });
  assert.ok(say(clean).spread < .3 * say(['0_0', '2_5', '10_0'].map(n => pcb(`line_${n}mm.s2p`))).spread, 'the correction itself works'); assert.equal(say(clean, ...g).verdict, 'worse');
});
test('without switch terms a few lines are measured, not judged', () => {
  // Readings without their switch terms and readings that were corrected by the analyzer: the numbers overlap, so neither is called wrong.
  for (const lines of [['line_0_0mm.s2p', 'line_2_5mm.s2p'].map(pcb), ['wafer-lines/Cascade_line_0450u.s2p', 'wafer-lines/Cascade_line_1800u.s2p'].map(read)]) { const q = say(lines); assert.equal(q.verdict, undefined); assert.ok(q.spread > 1e-4 && q.spread < .05) }
});
test('from six lines on, the lines themselves show switch terms that nobody gave', () => {
  // Made-up boxes, lines, terms and chance errors: every reading differs by about 0.001 from what the line gives.
  const { cascadeScattering } = require('../../build/packages/rf-core/two-port'), C = (re, im = 0) => ({ re, im }), turn = a => C(Math.cos(a), Math.sin(a)), { add, div, mul, sub } = require('../../build/packages/rf-core/complex');
  const hz = Float64Array.from({ length: 120 }, (_, i) => 2e8 * (i + 1)), box = (s, r, t) => f => [[mul(C(r), turn(s * f / 3e9)), mul(C(t), turn(-f / 4e9))], [mul(C(t), turn(-f / 4e9)), mul(C(r / 2), turn(s * f / 5e9))]], left = box(1, .15, .9), right = box(-2, .12, .92);
  const readings = ({ terms = 0, drift = 0, lines = 6, same = false, seed = 5, noise = .002 }) => { const chance = () => noise * ((seed = seed * 16807 % 2147483647) / 2147483647 - .5); return [0, 1.1, 2.3, 3.9, 6.1, 8.3].slice(0, lines).map((mm, n) => { const data = []; for (const f of hz) {
    const t = turn(-2 * Math.PI * f * (same ? 1 : mm) * 1e-3 / 1.5e8), m = cascadeScattering(cascadeScattering(left(f), [[C(0), t], [t, C(0)]]), right(f)), [[a, b], [c, d]] = m, gf = mul(C(terms), turn(f / 2e9)), gr = mul(C(-terms * .8), turn(f / 3e9)), x = div(C(1), sub(C(1), mul(d, gf))), y = div(C(1), sub(C(1), mul(a, gr)));
    // The oscillator drifts from one line to the next: S21 and S12 turn by opposite phases that grow with frequency.
    const way = drift * [0, 1, -1, .5, 2, -1.5][n] * f / hz[119];
    [[add(a, mul(mul(b, c), mul(gf, x))), mul(mul(b, y), turn(-way))], [mul(mul(c, x), turn(way)), add(d, mul(mul(b, c), mul(gr, y)))]].flat().forEach(z => data.push(z.re + chance(), z.im + chance())) }
    return { sourceId: 'line' + n, ports: 2, waveDef: 'power', z0: [C(50), C(50)], freqHz: hz, data: Float64Array.from(data), mask: new Uint8Array(4 * hz.length).fill(1) } }) };
  for (const seed of [5, 17, 99, 1234]) for (const drift of [0, .02]) { assert.equal(say(readings({ seed, drift })).verdict, undefined, `no terms, drift ${drift}`); assert.equal(say(readings({ seed, drift, terms: .05 })).verdict, 'missing', `terms, drift ${drift}`) }
  // With five lines it says nothing, and lines that are all alike cannot show it. Two pairs of ports are taken together.
  assert.equal(say(readings({ terms: .05, lines: 5 })).verdict, undefined); assert.ok(Number.isFinite(say(readings({ terms: .05, same: true })).spread));
  assert.equal(switchCheck([{ lines: readings({ terms: .05 }) }, { lines: readings({ terms: .05, seed: 8 }) }]).verdict, 'missing'); assert.equal(switchCheck([{ lines: readings({}) }, { lines: readings({ seed: 8 }) }]).verdict, undefined);
  // Ideal files, as a simulation gives them, are exactly alike in both directions. Points that are not there do not count.
  const exact = readings({}).map(n => ({ ...n, data: n.data.map((v, i) => i % 8 > 3 && i % 8 < 6 ? n.data[i - 2] : v) })); assert.equal(say(exact).verdict, undefined); assert.equal(say(exact).spread, 0);
  // Ten times the chance errors hide the terms at a single point, but not over the points beside it, which share them.
  for (const seed of [5, 17, 99, 1234]) { assert.equal(say(readings({ seed, terms: .05, noise: .02 })).verdict, 'missing', `noise, ${seed}`); assert.equal(say(readings({ seed, noise: .02 })).verdict, undefined, `noise and no terms, ${seed}`) }
  // A device that stands in for a line has no switch terms to tell about.
  assert.equal(switchCheck([{ lines: readings({ terms: .05 }) }], true).verdict, undefined);
  const holes = readings({ terms: .05 }); holes[2].mask.fill(0, 40, 60); assert.equal(say(holes).verdict, 'missing');
});
test('a line calibration carries the finding', async () => {
  const all = n => ({ network: n, ports: [0, 1] }), one = (n, p) => ({ network: n, ports: [p] }), short = pcb('short_0_0mm.s2p'), g = [one(pcb('Gamma_12.s1p'), 0), one(pcb('Gamma_21.s1p'), 0)];
  const job = { method: 'trl', dut: all(pcb('line_10_0mm.s2p')), lines: [0, 2.5].map(mm => ({ lengthM: mm / 1e3, picks: [all(pcb(`line_${mm ? '2_5' : '0_0'}mm.s2p`))] })), reflect: [[one(short, 0), one(short, 1)]], reflectKind: 'short', plane: 'thru-midpoint' };
  const without = (await runCalibration(job)).switching; assert.equal(without.verdict, undefined); assert.ok(without.spread > .003 && without.spread < .03); assert.equal((await runCalibration({ ...job, switches: g })).switching.verdict, 'fine'); assert.equal((await runCalibration({ ...job, switches: [g[1], g[0]] })).switching.verdict, 'swapped');
});
test('with one thru the device itself shows whether the files are the right way round', async () => {
  const { unterminateMultiport } = require('../../build/packages/calibration/multiport'), { sampleScattering } = require('../../build/packages/rf-core/network-matrix'), { add, div, mul, sub } = require('../../build/packages/rf-core/complex');
  const g = ['Gamma_12.s1p', 'Gamma_21.s1p'].map(pcb), thru = pcb('line_0_0mm.s2p'), at = (n, i) => sampleScattering(n, i).value, gamma = i => g.map(t => at(t, i)[0][0]), one = { re: 1, im: 0 };
  const change = (n, f) => { const data = new Float64Array(n.data.length); for (let i = 0; i < n.freqHz.length; i++) f(at(n, i), i).flat().forEach((v, k) => { data[i * 8 + 2 * k] = v.re; data[i * 8 + 2 * k + 1] = v.im }); return { ...n, data } };
  const way = (dut, ...order) => switchCheck([{ lines: [thru, dut], ...(order.length ? { gammas: order.map(k => g[k]) } : {}) }], true);
  for (const name of ['line_2_5mm', 'line_10_0mm', 'line_15_0mm', 'line_50_0mm', 'step_line']) { const dut = pcb(name + '.s2p'), none = way(dut); assert.equal(way(dut, 0, 1).verdict, 'fine', name); assert.equal(way(dut, 1, 0).verdict, 'swapped', name); assert.equal(none.verdict, undefined); assert.ok(none.device) }
  const clean = n => change(n, (m, i) => unterminateMultiport(m, gamma(i))), lines = [clean(thru), clean(pcb('step_line.s2p'))]; assert.equal(switchCheck([{ lines, gammas: g }], true).verdict, 'worse');
  // An amplifier, read through the same analyzer with the switch terms left in: the two directions differ for a real reason, so nothing is said, whatever the files are.
  const terminate = (m, [a, b]) => { const [[p, q], [r, s]] = m, x = div(one, sub(one, mul(s, b))), y = div(one, sub(one, mul(p, a))); return [[add(p, mul(mul(q, r), mul(b, x))), mul(q, y)], [mul(r, x), add(s, mul(mul(q, r), mul(a, y)))]] };
  const back = change(change(pcb('step_line.s2p'), (m, i) => unterminateMultiport(m, gamma(i))), (m, i) => terminate(m, [gamma(i)[0], gamma(i)[1]])), step = pcb('step_line.s2p'); assert.ok(Math.max(...back.data.map((v, i) => Math.abs(v - step.data[i]))) < 1e-9, 'putting the terms back is the inverse of taking them out');
  for (const ratio of [.5, .1, .01]) { const amp = change(change(step, (m, i) => { const [[a, b], [c, d]] = unterminateMultiport(m, gamma(i)); return [[a, mul(b, { re: ratio, im: 0 })], [c, d]] }), (m, i) => terminate(m, gamma(i))); for (const order of [[0, 1], [1, 0]]) assert.equal(way(amp, ...order).verdict, undefined, ratio + ' ' + order) }
});
test('parts that reflect the same tell nothing about the switch terms, however the noise falls', () => {
  // The same thru, read again and again: leaving the files out, using them and turning them round differ by far less than the noise.
  const g = ['Gamma_12.s1p', 'Gamma_21.s1p'].map(pcb), thru = pcb('line_0_0mm.s2p'); let seed = 7; const noise = () => { let s = 0; for (let i = 0; i < 12; i++) { seed = seed * 48271 % 2147483647; s += seed / 2147483647 } return (s - 6) * 2e-4 }, again = () => ({ ...thru, data: Float64Array.from(thru.data, v => v + noise()) });
  const said = Array.from({ length: 60 }, () => switchCheck([{ lines: [thru, again()], gammas: g }], true)); assert.ok(said.every(q => q.spread > 0)); assert.ok(said.filter(q => q.verdict).length <= 3, `${said.filter(q => q.verdict).length}`);
  const line = pcb('line_2_5mm.s2p'); assert.equal(switchCheck([{ lines: [thru, line], gammas: [g[1], g[0]] }], true).verdict, 'swapped'); assert.equal(switchCheck([{ lines: [thru, line], gammas: [g[0], g[0]] }], true).device, true);
});
test('which of two explanations is nearer', () => {
  const { nearer } = require('../../build/packages/calibration/switch-check'), n = 200, z = (re, im = 0) => ({ re, im }), rows = of => Array.from({ length: n }, (_, i) => [of(i)]); let seed = 3; const noise = Array.from({ length: n }, () => { seed = seed * 48271 % 2147483647; return (seed / 2147483647 - .5) * .2 }), signal = i => Math.sin(i / 9);
  const away = rows(i => z(signal(i) + noise[i])), close = rows(i => z(noise[i])); assert.ok(nearer(away, close) > 1 && nearer(close, away) < -1); assert.ok(Math.abs(nearer(away, close) + nearer(close, away)) < 1e-9, 'the other way round is the opposite');
  // Half way between, nothing is said; nor for one point, nor when both say the same.
  assert.ok(Math.abs(nearer(rows(i => z(signal(i) / 2 + noise[i])), rows(i => z(-signal(i) / 2 + noise[i])))) < 1); assert.equal(nearer(away.slice(0, 1), close.slice(0, 1)), 0); assert.equal(nearer(away, away), 0);
  // Nor where noise alone could make them so different.
  const q = v => Array(n).fill(v); assert.equal(nearer(away, close, q(0)), nearer(away, close)); assert.equal(nearer(away, close, q(1)), nearer(away, close)); assert.equal(nearer(away, close, q(1e3)), 0);
  // Worked out by hand for four points and two cosines: 0.4 · 4^(2/3) = 1.008, so one cosine and one degree of freedom.
  const a = [1, 2, 0, 1].map(v => [z(v)]), o = [0, 1, 1, 0].map(v => [z(v)]), d = [1, 1, -1, 1], place = (1 + 2 + 0 + 1) / 4, e = [1, 2, 0, 1].map((v, i) => d[i] * (v - place * d[i])), sum = e.reduce((s, v, i) => s + v * Math.cos(Math.PI * (i + .5) / 4), 0), se = Math.sqrt(4 * 2 / 4 * sum ** 2) / 4; assert.ok(Math.abs(nearer(a, o) - (place - .5) / se / 12.706204736) < 1e-6);
});
