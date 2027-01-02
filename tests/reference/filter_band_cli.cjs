const fs = require('node:fs'), root = '../../build/packages/';
const { parseTouchstone } = require(root + 'parsers/touchstone'), { filterMetrics } = require(root + 'rf-tools/filter-metrics'), { bentAt, levels } = require(root + 'rf-tools/curve');
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map(({ text, flat, outer, at }) => {
  try { const n = parseTouchstone('f.s2p', text), c = levels(n, 1, 0); return { ...filterMetrics(n, { flat: flat ?? undefined, outer: !!outer }), between: (at ?? []).map(f => bentAt(c, f) ?? null) }; } catch (e) { return { error: String(e.message) }; }
})));
