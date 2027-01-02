// A part soldered in line, the pads under it, and what empty and bridged boards say about them.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, device, grid, inv, add } = require('../support/boards.cjs');
const { branches, seriesPart, padShunt, removePads, padsFromBridge, spread, pointOf } = require('../../build/packages/calibration/series-part'), { noise } = { noise: (n, size) => { let s = 1; const next = () => { s = s * 48271 % 2147483647; return s / 2147483647 - .5; }; return { ...n, data: n.data.map(v => v + size * next()) }; } };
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
