/** A match with measured parts as the product computes it, for reference_measured_parts.py. */
const fs = require('node:fs'), root = '../../build/packages/';
const { parseTouchstone } = require(root + 'parsers/touchstone'), { synthesizeTwoSectionMatch } = require(root + 'rf-core/l-match'), m = require(root + 'rf-tools/measured-part'), { mounting } = require(root + 'rf-core/component-model');
const { series, shunt, load, hz, z0, mid, at, gain } = JSON.parse(fs.readFileSync(0, 'utf8')), read = p => parseTouchstone(p, fs.readFileSync(p, 'utf8'));
const files = { series: read(series), shunt: read(shunt) }, part = net => ({ net, ...mounting(net) }), none = undefined;
const matches = synthesizeTwoSectionMatch(z0, load, hz, mid).map(q => ({ q, results: [[part(files.series), none, none, none], [none, part(files.shunt), none, none], [none, none, part(files.series), part(files.shunt)]].map(p => at.map(f => m.matchWithParts(q, p, load, f, z0))) }));
process.stdout.write(JSON.stringify({ mounts: [mounting(files.series).mount, mounting(files.shunt).mount], matches, gains: gain.map(f => m.gainAt(files.series, f)) }));
