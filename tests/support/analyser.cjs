'use strict';
// A made-up analyser with four ports, from waves: b = S a at the device, a box in front of every port, and a reflection behind every port that does not send.
const c = (re, im = 0) => ({ re, im }), add = (a, b) => c(a.re + b.re, a.im + b.im), sub = (a, b) => c(a.re - b.re, a.im - b.im), mul = (a, b) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re), abs = z => Math.hypot(z.re, z.im), div = (a, b) => { const n = b.re ** 2 + b.im ** 2; return c((a.re * b.re + a.im * b.im) / n, (a.im * b.re - a.re * b.im) / n) }, wave = (size, deg) => c(size * Math.cos(deg * Math.PI / 180), size * Math.sin(deg * Math.PI / 180));
/** Solves A X = Y. */
function solve(A, Y) {
  const n = A.length, m = A.map((r, i) => [...r, ...Y[i]]);
  for (let k = 0; k < n; k++) { let p = k; for (let i = k; i < n; i++) if (abs(m[i][k]) > abs(m[p][k])) p = i; [m[k], m[p]] = [m[p], m[k]]; for (let i = 0; i < n; i++) if (i !== k) { const f = div(m[i][k], m[k][k]); m[i] = m[i].map((v, j) => sub(v, mul(f, m[k][j]))) } }
  return m.map((r, i) => r.slice(n).map(v => div(v, r[i])));
}
const hz = Array.from({ length: 20 }, (_, k) => 1e9 * (k + 1)), eye = (i, j) => c(i === j ? 1 : 0);
/** Box and idle reflection of each port; each way of the tracking has a size and a delay of its own. */
const box = (p, f) => { const g = f / 1e9; return { d: wave(.05 + .01 * p, 20 * g + 30 * p), s: wave(.12 - .02 * p, -15 * g + 50 * p), out: wave(.8 + .03 * p, -9 * g * (1 + p / 5)), into: wave(.9 - .04 * p, -7 * g * (1 + p / 4)), idle: wave(.1 + .03 * p, 11 * g - 40 * p) } };
function reading(S, ports, f) {
  const n = ports.length, b = ports.map(p => box(p, f)), inner = solve(S.map((r, i) => r.map((v, j) => sub(eye(i, j), mul(v, b[j].s)))), S);
  const m = inner.map((r, i) => r.map((v, j) => add(i === j ? b[i].d : c(0), mul(mul(b[i].out, v), b[j].into)))), out = m.map(r => [...r]);
  for (let j = 0; j < n; j++) solve(m.map((r, i) => r.map((v, k) => sub(eye(i, k), k === j ? c(0) : mul(v, b[k].idle)))), m.map(r => [r[j]])).forEach((v, i) => { out[i][j] = v[0] });
  return out;
}
const flush = () => [[c(0), c(1)], [c(1), c(0)]], bent = f => { const t = wave(.93, -360 * f * 31e-12); return [[wave(.08, 9), t], [t, wave(.06, f / 1e9)]] };
const device = f => { const s = Array.from({ length: 4 }, () => Array(4)); for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) s[i][j] = s[j][i] = wave(i === j ? .2 : .2 + .1 * ((i + j) % 3), -(20 + 7 * i * j) * f / 1e9 + 40 * i); return s };
module.exports = { c, add, sub, mul, div, abs, wave, eye, solve, box, reading, hz, flush, bent, device };
