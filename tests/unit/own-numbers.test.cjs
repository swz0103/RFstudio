const test = require('node:test'), assert = require('node:assert/strict');
const own = require('../../build/packages/rf-tools/own-network.js'), { parseTouchstone, readNoise } = require('../../build/packages/parsers/touchstone.js'), T = require('../../build/packages/app/table-edits.js'), { ownParsed } = require('../../build/packages/model/parsed-ownership.js'), rich = require('../../build/packages/format/rich-text.js');
const { typedNumber, commaDoubt, clearNumber } = require('../../build/packages/model/typed-number.js');
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`), HOW = { unit: 'GHz', form: 'DB', z0: '50' };

test('a parameter can be typed in the usual ways', () => {
  const s = Math.sqrt(3) / 2;
  for (const [t, re, im] of [['0.6 ∠ −60', .3, -.6 * s], ['0.6 -60', .3, -.6 * s], ['1<30', s, .5], ['20 dB 0', 10, 0], ['-20dB', .1, 0], ['0.3-0.5j', .3, -.5], ['0.3 − j0.5', .3, -.5], ['.25', .25, 0], ['j0.2', 0, .2], ['-0.2j', 0, -.2], ['1+j', 1, 1]]) { const z = own.complexText(t); near(z.re, re); near(z.im, im); }
  for (const t of ['', 'abc', '1 2 3', '0.5 ∠']) assert.throws(() => own.complexText(t), /沒有填|看不懂/);
});
test('typed numbers read like a file, with the order of a two-port and its noise', () => {
  const n = { ports: 2, ghz: '2', z0: '75', cells: ['0.1', '0.2', '0.3', '0.4'], noise: ['0.8', '0.4 ∠ 90', '15'] }, text = own.typedTouchstone(n), net = parseTouchstone('a.s2p', text);
  assert.deepEqual([...net.data].filter((_, i) => i % 2 === 0), [.1, .2, .3, .4]); assert.equal(net.freqHz[0], 2e9); assert.equal(net.z0[0].re, 75);
  const [q] = readNoise('a.s2p', text); near(q.fminDb, .8); near(q.gopt.im, .4); near(q.rn, .2);
  assert.throws(() => own.typedTouchstone({ ...n, ghz: '0' }), /頻率要大於 0/); assert.throws(() => own.typedTouchstone({ ...n, noise: ['0', '0', '1'] }), /最低雜訊/);
});
test('pasted numbers tell their ports; words above them and a missing unit line do no harm', () => {
  const one = own.pastedTouchstone('Freq\tdB\tdeg\n1\t-20\t0\n2\t−40\t90\n', HOW); assert.equal(one.ports, 1); const a = parseTouchstone('a.s1p', one.text); near(a.data[0], .1); near(a.data[3], .01); assert.equal(a.freqHz[1], 2e9);
  assert.equal(own.pastedTouchstone('# MHz S RI R 50\n1 0 0 0 0 0 0 0 0\n2 0 0 0 0 0 0 0 0\n1 0.5 0.1 0 0.2', HOW).ports, 2, 'noise rows do not count');
  const four = ['# GHz S RI R 50']; for (const f of [1, 2]) for (let i = 0; i < 4; i++) four.push((i ? '' : f + ' ') + '0 0 0 0 0 0 0 0'); assert.equal(own.pastedTouchstone(four.join('\n'), HOW).ports, 4);
  assert.throws(() => own.pastedTouchstone('1 2 3 4', HOW), /4 個數字/); assert.throws(() => own.pastedTouchstone('words', HOW), /沒有找到數字/);
});
test('rows go in and out, and what was written in them goes along', () => {
  const file = { sourceId: 's', columns: ['x', 'y'], rows: [[1, 10], [2, 20], [3, 30]] }, value = e => T.applyTableEdits(ownParsed({ net: undefined, table: file }), [e]).table.rows;
  let e = T.changeRows(file, T.emptyEdit(0), 1, 2); assert.deepEqual(value(e).map(r => r[0]), [1, null, null, 2, 3]);
  e = T.setCells(T.linedUp(file, e.lines), e, [[2, 0, 9], [4, 1, 33]]); e = T.setMasked(e, [[3, 1]], true); e = T.changeRows(file, e, 1, -1); assert.deepEqual(value(e).map(r => r[0]), [1, 9, 2, 3]); assert.equal(value(e)[3][1], 33); assert.deepEqual(e.masked, [[2, 1]]);
  e = T.changeRows(file, e, 1, -1); assert.equal(e.lines, undefined, 'back to the rows of the file'); assert.deepEqual(file.rows, [[1, 10], [2, 20], [3, 30]], 'the file itself is untouched');
  assert.throws(() => T.changeRows(file, e, 0, -3), /至少要留一列/); const to = T.rowShift(1, -1); assert.deepEqual([0, 1, 2].map(to), [0, null, 1]);
});
test('bold, italic and signs above and below the line can stand inside each other', () => {
  assert.deepEqual(rich.textParts('\\b{S_{21}} (dB)').map(p => [p.text, p.level, !!p.bold]), [['S', 0, true], ['21', -1, true], [' (dB)', 0, false]]);
  assert.equal(rich.plainText('10^{-3} \\i{V}'), '10-3 V'); assert.equal(rich.plainText('board_2 v1'), 'board_2 v1'); assert.equal(rich.richText('S21 L_12.5mm'), 'S21 L_12.5mm', 'a length in a file name is no subscript'); assert.match(rich.richText('\\i{f}_{0}'), /font-style="italic"[^>]*>f<.*font-size="72%"/);
});
test('a number has one reading or is refused', () => {
  for (const [t, v] of [['2.4', 2.4], ['2,4', 2.4], ['−0,125', -.125], [',5', .5], ['–3', -3], ['１２．５', 12.5], ['1,2345', 1.2345], ['1234,567', 1234.567], ['1e-3', .001], [' 7 ', 7]]) { assert.equal(typedNumber(t), v, t); assert.equal(typedNumber(clearNumber(t)), v, t); }
  for (const t of ['', '2,400', '1,234.5', '1.234,5', '1,2,3', '0x10', '1e400', '10²', '5 mm', '--3', 'Infinity']) assert.ok(Number.isNaN(typedNumber(t)), t);
  assert.match(commaDoubt('2,400'), /2\.400，也可以讀成 2400/); for (const t of ['2,4', '2.4', 'abc', '0,400']) assert.equal(commaDoubt(t), undefined);
});
test('a parameter with two readings is asked back, and what was read is shown', () => {
  const s = Math.sqrt(3) / 2;
  for (const [t, re, im, shown] of [['0,60 -60', .3, -.6 * s, '0.60 ∠ −60'], ['0,60 ∠ –60', .3, -.6 * s, '0.60 ∠ −60'], ['-20,0 dB 90', 0, .1, '−20.0 dB ∠ 90'], ['0,30 – j0,50', .3, -.5, '0.30 − j0.50'], ['０．６＜３０', .6 * s, .3, '0.6 ∠ 30'], ['0.60, -60 deg', .3, -.6 * s, '0.60 ∠ −60'], ['-0,5', -.5, 0, null], ['0,-60', 0, 0, '0 ∠ −60']]) {
    if (shown === null) { assert.throws(() => own.complexText(t), /可以讀成 -0\.5，也可以讀成 -0 ∠ 5/); continue; }
    const z = own.complexText(t); near(z.re, re); near(z.im, im); assert.equal(own.clearComplex(t), shown); const again = own.complexText(shown); near(again.re, re); near(again.im, im);
  }
  for (const [t, why] of [['0,60', /0\.60，也可以讀成 0 ∠ 60/], ['-4.4 -60', /是負的。是 dB 的話，寫成 -4\.4 dB ∠ -60/], ['1e400', /太大/], ['20000 dB', /太大/], ['3,500.5', /看不出逗號/]]) { assert.throws(() => own.complexText(t), why, t); assert.equal(own.clearComplex(t), t, 'what cannot be read stays as it was typed'); }
});
test('a pasted table loses no row without a word', () => {
  const row = (f, sep, mark = '.') => [f, -20, 10.5, -3.25, -45, -3.25, -45, -18, 12].map(v => String(v).replace('.', mark)).join(sep), table = (sep, mark) => ['Freq S11 S21 S12 S22', ...[1.5, 2.5, 3.5].map(f => row(f, sep, mark))].join('\n'), want = parseTouchstone('a.s2p', own.pastedTouchstone(table(' '), HOW).text);
  for (const [sep, mark] of [[',', '.'], [', ', '.'], ['\t', ','], [';', ','], [' ', ',']]) { const p = own.pastedTouchstone(table(sep, mark), HOW); assert.equal(p.left, 1); assert.deepEqual([...parseTouchstone('a.s2p', p.text).data], [...want.data], sep + mark); }
  assert.deepEqual([...parseTouchstone('a.s2p', own.pastedTouchstone(table(' ').replace(/-/g, '–'), HOW).text).data], [...want.data], 'dashes');
  const t = table(' ').split('\n'); assert.throws(() => own.pastedTouchstone([...t.slice(0, 2), t[2].replace('12', '-'), t[3]].join('\n'), HOW), /第 3 行有看不懂的數字/); assert.throws(() => own.pastedTouchstone([t[0], t[1].replace('12', 'n/a'), t[2]].join('\n'), HOW), /第 2 行/);
  assert.throws(() => own.pastedTouchstone([...t.slice(0, 2), t[2].slice(0, -3), t[3]].join('\n'), HOW), /第 3 行有 8 個數字，其他行是 9 個/); assert.equal(own.pastedTouchstone('2026-12-25 measured\n' + t.join('\n'), HOW).left, 2, 'words above the numbers may begin with a date');
  assert.throws(() => parseTouchstone('a.s2p', own.pastedTouchstone(table(' '), { ...HOW, form: 'MA' }).text), /幅度是負的；這些數值是 dB 嗎/);
});
test('numbers that give back more than goes in are pointed out', () => {
  const said = (...cells) => own.typedWarning(parseTouchstone(`a.s${cells.length === 1 ? 1 : 2}p`, own.typedTouchstone({ ports: cells.length === 1 ? 1 : 2, ghz: '1', z0: '50', cells }))); const h = '0.71';
  for (const q of [['0.6 ∠ 60'], ['1 ∠ 30'], [h, h, h, '-' + h], ['0.6', '0.05', '3.5', '0.5']]) assert.equal(said(...q), undefined, q.join());
  for (const q of [['1.2'], [h, h, h, h], ['0.9', '0.9', '0.9', '0.9 ∠ 90'], ['6', '0.5', '0.5', '0.1']]) assert.match(said(...q), /送出的功率比進來的多/, q.join());
});
