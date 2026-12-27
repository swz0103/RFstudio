const test = require('node:test'), assert = require('node:assert/strict');
const { Emf, dashed } = require('../../build/packages/format/emf.js');
const line = (...p) => ({ from: { x: p[0], y: p[1] }, to: p.slice(2).reduce((a, _, i, all) => i % 2 ? a : [...a, { p: { x: all[i], y: all[i + 1] } }], []), closed: false });
const read = b => { const v = new DataView(b.buffer, b.byteOffset, b.length), out = []; for (let at = 0; at < b.length;) { const type = v.getUint32(at, true), size = v.getUint32(at + 4, true); assert.ok(size >= 8 && size % 4 === 0); out.push({ type, at, size }); at += size; } return { v, out }; };
test('a metafile is a whole chain of records of the stated size', () => {
  const e = new Emf(8500, 6400); e.fill([{ ...line(0, 0, 100, 0, 100, 100), closed: true }], [255, 0, 0]); e.stroke([line(0, 0, 500, 700)], { color: [1, 2, 3], width: 35, cap: 'butt', join: 'round' });
  e.text({ text: '頻率 A', at: { x: 10, y: 20 }, steps: [100, 100, 30.4, 60.4], size: 100, font: 'Arial', weight: 400, italic: false, color: [0, 0, 0], turn: 90 }); e.image(0, 0, 10, 10, 1, 1, Uint8Array.of(0, 0, 255, 128));
  const b = e.bytes(), { v, out } = read(b); assert.equal(v.getUint32(40, true), 0x464d4520); assert.equal(v.getUint32(48, true), b.length); assert.equal(v.getUint32(52, true), out.length); assert.equal(v.getInt32(32, true), 8500); assert.equal(v.getInt32(36, true), 6400);
  assert.equal(out[0].type, 1); assert.equal(out.at(-1).type, 14); const pen = out.find(r => r.type === 95), words = out.find(r => r.type === 84), face = out.find(r => r.type === 82), dib = out.find(r => r.type === 81);
  assert.equal(v.getUint32(pen.at + 32, true), 35); assert.equal(v.getUint32(pen.at + 40, true), 0x030201); assert.equal(v.getInt32(face.at + 12 + 8, true), 900);
  const n = v.getUint32(words.at + 44, true), off = v.getUint32(words.at + 48, true), dx = v.getUint32(words.at + 72, true); assert.equal(n, 4); assert.equal(String.fromCharCode(...Array.from({ length: n }, (_, i) => v.getUint16(words.at + off + i * 2, true))), '頻率 A'); assert.deepEqual(Array.from({ length: n }, (_, i) => v.getUint32(words.at + dx + i * 4, true)), [100, 100, 30, 61]);
  assert.deepEqual([...b.subarray(dib.at + 120, dib.at + 123)], [255, 127, 127], 'a see-through dot lies on white');
});
test('dashes are cut along the line and go on round corners', () => {
  const d = dashed([line(0, 0, 10, 0, 10, 10)], [6, 3]); assert.deepEqual(d.map(f => [f.from, ...f.to.map(s => s.p)]), [[{ x: 0, y: 0 }, { x: 6, y: 0 }], [{ x: 9, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }], [{ x: 10, y: 8 }, { x: 10, y: 10 }]]);
  assert.equal(dashed([line(0, 0, 10, 0)], [0, 0]).length, 1);
});
test('impossible sizes and places are refused', () => { assert.throws(() => new Emf(NaN, 1)); const e = new Emf(10, 10); assert.throws(() => e.stroke([line(0, 0, Infinity, 1)], { color: [0, 0, 0], width: 1, cap: 'butt', join: 'miter' })); });
