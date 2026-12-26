const test = require('node:test'), assert = require('node:assert/strict');
const T = require('../../build/packages/app/table-edits'), { ownParsed } = require('../../build/packages/model/parsed-ownership');
const base = () => ownParsed({ net: undefined, table: { sourceId: 's', columns: ['f', 'loss'], rows: [[1, 10], [2, 20]] } });
const names = (t, e) => { const v = T.applyTableEdits(base(), [e]).table; return T.columnOrder(t, e).map(c => v.columns[c]); };

test('columns are put in, moved and taken away without changing their numbers', () => {
  const t = base().table, value = e => T.applyTableEdits(base(), [e]).table;
  let e = T.addColumns(t, T.emptyEdit(0), [{ name: 'twice', formula: '2*B' }], 1);
  assert.deepEqual(names(t, e), ['f', 'twice', 'loss']); assert.deepEqual(value(e).rows, [[1, 10, 20], [2, 20, 40]]);
  e = T.moveColumn(t, e, 2, 0); assert.deepEqual(names(t, e), ['loss', 'f', 'twice']); assert.deepEqual(value(e).rows[1], [2, 20, 40], 'a formula follows its column, not the place');
  e = T.dropColumns(t, e, new Set([1]), () => false); assert.deepEqual(names(t, e), ['f', 'twice']); assert.equal(value(e).rows[0][2], 20, 'a column of the file is only put aside, so the formula still works');
  e = T.showAllColumns(e); assert.deepEqual(names(t, e), ['f', 'loss', 'twice']); assert.equal(e.order, undefined);
  e = T.dropColumns(t, e, new Set([2]), () => false); assert.deepEqual(e.columns, [], 'an added column nobody reads is really gone');
  assert.throws(() => T.dropColumns(t, e, new Set([0, 1]), () => false), /至少要留一欄/);
});
test('an added column that is in use is kept, hidden', () => {
  const t = base().table, e = T.addColumns(t, T.emptyEdit(0), [{ name: 'a' }, { name: 'b', formula: 'C+1' }]);
  assert.equal(T.dropColumns(t, e, new Set([3]), c => c === 3).columns.length, 2, 'a chart draws it');
  assert.equal(T.dropColumns(t, e, new Set([2]), () => false).columns.length, 2, 'a formula reads it');
});
test('formulas are shown with the letters that stand above the columns now', () => {
  const n = ['f', 'loss', 'x'], order = [1, 0, 2];
  assert.equal(T.formulaShown('A+log10(B)*2', n, order), 'B+log10(A)*2'); assert.equal(T.formulaKept('B+log10(A)*2', n, order), 'A+log10(B)*2');
  assert.equal(T.formulaShown('A+B', n, [1, 2]), '[f]+A', 'a hidden column is called by its name'); assert.throws(() => T.formulaKept('D', n, order), /沒有這一欄/);
});
test('a width is kept within limits and can be given back', () => {
  let e = T.setWidth(T.emptyEdit(0), 1, 5); assert.deepEqual(e.widths, [[1, 30]]); e = T.setWidth(e, 1, 5000); assert.deepEqual(e.widths, [[1, 1000]]); assert.equal(T.setWidth(e, 1, undefined).widths, undefined);
});
test('a rewritten project keeps order and widths, and a damaged one is refused', () => {
  const { validateTableEdits: check } = require('../../build/packages/model/table-edit');
  const ok = [{ ...T.emptyEdit(0), order: [1, 0], widths: [[0, 80]] }], run = v => { try { return check(v) !== false; } catch { return false; } };
  assert.ok(run(ok)); for (const bad of [{ order: [0, 0] }, { order: 'x' }, { widths: [[0, 5]] }, { widths: [[0, 80], [0, 90]] }]) assert.ok(!run([{ ...T.emptyEdit(0), ...bad }]), JSON.stringify(bad));
});
