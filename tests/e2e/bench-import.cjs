// What comes in and goes out of the product: damaged and odd files, old workspaces, all charts at once, and the chart under the mouse.
// Run after `npm run build`: node tests/e2e/bench-import.cjs
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');
const { details } = require('./product.cjs');
const { engine, kind, boxOf } = require('../support/browser.cjs');

const root = path.resolve(__dirname, '../..'), url = pathToFileURL(process.env.RF_BENCH_HTML || path.join(root, 'release/RF_Studio.html')).href, pass = n => console.log('PASS', n), sha = b => crypto.createHash('sha256').update(b).digest('hex');
const crc = b => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c & 1 ? c >>> 1 ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
/** A zip written here, so the reader is not checked against its own writer. `lie` puts a wrong checksum on the first entry. */
const zip = (entries, lie = false) => {
  const parts = [], dir = []; let at = 0;
  entries.forEach(([name, text], i) => {
    const n = Buffer.from(name), raw = Buffer.from(text), data = zlib.deflateRawSync(raw), sum = lie && !i ? crc(raw) ^ 1 : crc(raw), h = Buffer.alloc(30), d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(sum, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(8, 10); d.writeUInt32LE(sum, 16); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(raw.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    parts.push(h, n, data); dir.push(d, n); at += 30 + n.length + data.length;
  });
  const cd = Buffer.concat(dir), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, cd, end]);
};
/** Entries of a zip, each checked against its checksum. */
const unzip = b => { const out = {}; let p = b.readUInt32LE(b.length - 6); for (let n = b.readUInt16LE(b.length - 12); n--;) { const size = b.readUInt32LE(p + 20), len = b.readUInt16LE(p + 28), name = b.subarray(p + 46, p + 46 + len).toString(), at = b.readUInt32LE(p + 42), from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(from, from + size), data = b.readUInt16LE(p + 10) ? zlib.inflateRawSync(raw) : raw; assert.equal(crc(data), b.readUInt32LE(p + 16), name); out[name] = data; p += 46 + len + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32); } return out; };
const S = 'http://schemas.openxmlformats.org', sheet = rows => `<?xml version="1.0"?><worksheet xmlns="${S}/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`, line = (n, a, b) => `<row r="${n}"><c r="A${n}"${isNaN(a) ? ' t="inlineStr"><is><t>' + a + '</t></is>' : '><v>' + a + '</v>'}</c><c r="B${n}"${isNaN(b) ? ' t="inlineStr"><is><t>' + b + '</t></is>' : '><v>' + b + '</v>'}</c></row>`;
const book = (rows, lie) => zip([['[Content_Types].xml', `<Types xmlns="${S}/package/2006/content-types"/>`], ['xl/workbook.xml', `<workbook xmlns="${S}/spreadsheetml/2006/main" xmlns:r="${S}/officeDocument/2006/relationships"><sheets><sheet name="量測" sheetId="1" r:id="rId1"/></sheets></workbook>`], ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${S}/package/2006/relationships"><Relationship Id="rId1" Type="${S}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`], ['xl/worksheets/sheet1.xml', sheet(rows)]], lie);

(async () => {
  const b = await engine.launch(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(); p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true }), nav = n => p.locator('.b-nav').getByText(n, { exact: true }).click(), file = (name, buffer) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) });
  const send = async (id, files, text) => { await p.evaluate(() => { document.getElementById('status').textContent = ''; }); await p.locator(id).setInputFiles(files); if (text) { await p.waitForFunction(t => document.getElementById('status').textContent.includes(t), text); await p.waitForFunction(() => !document.getElementById('bench').inert); } };
  const names = async () => { await nav('曲線圖'); return p.locator('.b-chart .b-file-name').allTextContents(); }, down = async click => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  const charts = () => p.locator('.w-stat .b-tab[data-k^="p:"]').evaluateAll(a => a.map(e => e.textContent)), fresh = async () => { await p.goto('about:blank'); await p.goto(url); await p.locator('#bench').waitFor(); };
  /** Pieces of every drawn curve: a gap in the data must lift the pen. */
  const pieces = () => p.locator('.w-win .b-canvas [data-plot-curve] path:not([data-legend] *)').evaluateAll(a => a.map(e => (e.getAttribute('d').match(/M/g) ?? []).length)), svg = () => p.locator('.w-win .b-canvas > svg').evaluate(e => e.outerHTML);
  await fresh();

  const head = line(1, 'x', 'y') + line(2, 1, 2);
  for (const [name, data] of [['gap.xlsx', book(head + line(3, 2, 3) + line(5, 4, 4) + line(6, 5, 3))], ['gap.csv', 'x,y\n1,2\n2,3\n\n4,4\n5,3\n']]) {
    await fresh(); await send('#file', file(name, data), '已匯入'); await nav('曲線圖'); await button('y', p.locator('.b-chart .b-params')).click(); await p.locator('.w-win .b-canvas > svg').waitFor(); assert.deepEqual(await pieces(), [2], name + ': the empty row stays a gap');
  }
  const kept = await names(); assert.equal(kept.length, 1);
  await send('#file', file('crc.xlsx', book(head, true)), 'CRC'); await send('#file', file('twice.xlsx', book(head.replace('</row><row r="2">', '</row><row r="2"><c r="A2"><v>9</v></c>'))), '重複儲存格'); await send('#file', file('bad.csv', 'x,y\n1,0x2'), '非數字'); assert.deepEqual(await names(), kept, 'nothing of a refused file remains');
  await send('#file', [file('good.csv', 'x,y\n1,5\n2,6\n'), file('broken.s2p', '# GHz S RI R 50\n1 2 3\n')], '匯入失敗'); assert.deepEqual(await names(), kept, 'a batch is taken as a whole or not at all');
  await send('#file', file('good.csv', 'x,y\n1,5\n2,6\n'), '已匯入'); await send('#file', file('good.csv', 'x,y\n1,5\n2,6\n'), '已匯入'); assert.equal((await names()).length, 2, 'the same file is kept once'); await send('#file', file('good.s1p', 'x,y\n1,5\n2,6\n'), '不同副檔名'); assert.equal((await names()).length, 2);
  await send('#file', { name: 'two.xlsx', mimeType: 'application/octet-stream', buffer: fs.readFileSync(path.join(root, 'tests/fixtures/alpha04.xlsx')) }, '已匯入'); assert.equal((await names()).length, 3);
  await fresh(); await send('#file', file('網路分析儀.csv', '!CSV A.01\r\nBEGIN CH1_DATA\r\nFreq(Hz),S11(DB)\r\n1,-2\r\n3,-4\r\nEND\r\n'), '略過 1 列說明'); await send('#file', file('z.s1p', '# GHz Z RI R 50\n1 1 0\n'), 'Z 參數已換成 S 參數（50 Ω）');
  assert.deepEqual(await names(), ['網路分析儀', 'z']); await send('#file', file('two.csv', 'f,a\nGHz,dB\n1,2\n\nf,b\n5,6\n'), '請分成不同檔案'); assert.equal((await names()).length, 2);
  pass('gaps stay gaps; damaged, contradictory and repeated files change nothing');

  // A workbook as people make them: a title, a formula with its stored result, a fault, a cell that is true.
  const cell = (at, v, more = '') => `<c r="${at}"${more}>${v}</c>`, formula = (n, v, kind = '') => `<row r="${n}">${cell('A' + n, `<v>${n}</v>`)}${cell('B' + n, `<f>A${n}*2</f>${v}`, kind)}${cell('C' + n, '<v>1</v>', ' t="b"')}</row>`, headed = `<row r="1">${cell('A1', '<is><t>測試報告</t></is>', ' t="inlineStr"')}</row><row r="2">${['f', 'p', 'ok'].map((t, i) => cell('ABC'[i] + 2, `<is><t>${t}</t></is>`, ' t="inlineStr"')).join('')}</row>`;
  await fresh(); await send('#file', file('公式.xlsx', book(headed + formula(3, '<v>6</v>') + formula(4, '<v>#DIV/0!</v>', ' t="e"') + formula(5, '<v>10</v>'))), '略過 1 列說明、3 個公式用 Excel 存下的結果、1 個錯誤值留空'); assert.deepEqual(await names(), ['公式']);
  await send('#file', file('空.xlsx', book(headed + formula(3, ''))), '「量測」的 B3 是公式，但檔案裡沒有存下結果'); await send('#file', file('vna.cti', 'CITIFILE A.01.00\nVAR FREQ MAG 2\nDATA S[1,1] RI\nVAR_LIST_BEGIN\n1e9\n2e9\nVAR_LIST_END\nBEGIN\n.1,.2\n.3,.4\nEND\n'), '當作 50 Ω'); assert.deepEqual(await names(), ['公式', 'vna']);
  pass('a workbook with a title and formulas, and a CITI file, are read and say what was taken');

  // The project file, taken apart without the product.
  const raw = '# GHz S RI R 50\n1 .1 .2 .7 .1 .7 .1 .1 0\n2 .2 .1 .6 .2 .6 .2 .2 0\n3 .3 0 .5 .3 .5 .3 .3 0\n'; await fresh(); await send('#file', file('原始.s2p', raw), '已匯入'); await p.evaluate(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  await nav('曲線圖'); await details(p); const props = p.locator('.b-chart .b-props'), tab = n => props.locator('.b-props-head').getByText(n, { exact: true }).click(); await tab('標記'); await button('標最低點').click();
  const saved = (await down(() => p.keyboard.press('Control+s'))).data, size = saved.readUInt32LE(8), manifest = saved.subarray(76, 76 + size), meta = JSON.parse(manifest); assert.equal(saved.subarray(0, 8).toString(), 'RFSBIN01'); assert.equal(saved.subarray(12, 76).toString(), sha(manifest)); assert.equal(saved.subarray(76 + size).toString(), raw, 'the measured file is inside, byte for byte'); assert.equal(meta.sources[0].id, sha(Buffer.from(raw))); assert.equal(meta.plots[0].markers[0].index, 2);
  const before = await svg(); for (const at of [80, saved.length - 1]) { const bad = Buffer.from(saved); bad[at] ^= 1; await send('#project', file('damaged.rfproject', bad), '失敗'); assert.equal(await svg(), before); }
  await fresh(); await send('#file', [file('a.rfproject', saved), file('good.csv', 'x,y\n1,5\n2,6\n')], '專案檔請單獨開啟'); assert.equal((await names()).length, 0); await send('#file', file('a.rfproject', saved), '已開啟 a.rfproject'); assert.deepEqual(await names(), ['原始'], 'a project picked as data is opened, not read as numbers'); await send('#file', file('good.csv', 'x,y\n1,5\n2,6\n'), '已匯入');
  pass('a project file holds the original bytes and is refused when one bit is wrong');

  // Workspaces of V0.49.
  const old = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/alpha23-v49-rf.json'))), text = JSON.stringify(old); const made = await down(() => p.locator('#legacy').setInputFiles(file('old.rfplot.json', text))), moved = JSON.parse(made.data); assert.equal(made.name, 'RF_Studio_Migrated.rfproject'); assert.equal((await charts()).length, 1, 'migration leaves the open project alone');
  assert.deepEqual(moved.plots.map(q => q.kind).sort(), ['polar', 'smith', 'xy']); const first = old.data[0].sheets[0], rf = moved.sources.find(s => s.name.endsWith('.s2p')), rows = Buffer.from(rf.bytes).toString().split(/\r?\n/).filter(l => /^\s*[-\d.]/.test(l)).map(l => l.trim().split(/\s+/).map(Number)); assert.equal(sha(Buffer.from(rf.bytes)), rf.id);
  assert.deepEqual(rows, first.rows.map(r => [r[0], ...['S11', 'S21', 'S12', 'S22'].flatMap(k => { const i = first.cols.indexOf(k + ' (Real)'); return [r[i], r[i + 1]]; })])); assert.equal(moved.plots.flatMap(q => q.markers).length, Object.values(old.stores).reduce((n, s) => n + s.markers.length, 0));
  await send('#project', file('moved.rfproject', made.data)); await p.locator('#unsavedWorkspaceDialog [data-action=discard]').click(); await p.waitForFunction(() => document.getElementById('status').textContent.includes('檔案沒有損壞')); assert.equal((await charts()).length, 3); assert.deepEqual((await names()).sort(), ['asymmetric S11 dB（舊專案重建）', 'asymmetric 表格（舊專案重建）', 'asymmetric（舊專案重建）'].sort(), 'the files keep the name the person gave them'); await button('四格').click(); await p.waitForFunction(() => document.querySelectorAll('.w-win .b-canvas > svg').length === 3);
  const wrong = structuredClone(old); wrong.stores.smith.markers[0].f = 1.5e9; await send('#legacy', file('wrong.json', JSON.stringify(wrong)), '遷移失敗'); assert.equal((await charts()).length, 3); pass('a V0.49 workspace arrives with its numbers, charts and markers; an inconsistent one is refused');

  // All charts in one archive.
  await details(p); await tab('檔案'); await props.getByLabel('檔案格式', { exact: true }).selectOption('png'); const all = unzip((await down(() => button('全部 3 張', props).click())).data); assert.equal(Object.keys(all).length, 3); for (const [n, d] of Object.entries(all)) { assert.match(n, /\.png$/); assert.equal(d.readUInt32BE(16), 2008, 'the same width for every chart'); }
  await props.getByLabel('檔案格式', { exact: true }).selectOption('svg'); for (const d of Object.values(unzip((await down(() => button('全部 3 張', props).click())).data))) assert.match(d.toString(), /<svg [^>]*width="85mm"/); pass('all charts are written into one archive');

  // The chart under the mouse.
  await fresh(); await send('#file', file('原始.s2p', raw), '已匯入'); await nav('曲線圖'); const canvas = p.locator('.w-win .b-canvas > svg'), start = await svg(), box = await canvas.boundingBox(), move = (x, y) => p.mouse.move(box.x + box.width * x, box.y + box.height * y), undo = async () => { await button('復原').click(); assert.equal(await svg(), start, 'one step back'); };
  await move(.5, .5); await p.mouse.wheel(0, -300); await p.waitForFunction(s => document.querySelector('.w-win .b-canvas > svg').outerHTML !== s, start); await undo();
  await button('框選放大').click(); await move(.4, .4); await p.mouse.down(); await move(.6, .6); assert.equal(await canvas.locator('> rect[fill-opacity]').count(), 1); await p.mouse.up(); await p.waitForFunction(() => document.querySelector('.w-win .b-canvas > svg > rect[fill-opacity]') === null); await button('框選放大').click(); const near = await svg(); assert.notEqual(near, start); await button('看全部').click(); assert.notEqual(await svg(), near); await button('復原').click(); assert.equal(await svg(), near); await undo();
  const key = p.locator('.w-win [data-legend]'), place = await boxOf(key), way = place.x + place.width / 2 > box.x + box.width / 2 ? -1 : 1, hold = async () => { await p.mouse.move(place.x + 20, place.y + place.height / 2); await p.mouse.down(); await p.mouse.move(place.x + 20 + way * 100, place.y + 90, { steps: 4 }); const now = await boxOf(key); assert.ok((now.x - place.x) * way > 60, 'the legend follows the pointer'); };
  await p.evaluate(() => addEventListener('pointerdown', e => { window.pointer = e.pointerId; }, true)); await hold(); await key.dispatchEvent('pointercancel', { pointerId: await p.evaluate(() => window.pointer), bubbles: true }); await p.mouse.up(); assert.ok(Math.abs((await boxOf(key)).x - place.x) < 1, 'a drag that is broken off changes nothing');
  // Where the legend stands in the frame, on the screen and in the file.
  const stands = text => p.evaluate(text => { const holder = document.createElement('div'); if (text) { holder.innerHTML = text; document.body.append(holder); } const e = text ? holder.firstElementChild : document.querySelector('.w-win .b-canvas > svg'), g = e.querySelector('[data-legend]'), [, x, y] = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(g.getAttribute('transform')).map(Number), f = e.querySelector('clipPath[id^="plot-clip"] rect'), n = k => Number(f.getAttribute(k)), w = Number(g.dataset.lw), h = Number(g.dataset.lh); holder.remove(); return [y + h <= n('y') ? 'above' : (y - n('y')) / (n('height') - h), y + h <= n('y') ? 0 : (x - n('x')) / (n('width') - w)]; }, text);
  const both = async () => { const seen = await stands(), written = await stands((await down(() => p.keyboard.press('Control+g'))).data.toString()); assert.equal(typeof written[0], typeof seen[0], 'above the frame in both or in neither'); if (seen[0] !== 'above') assert.ok(seen.every((v, i) => Math.abs(v - written[i]) < .02), `the file has the legend where the screen shows it: ${seen} ${written}`); return seen; };
  await both(); await hold(); await p.mouse.up(); await p.waitForFunction(s => document.querySelector('.w-win .b-canvas > svg').outerHTML !== s, start); assert.ok(((await boxOf(key)).x - place.x) * way > 60); assert.notEqual((await both())[0], 'above'); await undo();
  pass('wheel, box and legend act on the chart, each as one step to undo');
  assert.deepEqual(errors, []); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
