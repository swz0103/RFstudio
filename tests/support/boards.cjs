// Made-up circuit boards whose parts are known: two halves of a thru, with something soldered between or behind them.
const { add, sub, mul, div } = require('../../build/packages/rf-core/complex'), { abcdToScattering } = require('../../build/packages/rf-core/two-port');
const c = (re, im = 0) => ({ re, im }), one = c(1), none = c(0), inv = z => div(one, z);
const times = (...m) => m.reduce((a, b) => a.map(r => [0, 1].map(j => add(mul(r[0], b[0][j]), mul(r[1], b[1][j])))));
const series = z => [[one, z], [none, one]], shunt = y => [[one, none], [y, one]], turned = ([[a, b], [e, d]]) => [[d, b], [e, a]];
/** Uniform line: ohms, picoseconds, nepers at 1 GHz growing with the root of the frequency. */
const line = (ohms, ps, loss = 0) => w => { const a = loss * Math.sqrt(w / (2e9 * Math.PI)), b = w * ps * 1e-12, ch = c(Math.cosh(a) * Math.cos(b), Math.sinh(a) * Math.sin(b)), sh = c(Math.sinh(a) * Math.cos(b), Math.cosh(a) * Math.sin(b)); return [[ch, c(sh.re * ohms, sh.im * ohms)], [c(sh.re / ohms, sh.im / ohms), ch]]; };
const rlc = (r, l, cap) => w => c(r, (l ? w * l : 0) - (cap ? 1 / (w * cap) : 0)), y = f => w => inv(f(w));
const all = n => ({ network: n, ports: Array.from({ length: n.ports }, (_, i) => i) });
let made = 0;
const net = (hz, ports, at) => { const data = new Float64Array(2 * ports * ports * hz.length); hz.forEach((f, k) => at(2 * Math.PI * f, k).forEach((r, i) => r.forEach((z, j) => { const q = 2 * (k * ports * ports + i * ports + j); data[q] = z.re; data[q + 1] = z.im; }))); return { ports, waveDef: 'power', freqHz: Float64Array.from(hz), data, mask: new Uint8Array(ports * ports * hz.length).fill(1), z0: Array.from({ length: ports }, () => ({ re: 50, im: 0 })), sourceId: 'made' + ++made }; };
/** Boards between two fixtures. `left` and `right` give chain matrices, the right one from the plane outwards. */
function boards(hz, left, right) {
  const gamma = (m, load) => { const [[a, b], [e, d]] = m, n = add(a, mul(b, load)), q = mul(add(e, mul(d, load)), c(50)); return div(sub(n, q), add(n, q)); };
  return { through: f => all(net(hz, 2, w => abcdToScattering(f ? times(left(w), f(w), right(w)) : times(left(w), right(w)), 50))),
    /** An admittance behind either half, as two one-port files. */
    behind: f => [left, w => turned(right(w))].map(h => all(net(hz, 1, w => [[gamma(h(w), f(w))]]))) };
}
const device = (hz, f) => net(hz, 2, w => abcdToScattering(f(w), 50));
const worst = (outcome, n) => Math.max(...outcome.rows.flatMap((r, k) => r.s ? r.s.flatMap((q, i) => q.map((z, j) => Math.hypot(z.re - n.data[2 * (k * 4 + 2 * i + j)], z.im - n.data[2 * (k * 4 + 2 * i + j) + 1]))) : [Infinity]));
const grid = (from, to, count) => Array.from({ length: count }, (_, k) => from + k * (to - from) / (count - 1));
module.exports = { c, one, none, inv, times, series, shunt, turned, line, rlc, y, all, net, boards, device, worst, grid, add, sub, mul, div };
