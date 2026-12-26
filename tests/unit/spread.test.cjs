const test = require('node:test');
const assert = require('node:assert/strict');
const { spread } = require('../../build/packages/rf-tools/spread.js');

test('every edge point is a point of the file that is named', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, hz = Array.from({ length: 60 }, (_, k) => 1e9 + k * 1e8), files = Array.from({ length: 5 }, () => ({ hz, y: hz.map(() => -20 * rnd()) }));
  const r = spread(files); assert.equal(r.rows.length, 60); assert.equal(r.left, 0);
  r.rows.forEach((q, k) => { const all = files.map(f => f.y[k]).sort((a, b) => a - b); assert.equal(files[q.top].y[r.at[k][q.top]], all[4]); assert.equal(files[q.bottom].y[r.at[k][q.bottom]], all[0]); assert.equal(q.max, all[4]); assert.equal(q.min, all[0]); assert.equal(q.median, all[2]); });
});
test('only frequencies that all files have take part, whatever their order and last digit', () => {
  const a = { hz: [1e9, 2e9, 3e9, 4e9], y: [1, 2, 3, 4] }, b = { hz: [4e9, 2e9 * (1 + 1e-12), 2.5e9], y: [40, 20, 25] }, r = spread([a, b]);
  assert.deepEqual(r.rows.map(q => [q.hz, q.max, q.min, q.median, q.top, q.bottom]), [[2e9, 20, 2, 11, 1, 0], [4e9, 40, 4, 22, 1, 0]]); assert.deepEqual(r.at, [[1, 1], [3, 0]]); assert.equal(r.left, 2);
  assert.equal(spread([a, { hz: [7e9], y: [1] }]).rows.length, 0); assert.throws(() => spread([a]), /兩個檔案/);
});
test('a value that is not trusted takes no part, and an exact zero is the lowest', () => {
  const hz = [1, 2, 3], r = spread([{ hz, y: [NaN, NaN, -Infinity] }, { hz, y: [-3, NaN, -Infinity] }, { hz, y: [-1, NaN, -5] }]).rows;
  assert.deepEqual([r[0].count, r[0].top, r[0].bottom, r[0].median], [2, 2, 1, -2]); assert.deepEqual([r[1].count, r[1].top], [0, -1]); assert.ok(Number.isNaN(r[1].max)); assert.deepEqual([r[2].min, r[2].bottom, r[2].median, r[2].max], [-Infinity, 0, -Infinity, -5]);
});
