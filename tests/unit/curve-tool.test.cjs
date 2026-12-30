const test = require('node:test');
const assert = require('node:assert/strict');
const { runCurve, parseBands, rising, unitOf, curveDefaults, CURVE_OPS } = require('../../build/packages/app/curve-tool.js');

const line = (n, x, y) => Array.from({ length: n }, (_, i) => ({ x: x(i), y: y(x(i)) })), curve = (points, x = '時間 (s)', y = 'V (V)') => ({ points, x, y });
const run = (op, a, more = {}, b, from, to) => runCurve(op, a, b, { ...curveDefaults, ...more }, from, to);
const value = (r, name) => { const v = r.values.find(q => q[0] === name); assert.ok(v, `${name} in ${r.values.map(q => q[0])}`); return v[1]; };
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test('smoothing and slope are exact on a parabola', () => {
  const a = curve(line(41, i => i / 10, x => 3 * x * x - 2 * x + 1));
  near(value(run('smooth', a), '拿掉的雜訊 (RMS)'), 0, 1e-12);
  const s = run('slope', a); for (const p of s.curves[0].points) near(p.y, 6 * p.x - 2, 1e-9); near(value(s, '最陡處'), 4); assert.equal(s.values[1][2], 'V/s');
});

test('area carries its unit, gaps are not joined and dB is refused', () => {
  const a = curve(line(101, i => i / 10, x => 2 * x)), r = run('integral', a); near(value(r, '面積'), 100, 1e-9); near(value(r, '曲線平均'), 10, 1e-9); assert.equal(r.values[0][2], 'V·s');
  const holed = curve(a.points.map(p => p.x === 5 ? { x: 5, y: NaN } : p)); assert.ok(value(run('integral', holed), '有數據的比例') < 100);
  near(value(run('integral', a, {}, undefined, 0, 5), '面積'), 25, 1e-9);
  assert.throws(() => run('integral', curve(a.points, '頻率 (GHz)', 'S21 (dB)')), /不能直接積分/); assert.throws(() => run('smooth', holed), /缺值/);
});

test('statistics weigh X, not samples', () => {
  const r = run('stats', curve([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 9, y: 0 }, { x: 10, y: 10 }])); near(value(r, '曲線平均'), .5); near(value(r, '最大處'), 10); near(value(r, '各點平均'), 2.5); near(value(r, '各點標準差'), 5);
  assert.match(run('stats', curve([{ x: 0, y: NaN }, { x: 1, y: 3 }, { x: 2, y: 5 }])).head, /統計/);
  const e = run('error', curve(line(11, i => i, x => x)), {}, curve(line(11, i => i, x => 7 - x))); near(value(e, '交點'), 3.5);
});

test('a baseline is taken from its reference ranges only', () => {
  const bump = x => x > 4 && x < 6 ? Math.sin((x - 4) * Math.PI / 2) : 0, a = curve(line(101, i => i / 10, x => 2 + .3 * x + bump(x)));
  for (const bands of ['', '0~3, 7~10', '0-3、7-10']) for (const p of run('baseline', a, { bands }).curves[1].points) near(p.y, bump(p.x), 1e-9);
  assert.throws(() => run('baseline', a, { bands: '3~1' }), /不是範圍/); assert.deepEqual(parseBands('-2~-1, 1e-3-2'), [[-2, -1], [.001, 2]]);
});

test('the spectrum of a tone has its frequency and amplitude', () => {
  const r = run('spectrum', curve(line(200, i => i / 100, x => 5 + 1.5 * Math.sin(2 * Math.PI * 12 * x)))); near(value(r, '最強成分'), 12, 1e-6); near(value(r, '它的幅度'), 1.5, 1e-6); near(value(r, '它的週期'), 1 / 12, 1e-6);
  near(value(r, '頻率解析度'), .5, 1e-9); assert.equal(r.curves[0].x, '頻率 (1/s)'); assert.throws(() => run('spectrum', curve([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 3, y: 0 }])), /間距/);
});

test('peaks and dips are found with their widths', () => {
  const dip = (x, c, d) => -d / (1 + ((x - c) / .1) ** 2), a = curve(line(1001, i => i / 100, x => dip(x, 3, 20) + dip(x, 7, 30)), '頻率 (GHz)', 'S11 (dB)');
  const r = run('peaks', a, { dips: true, prominence: 5 }); assert.equal(r.table.rows.length, 2); near(r.table.rows[0][0], 3, .011); near(value(r, '最低處'), 7, .011); near(r.table.rows[1][3], .2, .003);
  assert.equal(run('peaks', a, { dips: true, prominence: 25 }).table.rows.length, 1);
});

test('bandwidth by drop from the peak and by a fixed level', () => {
  const a = curve(line(2001, i => i / 200, x => -Math.abs(x - 5) * 3), '頻率 (GHz)', 'S21 (dB)'), r = run('width', a); near(value(r, '帶寬'), 2, 1e-9); near(value(r, '中心'), 5, 1e-9); near(value(r, '相對帶寬'), 40, 1e-9);
  near(value(run('width', a, { edge: 'below', level: -9 }), '帶寬'), 2, 1e-9); assert.match(run('width', a, { edge: 'below', level: -9 }).head, /邊界|段/); assert.match(run('width', a, { edge: 'above', level: 1 }).head, /沒有/);
});

test('delay of a straight phase', () => {
  const a = curve(line(101, i => 1 + i / 10, x => 30 - 360 * .25 * x), '頻率 (GHz)', 'S21 展開相位 (°)'), r = run('delay', a); near(value(r, '延遲'), 250, 1e-6); near(value(r, '最大相位偏離'), 0, 1e-9); assert.throws(() => run('delay', curve(a.points)), /S 參數/);
});

test('two curves on different grids are subtracted and compared', () => {
  const a = curve(line(11, i => i, x => 2 * x)), b = curve(line(21, i => i / 2, x => 2 * x - .5));
  const r = run('math', a, {}, b); near(value(r, '平均'), .5, 1e-12); assert.equal(r.values[0][2], 'V'); assert.equal(run('math', a, { math: 'mul' }, b).values[0][2], 'V·V');
  const e = run('error', a, { tolerance: .4 }, b); near(value(e, '最大差距'), .5, 1e-12); assert.match(e.head, /超出/); assert.match(run('error', a, { tolerance: .6 }, b).head, /在容許/);
  assert.throws(() => run('math', a, {}, curve(b.points, 'x (m)')), /X 單位/); assert.throws(() => run('math', a, {}, curve(b.points, a.x, 'I (A)')), /單位不同/); assert.throws(() => run('math', a, { math: 'div' }, { ...b, y: 'S (dB)' }), /不能乘除/); assert.throws(() => run('math', a), /第二條/);
});

test('resampling keeps the ends, a falling sweep is turned round, repeated X is refused', () => {
  const r = run('resample', curve(line(11, i => 10 - i, x => x * 3)), { count: 21 }); assert.equal(r.table.rows.length, 21); for (const [x, y] of r.table.rows) near(y, 3 * x, 1e-12);
  assert.throws(() => rising([{ x: 0, y: 0 }, { x: 0, y: 1 }]), /不能重複/); assert.equal(unitOf('Id [mA]'), 'mA'); assert.equal(unitOf('S21'), ''); assert.equal(CURVE_OPS.length, 12);
});
