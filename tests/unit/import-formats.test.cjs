const test = require('node:test'), a = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { parseSource } = require('../../build/packages/parsers/dispatch');
const read = (name, text) => parseSource(name, typeof text === 'string' ? new TextEncoder().encode(text).buffer : Uint8Array.from(text).buffer);
const table = text => { const r = read('a.csv', text); return [r.table.columns, r.table.rows, r.note ?? '']; };
const utf16 = (s, big = false) => [...(big ? [254, 255] : [255, 254]), ...[...s].flatMap(c => { const v = c.charCodeAt(0); return big ? [v >> 8, v & 255] : [v & 255, v >> 8]; })];

test('Y, Z and per-port references give the S-parameters of scikit-rf', () => {
  for (const [key, { text, re, im }] of Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/import-skrf/converted.json'))))) {
    const { net, note } = read(key.startsWith('ref') ? 'a.ts' : `a.s${key.at(-1)}p`, text), x = re.flat(2), y = im.flat(2);
    a.equal(net.data.length, 2 * x.length); x.forEach((v, i) => a.ok(Math.hypot(net.data[2 * i] - v, net.data[2 * i + 1] - y[i]) < 1e-14, key)); a.match(note, /換/);
  }
});
test('what instruments and spreadsheets write is read, and the note says what was skipped', () => {
  const plain = [['f', 'a'], [[1, 2], [3, 4]]];
  a.deepEqual(table('f,a\n1,2\n3,4\n'), [...plain, '']);
  a.deepEqual(table('# VNA export\n# 2026\nf,a\n1,2\n3,4\n'), [...plain, '略過 2 列說明']);
  a.deepEqual(table('Operator: A\nf,a\n1,2\n3,4\n'), [...plain, '略過 1 列說明']);
  a.deepEqual(table('f,a,note\n1,2,ok\n3,4,ok\n'), [...plain, '略過 1 個文字欄']);
  a.deepEqual(table('f a\n1 2\n3 4\n'), [...plain, '']);
  a.deepEqual(table('f,a\nGHz,dB\n1,2\n3,4\n'), [['f (GHz)', 'a (dB)'], plain[1], '']);
  a.deepEqual(table('f;a\n1,5;2,5\n3,5;4,5\n')[1], [[1.5, 2.5], [3.5, 4.5]]);
  a.deepEqual(table('1,5 2,5\n3,5 4,5\n')[1], [[1.5, 2.5], [3.5, 4.5]]);
  a.deepEqual(table('f,a\n"1,000",2\n"2,000",3\n')[1], [[1000, 2], [2000, 3]]);
  a.deepEqual(table('f,a\n1,NaN\n3,4\n')[1], [[1, null], [3, 4]]);
  a.deepEqual(table('f,a,a\n1,2,3\n'), [['f', 'a', 'a (2)'], [[1, 2, 3]], '重複的欄名加上編號']);
  for (const big of [false, true]) a.deepEqual(read('a.txt', utf16('f\ta\n1\t2\n', big)).table.rows, [[1, 2]]);
  const big5 = read('a.csv', [0xc0, 0x57, 0xb2, 0x76, ...Buffer.from(',a\n1,2\n')]); a.deepEqual(big5.table.columns, ['頻率', 'a']); a.match(big5.note, /Big5/);
});
test('channels of an instrument become one table only when their first column agrees', () => {
  const file = f2 => `!CSV A.01\nBEGIN CH1_DATA\nFreq(Hz),S11(DB)\n1,2\n3,4\nEND\nBEGIN CH2_DATA\nFreq(Hz),S21(DB)\n1,5\n${f2},6\nEND\n`;
  a.deepEqual(table(file(3)), [['Freq(Hz)', 'S11(DB)', 'S21(DB)'], [[1, 2, 5], [3, 4, 6]], '略過 1 列說明、2 段數據併成一張表']);
  a.throws(() => table(file(4)), /請分成不同檔案/);
});
test('a value that was meant to be a number is never dropped', () => {
  for (const [text, why] of [['x,y\n1,0x2', /第 2 列非數字/], ['x,y\n1,2\n3,4x\n', /第 3 列非數字/], ['x,y\n1,2\n3,1e999\n', /第 3 列非數字/], ['x,y\n1,2\n3,Infinity\n', /第 3 列非數字/], ['x,y\n1,2\n3\n', /./],
    ['x\ty\n"1,500"\t"2,250"\n', /看不出是小數還是千分位/], ['x,y\n1,2\n3,4,5\n', /第 3 列有 3 欄/], ['just words\nand more\n', /找不到數據/]]) a.throws(() => table(text), why, text);
});
test('frequencies in the wrong order are put right only when nothing is lost', () => {
  const s = rows => '# GHz S RI R 50\n' + rows.join('\n') + '\n', down = read('a.s1p', s(['3 .3 0', '2 .2 0', '1 .1 0']));
  a.deepEqual([...down.net.freqHz], [1e9, 2e9, 3e9]); a.deepEqual([...down.net.data], [.1, 0, .2, 0, .3, 0]); a.match(down.note, /反過來/);
  const twice = read('a.s1p', s(['1 .1 0', '2 .2 0', '2 .2 0'])); a.equal(twice.net.freqHz.length, 2); a.equal(twice.net.mask.length, 2);
  a.throws(() => read('a.s1p', s(['1 .1 0', '1 .2 0'])), /兩筆不同/); a.throws(() => read('a.s1p', s(['1 .1 0', '3 .2 0', '2 .2 0'])), /忽大忽小/);
});
test('Touchstone 2.1, its free text and its noise rows', () => {
  const r = read('a.ts', '[Version] 2.1\n[Begin Information]\nany [text]\n[End Information]\n# GHz S RI R 50\n[Number of Ports] 2\n[Two-Port Data Order] 21_12\n[Number of Frequencies] 1\n[Number of Noise Frequencies] 1\n[Network Data]\n1 .1 0 .2 0 .3 0 .4 0\n[Noise Data]\n1 .5 .4 30 .2\n[End]\n');
  a.deepEqual([...r.net.data], [.1, 0, .3, 0, .2, 0, .4, 0]); a.match(r.note, /雜訊資料沒有使用/); a.throws(() => read('a.ts', '[Version] 3.0\n'), /2\.0 與 2\.1/);
});
