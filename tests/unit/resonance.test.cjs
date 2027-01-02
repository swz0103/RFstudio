const test = require('node:test'), assert = require('node:assert/strict'), root = '../../build/packages/';
const { resonance } = require(root + 'analysis/resonance'), { parseTouchstone } = require(root + 'parsers/touchstone');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, expected ${b}`);
const C = (re, im = 0) => ({ re, im }), mul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re), div = (a, b) => { const d = b.re ** 2 + b.im ** 2; return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); }, turn = a => C(Math.cos(a), Math.sin(a));
const F = 2e9, QL = 400, band = (n, widths) => Array.from({ length: n }, (_, k) => F * (1 + (k / (n - 1) - .5) * widths / QL)), t = f => f / F - F / f;
/** Park and Miller's numbers, and Box and Muller's pairs of them. */
const noise = seed => { const u = () => (seed = seed * 48271 % 2147483647) / 2147483647; return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); };
const text = v => `${v.re} ${v.im}`, zero = C(0);
const one = (f, s) => parseTouchstone('r.s1p', '# Hz S RI R 50\n' + f.map(x => x + ' ' + text(s(x))).join('\n'));
const two = (f, s21, s11 = () => zero, s22 = () => zero) => parseTouchstone('r.s2p', '# Hz S RI R 50\n' + f.map(x => [x, text(s11(x)), text(s21(x)), text(s21(x)), text(s22(x))].join(' ')).join('\n'));
/** far + size / (1 + j QL t), turned by a line of `seconds`. */
const circle = (far, size, seconds = 0) => f => mul(C(far.re + div(size, C(1, QL * t(f))).re, far.im + div(size, C(1, QL * t(f))).im), turn(-2 * Math.PI * (f - F) * seconds));

test('a peak, a dip and a reflection give their loaded and unloaded Q and say what they are', () => {
  const f = band(201, 3);
  const peak = resonance(two(f, circle(zero, C(.3, .4)))); assert.equal(peak.seen, 'through'); assert.equal(peak.sides, 'equal'); near(peak.loaded.value, QL, 1e-6, 'QL'); near(peak.hz.value, F, 1, 'f'); near(peak.unloaded.value, QL / (1 - .5), 1e-6, 'Q0'); assert.ok(!peak.line && !peak.neighbour);
  const dip = resonance(two(f, circle(C(.6, -.8), C(-.42, .56)))); assert.equal(dip.seen, 'notch'); near(dip.loaded.value, QL, 1e-6, 'QL'); near(dip.unloaded.value, QL / (1 - .7), 1e-5, 'Q0');
  const end = resonance(one(f, circle(C(0, 1), C(0, -1.2)))); assert.equal(end.seen, 'reflection'); near(end.loaded.value, QL, 1e-6, 'QL'); near(end.unloaded.value, QL / (1 - .6), 1e-5, 'Q0');
  for (const r of [peak, dip, end]) { assert.ok(r.off < 1e-9); const v = r.at(F); assert.ok(Number.isFinite(v.re + v.im)); assert.equal(r.count, f.filter(x => x >= r.from && x <= r.to).length); assert.ok(r.count >= 100 && r.count <= 201); }
});
test('a line in the file is found and does not change Q; without one none is claimed', () => {
  const f = band(201, 3);
  for (const ns of [.5, 5, 40]) { const r = resonance(one(f, circle(C(0, 1), C(0, -1.2), ns * 1e-9))); assert.ok(r.line, ns + ' ns'); near(r.loaded.value, QL, 1e-4, 'QL'); near(r.unloaded.value, QL / .4, 1e-3, 'Q0'); }
  assert.equal(resonance(one(f, circle(C(0, 1), C(0, -1.2)))).line, false);
  // Told to leave the line out, the fit answers what the paper's six terms answer: something else.
  const six = resonance(one(f, circle(C(0, 1), C(0, -1.2), 2e-8)), undefined, 'circle'); assert.equal(six.line, false); assert.ok(Math.abs(six.loaded.value / QL - 1) > .01);
});
test('the tail of a neighbour is told from the resonance', () => {
  const f = band(201, 3), tail = x => { const v = circle(C(0, 1), C(0, -1.2))(x), far = div(C(.05), C(1, 40 * (x / (F * 1.04) - F * 1.04 / x))); return C(v.re + far.re, v.im + far.im); };
  const r = resonance(one(f, tail)), plain = resonance(one(f, tail), undefined, 'circle'); assert.ok(r.neighbour); assert.ok(Math.abs(r.loaded.value / QL - 1) < Math.abs(plain.loaded.value / QL - 1) / 5, `${r.loaded.value} against ${plain.loaded.value}`); near(r.loaded.value / QL, 1, 2e-3, 'QL');
});
test('both reflections of a peak tell the unloaded Q when the sides couple unlike', () => {
  // A parallel resonator of conductance G between sides that bring g1 and g2: S21 = 2√(g1 g2)/(G + g1 + g2 + jB).
  const G = .01, g1 = .004, g2 = .001, sum = G + g1 + g2, Q0 = QL * sum / G, f = band(201, 3), y = x => div(C(1), C(1, QL * t(x)));
  const s21 = x => { const v = y(x), k = 2 * Math.sqrt(g1 * g2) / sum; return C(k * v.re, k * v.im); }, back = g => x => { const v = y(x); return C(2 * g / sum * v.re - 1, 2 * g / sum * v.im); };
  const r = resonance(two(f, s21, back(g1), back(g2))); assert.equal(r.sides, 'measured'); near(r.unloaded.value, Q0, 1e-6 * Q0, 'Q0');
  const guess = resonance(two(f, s21)); assert.equal(guess.sides, 'equal'); assert.ok(Math.abs(guess.unloaded.value / Q0 - 1) > .05, 'equal sides are another resonator');
});
test('with noise the range holds the true value, and is wider for fewer points', () => {
  let held = 0, all = 0; const wide = [];
  for (const n of [41, 401]) for (let seed = 1; seed <= 12; seed++) {
    const g = noise(seed * 7919), f = band(n, 2), clean = circle(C(.6, -.8), C(-.42, .56)), r = resonance(two(f, x => { const v = clean(x); return C(v.re + .003 * g(), v.im + .003 * g()); }));
    all++; held += Math.abs(r.loaded.value - QL) <= r.loaded.range; if (seed === 1) wide.push(r.loaded.range); assert.ok(r.loaded.range > 0 && r.hz.range > 0 && r.unloaded.range > 0); near(r.loaded.value / QL, 1, .05, 'QL');
  }
  assert.ok(held >= all - 3, `${held} of ${all}`); assert.ok(wide[0] > 2 * wide[1]);
});
test('what the points do not decide is averaged over the ways, and so is the range', () => {
  // Noise of 2 % of the diameter on a plain circle: a line or a neighbour is seldom claimed, and the value is none of a single way.
  const f = band(41, 2), clean = circle(C(.6, -.8), C(-.42, .56)), net = seed => { const g = noise(seed * 7919); return two(f, x => { const v = clean(x); return C(v.re + .014 * g(), v.im + .014 * g()); }); };
  let claimed = 0, wider = 0, apart = 0; for (let seed = 1; seed <= 40; seed++) {
    const n = net(seed), r = resonance(n); claimed += r.line || r.neighbour; if (seed > 12) continue; const ways = ['circle', 'line', 'neighbour', 'both'].flatMap(t => { try { return [resonance(n, [r.from, r.to], t).loaded]; } catch { return []; } }), v = ways.map(w => w.value);
    const own = resonance(n, [r.from, r.to]); assert.ok(own.loaded.value > Math.min(...v) && own.loaded.value < Math.max(...v)); apart += Math.min(...v.map(x => Math.abs(x - own.loaded.value))) > 1e-6 * QL; wider += own.loaded.range > Math.min(...ways.map(w => w.range)) * 1.05;
  }
  assert.ok(claimed <= 8, `${claimed} of 40`); assert.ok(apart >= 11, `${apart} of 12`); assert.ok(wider >= 11, `${wider} of 12`);
});
test('with a line in the file the height of the circle tells the coupling of a peak, not its diameter', () => {
  // The line lets a leakage and a larger circle look alike, so the diameter is known ten times worse.
  const f = band(201, 2), at = circle(zero, C(.3, 0), .6 / (2 * F / QL)), e = []; for (let seed = 1; seed <= 12; seed++) { const g = noise(seed * 7919), r = resonance(two(f, x => { const v = at(x); return C(v.re + .002 * .3 * g(), v.im + .002 * .3 * g()); }), undefined, 'line'); e.push(r.unloaded.value / (QL / .7) - 1); }
  const rms = Math.sqrt(e.reduce((t, v) => t + v * v, 0) / e.length); assert.ok(rms < .008, `${rms}`);
});
test('a band that is asked for is used whole, and the band that is chosen holds about one width on either side', () => {
  const f = band(801, 40), net = one(f, circle(C(0, 1), C(0, -1.2)));
  const own = resonance(net); near((own.to - own.from) / (F / QL), 2, .2, 'widths'); near(own.loaded.value, QL, 1e-5, 'QL');
  const asked = resonance(net, [F * (1 - 5 / QL), F * (1 + 5 / QL)]); near((asked.to - asked.from) / (F / QL), 10, .2, 'widths'); near(asked.loaded.value, QL, 1e-5, 'QL');
});
test('what is not one resonance is refused', () => {
  const f = band(201, 3);
  assert.throws(() => resonance(one(f.slice(0, 8), circle(C(0, 1), C(0, -1.2)))), /至少要有 11 個頻率點/);
  assert.throws(() => resonance(one(f, () => C(.5, .2))), /看不出單一的共振/);
  assert.throws(() => resonance(one(f, x => turn(-2 * Math.PI * x * 3e-9))), /看不出單一的共振/, 'a line alone');
  // Noise about a level and about a slope: the same without a circle describes it as well.
  let refused = 0; for (let seed = 1; seed <= 20; seed++) { const g = noise(seed * 104729); try { resonance(one(f, x => C(.5 + .2 * t(x) * QL + .01 * g(), .2 + .01 * g()))); } catch (e) { assert.match(e.message, /看不出單一的共振/); refused++; } }
  assert.ok(refused >= 17, `${refused} of 20`);
  assert.throws(() => resonance(one(f, circle(C(0, 1), C(0, -1.2))), [F * (1 + .5 / QL), F * (1 + 1.5 / QL)]), /看不出單一的共振/, 'the resonance lies outside the band');
});
