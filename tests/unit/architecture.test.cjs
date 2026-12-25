const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '../..');

// What each part may use. Calculations never depend on charts or pages; pages depend on everything below them.
const MAY_USE = {
  format: [], 'rf-visio': ['format'],
  model: ['format', 'rf-visio'],
  'rf-core': ['model'],
  parsers: ['model', 'format', 'rf-core'],
  analysis: ['model', 'rf-core'],
  calibration: ['model', 'rf-core', 'analysis'],
  'rf-tools': ['model', 'rf-core', 'parsers'],
  chart: ['model', 'format', 'analysis'],
  project: ['model', 'format', 'rf-core', 'parsers', 'analysis', 'calibration', 'rf-visio'],
  platform: ['model', 'project'],
  app: ['model', 'rf-core', 'analysis', 'chart', 'rf-visio'],
};
const files = [];
const walk = dir => { for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) { const f = `${dir}/${e.name}`; if (e.isDirectory()) walk(f); else if (f.endsWith('.ts')) files.push(f); } };
walk('packages'); walk('apps');
const source = new Map(files.map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]));
const uses = new Map(files.map(f => [f, [...source.get(f).matchAll(/\b(?:import|export)\b[^;'"]*?\bfrom ?(['"])([^'"]+)\1|\bimport\((['"])([^'"]+)\3/g)].map(m => {
  const from = m[2] ?? m[4];
  assert.ok(from.startsWith('.'), `${f} uses the outside package ${from}`);
  return path.posix.join(path.posix.dirname(f), from) + '.ts';
})]));
const part = f => f.split('/')[0] === 'packages' ? f.split('/')[1] : 'web';

test('each part uses only the parts below it', () => {
  assert.deepEqual([...new Set(files.map(part))].filter(p => p !== 'web').sort(), Object.keys(MAY_USE).sort());
  for (const [f, list] of uses) for (const d of list) {
    assert.ok(source.has(d), `${f} uses ${d}, which does not exist`);
    if (part(f) !== 'web' && part(d) !== part(f)) assert.ok(MAY_USE[part(f)].includes(part(d)), `${f} must not use ${d}`);
  }
});

test('no file uses itself through others', () => {
  const state = new Map(), stack = [];
  const visit = f => {
    state.set(f, 'open'); stack.push(f);
    for (const d of uses.get(f)) { assert.notEqual(state.get(d), 'open', [...stack.slice(stack.indexOf(d)), d].join(' > ')); if (!state.has(d)) visit(d); }
    stack.pop(); state.set(f, 'done');
  };
  for (const f of files) if (!state.has(f)) visit(f);
});

test('only pages and storage touch the browser', () => {
  for (const f of files) if (part(f) !== 'web' && part(f) !== 'platform')
    assert.doesNotMatch(source.get(f), /\b(?:document|window|indexedDB|localStorage|navigator)\s*[.(]/, f);
});
