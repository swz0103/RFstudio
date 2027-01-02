// What becomes of a result when the standards of a line method, of LRM or of LRRM are not ideal; the noise of the instrument; and which piece the range comes from.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { c, times, series, shunt, line, rlc, y, boards, grid, all, net, add, sub, mul, div } = require('../support/boards.cjs');
const B = '../../build/packages/calibration/', { runCalibration } = require(B + 'workflow'), { errorRange } = require(B + 'error-range'), { standardErrors } = require(B + 'standard-errors');
const REACH = Math.sqrt(Math.log(20)), size = z => Math.hypot(z.re, z.im), near = (a, b, part, what = '') => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${what} ${a} is not ${b}`), square = z => size(z) ** 2, one = c(1), by = (z, k) => c(z.re * k, z.im * k);
// The lines differ by 25 ps, so 20 degrees are 2.2 GHz and 160 are 17.8 GHz.
const hz = grid(2.25e9, 1.775e10, 9), left = w => times(line(50, 120, .03)(w), shunt(c(0, w * 4e-14)), series(c(.4, w * 5e-11)), line(44, 15, .01)(w)), right = w => times(line(47, 18, .012)(w), series(c(.2, w * 3e-11)), line(50, 110, .02)(w));
const b = boards(hz, left, right), part = w => times(shunt(c(.004, w * 5e-14)), series(c(14, w * 2e-10)), shunt(c(0, w * 2e-14))), short = w => c(0, -1 / (w * 1e-11)), MM = 299792458 * 1e-12 / 2;
const trl = (ps = [0, 25], more = {}) => ({ method: ps.length > 2 ? 'mtrl' : 'trl', dut: b.through(part), lines: ps.map(t => ({ lengthM: t * MM, picks: [b.through(t ? line(50, t, t * 1.6e-4) : undefined)] })), reflect: [b.behind(short)], reflectKind: 'short', plane: 'thru-midpoint', ...more });
const quiet = 1e-9, range = async (j, tolerance, repeat = quiet) => { const o = await runCalibration(j), e = await errorRange(j, o, repeat, tolerance); return { o, e, radius: e.radius(repeat) }; };

test('a wrong impedance of the lines moves the result as the closed form says, whatever the length', async () => {
  const check = async (j, what, REACH = Math.sqrt(Math.log(20)), most = 2e-4) => { const { o, e, radius } = await range(j, { ohms: .02 }), r = .02 / 2 / Math.sqrt(3); assert.equal(e.shares(quiet)[0].from, '線的阻抗');
    o.rows.forEach((q, k) => { const [[a, s], [t, d]] = q.s, p = mul(s, t); near(radius[k][0][0], REACH * r * size(sub(sub(one, p), mul(a, a))), most, what); near(radius[k][1][1], REACH * r * size(sub(sub(one, p), mul(d, d))), most, what); near(radius[k][1][0], REACH * r * size(mul(t, add(a, d))), most, what); }); return radius; };
  // Seen from the files the closed form is in the impedance of the lines, which is theirs here.
  const plain = await check(trl(), 'one line'); await check(trl([10, 35], { plane: 'thru-ends' }), 'at the ends of a thru with a length'); const many = await check(trl([0, 9, 25, 61], {}), 'many lines: what files tell has no known shape', 1.9624); assert.ok(many.length === 9 && plain.length === 9);
  // A wider step of the reference for lines that are not those of the files: the same as taking the lines for 1 % more and less.
  const j = trl([0, 25], { lineOhms: 60 }), { radius } = await range(j, { ohms: .01 }), [up, down] = [await runCalibration({ ...j, lineOhms: 60.06 }), await runCalibration({ ...j, lineOhms: 59.94 })];
  radius.forEach((m, k) => [0, 1].forEach(x => [0, 1].forEach(z => near(m[x][z], REACH / Math.sqrt(3) * 5 * size(sub(up.rows[k].s[x][z], down.rows[k].s[x][z])), 1e-3, '60 ohms'))));
});
test('connections of thru, line and reflect move the result as the equations of Stumper say', async () => {
  const j = trl(), { o, e, radius } = await range(j, { reflection: .01 }), rho = .01, base = (await runCalibration({ ...j, dut: (([p, q]) => all(net(hz, 2, (w, k) => [[c(p.network.data[2 * k], p.network.data[2 * k + 1]), c(0)], [c(0), c(q.network.data[2 * k], q.network.data[2 * k + 1])]])))(j.reflect[0]) })).rows;
  o.rows.forEach((row, k) => {
    const [[a, s], [t, d]] = row.s, p = mul(s, t), l = mul((g => c(Math.exp(-g.re) * Math.cos(g.im), -Math.exp(-g.re) * Math.sin(g.im)))(by(row.gamma, 25 * MM)), one), L = mul(l, l), D = sub(one, L), G = base[k].s[0][0], GG = mul(G, G), two = by(mul(D, G), 2), qT = div(add(GG, L), two), qL = div(add(GG, one), two);
    // Equations 45 to 49 for a thru of no length: what each end of thru (dT) and line (ds) does, and the sum of both transmissions of the thru.
    const of = (x, z) => { const T1 = sub(div(sub(L, p), D), mul(x, qT)), T2 = sub(mul(x, qT), div(mul(x, x), D)), l1 = add(div(sub(p, one), D), mul(x, qL)), l2 = add(by(mul(x, qL), -1), div(mul(x, x), D)); return [T1, T2, l1, l2].reduce((n, v) => n + square(v), 0) + square(x); };
    const g = size(G), both = rho ** 2 * (1 + g ** 4 + 4 * g * g), want = x => Math.sqrt(rho ** 2 * of(x) + both * square(div(x, by(G, 2)))) * REACH;
    near(radius[k][0][0], want(a), 2e-3, 'S11'); near(radius[k][1][1], want(d), 2e-3, 'S22');
    near(radius[k][1][0], REACH * rho * size(t) * Math.sqrt(2 * (square(div(a, D)) + square(div(d, D))) + 1), 2e-3, 'S21');
  });
  assert.deepEqual(e.shares(quiet).filter(p => p.part > 1e-6).map(p => p.from).sort(), ['傳輸線', '反射標準', '直通'].sort()); near(e.shares(quiet).reduce((n, p) => n + p.part, 0), 1, 1e-9);
});
let seed = 90001; const even = () => (seed = seed * 48271 % 2147483647) / 2147483647, normal = () => { const r = Math.sqrt(-Math.log(even())), t = 2 * Math.PI * even(); return c(r * Math.cos(t), r * Math.sin(t)); };
/** A connection as a thing across and a thing in line, different at every frequency. */
const contact = e => { const q = hz.map(() => [normal(), normal()].map(v => by(v, e * Math.SQRT2))); return w => { const k = hz.findIndex(f => Math.abs(2 * Math.PI * f - w) < 1), [u, v] = q[k]; return times(series(by(u, 50)), shunt(by(v, 1 / 50))); }; };
const held = (o, truth, radius) => o.rows.flatMap((r, k) => r.s.flatMap((q, x) => q.map((v, z) => size(sub(v, truth.rows[k].s[x][z])) <= radius[k][x][z])));
test('the lines of a multiline calibration show by themselves how good their connections are', async () => {
  const ps = [0, 9, 25, 61, 94], e = .003, good = trl(ps), truth = await runCalibration(good), inside = [], told = [];
  for (let n = 0; n < 25; n++) {
    const wrap = f => { const [u, v] = [contact(e), contact(e)]; return b.through(w => times(u(w), ...(f ? [f(w)] : []), v(w))); }, at = contact(e), on = contact(e), turn = ([[p, q], [r, s]]) => [[s, q], [r, p]];
    const seen = m => w => { const [[p, q], [r, s]] = m(w), Y = short(w); return div(add(r, mul(s, Y)), add(p, mul(q, Y))); };
    const j = { ...good, lines: ps.map(t => ({ lengthM: t * MM, picks: [wrap(t ? line(50, t, t * 1.6e-4) : undefined)] })), reflect: [[b.behind(seen(at))[0], b.behind(seen(w => turn(on(w))))[1]]] }, { o, e: made, radius } = await range(j, {}); inside.push(...held(o, truth, radius)); told.push(made.told.lines ** 2); if (!n) assert.equal(made.readings, 6, 'the readings of the lines are in what they leave over');
  }
  // Each contact reflects (z + y) / 2 and a line has two: twice the square of e.
  near(Math.sqrt(told.reduce((a, v) => a + v, 0) / told.length), Math.SQRT2 * e, .15, 'rms'); const part = inside.filter(v => v).length / inside.length; assert.ok(part > .93 && part < .995, String(part));
  // A stated value goes before that.
  const { e: stated } = await range(good, { reflection: .01 }); assert.equal(stated.told.lines, undefined); assert.equal(stated.readings, 26);
});
test('two loads that do not agree tell how well the impedance of the lines is known', async () => {
  const load = ohms => b.behind(y(rlc(ohms, 2e-11))), j = trl([0, 25], { load: [load(50)[0], load(51)[1]], loadOhms: 50 }), o = await runCalibration(j), e = await errorRange(j, o, quiet, {}); near(e.told.ohms, .01, .05, 'half of 2 %');
  const [a] = e.radius(quiet), [[s11, s12], [s21]] = o.rows[0].s; near(a[0][0], 12.706 * e.told.ohms / 2 * size(sub(sub(one, mul(s12, s21)), mul(s11, s11))), .02, 'Student with one degree of freedom');
  assert.equal((await errorRange(j, o, quiet, { ohms: .01 })).told.ohms, undefined);
});
test('unlike boards of LRM and LRRM are inside the range, and only when it is told of them', async () => {
  const match = y(rlc(50, 3e-11)), e = .004; for (const method of ['lrm', 'lrrm']) {
    const clean = { method, dut: b.through(part), thru: b.through(), measured: { short: b.behind(y(rlc(0, 1e-11))), load: b.behind(match), ...(method === 'lrrm' ? { open: b.behind(w => c(0, w * 8e-15)) } : {}) }, loadOhms: 50 }, truth = await runCalibration(clean), inside = [], before = [];
    for (let n = 0; n < 20; n++) {
      const off = f => { const d = [0, 1].map(() => hz.map(() => by(normal(), e))), g = w => { const Y = mul(f(w), c(50)); return div(sub(one, Y), add(one, Y)); }; return [0, 1].map(p => b.behind(w => { const k = hz.findIndex(q => Math.abs(2 * Math.PI * q - w) < 1), v = add(g(w), d[p][k]); return div(sub(one, v), mul(add(one, v), c(50))); })[p]); };
      const u = contact(e / Math.SQRT2), v = contact(e / Math.SQRT2), j = { ...clean, thru: b.through(w => times(u(w), v(w))), measured: { short: off(y(rlc(0, 1e-11))), load: off(match), ...(method === 'lrrm' ? { open: off(w => c(0, w * 8e-15)) } : {}) } };
      const o = await runCalibration(j), t = await standardErrors(j, o, { reflection: e }); assert.deepEqual(t.causes.map(q => q.from), method === 'lrrm' ? ['直通', '短路', '開路', '匹配'] : ['直通', '短路', '匹配']);
      const radius = o.rows.map((r, k) => r.s.map((q, x) => q.map((_, z) => REACH * Math.sqrt(t.causes.reduce((m, a) => m + a.squares[k][x][z], 0))))); inside.push(...held(o, truth, radius)); before.push(...held(o, truth, radius.map(m => m.map(q => q.map(() => 1e-3)))));
    }
    const share = v => v.filter(q => q).length / v.length; assert.ok(share(inside) > .93, `${method} ${share(inside)}`); assert.ok(share(before) < .6, String(share(before))); assert.deepEqual(await standardErrors(clean, truth, {}), { causes: [], few: [], told: {} });
  }
});
test('the load of LRM: a change of its resistance counts, one of its inductance is found out', async () => {
  // Moved alone, each against the whole calibration solved with such a board.
  const at = (r, l) => b.behind(y(rlc(r, l))), j = { method: 'lrm', dut: b.through(part), thru: b.through(), measured: { short: b.behind(y(rlc(0, 1e-11))), load: at(50, 3e-11) }, loadOhms: 50 }, o = await runCalibration(j), t = await standardErrors(j, o, { reflection: .01 }), squares = t.causes.find(q => q.from === '匹配').squares;
  const more = await runCalibration({ ...j, measured: { ...j.measured, load: at(50.5, 3e-11) } }), induced = await runCalibration({ ...j, measured: { ...j.measured, load: at(50, 3.3e-11) } }), moved = q => Math.max(...q.rows.map((r, k) => size(sub(r.s[0][0], o.rows[k].s[0][0])))); assert.ok(moved(more) > 20 * moved(induced)); assert.ok(squares.every(m => m.flat().every(v => v > 0 && v < 1e-3)));
});
test('a weak transmission is no better known than the noise that the boards show without one', async () => {
  const ideal = { kind: 'ideal' }, S = (n, f) => all(net(hz, n, (w, k) => f(k))), level = 2e-4, hush = () => by(normal(), level), off = v => S(2, () => [[c(v), hush()], [hush(), c(v)]]), side = (p, port) => ({ network: p.network, ports: [port] });
  const made = (f = off) => { const q = Object.fromEntries([['short', -1], ['open', 1], ['load', 0]].map(([k, v]) => { const p = f(v); return [k, [side(p, 0), side(p, 1)]]; })); return { method: 'solt', dut: S(2, () => [[c(.9), hush()], [hush(), c(.9)]]), thru: [S(2, () => [[c(0), one], [one, c(0)]])], measured: q, definitions: { short: ideal, open: ideal, load: ideal, thru: ideal } }; };
  let inside = 0, bare = 0, count = 0; for (let n = 0; n < 40; n++) { const j = made(), { o, e, radius } = await range(j, {}, 1e-3), plain = await range({ ...j, measured: Object.fromEntries(Object.entries(j.measured).map(([k, v]) => [k, v.map(p => S(1, i => [[c(p.network.data[2 * (4 * i + 3 * p.ports[0])], p.network.data[2 * (4 * i + 3 * p.ports[0]) + 1])]]))])) }, {}, 1e-3);
    if (!n) { near(e.told.noise, level, .3); assert.equal(plain.e.told.noise, undefined); assert.equal(e.shares(1e-3, (x, z) => x !== z)[0].from, '儀器的雜訊'); near(radius[3][0][0], plain.radius[3][0][0], 1e-3, 'a reflection stays as it was'); }
    o.rows.forEach((r, k) => { for (const [x, z] of [[0, 1], [1, 0]]) { count++; if (size(r.s[x][z]) <= radius[k][x][z]) inside++; if (size(r.s[x][z]) <= plain.radius[k][x][z]) bare++; } }); }
  assert.ok(inside / count > .92 && inside / count < .98, String(inside / count)); assert.equal(bare, 0, 'nothing is there, and the range without it says there is');
  // With the isolation taken off, only what is left counts: a leak that all files have is gone.
  const leak = v => S(2, () => [[c(v), add(c(.01), hush())], [add(c(.01), hush()), c(v)]]), j = { ...made(leak), isolation: leak(0) }, o = await runCalibration(j); near((await errorRange(j, o, 1e-3)).told.noise, level * Math.SQRT2, .3); near((await errorRange({ ...j, isolation: undefined }, await runCalibration({ ...j, isolation: undefined }), 1e-3)).told.noise, .01, .1);
  // The same where the noise of the readings is drawn.
  const k = made(), q = await runCalibration(k), large = await errorRange(k, q, .03); assert.equal(large.only, .03); const wide = large.radius(.03).map(m => m[1][0]); assert.ok(Math.min(...wide) > .8 * level && wide.reduce((a, v) => a + v, 0) / wide.length > 1.5 * level, String(wide));
});
test('the share names the piece that is worst, and four ports are as they were', async () => {
  const ideal = { kind: 'ideal' }, one1 = v => all(net(hz, 1, () => [[c(v)]])), j = { method: 'sol', dut: one1(0), measured: { short: one1(-1), open: one1(1), load: one1(0) }, definitions: { short: ideal, open: ideal, load: ideal, thru: ideal } }, o = await runCalibration(j), e = await errorRange(j, o, 1e-3, { reflection: .01 }), s = e.shares(1e-3);
  assert.equal(s[0].from, '匹配的已知值'); near(s[0].part, 1e-4 / (1e-4 + 2e-6), 1e-3); assert.deepEqual(s.slice(1).filter(p => p.part > 1e-6).map(p => p.from).sort(), ['匹配', '待測件'].sort()); assert.ok(e.shares(.1)[0].part < .7);
  assert.deepEqual(await standardErrors(trl(), { ports: 4, rows: [], z0: 50 }, { ohms: .1, reflection: .1 }), { causes: [], few: [], told: {} });
});
test('small steps are taken with the weights that the lines got in the calibration', async () => {
  // Found anew they stop at another round now and then, which looked like three times the sensitivity at some frequencies.
  const ps = [0, 9, 25, 61, 94, 120], MANY = grid(2.25e9, 1.775e10, 41), q = boards(MANY, left, right), rough = () => { const d = MANY.map(() => [by(normal(), .7), by(normal(), .7 / 2500)]); return w => { const [z, v] = d[MANY.findIndex(f => Math.abs(2 * Math.PI * f - w) < 1)]; return times(series(z), shunt(v)); }; };
  const j = { ...trl(ps), dut: q.through(part), reflect: [q.behind(short)], lines: ps.map(t => { const [u, v] = [rough(), rough()]; return { lengthM: t * MM, picks: [q.through(w => times(u(w), ...(t ? [line(50, t, t * 1.6e-4)(w)] : []), v(w)))] }; }) };
  const o = await runCalibration(j), weights = o.rows.map(r => r.weights), e = await errorRange(j, o, 1e-3, { reflection: 1e-9 }), got = e.radius(1e-3), sum = o.rows.map(r => r.s.map(m => m.map(() => 0))), step = 1e-4;
  assert.ok(weights.flat().some(w => w < 1)); assert.deepEqual((await runCalibration({ ...j, weights })).rows.map(r => r.weights), weights);
  const pieces = [j.dut, ...j.lines.map(l => l.picks[0])].flatMap(p => [0, 1, 2, 3].map(at => [p, at])).concat(j.reflect[0].map(p => [p, p.ports[0] * (p.network.ports + 1)]));
  for (const [p, at] of pieces) {
    const n = p.network, cells = n.ports ** 2, data = Float64Array.from(n.data), far = k => (at % (n.ports + 1) ? Math.hypot(n.data[2 * (k * cells + at)], n.data[2 * (k * cells + at) + 1]) : 1); MANY.forEach((_, k) => { data[2 * (k * cells + at)] += step * far(k); });
    const other = x => x === p ? { ...x, network: { ...n, sourceId: n.sourceId + '-moved', data } } : x, r = await runCalibration({ ...j, weights, dut: other(j.dut), lines: j.lines.map(l => ({ ...l, picks: l.picks.map(other) })), reflect: j.reflect.map(v => v.map(other)) });
    r.rows.forEach((row, k) => row.s.forEach((m, x) => m.forEach((v, z) => { sum[k][x][z] += square(sub(v, o.rows[k].s[x][z])) / step ** 2; })));
  }
  got.forEach((m, k) => m.forEach((v, x) => v.forEach((a, z) => near(a, REACH * 1e-3 * Math.sqrt(sum[k][x][z]), .04, `${k} ${x}${z}`))));
});
