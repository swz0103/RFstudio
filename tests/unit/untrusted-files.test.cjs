// A project or a drawing may come from anybody. What it names and writes must stay text.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const at = n => require('../../build/packages/' + n), { parseDrawing } = at('rf-visio/editor'), { parseDrawingBook } = at('rf-visio/book'), { drawingMarkup, escapeXml } = at('rf-visio/svg'), { isPlainId, emptyDrawing } = at('rf-visio/drawing');
const { packBinary, unpackProject } = at('project/binary'), { validatePlots } = at('model/plot-validation');
const html = fs.readFileSync(path.join(__dirname, '../../release/RF_Studio.html'), 'utf8');

const ODD = ['a"b', "a'b", 'a<b', 'a>b', 'a&b', 'a b', 'a`b', 'a\nb', 'a\u0000b', 'a/b', '名', 'x'.repeat(201)];
const shape = (id, x = 100, more = {}) => ({ id, kind: 'amplifier', x, y: 100, width: 60, height: 40, label: '', ...more }), wire = (id, a = 's1', b = 's2') => ({ id, from: { shapeId: a, portId: 'out' }, to: { shapeId: b, portId: 'in' } });
const drawing = (shapes, connectors = []) => ({ version: 1, shapes, connectors }), book = (d, id = 'p1') => ({ version: 2, activePageId: id, pages: [{ id, name: '頁面 1', drawing: d }] });

test('identifiers that older and present versions write are taken', () => {
  for (const id of ['mz1k2x3a-1', '3f2b8c1e-9d4a-4c11-8a55-0c1d2e3f4a5b', 'my1go1t0-12', 's1', 'side-w']) assert.ok(isPlainId(id), id);
  const d = parseDrawing(JSON.stringify(drawing([shape('s1', 100, { groupId: 'g-1/g-2' }), shape('s2', 300, { groupId: 'g-1/g-2' })], [wire('w1')])));
  assert.equal(d.shapes.length, 2); assert.equal(d.connectors.length, 1);
});
test('a drawing whose things are named with anything else is refused as a whole', () => {
  for (const id of ODD) {
    assert.ok(!isPlainId(id));
    assert.throws(() => parseDrawing(JSON.stringify(drawing([shape(id)]))), /不允許的字元/, JSON.stringify(id));
    assert.throws(() => parseDrawing(JSON.stringify(drawing([shape('s1'), shape('s2', 300)], [wire(id)]))), /不允許的字元/, JSON.stringify(id));
    assert.throws(() => parseDrawing(JSON.stringify(drawing([shape('s1', 100, { ports: [{ id, x: 0, y: .5 }], kind: 'block' })]))), /ports/i, JSON.stringify(id));
    if (id !== 'a/b') assert.throws(() => parseDrawing(JSON.stringify(drawing([shape('s1', 100, { groupId: id })]))), /group/i, JSON.stringify(id));
    assert.throws(() => parseDrawingBook(JSON.stringify(book(drawing([]), id))), /identifier/, JSON.stringify(id));
  }
  assert.throws(() => parseDrawing(JSON.stringify(drawing([shape('s1', 100, { groupId: 'a//b' })]))), /group/i);
});
test('a project that holds such a drawing or chart does not open', async () => {
  const bad = book(drawing([shape('a"b')])), blob = await packBinary([], [], null, undefined, undefined, bad);
  await assert.rejects(unpackProject(blob), /不允許的字元/);
  assert.throws(() => validatePlots([{ id: 'a"b', title: '', kind: 'xy', grid: 'z', traces: [], markers: [] }], []), /曲線圖設定錯誤/);
});
test('numbers of a drawing are numbers', () => {
  for (const key of ['x', 'y', 'width', 'height', 'rotation']) assert.throws(() => parseDrawing(JSON.stringify(drawing([shape('s1', 100, { [key]: '1" y="2' })]))), Error, key);
});
test('text of a drawing is written as text', () => {
  const said = '<b>"&\'</b>', d = parseDrawing(JSON.stringify(drawing([shape('s1', 100, { label: said, params: { value: said } }), shape('s2', 300, { mark: said })], [{ ...wire('w1'), label: said }])));
  const svg = drawingMarkup(d); assert.doesNotMatch(svg, /<b>/); assert.match(svg, /&lt;b&gt;/); assert.equal(escapeXml(said), '&lt;b&gt;&quot;&amp;&apos;&lt;/b&gt;'); assert.ok(emptyDrawing());
});
test('the page runs only the scripts it was delivered with and connects to nothing', () => {
  const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1], scripts = Array.from(html.matchAll(/<script>(.*?)<\/script>/gs), m => m[1]), allowed = /script-src ([^;]+)/.exec(policy)[1].split(' ');
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), 'the policy comes first');
  assert.equal(scripts.length, 3, 'what reads files, the formulas as they are set, and the program'); assert.deepEqual(allowed, scripts.map(s => `'sha256-${createHash('sha256').update(s).digest('base64')}'`));
  for (const rule of ["default-src 'none'", "connect-src 'none'", "base-uri 'none'", "form-action 'none'"]) assert.ok(policy.includes(rule), rule);
  assert.doesNotMatch(policy, /unsafe-eval|script-src[^;]*(unsafe-inline|https?:|\*)/);
});
test('a report keeps its numbers, and no word in it becomes a formula', () => {
  const { csvField } = at('format/csv');
  for (const v of ['-3.125', '1e-9', '+5', ' 12 ', '0', -4.5, 'S21', '不合格', '']) assert.equal(csvField(v), String(v));
  for (const v of ['=1+1', '+a', '-a', '@a', ' =a', '\t=a', '=a"b', '=a,b']) assert.match(csvField(v), /^"'/, v);
  assert.equal(csvField('a,b'), '"a,b"'); assert.equal(csvField('a"b'), '"a""b"'); assert.equal(csvField('a\rb'), '"a\rb"');
});
