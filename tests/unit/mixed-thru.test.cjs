'use strict';
// Four ports joined by thrus of which some are known and some only reciprocal. The analyser is made up; with real boxes: tests/reference/reference_mixed_thru.py.
const test = require('node:test'), assert = require('node:assert/strict');
const B = '../../build/packages/', { runCalibration, spareByThru, joinsOf } = require(B + 'calibration/workflow'), { joined, treeTerms, starTerms } = require(B + 'calibration/multiport'), { switchCheck } = require(B + 'calibration/switch-check'), { joinPairs } = require(B + 'calibration/pair-join'), { errorRange } = require(B + 'calibration/error-range');
const { c, add, sub, mul, abs, wave, eye, solve, box, reading, hz, flush, bent, device } = require('../support/analyser.cjs');
let id = 0;
const net = (ports, rows) => ({ sourceId: 'm' + ++id, ports, waveDef: 'power', z0: Array(ports).fill(c(50)), freqHz: Float64Array.from(hz), data: Float64Array.from(rows.flat(2).flatMap(z => [z.re, z.im])), mask: new Uint8Array(ports * ports * hz.length).fill(1) });
const pick = (ports, rows) => ({ ports: Array.from({ length: ports }, (_, p) => p), network: net(ports, rows) }), at = (S, ports) => pick(ports.length, hz.map(f => reading(S(f), ports, f)));
const IDEAL = { short: { kind: 'ideal' }, open: { kind: 'ideal' }, load: { kind: 'ideal' }, thru: { kind: 'ideal' } }, GAMMA = { short: -1, open: 1, load: 0 };
const measured = Object.fromEntries(Object.entries(GAMMA).map(([k, g]) => [k, [0, 1, 2, 3].map(p => at(() => [[c(g)]], [p]))])), idle = [0, 1, 2, 3].map(p => pick(1, hz.map(f => [[box(p, f).idle]])));
const job = (ties, loose = [], more = {}) => ({ method: 'solt', dut: at(device, [0, 1, 2, 3]), measured, definitions: IDEAL, thru: ties.map((t, k) => at(loose.includes(k) ? bent : flush, t)), joins: ties.map((ports, k) => ({ ports, ...(loose.includes(k) ? { unknown: true } : {}) })), ...more });
const off = o => Math.max(...o.rows.flatMap((r, k) => { assert.ok(r.s, r.reason); const w = device(hz[k]); return r.s.flatMap((q, i) => q.map((v, j) => abs(sub(v, w[i][j])))) }));
const HALVES = [[0, 1], [2, 3], [0, 2]], STAR = [[0, 1], [0, 2], [0, 3]];

test('known thrus give the switch terms that an unknown one between them needs', async () => {
  for (const [ties, loose] of [[HALVES, [2]], [HALVES, []], [STAR, []], [[[1, 0], [3, 2], [3, 1]], [2]], [[[0, 1], [1, 2], [2, 3]], [1]], [[[2, 1], [0, 3], [3, 1]], [2]]]) {
    const o = await runCalibration(job(ties, loose)); assert.ok(off(o) < 1e-10, JSON.stringify(ties) + off(o));
    if (!loose.length) { assert.equal(o.thruSigns, undefined); assert.equal(o.switching, undefined); continue }
    assert.equal(o.untold, undefined); assert.equal(o.thruSigns.length, 1); assert.ok(Math.abs(o.thruSigns[0].seconds - 31e-12) < 1e-13); assert.equal(o.switching.verdict, 'fine'); assert.ok(o.switching.spread < 1e-10);
    assert.ok(Math.abs(o.thruSwitch - .19) < 1e-10, 'the largest one, of port 4'); assert.deepEqual(spareByThru(o).map(q => !!q), ties.map((_, k) => !loose.includes(k))); assert.ok(spareByThru(o).every(q => !q || q.worst < 1e-10));
  }
});
test('ports that no known thru reaches take their file, and are named without one', async () => {
  const two = await runCalibration(job(STAR, [1, 2])); assert.deepEqual(two.untold, [2, 3]); assert.ok(off(two) > .01); assert.notEqual(two.switching.verdict, 'fine', 'two of the four are still missing');
  const all = await runCalibration(job(STAR, [0, 1, 2])); assert.deepEqual(all.untold, [0, 1, 2, 3]); assert.equal(all.thruSwitch, undefined); assert.equal(all.switching.verdict, undefined); assert.ok(all.switching.spread > .01 && all.switching.device);
  for (const loose of [[1, 2], [0, 1, 2]]) { const o = await runCalibration(job(STAR, loose, { switches: idle })); assert.ok(off(o) < 1e-10); assert.equal(o.untold, undefined); assert.equal(o.switching.verdict, 'fine') }
  // All unknown said by the definition, as before there were `joins`.
  const { joins, ...old } = job(STAR, [0, 1, 2], { switches: idle }); assert.ok(off(await runCalibration({ ...old, definitions: { ...IDEAL, thru: { kind: 'unknown', delayPs: [31, undefined, 31] } } })) < 1e-10);
  assert.deepEqual(joinsOf({ ...old, definitions: { ...IDEAL, thru: { kind: 'unknown', delayPs: [31, undefined, 7] } } }).map(q => [q.ports.join(), q.unknown, q.delayPs]), [['0,1', true, 31], ['0,2', true, undefined], ['0,3', true, 7]]);
});
test('files of switch terms: two that changed places are told at four ports too', async () => {
  const o = await runCalibration(job(STAR, [0, 1, 2], { switches: [idle[3], idle[1], idle[2], idle[0]] })); assert.ok(off(o) > .01); assert.equal(o.switching.verdict, 'worse');
  const swapped = await runCalibration({ ...job(HALVES, [0, 1, 2], { switches: [idle[1], idle[0], idle[3], idle[2]] }), joins: HALVES.slice(0, 2).concat([[0, 2]]).map(ports => ({ ports, unknown: true })) }); assert.ok(off(swapped) > .01); assert.equal(swapped.switching.verdict, undefined, 'the pair 1-3 was not turned, so neither way fits');
  // Two ports of an n-port reading that is free of switch terms: S12/S21 depends on the boxes alone.
  const clean = f => solveOpen(device(f), f), solveOpen = (S, f) => { const b = [0, 1, 2, 3].map(p => box(p, f)); return solve(S.map((r, i) => r.map((v, j) => sub(eye(i, j), mul(v, b[j].s)))), S).map((r, i) => r.map((v, j) => add(i === j ? b[i].d : c(0), mul(mul(b[i].out, v), b[j].into)))) };
  const wide = net(4, hz.map(clean)), pair = (a, b) => ({ network: wide, ports: [a, b] }); assert.ok(switchCheck([{ lines: [pair(0, 2), pair(0, 2)] }]).spread < 1e-12);
});
test('two ports that the device hardly joins do not decide about the switch terms with their noise', async () => {
  // Port 4 is 60 dB away from the others, and every reading is off by up to 0.001, the same errors every time.
  let seed = 1; const noise = () => { seed = seed * 48271 % 2147483647; return .002 * (seed / 2147483647 - .5) }, far = f => device(f).map((r, i) => r.map((v, j) => i !== j && (i === 3 || j === 3) ? mul(v, c(2e-3)) : v)), j = job(STAR, [0, 1, 2], { switches: idle });
  const rows = hz.map(f => reading(far(f), [0, 1, 2, 3], f).map(r => r.map(v => add(v, c(noise(), noise()))))), o = await runCalibration({ ...j, dut: pick(4, rows) });
  assert.ok(rows.every(m => abs(m[0][3]) < .003)); assert.ok(o.switching.spread < .01, String(o.switching.spread)); assert.equal(o.switching.verdict, 'fine');
});
test('thrus that do not join all ports are refused', async () => {
  for (const ties of [[[0, 1], [2, 3], [0, 1]], [[0, 1], [1, 2], [0, 2]], [[0, 1], [2, 3]]]) await assert.rejects(runCalibration(job(ties)), /每一埠都連起來/);
  assert.equal(joined(4, [[0, 1], [2, 3], [3, 2]]), undefined);
});
test('the thru that is not what it is said to be is named', async () => {
  // Alone: 0.2 ps longer at 1-3. Its spare equation says so, and the others stay clean.
  const late = f => { const t = wave(1, -360 * f * .2e-12); return [[c(0), t], [t, c(0)]] }, j = job(STAR), o = await runCalibration({ ...j, thru: [j.thru[0], at(late, [0, 2]), j.thru[2]] }), q = spareByThru(o);
  assert.ok(q[0].worst < 1e-10 && q[2].worst < 1e-10); assert.ok(Math.abs(q[1].seconds * 1e12 + .2) < .01, q[1].seconds);
  assert.equal(o.loads.length, 1); assert.equal(o.loads[0].port, 0); assert.equal(o.loads[0].thru, 1);
  // One that reflects at its ends: the load match of port 1 shows it, by about as much.
  const worn = () => [[c(.02), c(1)], [c(1), c(.02)]], w = await runCalibration({ ...j, thru: [j.thru[0], j.thru[1], at(worn, [0, 3])] }); assert.equal(w.loads[0].thru, 2); assert.ok(w.loads[0].most > .01 && w.loads[0].most < .05);
  // With two at a port nobody can say which.
  const two = await runCalibration({ ...job(HALVES), thru: [at(worn, [0, 1]), ...job(HALVES).thru.slice(1)] }); assert.deepEqual(two.loads.map(l => [l.port, l.thru]), [[0, undefined], [2, undefined]]); assert.ok(two.loads[0].most > .01 && two.loads[1].most < 1e-10);
});
test('the error range of a mixed job leaves the unknown thru out of the check', async () => {
  const j = job(HALVES, [2]), o = await runCalibration(j), range = await errorRange(j, o, 1e-3, { reflection: .003 }), room = range.spare(1e-3), radius = range.radius(1e-3);
  assert.ok(room.every(r => r[0] > 0 && r[1] > 0 && !(r[2] >= 0))); assert.ok(radius.every(m => m.flat().every(v => v > 0 && v < .1)));
});
test('terms of a tree are those of the star it can be written as', () => {
  const z = (k, s = .1) => wave(s, 47 * k), side = (k, t) => ({ directivity: z(k), sourceMatch: z(k + 1), reflectionTracking: z(k + 2, .9), loadMatch: z(k + 3), transmissionTracking: z(k + 4, t), isolation: c(0) }), list = [1, 2, 3].map(k => ({ forward: side(9, .8), reverse: side(11 * k, .7) }));
  assert.deepEqual(treeTerms(4, list.map((terms, k) => ({ between: [0, k + 1], terms }))), starTerms(list)); assert.throws(() => starTerms([]), /直通/);
});
test('six two-port files with known terminations give the four-port device back', () => {
  const S = device(7e9), pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
  const files = ends => pairs.map(([i, j]) => { const k = [0, 1, 2, 3].filter(p => p !== i && p !== j), x = solve(k.map(a => k.map(b => sub(eye(a, b), mul(S[a][b], ends[b])))), k.map(a => [i, j].map(b => S[a][b]))); return { ports: [i, j], s: [i, j].map(a => [i, j].map((b, n) => k.reduce((s, p, q) => add(s, mul(mul(S[a][p], ends[p]), x[q][n])), S[a][b]))) } });
  const far = q => Math.max(...q.s.flatMap((r, i) => r.map((v, j) => abs(sub(v, S[i][j])))));
  for (const ends of [[c(0), c(0), c(0), c(0)], [wave(.1, 20), wave(.3, 70), wave(.2, 200), c(0)], [c(-1), c(1), wave(1, 50), wave(1, -120)]]) { const q = joinPairs(4, files(ends), ends); assert.ok(far(q) < 1e-12, far(q)); assert.ok(q.spread.every(v => v < 1e-12)) }
  // Taken for matched when they are not: wrong, and the reflections say so.
  const ends = [wave(.1, 20), wave(.3, 70), wave(.2, 200), wave(.1, 0)], wrong = joinPairs(4, files(ends), [c(0), c(0), c(0), c(0)]); assert.ok(far(wrong) > .01); assert.ok(Math.max(...wrong.spread) > .01);
  // The ports of a file in the other order.
  const turned = files(ends).map(f => ({ ports: [f.ports[1], f.ports[0]], s: [[f.s[1][1], f.s[1][0]], [f.s[0][1], f.s[0][0]]] })); assert.ok(far(joinPairs(4, turned, ends)) < 1e-12);
  // A reflection is the mean of the three files that hold it.
  const none = [c(0), c(0), c(0), c(0)], odd = files(none); odd[0] = { ports: [0, 1], s: [[add(odd[0].s[0][0], c(.03)), odd[0].s[0][1]], odd[0].s[1]] }; const mean = joinPairs(4, odd, none); assert.ok(abs(sub(mean.s[0][0], add(S[0][0], c(.01)))) < 1e-12); assert.ok(Math.abs(mean.spread[0] - .03) < 1e-12 && mean.spread[1] < 1e-12);
  const all = files(ends); assert.throws(() => joinPairs(4, all.slice(1), ends), /還差埠 1 和埠 2/); assert.throws(() => joinPairs(4, [...all, all[0]], ends), /有兩個/); assert.throws(() => joinPairs(4, all, ends.slice(1)), /終端/);
});
