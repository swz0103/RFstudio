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
