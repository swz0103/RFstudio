const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const folder = path.join(__dirname, '../../docs/literature'), files = fs.readdirSync(folder).filter(n => n.endsWith('.jsonl')), families = JSON.stringify(require('../fixtures/algorithm-evidence-inventory.json')).matchAll(/"family":"([^"]+)"/g), known = new Set(Array.from(families, m => m[1]));
const READ = ['full', 'abstract', 'title'], VERDICT = ['in use', 'adopt', 'test', 'not better', 'not applicable', 'background'], TEXT = ['ref', 'title', 'authors', 'method', 'differs', 'verdict', 'why'];

test('every register of literature holds at least a hundred works, each judged for itself', () => {
  assert.ok(files.length);
  for (const name of files) {
    const family = name.slice(0, -6), rows = fs.readFileSync(path.join(folder, name), 'utf8').trim().split('\n').map(l => JSON.parse(l)), refs = new Set(), said = new Set(); assert.ok(known.has(family), family); assert.ok(rows.length >= 100, `${family} ${rows.length}`);
    for (const r of rows) {
      const where = `${family} ${r.ref}`; for (const k of TEXT) assert.ok(typeof r[k] === 'string' && r[k].trim(), `${where}: ${k}`); assert.ok(Number.isInteger(r.year) && r.year > 1700, where); assert.ok(READ.includes(r.read) && VERDICT.includes(r.verdict), where);
      const ref = r.ref.toLowerCase().replace(/[^a-z0-9]/g, ''); assert.ok(!refs.has(ref), `${where} twice`); refs.add(ref); assert.ok(r.method.length >= 25 && !said.has(r.method), `${where}: a sentence of its own`); said.add(r.method);
      if (r.verdict === 'not better') assert.match(r.why, /\d/, `${where}: needs a number`);
    }
  }
});
test('the table names what each register holds', () => {
  const table = fs.readFileSync(path.join(folder, 'README.md'), 'utf8');
  for (const family of known) { const row = table.split('\n').find(l => l.startsWith(`| [${family}]`) || l.startsWith(`| ${family} |`)); assert.ok(row, family); if (files.includes(family + '.jsonl')) assert.equal(Number(row.split('|')[2]), fs.readFileSync(path.join(folder, family + '.jsonl'), 'utf8').trim().split('\n').length, family); else assert.match(row, /還沒完成/); }
});
