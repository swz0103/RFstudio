const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { parseTouchstone } = require('../../build/packages/parsers/touchstone'), { switchSpread, switchVerdict } = require('../../build/packages/calibration/switch-check'), { runCalibration } = require('../../build/packages/calibration/workflow');
const read = f => parseTouchstone(f, fs.readFileSync(path.join(__dirname, '../fixtures/measured', f), 'utf8'), f);
const pcb = n => read('pcb-sma-multiline/' + n), board = n => read('pcb-15mm-trl/' + n);

test('measured lines tell whether their switch terms are right, missing or swapped', () => {
  for (const [lines, back, forward] of [[['line_0_0mm.s2p', 'line_2_5mm.s2p'].map(pcb), pcb('Gamma_12.s1p'), pcb('Gamma_21.s1p')], [['0_0', '2_5', '10_0', '15_0'].map(n => pcb(`line_${n}mm.s2p`)), pcb('Gamma_12.s1p'), pcb('Gamma_21.s1p')]]) {
    const say = (...g) => switchVerdict([switchSpread(lines, g.length ? g : undefined)]).verdict;
    assert.equal(say(back, forward), 'fine'); assert.equal(say(), 'missing'); assert.equal(say(forward, back), 'swapped');
  }
  // A better matched analyzer: nothing needs saying without the files, but swapped ones still show.
  const lines = [board('thru.s2p'), board('line_15mm.s2p')], g = [board('sw_reverse.s1p'), board('sw_forward.s1p')];
  assert.ok(switchSpread(lines, g).given < 2e-4); assert.equal(switchVerdict([switchSpread(lines, [g[1], g[0]])]).verdict, 'swapped');
});
test('files that are already corrected are left alone, and corrected twice is noticed', () => {
  const lines = ['wafer-lines/Cascade_line_0450u.s2p', 'wafer-lines/Cascade_line_1800u.s2p'].map(read); assert.equal(switchVerdict([switchSpread(lines)]).verdict, 'fine');
  assert.equal(switchVerdict([{ none: .001, given: .02, swapped: .02 }]).verdict, 'worse');
});
test('a line calibration carries the finding', async () => {
  const all = n => ({ network: n, ports: [0, 1] }), one = (n, p) => ({ network: n, ports: [p] }), short = pcb('short_0_0mm.s2p'), g = [one(pcb('Gamma_12.s1p'), 0), one(pcb('Gamma_21.s1p'), 0)];
  const job = { method: 'trl', dut: all(pcb('line_10_0mm.s2p')), lines: [0, 2.5].map(mm => ({ lengthM: mm / 1e3, picks: [all(pcb(`line_${mm ? '2_5' : '0_0'}mm.s2p`))] })), reflect: [[one(short, 0), one(short, 1)]], reflectKind: 'short', plane: 'thru-midpoint' };
  assert.equal((await runCalibration(job)).switching.verdict, 'missing'); assert.equal((await runCalibration({ ...job, switches: g })).switching.verdict, 'fine'); assert.equal((await runCalibration({ ...job, switches: [g[1], g[0]] })).switching.verdict, 'swapped');
});
