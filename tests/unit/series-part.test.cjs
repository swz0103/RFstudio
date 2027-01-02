// A part soldered in line, the pads under it, and what empty and bridged boards say about them.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, net, device, grid, inv, add, sub, mul, div } = require('../support/boards.cjs');
const { branches, seriesPart, endPart, padShunt, removePads, padsFromBridge, padsFromOpenShort, solvedOnly, onGridOf, spread, pointOf } = require('../../build/packages/calibration/series-part'), { noise } = { noise: (n, size) => { let s = 1; const next = () => { s = s * 48271 % 2147483647; return s / 2147483647 - .5; }; return { ...n, data: n.data.map(v => v + size * next()) }; } };
const { writeTouchstone } = require('../../build/packages/project/touchstone-writer');
const hz = grid(1e8, 7e9, 277), jw = (w, v) => c(0, w * v), cap = rlc(.14, 3.62e-10, 5.4e-12), near = (a, b, part, what) => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${what ?? ''} ${a} is not ${b}`);
/** Pads: a capacitor to ground on either side of an inductance, on both sides of the gap, and what is in the gap. */
const board = (z, L = 1e-10, C1 = 1.44e-13, C2 = 1.4e-13, gap = 1.5e-14, more = 0) => w => times(shunt(jw(w, C1 / 2)), series(jw(w, L / 2)), shunt(jw(w, (C1 + more) / 2)), series(inv(add(z ? inv(z(w)) : c(0), jw(w, gap)))), shunt(jw(w, (C2 + more) / 2)), series(jw(w, L / 2)), shunt(jw(w, C2 / 2)));

test('the branch between the ports and what goes to ground are told apart', () => {
  const n = device(hz, w => times(shunt(c(1e-3, w * 1e-13)), series(cap(w)), shunt(c(2e-3, w * 2e-13)))); for (let k = 0; k < hz.length; k += 20) { const w = 2 * Math.PI * hz[k], b = branches(pointOf(n, k), 50), z = cap(w); near(b.series.im, z.im, 1e-9); near(b.series.re, z.re, 1e-7); near(b.shunt[0].re, 1e-3, 1e-7); near(b.shunt[1].im, w * 2e-13, 1e-7); }
});
test('C, L, R and the resonance of a part in line; an inductor has only L', () => {
  const p = seriesPart(device(hz, w => times(shunt(jw(w, 1.4e-13)), series(cap(w)), shunt(jw(w, 1.2e-13))))), f = 1 / (2 * Math.PI * Math.sqrt(3.62e-10 * 5.4e-12)); assert.equal(p.kind, 'capacitor'); near(p.farads, 5.4e-12, 1e-9); near(p.henries, 3.62e-10, 1e-9); near(p.ohms, .14, 1e-6); near(p.resonanceHz, f, 1e-4); assert.ok(p.to <= f && p.to > .98 * f, 'all of the band below the resonance is used'); assert.ok(p.misfit < 1e-6);
  const l = seriesPart(device(hz, w => series(c(.3, w * 2.2e-9)))); assert.equal(l.kind, 'inductor'); assert.equal(l.farads, undefined); near(l.henries, 2.2e-9, 1e-9);
  // Without a resonance in the band all of it is used.
  const small = seriesPart(device(hz, w => series(rlc(1, 1e-10, 3e-13)(w)))); near(small.farads, 3e-13, 1e-9); assert.equal(small.resonanceHz, undefined); assert.equal(small.to, hz.at(-1));
});
test('what goes wrong with a part shows: a second resonance does not pull the values, and pads taken off twice leave an inductance below zero', () => {
  // Beyond its resonance a real capacitor is another circuit: here 2 pF straight across it.
  const two = w => inv(add(inv(cap(w)), jw(w, 2e-12))), p = seriesPart(device(hz, w => series(two(w)))); near(p.farads, 7.4e-12, .02, 'both capacitors'); assert.ok(p.to < 4e9);
  assert.ok(seriesPart(device(hz, w => series(rlc(.14, -5e-11, 5.4e-12)(w)))).henries < -4.9e-11);
});
test('what is not a part in line gets no value', () => {
  assert.equal(seriesPart(device(hz, w => shunt(inv(cap(w))))), undefined, 'to ground'); assert.equal(seriesPart(device(hz, w => line(50, 900)(w))), undefined, 'a long line'); assert.equal(seriesPart(device(hz.slice(0, 3), w => series(cap(w)))), undefined, 'too few points'); assert.equal(seriesPart(device(hz, () => series(c(20)))), undefined, 'a resistor');
});
const most = (a, b) => Math.max(...a.data.map((v, i) => Math.abs(v - b.data[i])));
test('capacitance to ground from the board itself, and the board without it', () => {
  const n = device(hz, w => times(shunt(jw(w, 1.44e-13)), series(cap(w)), shunt(jw(w, 1.2e-13)))), s = padShunt(n); near(s.farads[0], 1.44e-13, 1e-9); near(s.farads[1], 1.2e-13, 1e-9); assert.equal(s.to, 7e9, 'all of the band');
  const bare = removePads(n, s.farads), want = device(hz, w => series(cap(w))); assert.ok(most(bare, want) < 1e-9);
  // The same with an inductance in line, which the number given takes away.
  const pads = device(hz, w => times(shunt(jw(w, 1.44e-13)), series(jw(w, 4e-11)), series(cap(w)), series(jw(w, 4e-11)), shunt(jw(w, 1.2e-13)))), off = removePads(pads, [1.44e-13, 1.2e-13], 8e-11); assert.ok(most(off, want) < 1e-9);
  assert.throws(() => padShunt(device(hz.slice(0, 2), w => series(cap(w)))), /太少/);
});
test('the pads themselves make the reading grow with the frequency; noise counts most where the part is nearly a short', () => {
  // An empty board and one with a part that is a short at 3.6 GHz: the value at 0 Hz is asked for, not the one in between.
  for (const [z, size] of [[undefined, 0], [cap, 0], [cap, .002], [rlc(.3, 2e-10, 3e-13), .002], [w => c(.3, w * 1e-9), .002]]) { const s = padShunt(noise(device(grid(1e8, 2e10, 277), board(z)), 2 * size)); near(s.farads[0], 1.44e-13, .01, `left, noise ${size}`); near(s.farads[1], 1.4e-13, .01, `right, noise ${size}`); }
});
test('half of a bridged board on either side leaves the part, seen from the middle of the bridge', () => {
  // Exactly what the halves are taken for: a capacitor to ground outside, an inductance inside.
  const half = [w => shunt(c(1e-4, w * 1.4e-13)), w => series(c(.02, w * 9e-11))], dut = device(hz, w => times(half[0](w), half[1](w), series(cap(w)), half[1](w), half[0](w))), bridged = device(hz, w => times(half[0](w), half[1](w), half[1](w), half[0](w)));
  const p = padsFromBridge(dut, bridged), want = device(hz, w => series(cap(w))); assert.ok(most(p.network, want) < 1e-9); near(p.farads, 1.4e-13, 1e-3); near(p.henries, 1.8e-10, 1e-3); assert.ok(p.uneven < 1e-9); assert.equal(p.to, 7e9); assert.ok(p.network.mask.every(m => m === 1));
  // The other way round fits the bridged board as well; its part is off, and by more at higher frequencies.
  const apart = f => Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map(i => Math.abs(p.other.data[8 * f + i] - p.network.data[8 * f + i]))); assert.ok(apart(10) < 1e-4, 'next to nothing at low frequencies'); assert.ok(apart(276) > .005 && apart(276) < .05, 'apart ' + apart(276));
  const seen = spread(p); assert.deepEqual(seen.map(r => r[0]), [7e9 / 4, 7e9 / 2, 7e9]); assert.ok(seen[0][1] < seen[1][1] && seen[1][1] < seen[2][1]); assert.ok(seen[2][1] >= apart(276) * .7 && seen[2][1] < .05);
  const back = padsFromBridge(bridged, bridged); assert.ok(most(back.network, device(hz, () => [[c(1), c(0)], [c(0), c(1)]])) < 1e-9, 'the bridged board itself is nothing'); assert.ok(most(back.other, back.network) < 1e-9);
  // The bridge belongs to the board and not to the pads: its inductance as typed comes back into the part.
  near(seriesPart(p.network).henries, 3.62e-10, 1e-6); near(seriesPart(padsFromBridge(dut, bridged, 8e-11).network).henries, 4.42e-10, 1e-6);
  assert.throws(() => padsFromBridge(dut, device(hz.slice(1), w => times(half[0](w), half[0](w)))), /頻率點要相同/); assert.throws(() => padsFromBridge(dut, { ...bridged, mask: new Uint8Array(bridged.mask.length) }), /太少/);
});
test('pads that are another circuit, unlike on both sides, and noise: still a few parts in a thousand', () => {
  const own = 1.22e-10, join = w => c(.01, w * own), of = (z, k) => noise(device(hz, board(z)), .002 * k), want = device(hz, w => times(series(jw(w, -own / 2)), series(cap(w)), series(jw(w, -own / 2))));
  for (const k of [0, 1]) { const dut = of(cap, k), p = padsFromBridge(dut, of(join, k)); assert.ok(most(p.network, want) < (k ? .03 : .015), 'without the pads ' + most(p.network, want)); assert.ok(most(dut, want) > .2, 'with them'); near(p.henries, 2.2e-10, .05); near(seriesPart(p.network).farads, 5.4e-12, .01); near(seriesPart(p.network).henries, 2.4e-10, .05); }
  assert.ok(padsFromBridge(of(cap, 0), of(join, 0)).uneven > .001);
});
test('a bridged board longer than a quarter wave is still halved right; values are read below that', () => {
  const far = grid(1e8, 2e10, 400), end = line(50, 20), dut = device(far, w => times(end(w), series(cap(w)), end(w))), p = padsFromBridge(dut, device(far, line(50, 40))); assert.ok(p.to < 6.3e9 && p.to > 6e9, 'a quarter wave is ' + p.to); assert.ok(p.network.mask.filter(m => m).length > .95 * p.network.mask.length);
});
/** A part on one port behind a pad: what the port sees. Nothing behind it is an open end. */
const wave = z => div(sub(z, c(50)), add(z, c(50))), end = (f, pad, z) => net(f, 1, w => { const [[a, b], [e, d]] = pad(w), up = z ? add(mul(a, z(w)), b) : a, down = mul(z ? add(mul(e, z(w)), d) : e, c(50)); return [[div(sub(up, down), add(up, down))]]; });
const alone = (f, z) => net(f, 1, w => [[wave(z(w))]]), ground = () => c(0), ownPads = (pad, z, f = hz) => padsFromOpenShort(end(f, pad, z), end(f, pad), end(f, pad, ground)), chip = rlc(1.5, 1.2e-10, 8e-13);
test('a part on one port behind a pad: an empty and a shorted pad leave the part, however long and lossy the pad is', () => {
  for (const [name, pad] of [['45 ohm, 5 ps', line(45, 5)], ['70 ohm with loss', line(70, 4, .03)], ['lumped, the same from both ends', w => times(shunt(c(1e-4, w * 4e-14)), series(c(.2, w * 9e-11)), shunt(c(1e-4, w * 4e-14)))]]) {
    for (const z of [chip, () => c(50), w => c(.3, w * 2e-9), w => c(-20, w * 1e-10)]) { const p = ownPads(pad, z); assert.ok(most(p.network, alone(hz, z)) < 1e-12, name); assert.equal(p.network.ports, 1); assert.equal(p.network.freqHz.length, hz.length); assert.ok(p.network.mask.every(m => m === 1)); assert.equal(p.network.quality, undefined); assert.equal(p.network.gaps, undefined); }
    const q = endPart(ownPads(pad, chip).network), before = endPart(end(hz, pad, chip)); near(q.farads, 8e-13, 1e-9, name); near(q.henries, 1.2e-10, 1e-9, name); near(q.ohms, 1.5, 1e-9, name); assert.ok(before.farads > 8.5e-13, 'the pad was there');
  }
  // A pad of 45 ohm and 5 ps has 5/45 pF and 5 · 45 pH.
  const p = ownPads(line(45, 5), chip); near(p.farads, 5e-12 / 45, 2e-3); near(p.henries, 2.25e-10, 2e-3); assert.equal(p.to, 7e9); assert.ok(p.largest < 1 && p.largest > .97);
  assert.equal(endPart(device(hz, w => series(chip(w)))), undefined, 'between two ports is another thing'); assert.equal(seriesPart(alone(hz, chip)), undefined);
});
test('without a pad nothing changes; an open and a short behind one stay what they are', () => {
  const want = alone(hz, chip), none = padsFromOpenShort(want, net(hz, 1, () => [[c(1)]]), net(hz, 1, () => [[c(-1)]])); assert.ok(most(none.network, want) < 1e-14); assert.ok(most(none.other, want) < 1e-14); assert.ok(none.growth.every(v => v >= 1.5 && v <= 2 + 1e-9)); assert.ok(Math.abs(none.farads) < 1e-20 && Math.abs(none.henries) < 1e-20);
  const pad = line(45, 5, .02); for (const [z, r] of [[undefined, 1], [ground, -1]]) { const p = ownPads(pad, z); assert.ok(most(p.network, net(hz, 1, () => [[c(r)]])) < 1e-12); }
});
test('the capacitance of a pad at its outer end is what the other way to take it off means, and how far the two are apart grows', () => {
  const pad = w => times(shunt(jw(w, 1.1e-13)), series(jw(w, 2.2e-10))), p = ownPads(pad, chip); assert.ok(most(p.other, alone(hz, chip)) < 1e-12, 'exact for this pad'); assert.ok(most(p.network, alone(hz, chip)) > .005);
  const seen = spread(p); assert.deepEqual(seen.map(r => r[0]), [7e9 / 4, 7e9 / 2, 7e9]); assert.ok(seen[0][1] > 0 && seen[0][1] < seen[1][1] && seen[1][1] < seen[2][1]);
  // Bands below the first reading have nothing to say.
  assert.deepEqual(spread(ownPads(pad, chip, grid(2e9, 7e9, 50))).map(r => r[0]), [7e9 / 2, 7e9]);
});
test('how much an error grows is the sum of the slopes for the three readings', () => {
  const pad = line(45, 12, .05), all = [end(hz, pad, chip), end(hz, pad), end(hz, pad, ground)], p = padsFromOpenShort(...all), d = 1e-6;
  const moved = (i, by) => padsFromOpenShort(...all.map((n, k) => k === i ? { ...n, data: n.data.map((v, j) => j % 2 ? v : v + by) } : n)).network.data, slopes = [0, 1, 2].map(i => [moved(i, d), moved(i, -d)]);
  for (const k of [0, 100, 200, 276]) near(slopes.reduce((s, [a, b]) => s + Math.hypot(a[2 * k] - b[2 * k], a[2 * k + 1] - b[2 * k + 1]) / 2 / d, 0), p.growth[k], 1e-6, 'at ' + k);
});
test('where the pad hides the part there is a mark, and then no result', () => {
  // A quarter wave at 10 GHz: the empty pad reads as a short and the shorted one as an open, and the line itself no longer shows.
  const far = grid(1e8, 2e10, 1991), p = ownPads(line(45, 25, 1e-4), chip, far), lost = [...far].filter(f => !p.hz.includes(f)); assert.ok(lost.length > 1 && lost.length < 20 && lost.every(f => Math.abs(f - 1e10) < 5e8), lost.join()); assert.ok(p.to > 4.9e9 && p.to < 5.01e9, 'values are read up to an eighth of a wave, ' + p.to);
  assert.ok(p.growth.every((v, k) => v < 100 && (p.network.quality[k] === 2) === v > 10)); assert.ok(p.network.quality.some(q => q === 2)); assert.ok(p.network.mask.every(m => m === 1) && p.network.data.every(Number.isFinite), 'the file can be written'); assert.deepEqual(p.network.gaps, [[lost[0], lost.at(-1)]]);
  // The largest reflection is that of the points without a mark: readings that are off by 0.01 do much more harm where there is one.
  const long = line(45, 25, 1e-4), empty = end(far, long), q = padsFromOpenShort(end(far, long, chip), { ...empty, data: empty.data.map((v, i) => v + .01 * Math.sin((i >> 1) + i % 2 * Math.PI / 2)) }, end(far, long, ground)), size = k => Math.hypot(q.network.data[2 * k], q.network.data[2 * k + 1]), rows = [...q.hz.keys()];
  assert.equal(q.largest, Math.max(...rows.filter(k => q.network.quality[k] !== 2).map(size))); assert.ok(Math.max(...rows.map(size)) > q.largest * 1.2);
  // So much loss that an open and a short behind the pad read the same.
  assert.throws(() => ownPads(() => times(series(c(40)), shunt(c(.5)), series(c(40))), chip), /太像/);
  assert.throws(() => padsFromOpenShort(end(hz, line(45, 5), chip), end(hz, line(45, 5), ground), end(hz, line(45, 5))), /放反/); assert.throws(() => padsFromOpenShort(end(hz, line(45, 5), chip), end(hz.slice(1), line(45, 5)), end(hz, line(45, 5), ground)), /頻率點要相同/);
  assert.throws(() => padsFromOpenShort(device(hz, line(50, 5)), end(hz, line(45, 5)), end(hz, line(45, 5), ground)), /相同/);
});
test('a point that is doubtful or missing in one of the three files stays so', () => {
  const pad = line(45, 5), all = [end(hz, pad, chip), end(hz, pad), end(hz, pad, ground)];
  for (const i of [0, 1, 2]) {
    const quality = new Uint8Array(hz.length); quality[9] = 2; quality[20] = 1; const mask = new Uint8Array(hz.length).fill(1); mask[40] = mask[41] = 0;
    const p = padsFromOpenShort(...all.map((n, k) => k === i ? { ...n, quality, mask } : n)).network; assert.equal(p.freqHz.length, hz.length - 2); assert.deepEqual(p.gaps, [[hz[40], hz[41]]]); assert.deepEqual([p.quality[9], p.quality[20], p.quality[30]], [2, 1, 0]); assert.ok(Math.abs(p.data[18] - alone(hz, chip).data[18]) < 1e-12);
  }
});
test('a file holds the frequencies that have a result, also when a pad board lacks some', () => {
  const d = device(hz, w => series(cap(w))), lacking = { ...device(hz, () => series(c(0))), quality: Uint8Array.from(hz, (_, k) => k % 2) }; lacking.mask.fill(0, 4 * 30, 4 * 32);
  const all = padsFromBridge({ ...d, quality: Uint8Array.from(hz, (_, k) => k % 2) }, lacking).network, kept = solvedOnly(all); assert.throws(() => writeTouchstone(all)); assert.equal(kept.freqHz.length, hz.length - 2); assert.deepEqual([kept.freqHz[29], kept.freqHz[30]], [hz[29], hz[32]]); assert.equal(kept.quality[30], 32 % 2);
  const k = 40, at = 8 * (k - 2); assert.ok([0, 1, 2, 3, 4, 5, 6, 7].every(i => kept.data[at + i] === all.data[8 * k + i])); assert.match(writeTouchstone(kept), /^# Hz S RI R 50$/m); assert.equal(solvedOnly(d), d, 'nothing to leave out'); assert.throws(() => solvedOnly({ ...d, mask: new Uint8Array(d.mask.length) }), /沒有任何頻率/);
});
test('a pad board is brought to the frequencies of the device, with what is known about its points', () => {
  for (const ports of [1, 2]) {
    const cells = ports ** 2, full = net(hz, ports, (w, k) => Array.from({ length: ports }, (_, i) => Array.from({ length: ports }, (_, j) => c(k + i / 10 + j / 100, -k)))), board = { ...full, freqHz: full.freqHz.slice(5), data: full.data.slice(10 * cells), mask: full.mask.slice(5 * cells), quality: Uint8Array.from(hz.slice(5), (_, k) => k % 3) };
    const like = { ...full, freqHz: full.freqHz.slice(0, 20) }, got = onGridOf(board, like); assert.equal(got.freqHz, like.freqHz); assert.deepEqual([...got.mask], Array.from({ length: 20 * cells }, (_, i) => +(i >= 5 * cells))); assert.deepEqual([...got.data.subarray(10 * cells)], [...full.data.subarray(10 * cells, 40 * cells)]); assert.deepEqual([...got.quality.subarray(5)], Array.from({ length: 15 }, (_, k) => k % 3)); assert.equal(got.ports, ports);
    assert.equal(onGridOf(full, like).quality, undefined); assert.throws(() => onGridOf(board, { ...full, freqHz: full.freqHz.slice(0, 5) }), /沒有相同的頻率點/);
  }
});
