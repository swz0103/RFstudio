// The propagation of the lines is followed from one frequency to the next, without a limit for the speed.
const test = require('node:test'), assert = require('node:assert/strict');
const at = p => require('../../build/packages/' + p), { CLEAR, expectation, nearestPropagation, toldApart } = at('calibration/propagation'), { runCalibration } = at('calibration/workflow'), { cascadeScattering } = at('rf-core/two-port');
const c = (re, im = 0) => ({ re, im }), C = 299792458, TAU = 2 * Math.PI, wave = (g, l) => c(Math.exp(-g.re * l) * Math.cos(g.im * l), -Math.exp(-g.re * l) * Math.sin(g.im * l));

test('the nearest whole turn and the wave that runs along the line', () => {
  for (const g of [c(.3, 2), c(.1, 40), c(2, 100), c(.01, 3.1)]) for (const d of [1, 1.7]) for (const off of [.8, 1, 1.2]) {
    const a = wave(g, d), b = wave(c(-g.re, -g.im), d), e = c(0, g.im * d + (off - 1) * 2), q = nearestPropagation([a, b], e), r = nearestPropagation([b, a], e); // The estimate is up to 0.4 rad away.
    if (Math.abs(Math.sin(g.im * d)) < .5) continue; // Near half a wave both fit, unless the estimate is exact.
    for (const x of [q, r]) { assert.ok(Math.abs(x.turned.re - g.re * d) < 1e-9); assert.ok(Math.abs(x.turned.im - g.im * d) < 1e-9); assert.ok(Math.hypot(x.transmission.re - a.re, x.transmission.im - a.im) < 1e-12) }
  }
  // At half a wave only the loss tells the two apart.
  const q = nearestPropagation([wave(c(.5, Math.PI), 1), wave(c(-.5, -Math.PI), 1)], c(.4, 3.1)); assert.ok(Math.abs(q.turned.re - .5) < 1e-9);
  assert.throws(() => nearestPropagation([c(0), c(1)], c(0, 1)));
});
test('only a result that was told apart well is handed on', () => {
  const e = expectation(2e8); assert.ok(Math.abs(e.at(1e9).im - TAU * 5) < 1e-9); assert.equal(e.at(1e9).re, 0);
  e.learn(1e9, c(.1, 40), [0, .001]); assert.ok(Math.abs(e.at(1e9).im - TAU * 5) < 1e-9, 'two degrees say nothing');
  const next = why => { const g = e.at(2e9); assert.ok(Math.hypot(g.re - .2, g.im - 80) < 1e-9, why) }; e.learn(1e9, c(.1, 40), [0, .001, .03]); next('the last result in proportion'); e.learn(1e9, c(.1, -40), [0, .03]); next('a wave that runs backwards is no line');
  assert.ok(Math.abs(CLEAR - .342) < 1e-3); assert.equal(toldApart(1, [0, Math.PI / 2, Math.PI]), 1); assert.throws(() => expectation(0)); assert.throws(() => expectation(NaN));
});

// Lines that slow down towards low frequencies, as thin metal does: 2.2 times as slow at the first point as at the last.
const hz = Float64Array.from({ length: 300 }, (_, i) => 1e8 + i * 1.3e8), gamma = f => { const a = 60 * Math.sqrt(.12e9 / f + 1e-3), k = TAU * f * Math.sqrt(2.6) / C; const re2 = -k * k, im2 = k * a * 2, m = Math.hypot(re2, im2), r = Math.sqrt((m + re2) / 2); return c(r, im2 / (2 * r)) };
const left = [[c(.1, .15), c(.6, .3)], [c(.6, .3), c(-.2, .1)]], right = [[c(-.15, .1), c(.7, -.1)], [c(.7, -.1), c(.1, .1)]], net = (rows, ports = 2) => ({ sourceId: 'n' + Math.random(), ports, waveDef: 'power', z0: Array(ports).fill({ re: 50, im: 0 }), freqHz: hz, data: Float64Array.from(rows.flatMap(m => m.flat().flatMap(z => [z.re, z.im]))), mask: new Uint8Array(ports * ports * hz.length).fill(1) });
const wired = make => net(Array.from(hz, (f, i) => cascadeScattering(cascadeScattering(left, make(f, i)), right))), line = l => wired(f => { const t = wave(gamma(f), l); return [[c(0), t], [t, c(0)]] }), two = n => ({ network: n, ports: [0, 1] });
const dut = [[c(.2, .1), c(.4, -.3)], [c(.4, -.3), c(-.1, .3)]], short = wired(() => [[c(-.98), c(1e-9)], [c(1e-9), c(-.98)]]), ask = (method, lengths, more) => runCalibration({ method, dut: two(wired(() => dut)), lines: lengths.map(l => ({ lengthM: l, picks: [two(line(l))] })), reflect: [[{ network: short, ports: [0] }, { network: short, ports: [1] }]], reflectKind: 'short', plane: 'thru-midpoint', ...more });
const far = s => Math.max(...s.flatMap((r, i) => r.map((v, j) => Math.hypot(v.re - dut[i][j].re, v.im - dut[i][j].im))));
test('a line much slower at low frequencies is followed to the top, also with a typed permittivity that is wrong', async () => {
  assert.ok(gamma(hz[0]).im / hz[0] > 2 * gamma(hz[299]).im / hz[299], 'the lines slow down that much');
  for (const [method, lengths] of [['mtrl', [0, .0011, .004, .013]], ['trl', [0, .0031]]]) for (const more of [{}, { permittivity: 1.6 }, { permittivity: 4.5 }]) {
    const o = await ask(method, lengths, more); assert.equal(o.rows.length, 300); o.rows.forEach((r, i) => { assert.ok('s' in r, `${method} ${hz[i]}: ${r.reason}`); assert.ok(Math.abs(r.gamma.im / gamma(hz[i]).im - 1) < 1e-6, `${method} at ${hz[i]}`); assert.ok(far(r.s) < 1e-6) });
    // Good and weak points go by the real phase of the lines, not by the one that was expected.
    o.rows.forEach((r, i) => assert.equal(!!r.weak, toldApart(gamma(hz[i]).im, lengths) < CLEAR));
  }
});
test('the same line may be measured twice, and lines of one length alone are refused', async () => {
  const o = await ask('mtrl', [0, .004, .004, .013]); assert.ok(o.rows.every(r => 's' in r && far(r.s) < 1e-6)); const three = await ask('mtrl', [0, .004, .004]); assert.ok(three.rows.every(r => 's' in r && far(r.s) < 1e-6));
  await assert.rejects(ask('mtrl', [.004, .004, .004]), /長度要不一樣/); await assert.rejects(ask('mtrl', [0, .004]), /3 到 16 條/); await assert.rejects(ask('trl', [.004, .004]), /長度要不一樣/);
});
