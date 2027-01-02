'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const { sharedPoints } = require('../../build/packages/model/frequency-grid');
const { commonGrid } = require('../../build/packages/analysis/two-port-workspace');
const { spread } = require('../../build/packages/rf-tools/spread');
const sweep = (lo, hi, n) => Array.from({ length: n }, (_, k) => lo + (hi - lo) * k / (n - 1)), digits = (f, d) => f.map(v => Number(v.toPrecision(d))), all = n => Array.from({ length: n }, (_, k) => k);

test('a sweep written with fewer digits is the same sweep', () => {
  // The case of NIST data set 2808: 512 points, one file of the set with seven digits.
  const f = sweep(200e6, 110e9, 512), seven = digits(f, 7); assert.ok(f.filter((v, k) => Math.abs(v - seven[k]) <= 1e-9 * v).length < 20, 'hardly any number agrees to nine digits');
  assert.deepEqual(sharedPoints([f, seven]), [all(512), all(512)]); assert.deepEqual(sharedPoints([seven, f, digits(f, 9)])[2], all(512));
  const net = hz => ({ freqHz: Float64Array.from(hz) }), g = commonGrid([net(f), net(seven)]); assert.equal(g.hz.length, 512); assert.equal(g.hz[77], f[77], 'the first file says the frequency');
  const s = spread([{ hz: f, y: f.map(() => 1) }, { hz: seven, y: f.map(() => 3) }]); assert.equal(s.rows.length, 512); assert.equal(s.left, 0);
});
test('the part that two sweeps share is paired, whichever reaches further', () => {
  const f = sweep(1e9, 50e9, 491), part = digits(f.slice(100, 300), 7), want = all(200);
  assert.deepEqual(sharedPoints([f, part]), [want.map(k => k + 100), want]); assert.deepEqual(sharedPoints([part, f]), [want, want.map(k => k + 100)]);
  const late = digits(f.slice(300), 7).concat([51e9, 52e9]); assert.deepEqual(sharedPoints([f, late]), [all(191).map(k => k + 300), all(191)]);
});
test('different sweeps are not joined, apart from the numbers that they really share', () => {
  const a = sweep(1e9, 10e9, 1801), b = sweep(1e9, 10e9, 1601), both = sharedPoints([a, b]); assert.ok(both[0].length > 1 && both[0].every((k, i) => Math.abs(a[k] - b[both[1][i]]) <= 1e-9 * a[k])); assert.equal(both[0].length, 201, 'every ninth against every eighth');
  const off = a.map(v => v + 5e6 * 2e-3); assert.deepEqual(sharedPoints([a, off]), [[], []], 'moved by two thousandths of a step');
  const hole = digits(a, 7); hole.splice(900, 1); assert.deepEqual(sharedPoints([a, hole])[0], all(1801).filter(k => k !== 900), 'a file without one of the points'); assert.deepEqual(sharedPoints([[1, 2, 3], []]), [[], []]);
  assert.deepEqual(sharedPoints([[1e9, 2e9, 3e9], [1.2e9, 2.2e9, 3.2e9]]), [[], []], 'whole numbers of gigahertz are no rounding of others'); assert.deepEqual(sharedPoints([[5e9], [5e9 + 1]]), [[0], [0]]); assert.deepEqual(sharedPoints([[5e9], [5.001e9]]), [[], []]);
});
