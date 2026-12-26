const test = require('node:test'), a = require('node:assert/strict');
const { MM, gridAt, scaleAt, validatePageSetup } = require('../../build/packages/rf-visio/page-setup');
const whole = v => Math.abs(v - Math.round(v)) < 1e-9;

test('grid, numbers and marks share one scale at every zoom', () => {
  let last = Infinity;
  for (let z = .1; z <= 6; z *= 1.01) {
    const px = MM * z, s = scaleAt(px), g = gridAt(undefined, z);
    a.ok(whole(s.step / s.line) && whole(s.line / s.tick), `at ${z}`); a.ok(s.step * px >= 48 && s.line * px >= 9.5 && s.tick * px >= 3.2, `room at ${z}`);
    a.ok(s.step > s.line, `lines between the numbers at ${z}`); a.ok(s.line * px < 30, `not too far apart at ${z}`); a.ok(s.line <= last); last = s.line;
    a.deepEqual([g.gap, g.strong, g.snap], [s.line * MM, s.step * MM, s.tick * MM]);
  }
  a.deepEqual(scaleAt(MM), { step: 20, line: 5, tick: 1 });
});
test('a distance typed in stays; the grid of earlier Visio files follows the view again', () => {
  const own = { gap: 10 * MM, x: 3 }; a.deepEqual([.5, 3].map(z => gridAt(own, z).gap), [own.gap, own.gap]); a.equal(gridAt(own, 1).snap, 5 * MM); a.equal(gridAt(own, 1).x, 3);
  a.equal(gridAt({ snap: 7 }, 1).snap, 7); const old = validatePageSetup({ gap: 18.898, snap: 3.78, y: 48 }); a.ok(gridAt(old, 1).auto); a.equal(gridAt(old, 3).gap, scaleAt(MM * 3).line * MM); a.equal(gridAt(old, 1).y, 48);
});
