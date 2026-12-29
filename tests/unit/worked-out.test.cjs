const test = require('node:test'), assert = require('node:assert/strict');
const { workedOut } = require('../../build/packages/app/worked-out.js');
const { validateRecipe, madeFrom } = require('../../build/packages/model/recipe.js');
const { curveDefaults } = require('../../build/packages/app/curve-tool.js');
const { setHead, moveCells, applyTableEdits } = require('../../build/packages/app/table-edits.js');
const id = c => c.repeat(64), view = (rows, columns = ['x', 'y'], src = id('a')) => ({ net: undefined, table: { sourceId: src, columns, rows } }), line = k => view(Array.from({ length: 21 }, (_, i) => [i, k * i + 1]));
const fit = { work: { kind: 'fit', model: 'line', formula: 'a + b*x', start: {}, from: null, to: 10, a: { file: id('a'), x: 0, y: 1 } } }, first = view([[0, 0, 0, 0]], ['x', 'y', '擬合', '殘差'], id('b'));

test('a fit is worked out from the data as they are now, inside its range', () => {
  let data = line(2); const look = () => data, one = workedOut(first, fit, look); assert.equal(one.value.table.rows.length, 11); assert.ok(Math.abs(one.value.table.rows[10][2] - 21) < 1e-9);
  assert.equal(workedOut(first, fit, look), one, 'nothing is done twice'); data = line(3); assert.ok(Math.abs(workedOut(first, fit, look).value.table.rows[10][2] - 31) < 1e-9);
});
test('what cannot be worked out is empty and says why; held numbers stay', () => {
  const bad = workedOut(first, fit, () => view([[0]], ['x'])); assert.ok(bad.why); assert.ok(bad.value.table.rows.flat().every(v => v === null));
  assert.deepEqual(workedOut(first, { ...fit, held: [[1, 2, 3, 4]] }, () => line(9)).value.table.rows, [[1, 2, 3, 4]]);
  assert.equal(workedOut(first, fit, () => undefined).value, first, 'without its data the table stays as it was added');
});
test('several files give one table side by side', () => {
  const files = { [id('a')]: line(2), [id('c')]: line(4) }, r = { work: { kind: 'curve', op: 'smooth', set: { ...curveDefaults }, from: null, to: null, a: { file: id('a'), x: 0, y: 1 }, each: [{ file: id('a'), x: 0, y: 1 }, { file: id('c'), x: 0, y: 1 }] } };
  assert.deepEqual(madeFrom(r), [id('a'), id('c')]); const t = workedOut(view([[0, 0, 0]], ['x', 'a', 'c'], id('b')), r, i => files[i]); assert.equal(t.why, ''); assert.ok(Math.abs(t.value.table.rows[5][1] - 11) < 1e-9 && Math.abs(t.value.table.rows[5][2] - 21) < 1e-9);
});
test('a record that is not sound is refused', () => {
  assert.equal(validateRecipe(fit), fit);
  for (const work of [{ ...fit.work, a: { file: 'x', x: 0, y: 1 } }, { ...fit.work, kind: 'code' }, { ...fit.work, from: 'all' }, { ...fit.work, start: { a: NaN } }, { kind: 'curve', op: 'resample', set: { count: 1e9 }, from: null, to: null, a: fit.work.a }]) assert.throws(() => validateRecipe({ work }));
});
test('units and remarks belong to a column; moved cells take their formulas along', () => {
  const base = view([[1, 2], [3, 4], [5, 6]]), empty = { sheet: 0, cells: [], masked: [], rows: 0, columns: [{ name: 'z' }], names: [], formulas: [[0, 2, 'A1+B1']] };
  const e = setHead(empty, 'units', 1, 'mA'), now = applyTableEdits(base, [e]); assert.equal(now.table.units.get(1), 'mA'); assert.equal(setHead(e, 'units', 1, '').units, undefined);
  const m = applyTableEdits(base, [moveCells(base.table, empty, [{ from: [0, 1], to: [2, 1], value: 2 }], false)]).table.rows; assert.equal(m[2][1], 2); assert.equal(m[0][1], null); assert.equal(m[0][2], 3, 'the formula still reads the number that moved');
  assert.equal(applyTableEdits(base, [moveCells(base.table, empty, [{ from: [0, 1], to: [2, 1], value: 2 }], true)]).table.rows[0][1], 2);
});
