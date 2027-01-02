// A made-up analyzer with a calibration in which an adapter was forgotten, and its state file in the layout of a PNA .csa.
const { c, add, sub, mul, div } = require('./boards.cjs'), { embedTwelveTerm, correctTwelveTerm, solveKnownThru } = require('../../build/packages/calibration/twelve-term');
const turn = (size, angle) => c(size * Math.cos(angle), size * Math.sin(angle)), one = c(1);
/** What either port reflects while the other one sends. */
const ends = f => { const w = 2 * Math.PI * f; return { forward: turn(.08, w * 2e-11), reverse: turn(.11, -w * 4e-11) }; };
/** Error boxes at both ports and two switch positions, so that both directions belong together as they do in a real one. */
function analyzer(f) {
  const w = 2 * Math.PI * f, box = (ps, loss, r1, r2) => { const t = turn(loss, -w * ps * 1e-12); return [[turn(r1, w * 3e-11), t], [t, turn(r2, -w * 5e-11)]]; };
  const [[x11, x12], [x21, x22]] = box(410, .8, .03, .06), [[y11, y12], [y21, y22]] = box(370, .77, .05, .04), { forward: gf, reverse: gr } = ends(f), df = sub(one, mul(y22, gf)), dr = sub(one, mul(x11, gr));
  return { forward: { directivity: x11, sourceMatch: x22, reflectionTracking: mul(x21, x12), loadMatch: add(y11, div(mul(mul(y12, y21), gf), df)), transmissionTracking: div(mul(x21, y21), df), isolation: c(0) },
    reverse: { directivity: y22, sourceMatch: y11, reflectionTracking: mul(y12, y21), loadMatch: add(x22, div(mul(mul(x12, x21), gr), dr)), transmissionTracking: div(mul(x12, y12), dr), isolation: c(0) } };
}
/** Transmission of the adapter: a delay and a loss that grows with the root of the frequency. */
const adapter = (ps, loss = 0) => f => turn(Math.exp(-loss * Math.sqrt(f / 1e9)), -2 * Math.PI * f * ps * 1e-12);
/** The terms that come out when a thru with transmission t is taken for one without length. */
const forgot = (e, t) => { const way = d => ({ ...d, loadMatch: mul(d.loadMatch, mul(t, t)), transmissionTracking: mul(d.transmissionTracking, t) }); return { forward: way(e.forward), reverse: way(e.reverse) }; };
/** The same for any thru, with its reflections. */
const forgotWhole = (e, thru) => { const own = d => ({ directivity: d.directivity, sourceMatch: d.sourceMatch, reflectionTracking: d.reflectionTracking }); return solveKnownThru(own(e.forward), own(e.reverse), [[c(0), one], [one, c(0)]], embedTwelveTerm(thru, e), { forward: c(0), reverse: c(0) }); };
/** What the analyzer writes for a network when its terms are wrong. */
const seen = (n, right, wrong) => { const data = new Float64Array(n.data.length); Array.from(n.freqHz, (f, k) => { const s = [0, 1].map(i => [0, 1].map(j => c(n.data[8 * k + 4 * i + 2 * j], n.data[8 * k + 4 * i + 2 * j + 1]))), v = correctTwelveTerm(embedTwelveTerm(s, right[k]), wrong[k]).value; v.forEach((r, i) => r.forEach((z, j) => { data[8 * k + 4 * i + 2 * j] = z.re; data[8 * k + 4 * i + 2 * j + 1] = z.im; })); }); return { ...n, data, sourceId: n.sourceId + ' seen' }; };
const word = t => { const b = Buffer.alloc(4 + 2 * t.length); b.set([0xff, 0xfe, 0xff, t.length]); b.write(t, 4, 'utf16le'); return b; };
const NAMES = [['forward', 1, 2], ['reverse', 2, 1]].flatMap(([way, own, far]) => [['directivity', `Directivity(${own},${own})`], ['sourceMatch', `SourceMatch(${own},${own})`], ['reflectionTracking', `ReflectionTracking(${own},${own})`], ['loadMatch', `LoadMatch(${far},${own})`], ['transmissionTracking', `TransmissionTracking(${far},${own})`], ['isolation', `CrossTalk(${far},${own})`]].map(([term, name]) => [name, e => e[way][term]]));
function block(name, values, size = values.length) {
  const head = Buffer.alloc(40), body = Buffer.alloc(8 * values.length); head.writeUInt32LE(8 * size + 40, 2); head.writeUInt32LE(8 * size + 20, 16); head.writeUInt32LE(size, 36); values.forEach((z, k) => { body.writeFloatLE(z.re, 8 * k); body.writeFloatLE(z.im, 8 * k + 4); }); return Buffer.concat([word(name), head, body]);
}
/** `skip` leaves blocks out, `extra` adds more behind them. */
function stateFile(hz, terms, { thru = terms.map((e, k) => embedTwelveTerm([[c(0), one], [one, c(0)]], e)), skip = [], extra = [], ranges = 1 } = {}) {
  const range = Buffer.alloc(36); range.writeUInt32LE(ranges, 0); range.writeUInt32LE(hz.length, 4); range.writeUInt32LE(1, 8); range.writeUInt32LE(1, 12); range.writeDoubleLE(hz[0], 16); range.writeDoubleLE(hz.at(-1), 24); range.writeUInt32LE(hz.length, 32);
  const blocks = [...NAMES.map(([name, of]) => [name, terms.map(of)]), ...[1, 2].flatMap(i => [1, 2].map(j => [`Thru(${i},${j})`, thru.map(m => m[i - 1][j - 1])]))].filter(([name]) => !skip.includes(name));
  return Buffer.concat([word('Made-up analyzer'), Buffer.alloc(7), word('PrimaryRangeFrequencies'), range, ...blocks.map(([name, v]) => block(name, v)), ...extra, Buffer.alloc(64)]);
}
module.exports = { analyzer, ends, adapter, forgot, forgotWhole, seen, stateFile, block };
