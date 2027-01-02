const test = require('node:test');
const assert = require('node:assert/strict');
const { spread, apart, withinEdges } = require('../../build/packages/rf-tools/spread.js');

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
test('the file that does not belong comes first, and a file that is merely at the edge does not', () => {
  let seed = 3; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5, hz = Array.from({ length: 300 }, (_, k) => 1e9 + k * 1e7), n = 8, lift = Array.from({ length: n }, () => .004 * rnd());
  const part = (i, bad = 0) => ({ hz, y: hz.map((_, k) => .5 + .1 * Math.sin(k / 20) + lift[i] + .004 * rnd() + bad * Math.sin(k / 7)) }), good = Array.from({ length: n }, (_, i) => part(i)), odd = good.map((f, i) => i === 5 ? part(i, .02) : f);
  const q = apart(odd, spread(odd)); assert.equal(q.reduce((b, v, i) => v.score > q[b].score ? i : b, 0), 5); assert.ok(q[5].standsOut); assert.equal(q.filter(v => v.standsOut).length, 1); assert.ok(q[5].mean > 2 * Math.max(...q.filter((_, i) => i !== 5).map(v => v.mean)));
  // The paper's numbers, written out once more for one frequency after the other.
  const med = v => { const a = [...v].sort((x, y) => x - y); return (a[3] + a[4]) / 2; }, O = hz.map((_, k) => { const v = odd.map(f => f.y[k]), m = med(v), s = 1.4826 * med(v.map(x => Math.abs(x - m))); return v.map(x => Math.abs(x - m) / s); });
  const F = odd.map((_, i) => O.reduce((t, r) => t + r[i], 0) / hz.length), V = odd.map((_, i) => Math.sqrt(O.reduce((t, r) => t + (r[i] - F[i]) ** 2, 0) / hz.length) / (1 + F[i])), L = F.map((f, i) => Math.log(.1 + Math.sqrt((f / med(F)) ** 2 + (V[i] / med(V)) ** 2))), c = med(L), s = 1.4826 * med(L.map(x => Math.abs(x - c)));
  q.forEach((v, i) => { assert.ok(Math.abs(v.mean - F[i]) < 1e-12); assert.ok(Math.abs(v.score - (L[i] - c) / s) < 1e-9); });
});
test('three files, files without a common trusted value and equal files are not judged', () => {
  const hz = [1, 2, 3], f = y => ({ hz, y }); assert.equal(apart([1, 2, 3].map(v => f([v, v, v])), spread([1, 2, 3].map(v => f([v, v, v])))), undefined);
  const gaps = [0, 1, 2, 0].map((g, i) => f(hz.map((_, k) => k === g ? NaN : i))); assert.equal(apart(gaps, spread(gaps)), undefined); const same = [1, 1, 1, 1].map(v => f([v, v, v])); assert.equal(apart(same, spread(same)), undefined);
  assert.equal(withinEdges(3), .5); assert.equal(withinEdges(5), 2 / 3);
});
