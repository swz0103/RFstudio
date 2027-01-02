/** What the product reads from the file of a resonator, for reference_resonance.py. Input: files with their text, and for each the band in hertz and the terms to fit, when they are not left to the product. */
const fs = require('node:fs'), root = '../../build/packages/';
const { parseTouchstone } = require(root + 'parsers/touchstone'), { resonance } = require(root + 'analysis/resonance');
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map(({ name, text, range, terms }) => {
  try { const { at, ...r } = resonance(parseTouchstone(name, text), range ?? undefined, terms ?? 'auto'); return r; } catch (e) { return { error: String(e.message) }; }
})));
