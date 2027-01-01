const test = require('node:test'), a = require('node:assert/strict'), B = '../../build/packages/';
const { linearTicks, ticksOf } = require(B + 'chart/axes'), { appearanceTemplate, gridOf, markOf, minorsOf, validateAppearance } = require(B + 'model/appearance'), { lookAppearance, benchPlotSettings } = require(B + 'model/origin-style'), { validateSettings } = require(B + 'model/plot'), { renderPlot } = require(B + 'chart/multi');
const axis = more => ({ scale: 'linear', ...more }), draw = (settings, more = {}) => renderPlot({ id: 'p', title: '', kind: 'xy', grid: 'z', markers: [], traces: [{ id: 'a', sourceId: 's', name: 'A', param: '0,0', mode: 'db', color: '#1f5fa8' }], settings: { ...benchPlotSettings(), ...settings } }, [{ id: 'a', name: 'A', color: '#1f5fa8', axis: 'left', xLabel: 'x', yLabel: 'y', points: [{ x: 1, y: 0 }, { x: 9, y: 10 }], ...more }], false, { width: 600, height: 400 });

test('both distances and the start are the ones typed in', () => {
  a.deepEqual(ticksOf([1, 9], axis({ step: 2, from: 1 }), 1), { major: [1, 3, 5, 7, 9], minor: [2, 4, 6, 8], labels: ['1', '3', '5', '7', '9'] });
  const t = ticksOf([0, 1], axis({ step: .5, minorStep: .1 }), 1); a.deepEqual(t.major, [0, .5, 1]); a.deepEqual(t.minor, [.1, .2, .3, .4, .6, .7, .8, .9], 'none on top of a number');
  a.deepEqual(ticksOf([-3, 3], axis({ step: 2, from: 10 }), 0).major, [-2, 0, 2], 'counted in both directions'); a.deepEqual(ticksOf([0, 10], axis({ minorStep: 1 }), 0).minor, [1, 3, 5, 7, 9], 'numbers still chosen by themselves');
  a.deepEqual(linearTicks(0, 10, 1), ticksOf([0, 10], axis(), 1), 'nothing set, nothing changed'); a.ok(ticksOf([0, 1e6], axis({ minorStep: .1 }), 1).minor.length < 50, 'too many to draw');
});
test('every axis has marks and lines of its own', () => {
  const base = lookAppearance('paper'), q = { ...base, axes: { x: { major: 'out', minor: 'none', grid: { on: true, color: '#112233', width: 2, dash: '5 3' } }, left: { minorGrid: { on: true, color: '#445566', width: .4, dash: '' } } } }; validateAppearance(q);
  a.equal(markOf(q, 'x', 'major'), 'out'); a.equal(markOf(q, 'left', 'major'), 'in'); a.equal(gridOf(q, 'left', 'major').on, false); a.equal(gridOf({ ...base, grid: true }, 'right', 'major').on, false); a.equal(minorsOf({ ...q, minorTicks: 0 }, 'left'), 1);
  const s = draw({ appearance: q }); a.match(s, /data-grid="x-major"[^>]*stroke="#112233" stroke-width="2" stroke-dasharray="5 3"/); a.match(s, /data-grid="left-minor"/); a.doesNotMatch(s, /data-grid="(left-major|x-minor)"/);
  a.deepEqual(appearanceTemplate(q), q, 'kept in a style of the user'); a.notEqual(appearanceTemplate(q).axes.x.grid, q.axes.x.grid);
  for (const bad of [{ x: { major: 'up' } }, { z: {} }, { x: { grid: { on: true, color: 'red', width: 1, dash: '' } } }, { x: { grid: { on: true, color: '#000000', width: 0, dash: '' } } }, { x: { grid: { on: true, color: '#000000', width: 1, dash: '"/>' } } }]) a.throws(() => validateAppearance({ ...base, axes: bad }));
});
test('distances that make no sense are refused', () => { const s = benchPlotSettings(); validateSettings({ ...s, x: axis({ step: 1, minorStep: .5, from: -2 }) }); for (const x of [axis({ minorStep: 0 }), axis({ from: NaN }), { scale: 'log', minorStep: 1 }, { scale: 'log', from: 1 }]) a.throws(() => validateSettings({ ...s, x })); });
test('numbers of neighbouring marks differ however narrow the axis is, and round ones stay short', () => {
 const { linearTicks, formatTick } = require('../../build/packages/chart/axes'); let seed = 3; const u = () => (seed = seed * 16807 % 2147483647) / 2147483647;
 for (const centre of [2.4e9, 77e9, 1e6, 50, 1e-12]) for (const span of [1e-3, 1e-5, 1e-7, 1e-8]) for (let i = 0; i < 300; i++) { const lo = centre * (1 + span * u()), t = linearTicks(lo, lo + centre * span * (.5 + u())); a.equal(new Set(t.labels).size, t.labels.length, t.labels.join(' ')); t.labels.forEach((l, k) => a.ok(Math.abs(Number(l) - t.major[k]) <= (t.major[1] - t.major[0]) * 1e-3, `${l} ${t.major[k]}`)) }
 a.deepEqual(linearTicks(2.4e9, 2.4e9 + 1000).labels, ['2.4E9', '2.4000002E9', '2.4000004E9', '2.4000006E9', '2.4000008E9', '2.400001E9']); a.deepEqual(linearTicks(0, 1).labels, ['0', '0.2', '0.4', '0.6', '0.8', '1']); a.deepEqual(linearTicks(0, 1, 0, 6, .125).labels.slice(0, 3), ['0', '0.125', '0.25']); a.equal(formatTick(.1 + .2, .1), '0.3');
});
test('a log axis of one to three decades has more than its powers of ten', () => {
 const { logTicks, axisTicks } = require('../../build/packages/chart/axes'), L = Math.log10; let seed = 9; const u = () => (seed = seed * 16807 % 2147483647) / 2147483647;
 a.deepEqual(logTicks(-2, L(8.5)).labels, ['0.01', '0.03', '0.1', '0.3', '1', '3']); a.deepEqual(logTicks(L(.11), L(9.9)).labels, ['0.2', '0.5', '1', '2', '5']); a.deepEqual(logTicks(7, L(8.5e9)).labels, ['10^7', '3×10^7', '10^8', '3×10^8', '10^9', '3×10^9']); a.deepEqual(logTicks(0, 6).labels, ['1', '10', '100', '10^3', '10^4', '10^5', '10^6']); a.deepEqual(axisTicks(-2, 1, 'log', 1, 3).labels, ['0.01', '0.1', '1', '10']);
 for (let i = 0; i < 3000; i++) { const lo = 6 * u() - 3, hi = lo + 1 + 2 * u(), t = logTicks(lo, hi); a.ok(t.major.length >= 3, `${lo} ${hi}`); const all = [...t.major, ...t.minor].map(v => v.toFixed(6)); a.equal(new Set(all).size, all.length); for (let d = Math.floor(lo); d <= hi; d++) for (let k = 1; k < 10; k++) { const v = d + L(k); if (v > lo + 1e-6 && v < hi - 1e-6) a.ok(all.includes(v.toFixed(6)) || t.minor.length === 0 || hi - lo < 1, `${v}`) } }
});
