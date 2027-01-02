// A value whose sign is not known at any frequency: the thru of SOLR, the short of LRM and LRRM.
const { test } = require('node:test'), assert = require('node:assert/strict'), { followSign } = require('../../build/packages/calibration/phase-sign');
const at = (phase, size = 1) => ({ re: size * Math.cos(phase), im: size * Math.sin(phase) }), grid = (a, b, n) => Array.from({ length: n }, (_, k) => a + (b - a) * k / (n - 1)), flips = n => Array.from({ length: n }, (_, k) => k % 3 === 1 || k % 7 === 2);
const run = (hz, phase, start = 1, delay) => { const f = flips(hz.length); return { f, got: followSign(hz, hz.map((h, k) => at(phase(h), (f[k] ? -1 : 1) * start * .7)), start, delay) } };
test('the phase of a delay is followed from point to point and points at the start for 0 Hz', () => {
  for (const start of [1, -1]) for (const ps of [0, 90, 700]) for (const from of [0, 1e7, 2.5e8, 2e9]) {
    const { f, got } = run(grid(from, 1e10, 60), h => -2 * Math.PI * h * ps * 1e-12, start); assert.deepEqual(got.turned, f, `${start} ${ps} ${from}`);
    assert.ok(Math.abs(got.seconds - ps * 1e-12) < 1e-16); assert.ok(Math.abs(got.left) < 1e-6);
  }
});
test('the delay that can be followed without being told is said, and a longer one can be given', () => {
  const hz = grid(1e8, 1.5e10, 150), true_ = 5.3e-9, phase = h => -2 * Math.PI * h * true_, { f, got } = run(hz, phase, 1, 5200); assert.deepEqual(got.turned, f); assert.ok(Math.abs(got.seconds - true_) < 1e-14);
  const free = run(hz, phase); assert.ok(Math.abs(free.got.most - 2.5e-9) < 1e-15); assert.notDeepEqual(free.got.turned, free.f, 'nothing in the files tells it'); assert.ok(Math.abs(free.got.seconds) < free.got.most);
});
test('a line whose phase is bent still gets the right sign when the sweep starts low', () => {
  // 10 cm of microstrip: the effective permittivity goes from 6.6 to 9.5 on the way up (W. J. Getsinger, IEEE Trans. Microw. Theory Techn. 21(1), 1973, 10.1109/TMTT.1973.1127911, eq. 1).
  const phase = h => { const u = (h / 2.5e10) ** 2; return -2 * Math.PI * h * .1 / 299792458 * Math.sqrt(9.9 - (9.9 - 6.6) / (1 + .9 * u)) }, hz = grid(1e7, 5e10, 2500), { f, got } = run(hz, phase); assert.deepEqual(got.turned, f); assert.ok(Math.abs(got.left) < 5);
  // A straight line with equal weights through the same phases misses 0 Hz by more than the quarter turn that decides.
  const n = hz.length, y = hz.map(phase), mx = hz.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n, a = my - mx * hz.reduce((s, v, k) => s + (v - mx) * (y[k] - my), 0) / hz.reduce((s, v) => s + (v - mx) ** 2, 0); assert.ok(Math.abs(a) > Math.PI / 2);
  // Started at 20 GHz it cannot be told, but for the delay at that frequency.
  const high = grid(2e10, 5e10, 1500), told = run(high, phase, 1, -phase(2e10) / (2 * Math.PI * 2e10) * 1e12 + 5); assert.deepEqual(told.got.turned, told.f); assert.ok(Math.abs(told.got.left) < 90);
});
test('what is left of the phase says how near the other sign is', () => {
  const hz = grid(1e9, 1e10, 40); for (const turn of [0, 30, 80, -80]) { const { f, got } = run(hz, h => turn * Math.PI / 180 - 2 * Math.PI * h * 5e-11); assert.deepEqual(got.turned, f); assert.ok(Math.abs(got.left - turn) < 1e-6) }
  const beyond = run(hz, h => 100 * Math.PI / 180 - 2 * Math.PI * h * 5e-11); assert.deepEqual(beyond.got.turned, beyond.f.map(v => !v)); assert.ok(Math.abs(beyond.got.left + 80) < 1e-6);
});
test('missing points are passed over, and one point needs the delay', () => {
  const hz = grid(1e9, 1e10, 10), v = hz.map(h => at(-2 * Math.PI * h * 2e-11)); v[3] = undefined; assert.deepEqual(followSign(hz, v, 1).turned, hz.map(() => false));
  assert.throws(() => followSign([1e9], [at(-1)], 1), /延遲/); assert.throws(() => followSign([1e9], [undefined], 1, 3), /頻率點太少/); assert.deepEqual(followSign([1e9], [at(Math.PI - 1)], 1, 159).turned, [true]); assert.deepEqual(followSign([0], [at(Math.PI)], 1).turned, [true]);
});
