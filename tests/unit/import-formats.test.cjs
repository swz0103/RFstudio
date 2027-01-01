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
  a.deepEqual(table('f,a,note\n1,2,ok\n3,4,ok\n'), [...plain, '']);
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
  a.deepEqual([...r.net.data], [.1, 0, .3, 0, .2, 0, .4, 0]); a.doesNotMatch(r.note ?? '', /雜訊/); a.throws(() => read('a.ts', '[Version] 3.0\n'), /2\.0 與 2\.1/);
});
const citi = (vars, data, body, list = 'VAR_LIST_BEGIN\n1e9\n2e9\nVAR_LIST_END\n') => `CITIFILE A.01.00\n#NA VERSION X\n${vars}\n${data}\n${list}${body.map(b => `BEGIN\n${b}\nEND\n`).join('')}`;
test('CITI files of network analyzers give the S-parameters of scikit-rf', () => {
  for (const [key, { text, f, re, im }] of Object.entries(JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/import-skrf/citi.json'))))) {
    const { net, table, note } = read(key + '.cti', text), x = re.flat(2), y = im.flat(2);
    a.equal(table, undefined); a.deepEqual([...net.freqHz], f); a.equal(net.ports ** 2 * f.length, x.length); x.forEach((v, i) => a.ok(Math.hypot(net.data[2 * i] - v, net.data[2 * i + 1] - y[i]) < 1e-14, key)); a.match(note, /當作 50 Ω/);
  }
  const seg = read('a.dat', citi('VAR FREQ MAG 3', 'DATA S11 RI\nDATA PORTZ[1] RI', ['.1,0\n.2,0\n.3,.4', '75,0\n75,0\n75,0'], 'SEG_LIST_BEGIN\nSEG 1000000000 3000000000 3\nSEG_LIST_END\n'));
  a.deepEqual([...seg.net.freqHz], [1e9, 2e9, 3e9]); a.deepEqual(seg.net.z0, [{ re: 75, im: 0 }]); a.equal(seg.note, undefined, 'nothing had to be assumed');
  a.deepEqual([...read('down.cti', citi('VAR FREQ MAG 2', 'DATA S[1,1] RI', ['.2,0\n.1,0'], 'VAR_LIST_BEGIN\n2e9\n1e9\nVAR_LIST_END\n')).net.data], [.1, 0, .2, 0]);
});
test('a CITI file that is not a whole set of S-parameters is a table with its frequency, or is refused with the reason', () => {
  const part = read('a.cti', citi('VAR FREQ MAG 2', 'DATA S[2,1] DBANGLE\nDATA K MAG', ['-3,10\n-4,20', '1.1\n1.2']));
  a.deepEqual([part.table.columns, part.table.rows, part.note], [['頻率 (Hz)', 'S[2,1] (dB)', 'S[2,1] 相位 (deg)', 'K'], [[1e9, -3, 10, 1.1], [2e9, -4, 20, 1.2]], 'S 參數不齊，當成一般表格']);
  for (const [text, why] of [[citi('VAR FREQ MAG 2\nVAR POWER MAG 2', 'DATA S[1,1] RI', ['.1,0\n.2,0']), /還掃描了 POWER/], [citi('VAR FREQ MAG 2', 'DATA S[1,1] RI', ['.1,0']), /有 1 點，應該是 2 點/], [citi('VAR FREQ MAG 2', 'DATA S[1,1] RI', ['.1,0\n.2,0\n.3,0']), /格式或點數不符/],
    [citi('VAR FREQ MAG 2', 'DATA S[1,1] RI', []), /不完整/], [citi('VAR FREQ MAG 2', 'DATA S[1,1] RI', ['.1,0\nx,0']), /第 \d+ 列：「x」不是數字/], [citi('VAR FREQ MAG 2', 'DATA S[1,1] XY', ['.1,0\n.2,0']), /看不懂的數值格式「XY」/], [citi('VAR FREQ MAG 2', 'DATA S[1,1] RI', ['.1,0\n.2,0']) + 'CITIFILE A.01.00\n', /多份 CITI/]])
    a.throws(() => read('a.cti', text), why);
});
test('a reading outside the range of the instrument is left blank and counted', () => {
  a.deepEqual(table('f,p\n1,2\n2,OVER\n3,5\n'), [['f', 'p'], [[1, 2], [2, null], [3, 5]], '1 格超出儀器範圍，留空']); a.throws(() => table('f,p\n1,2\n2,9OVER\n3,5\n'), /非數字/);
});
test('a sheet with a title, units or empty columns is read like a text file, and a plain one as before', () => {
  const { sheetTable } = require('../../build/packages/parsers/xlsx');
  a.deepEqual(sheetTable([['f', 'a'], ['1', '2']]), { table: { sourceId: '', columns: ['f', 'a'], rows: [[1, 2]] }, note: '' });
  const titled = sheetTable([['2026 測試報告'], [], [null, 'f', '註', 'a'], [null, 'GHz', null, 'dB'], [null, '1', '好 "x"', '2'], [null, '3', '壞', null]]);
  a.deepEqual([titled.table.columns, titled.table.rows, titled.note], [['f (GHz)', 'a (dB)'], [[1, 2], [3, null]], '略過 1 列說明']); a.deepEqual(titled.table.texts[0].values, ['好 "x"', '壞']);
  a.throws(() => sheetTable([['f', 'a'], ['1', '2x'], ['2', '3']], 4), /第 5 列非數字/);
});
test('an old Excel file is named as what it is', () => a.throws(() => read('a.xls', [0xd0, 0xcf, 0x11, 0xe0, 1, 2]), /另存成 .xlsx/));
