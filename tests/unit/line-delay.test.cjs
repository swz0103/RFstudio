// How long the lines of TRL are, found from their files: nobody types a length, and the result is that of the right lengths.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { c, times, series, shunt, line, rlc, y, all, net, boards, device, worst, grid, inv, add } = require('../support/boards.cjs'), at = p => require('../../build/packages/' + p);
const { delaysOf, timedLines, runCalibration, outcomeNetwork } = at('calibration/workflow'), { terminateSwitchTerms } = at('calibration/switch-terms'), { parseTouchstone } = at('parsers/touchstone'), { linesFromFiles, emptyCalibration } = at('model/calibration-setup');
const hz = grid(1e8, 7e9, 231), jw = (w, v) => c(0, w * v), halves = line(47, 90, .01), close = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`), ps = d => { assert.ok(Array.isArray(d), String(d)); return d.map(t => t * 1e12); };
const cap = w => times(shunt(jw(w, 1.4e-13)), series(rlc(.14, 4.5e-10, 5.4e-12)(w)), shunt(jw(w, 1.2e-13))), made = (delays, { f = hz, ohms = 46, ended = x => x, left = halves, right = halves } = {}) => { const b = boards(f, left, right); return [ended(b.through()), ...delays.map(p => ended(b.through(line(ohms, p))))]; };
const pcb = name => parseTouchstone(name, fs.readFileSync(path.join(__dirname, '../fixtures/measured/pcb-sma-multiline', name), 'utf8'), name), whole = name => all(pcb(name)), spread = (a, b) => { const other = new Map(b.rows.flatMap(r => 's' in r ? [[r.hz, r.s]] : [])); let most = 0, n = 0; for (const r of a.rows) if ('s' in r && !r.weak && other.has(r.hz)) { n++; r.s.forEach((v, i) => v.forEach((z, j) => { const q = other.get(r.hz)[i][j]; most = Math.max(most, Math.hypot(z.re - q.re, z.im - q.im)); })); } assert.ok(n > 20, String(n)); return most; };

test('the delay of each line over the thru, whatever the lines, the connectors and the frequencies are', () => {
  for (const delays of [[24], [24, 48], [1.5], [300, 900], [2000]]) for (const ohms of [30, 46, 75]) ps(delaysOf(made(delays, { ohms }))).forEach((t, k) => close(t, k ? delays[k - 1] : 0, 1e-3, `${ohms} ohms, ${delays} ps:`));
  // Connectors that reflect a lot, unlike on either side; the low end missing; a point at 0 Hz; steps that are not even.
  const bad = { left: w => times(line(50, 60)(w), shunt(jw(w, 4e-13)), line(35, 30)(w)), right: w => times(line(60, 30)(w), series(jw(w, 6e-10)), line(50, 90)(w)) }; close(ps(delaysOf(made([24], bad)))[1], 24, 1e-3, 'poor connectors:');
  for (const f of [grid(8e9, 12e9, 200), [0, ...hz], hz.filter((_, k) => k % 3)]) ps(delaysOf(made([24, 300], { f }))).forEach((t, k) => close(t, [0, 24, 300][k], 1e-3, `${f[0]} Hz and up:`));
  // A line that is shorter than the board called thru: counted from the shortest.
  const [thru, long] = made([24]); ps(delaysOf([long, thru])).forEach((t, k) => close(t, [24, 0][k], 1e-3));
  const t = timedLines([0, 24e-12]); close(t.lengths[1], 7.195e-3, 1e-6); assert.equal(t.permittivity, 1); assert.equal(t.timed, true);
});
test('the permittivity of lines that are very long for their band is found as well', () => {
  // 5 m at 67 GHz: from one candidate to the next a fixed step would turn the last phase by more than four whole turns.
  const { estimatePermittivity } = at('calibration/line-delay'), f = Float64Array.from({ length: 4000 }, (_, i) => (i + 1) * 67e9 / 4000), made = (lengthM, eps) => ({ lengthM, network: net(f, 2, (_, k) => { const a = -2 * Math.PI * f[k] * lengthM * Math.sqrt(eps) / 299792458, t = c(Math.cos(a), Math.sin(a)); return [[c(0), t], [t, c(0)]] }) });
  for (const length of [.01, .1, 2, 5]) for (const eps of [1, 1.07, 2.13, 3.48, 6.9, 13.1]) { const q = estimatePermittivity([made(0, eps), made(length, eps)]); assert.ok(q, `${length} m, ${eps}`); close(q.value / eps, 1, 3e-4, `${length} m, ${eps}:`) }
});
test('switch terms are taken off first', () => {
  const [f, r] = [c(.2, .1), c(-.15, .1)], ended = p => all(net(hz, 2, (_, k) => terminateSwitchTerms([0, 1].map(i => [0, 1].map(j => c(p.network.data[8 * k + 4 * i + 2 * j], p.network.data[8 * k + 4 * i + 2 * j + 1]))), { forward: f, reverse: r }))), switches = [r, f].map(g => all(net(hz, 1, () => [[g]])));
  close(ps(delaysOf(made([24], { ended }), switches))[1], 24, 1e-3);
});
test('boards that cannot be told apart, or that are no lines, are named', () => {
  assert.equal(delaysOf(made([.1])), '直通和傳輸線一樣長'); assert.equal(delaysOf(made([.05, .1])), '直通和傳輸線 1一樣長'); assert.equal(delaysOf(made([24, 24.05])).length, 3, 'of three lines two may be the same'); const [thru] = made([24]); assert.equal(delaysOf([thru, thru]), '直通和傳輸線一樣長');
  const noise = all(net(hz, 2, (_, k) => [[c(.5), c(.3 * Math.cos(k * k), .3 * Math.sin(k * k))], [c(.3 * Math.cos(k * k), .3 * Math.sin(k * k)), c(.5)]])); assert.equal(delaysOf([thru, noise]), '傳輸線和直通的相位對不起來'); assert.equal(delaysOf([thru, thru, noise].toSpliced(1, 1, made([24])[1])), '傳輸線 2和直通的相位對不起來');
  const [, far] = made([24], { f: grid(8e9, 9e9, 50) }); assert.equal(delaysOf([thru, far]), '線的檔案沒有共同的頻率點'); const again = made([24]); assert.equal(delaysOf(again), delaysOf([...again]), 'worked out once');
});
test('measured lines of 0, 2.5, 10 and 15 mm, and a calibration with them that comes out as with the lengths typed in', async () => {
  const names = ['0_0', '2_5', '10_0', '15_0'], picks = names.map(n => whole(`line_${n}mm.s2p`)), switches = [whole('Gamma_12.s1p'), whole('Gamma_21.s1p')], delays = delaysOf(picks, switches), t = timedLines(delays); ps(delays).forEach((v, k) => close(v / ps(delays)[3] * 15, [0, 2.5, 10, 15][k], .15, 'mm:'));
  const short = pcb('short_0_0mm.s2p'), base = { dut: whole('step_line.s2p'), reflect: [[{ network: short, ports: [0] }, { network: short, ports: [1] }]], reflectKind: 'short', plane: 'thru-midpoint', switches }, run = (use, typed) => runCalibration({ ...base, method: use.length > 2 ? 'mtrl' : 'trl', lines: use.map(k => ({ lengthM: typed ? [0, 2.5e-3, 1e-2, 1.5e-2][k] : t.lengths[k], picks: [picks[k]] })), ...(typed ? {} : { permittivity: t.permittivity, timed: t.timed }) });
  for (const use of [[0, 1], [0, 2], [0, 1, 2], [0, 1, 2, 3]]) { const [a, b] = [await run(use, true), await run(use, false)]; const apart = r => r.residual > (use.length > 2 ? .3 : .05), sure = o => ({ rows: o.rows.map((r, i) => apart(a.rows[i]) && apart(b.rows[i]) ? { hz: r.hz, reason: 'the boards disagree' } : r) }); assert.ok(a.rows.filter(apart).length < 60); assert.ok(spread(sure(a), sure(b)) < 1e-4, `${use}: ${spread(sure(a), sure(b))}`); assert.ok(a.permittivity > 3.5 && a.delays === undefined); assert.equal(b.permittivity, undefined); b.delays.forEach((v, k) => close(v, delays[use[k]], 1e-18)); }
});
test('lengths in the names of the files that are wrong spoil nothing any more', async () => {
  // The names say 8 and 12.5 mm more than the thru, but it is 4.2 and 8.8 mm. The device comes out right all the same: lengths only tell which wave is which.
  const picks = made([24, 50]), b = boards(hz, halves, halves), base = { method: 'mtrl', dut: b.through(cap), reflect: [b.behind(y(rlc(.05, 6e-11)))], reflectKind: 'short', plane: 'thru-midpoint', lineOhms: 46 }, solved = o => o.rows.filter(r => 's' in r), named = await runCalibration({ ...base, lines: [0, 8, 12.5].map((mm, k) => ({ lengthM: mm * 1e-3, picks: [picks[k]] })) }).catch(() => ({ rows: [] })), t = timedLines(delaysOf(picks)), own = await runCalibration({ ...base, lines: t.lengths.map((lengthM, k) => ({ lengthM, picks: [picks[k]] })), permittivity: t.permittivity, timed: t.timed });
  assert.equal(solved(own).length, hz.length); for (const o of [named, own]) assert.ok(worst({ rows: o.rows }, { data: device(hz, cap).data }) < 1e-2);
  assert.equal(outcomeNetwork(own).freqHz.length, hz.length);
});
test('all lines set the transmission, with the lengths that they show, so one poor thru counts for little', async () => {
  // One joint of the thru has 2.06 ohms in series: in a line of 46 ohms 2.24 % less comes through. Taken from the thru alone, every device would come
  // out 2.24 % too strong. A straight line through 0, 11, 24, 50 and 75 ps follows its first point by 1/5 + 32²/3702 = .48 of what that one is off.
  const weak = w => times(halves(w), series(c(2.06))), b = boards(hz, halves, halves), lines = [boards(hz, weak, halves).through(), ...made([11, 24, 50, 75]).slice(1)];
  const job = { method: 'mtrl', dut: b.through(cap), reflect: [b.behind(y(rlc(.05, 6e-11)))], reflectKind: 'short', plane: 'thru-midpoint', lineOhms: 46 }, o = await runCalibration({ ...job, lines: [0, 2, 4, 8.5, 12].map((mm, k) => ({ lengthM: mm * 1e-3, picks: [lines[k]] })) });
  const one = o.lengths.at(-1) / 75; [0, 11, 24, 50, 75].forEach((ps, k) => close(o.lengths[k], ps * one, 2e-5, `line ${k}:`));
  const truth = device(hz, cap).data, more = o.rows.filter(r => 's' in r && r.hz > 2e9).map(r => { const k = 2 * (4 * hz.indexOf(r.hz) + 2); return Math.hypot(r.s[1][0].re, r.s[1][0].im) / Math.hypot(truth[k], truth[k + 1]) - 1; });
  assert.ok(more.length > 150); assert.ok(Math.max(...more.map(Math.abs)) < .65 * .0224, `${Math.min(...more)} to ${Math.max(...more)}`);
});
test('the files tell the lengths unless somebody did, and the ends of the thru need real ones', () => {
  const s = more => linesFromFiles({ ...emptyCalibration, family: 'trl', ...more }); assert.ok(s({})); assert.ok(s({ family: 'mtrl' })); assert.ok(!s({ family: 'solt' })); assert.ok(!s({ plane: 'thru-ends' })); assert.ok(!s({ lengths: { 'line1:12': '8' } })); assert.ok(s({ lengths: { 'line1:12': '8' }, autoLengths: true })); assert.ok(!s({ autoLengths: false }));
});
