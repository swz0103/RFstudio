const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { parseTouchstone } = require('../../build/packages/parsers/touchstone'), { switchCheck } = require('../../build/packages/calibration/switch-check'), { runCalibration } = require('../../build/packages/calibration/workflow');
const read = f => parseTouchstone(f, fs.readFileSync(path.join(__dirname, '../fixtures/measured', f), 'utf8'), f);
const pcb = n => read('pcb-sma-multiline/' + n), board = n => read('pcb-15mm-trl/' + n);

const say = (lines, ...g) => switchCheck([{ lines, ...(g.length ? { gammas: g } : {}) }]);

test('measured lines tell whether their switch terms are right, swapped or used twice', () => {
  const g = ['Gamma_12.s1p', 'Gamma_21.s1p'].map(pcb), all = ['0_0', '2_5', '10_0', '15_0'].map(n => pcb(`line_${n}mm.s2p`));
  // Every choice of two or more lines.
  for (let pick = 1; pick < 16; pick++) { const lines = all.filter((_, i) => pick >> i & 1); if (lines.length < 2) continue; assert.equal(say(lines, ...g).verdict, 'fine'); assert.equal(say(lines, g[1], g[0]).verdict, 'swapped'); }
  // A better matched analyzer: the swapped files still show.
  const lines = [board('thru.s2p'), board('line_15mm.s2p')], b = [board('sw_reverse.s1p'), board('sw_forward.s1p')];
  assert.ok(say(lines, ...b).spread < 1e-4); assert.equal(say(lines, ...b).verdict, 'fine'); assert.equal(say(lines, b[1], b[0]).verdict, 'swapped');
});
test('readings that are already corrected are noticed when switch terms are used on them again', () => {
  const g = ['Gamma_12.s1p', 'Gamma_21.s1p'].map(pcb), { unterminateMultiport } = require('../../build/packages/calibration/multiport'), { sampleScattering } = require('../../build/packages/rf-core/network-matrix');
  const clean = ['0_0', '2_5', '10_0'].map(n => { const q = pcb(`line_${n}mm.s2p`), data = new Float64Array(q.data.length);
    for (let i = 0; i < q.freqHz.length; i++) unterminateMultiport(sampleScattering(q, i).value, g.map(t => sampleScattering(t, i).value[0][0])).flat().forEach((v, k) => { data[i * 8 + 2 * k] = v.re; data[i * 8 + 2 * k + 1] = v.im });
    return { ...q, data } });
  assert.ok(say(clean).spread < .3 * say(['0_0', '2_5', '10_0'].map(n => pcb(`line_${n}mm.s2p`))).spread, 'the correction itself works'); assert.equal(say(clean, ...g).verdict, 'worse');
});
test('without switch terms the lines are measured, not judged', () => {
  // Readings without their switch terms and readings that were corrected by the analyzer: the numbers overlap, so neither is called wrong.
  for (const lines of [['line_0_0mm.s2p', 'line_2_5mm.s2p'].map(pcb), ['wafer-lines/Cascade_line_0450u.s2p', 'wafer-lines/Cascade_line_1800u.s2p'].map(read)]) { const q = say(lines); assert.equal(q.verdict, undefined); assert.ok(q.spread > 1e-4 && q.spread < .05) }
});
test('a line calibration carries the finding', async () => {
  const all = n => ({ network: n, ports: [0, 1] }), one = (n, p) => ({ network: n, ports: [p] }), short = pcb('short_0_0mm.s2p'), g = [one(pcb('Gamma_12.s1p'), 0), one(pcb('Gamma_21.s1p'), 0)];
  const job = { method: 'trl', dut: all(pcb('line_10_0mm.s2p')), lines: [0, 2.5].map(mm => ({ lengthM: mm / 1e3, picks: [all(pcb(`line_${mm ? '2_5' : '0_0'}mm.s2p`))] })), reflect: [[one(short, 0), one(short, 1)]], reflectKind: 'short', plane: 'thru-midpoint' };
  const without = (await runCalibration(job)).switching; assert.equal(without.verdict, undefined); assert.ok(without.spread > .003 && without.spread < .03); assert.equal((await runCalibration({ ...job, switches: g })).switching.verdict, 'fine'); assert.equal((await runCalibration({ ...job, switches: [g[1], g[0]] })).switching.verdict, 'swapped');
});
