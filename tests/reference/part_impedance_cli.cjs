/** What the product reads from the file of a part, for reference_part_impedance.py. Input: files with their text, how each was mounted, and whether its line is taken off. */
const fs = require('node:fs'), root = '../../build/packages/';
const { parseTouchstone } = require(root + 'parsers/touchstone'), { mounting, componentImpedance, componentModel, partPassivity } = require(root + 'rf-core/component-model');
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map(({ name, text, as, line }) => {
  const net = parseTouchstone(name, text), found = mounting(net), lead = line ? mounting(net, as).lead : 0, z = Array.from(net.freqHz, (_, k) => { const v = componentImpedance(net, k, as, lead); return v && [v.re, v.im]; });
  let model; try { const m = componentModel(net, as, lead); model = { kind: m.kind, value: m.value, parasitic: m.parasitic }; } catch { /* Not every file is a coil or a capacitor. */ }
  return { found, lead, z, model, passive: partPassivity(net) };
})));
