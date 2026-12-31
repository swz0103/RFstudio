// A part soldered in line, the pads under it, and what empty and bridged boards say about them.
const { test } = require('node:test'), assert = require('node:assert/strict'), { c, times, series, shunt, line, rlc, device, grid, inv, add } = require('../support/boards.cjs');
const { branches, seriesPart, padShunt, removePads, padsFromBoards, pointOf } = require('../../build/packages/calibration/series-part'), { noise } = { noise: (n, size) => { let s = 1; const next = () => { s = s * 48271 % 2147483647; return s / 2147483647 - .5; }; return { ...n, data: n.data.map(v => v + size * next()) }; } };
const hz = grid(1e8, 7e9, 277), jw = (w, v) => c(0, w * v), cap = rlc(.14, 3.62e-10, 5.4e-12), near = (a, b, part, what) => assert.ok(Math.abs(a - b) <= part * Math.abs(b), `${what ?? ''} ${a} is not ${b}`);
/** Pads: a capacitor to ground on either side of an inductance, on both sides of the gap, and what is in the gap. */
const board = (z, L = 1e-10, C1 = 1.44e-13, C2 = 1.4e-13, gap = 1.5e-14, more = 0) => w => times(shunt(jw(w, C1 / 2)), series(jw(w, L / 2)), shunt(jw(w, (C1 + more) / 2)), series(inv(add(z ? inv(z(w)) : c(0), jw(w, gap)))), shunt(jw(w, (C2 + more) / 2)), series(jw(w, L / 2)), shunt(jw(w, C2 / 2)));

test('the branch between the ports and what goes to ground are told apart', () => {
  const n = device(hz, w => times(shunt(c(1e-3, w * 1e-13)), series(cap(w)), shunt(c(2e-3, w * 2e-13)))); for (let k = 0; k < hz.length; k += 20) { const w = 2 * Math.PI * hz[k], b = branches(pointOf(n, k), 50), z = cap(w); near(b.series.im, z.im, 1e-9); near(b.series.re, z.re, 1e-7); near(b.shunt[0].re, 1e-3, 1e-7); near(b.shunt[1].im, w * 2e-13, 1e-7); }
});
test('C, L, R and the resonance of a part in line; an inductor has only L', () => {
  const p = seriesPart(device(hz, w => times(shunt(jw(w, 1.4e-13)), series(cap(w)), shunt(jw(w, 1.2e-13))))), f = 1 / (2 * Math.PI * Math.sqrt(3.62e-10 * 5.4e-12)); assert.equal(p.kind, 'capacitor'); near(p.farads, 5.4e-12, 1e-9); near(p.henries, 3.62e-10, 1e-9); near(p.ohms, .14, 1e-6); near(p.resonanceHz, f, 1e-4); assert.ok(p.to < .75 * f && p.to > .7 * f); assert.ok(p.misfit < 1e-6);
  const l = seriesPart(device(hz, w => series(c(.3, w * 2.2e-9)))); assert.equal(l.kind, 'inductor'); assert.equal(l.farads, undefined); near(l.henries, 2.2e-9, 1e-9);
  // Without a resonance in the band all of it is used.
  const small = seriesPart(device(hz, w => series(rlc(1, 1e-10, 3e-13)(w)))); near(small.farads, 3e-13, 1e-9); assert.equal(small.resonanceHz, undefined); assert.equal(small.to, hz.at(-1));
});
test('what is not a part in line gets no value', () => {
  assert.equal(seriesPart(device(hz, w => shunt(inv(cap(w))))), undefined, 'to ground'); assert.equal(seriesPart(device(hz, w => line(50, 900)(w))), undefined, 'a long line'); assert.equal(seriesPart(device(hz.slice(0, 5), w => series(cap(w)))), undefined, 'too few points'); assert.equal(seriesPart(device(hz, () => series(c(20)))), undefined, 'a resistor');
});
test('capacitance to ground from the board itself, and the board without it', () => {
  const n = device(hz, w => times(shunt(jw(w, 1.44e-13)), series(cap(w)), shunt(jw(w, 1.2e-13)))), s = padShunt(n); near(s.farads[0], 1.44e-13, 1e-9); near(s.farads[1], 1.2e-13, 1e-9); assert.ok(s.to < 1.3e9);
  const bare = removePads(n, s.farads), want = device(hz, w => series(cap(w))); assert.ok(Math.max(...bare.data.map((v, i) => Math.abs(v - want.data[i]))) < 1e-9);
  // The same with an inductance in line, which the number given takes away.
  const pads = device(hz, w => times(shunt(jw(w, 1.44e-13)), series(jw(w, 4e-11)), series(cap(w)), series(jw(w, 4e-11)), shunt(jw(w, 1.2e-13)))), off = removePads(pads, [1.44e-13, 1.2e-13], 8e-11); assert.ok(Math.max(...off.data.map((v, i) => Math.abs(v - want.data[i]))) < 1e-9);
  assert.throws(() => padShunt(device(hz.slice(0, 2), w => series(cap(w)))), /太少/);
});
test('empty and bridged pads give C and L of the pads and the device alone', () => {
  const zc = 46, own = 1.22e-10, more = own / zc ** 2, dut = device(hz, board(cap)), empty = device(hz, board(undefined)), bridged = device(hz, board(w => c(.01, w * own), 1e-10, 1.44e-13, 1.4e-13, 1.5e-14, more));
  const p = padsFromBoards(dut, empty, bridged, zc), part = seriesPart(p.network), raw = seriesPart(dut); near(p.farads[0], 1.44e-13, .02, 'left'); near(p.farads[1], 1.4e-13, .02, 'right'); near(p.gapFarads, 1.5e-14, .05, 'gap'); near(p.bridgeHenries, own, .02, 'bridge'); near(p.henries, 1e-10, .06, 'pads');
  near(part.farads, 5.4e-12, .003, 'C'); near(part.henries, 3.62e-10, .03, 'L'); assert.ok(raw.henries > 4.4e-10, 'with pads'); // The empty board alone gives the capacitors; the inductance is then only what was typed.
  const some = padsFromBoards(dut, empty, undefined, zc), typed = padsFromBoards(dut, empty, undefined, zc, 1e-10); assert.equal(some.henries, undefined); assert.deepEqual(some.farads, p.farads); near(seriesPart(some.network).henries, 4.62e-10, .03, 'pads still in'); near(seriesPart(typed.network).henries, 3.62e-10, .03, 'taken off as typed');
  assert.throws(() => padsFromBoards(dut, empty, device(hz.slice(1), board(cap)), zc), /頻率點要相同/);
});
test('a little noise moves the pads by a few percent, not more', () => {
  const zc = 46, own = 1.22e-10, n = (f, k) => noise(device(hz, f), .003 * k), p = padsFromBoards(n(board(cap), 1), n(board(undefined), 1), n(board(w => c(.01, w * own), 1e-10, 1.44e-13, 1.4e-13, 1.5e-14, own / zc ** 2), 1), zc); near(p.farads[0], 1.44e-13, .08); near(p.henries, 1e-10, .25); near(seriesPart(p.network).farads, 5.4e-12, .01);
});
