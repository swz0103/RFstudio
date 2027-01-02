"""Where the switch terms of an unknown thru calibration (SOLR) can come from when nobody measured them.

An analyzer without a fourth receiver cannot measure them, and most people do not know that they are missing. Two other
sources are tried against the measured files, each time on readings that still hold the switch terms:

- state: another calibration of the same analyzer. Its load matches hold them (Marks 1997, 10.1109/ARFTG.1997.327265).
- matched: the thru is taken for one that reflects nothing. Then its reflections show the load matches.

1. Ten calibrations of one chip that NIST repeated over three months (mds2-2808, 1 to 110 GHz). What is right is a
   multiline TRL of the same day by scikit-rf. Its error boxes give the readings of short, open and load; the thru, which
   is a line, and the devices, two more lines and a series resistor, are as they were read. The state is the calibration
   of another day. The switch files of that other day are tried too, in place of those measured with the readings.
2. Coax up to 40 GHz with traceable standards (the files of SRM). The state is made by scikit-rf from the same pieces
   with the definition of the thru. Only the thru was measured through, so three devices without errors are read by way
   of those twelve terms, and the thru itself is compared with its definition.

The matched thru is worked out in NumPy as well, from the quadratic as it stands in the survey of the literature and
not as the product does it, and has to give the same devices.

3. The check of switch terms compares two parts. One hundred sweeps of the same coax thru, each against the mean of the
   others, reflect the same: whichever way the files are used, next to nothing changes, and the check has to keep quiet.
   Whether one way is nearer than another is worked out in NumPy and SciPy as well. The same for made-up noise, equal in
   all readings: on its own it makes the files look wrong, because using them adds the noise of two more readings. And for lines
   close to 50 ohm under more and more noise, where the answer changes from clear to hidden: the product has to say what
   follows from the values of NumPy."""
import json
import subprocess
import warnings
from pathlib import Path

import numpy as np
import skrf as rf
from line_sets import PIN, URL, calibrations
from nist_boxes import complex_of, correct, embed, flat, lengths_of, taken_for_flush, truth, two, unswitch
from scipy.stats import t as student
from skrf.calibration import TwelveTerm
from srm_coax import REV, archive, definitions

ROOT = Path(__file__).resolve().parents[2]
WAYS = ('files', 'state', 'matched', 'none')
SAME = 1e-9  # between the product and NumPy
JS = r"""
const { runCalibration } = require('./build/packages/calibration/workflow'), { AdapterCheck } = require('./build/packages/calibration/adapter');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const pick = (ports, v, f) => ({ ports: ports === 2 ? [0, 1] : [0], network: { sourceId: 'n' + ++id, ports, waveDef: 'power', z0: Array(ports).fill(fifty), freqHz: Float64Array.from(f), data: Float64Array.from(v), mask: new Uint8Array(ports * ports * f.length).fill(1) } });
(async () => {
  const out = [];
  for (const q of x) {
    const both = v => v.map(r => pick(1, r, q.f)), file = v => ({ kind: 'file', picks: [0, 1].map(() => pick(1, v, q.f)) }), ends = new AdapterCheck({ freqHz: Float64Array.from(q.f), terms: Float64Array.from(q.state) }).switchFile(50);
    const switches = { files: both(q.switches), state: [0, 1].map(p => ({ network: ends, ports: [p] })) }, r = { ends: Array.from(ends.data) };
    if (q.day) switches.day = both(q.day);
    for (const way of ['files', 'state', 'matched', 'none', ...(q.day ? ['day'] : [])]) {
      r[way] = [];
      for (const dut of q.devices) {
        const o = await runCalibration({ method: 'solt', dut: pick(2, dut, q.f), thru: [pick(2, q.thru, q.f)], measured: { short: both(q.short), open: both(q.open), load: both(q.load) },
          definitions: { short: q.known ? file(q.known.short) : { kind: 'ideal' }, open: q.known ? file(q.known.open) : { kind: 'ideal' }, load: q.known ? file(q.known.load) : { kind: 'ideal' }, thru: { kind: 'unknown', ...(way === 'matched' ? { matched: true } : {}) } }, ...(switches[way] ? { switches: switches[way] } : {}) });
        r[way].push({ s: o.rows.map(v => v.s ? v.s.flat().flatMap(z => [z.re, z.im]) : null), most: o.thruSwitch ?? null, verdict: o.switching?.verdict ?? null, delay: o.thruSigns[0].seconds });
      }
    }
    out.push(r);
  }
  process.stdout.write(JSON.stringify(out));
})();
"""


SWEEPS = r"""
const { nearer, switchCheck } = require('./build/packages/calibration/switch-check');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const net = (ports, v) => ({ sourceId: 'n' + ++id, ports, waveDef: 'power', z0: Array(ports).fill(fifty), freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(ports * ports * x.f.length).fill(1) });
const g = x.switches.map(v => net(1, v)), rows = v => x.f.map((_, k) => v.map(l => ({ re: l[2 * k], im: l[2 * k + 1] })));
process.stdout.write(JSON.stringify(x.pairs.map(({ lines, left, noise }) => { const n = lines.map(v => net(2, v)), [none, given, swapped] = left.map(rows);
  return { says: [[0, 1], [1, 0]].map(o => switchCheck([{ lines: n, gammas: o.map(i => g[i]) }], true).verdict ?? 'nothing'), nearer: [nearer(given, none, noise[0]), nearer(given, swapped, noise[1])] }; })));
"""


def spread(z):
    n = len(z)
    v = max(1, round(.4 * n ** (2 / 3)))
    j = np.arange(1, v + 1)[:, None]
    slow = np.sqrt(2 / n) * (np.cos(np.pi * j * (np.arange(n) + .5) / n) * z).sum(1)
    return np.sqrt(n * (slow ** 2).mean()) * student.ppf(.975, v)


def nearer(given, other, noise):
    """Above 1: what `other` leaves over is nearer to nothing than what `given` does, at 95 %. Davidson and MacKinnon 1981 with the
    standard error of Lazarus, Lewis, Stock and Watson 2018, equations 4 and 10. 0 if noise alone can make them so different."""
    d = given - other
    size = (abs(d) ** 2).sum()
    made = noise * min((abs(given) ** 2).sum(0), (abs(other) ** 2).sum(0), key=sum)
    if size - made.sum() <= 2 ** .5 * spread(made):
        return 0.
    place = (np.conj(d) * given).real.sum() / size
    return (place - .5) * size / spread((np.conj(d) * (given - place * d)).real.sum(0))


def product(cases, program=JS):
    done = subprocess.run(['node', '-e', program], cwd=ROOT, input=json.dumps(cases), text=True, capture_output=True)
    assert done.returncode == 0, done.stderr[-2000:]
    return json.loads(done.stdout)


def one(m, box):
    """Reflection behind an error box."""
    D, S, R = box
    return (m - D) / (R + S * (m - D))


def matched(m, a, b, delay, f):
    """Twelve terms from the boxes of both ports and the reading of a thru without reflections: with y the reflections seen
    at its two ends and t the square of its transmission, (p2 t + D2 y1)(p1 t + D1 y2) = c t, p = R - D S."""
    (D1, S1, R1), (D2, S2, R2) = a, b
    y1, y2, p1, p2 = one(m[:, 0, 0], a), one(m[:, 1, 1], b), R1 - D1 * S1, R2 - D2 * S2
    c = m[:, 1, 0] * m[:, 0, 1] * (1 - S1 * y1) * (1 - S2 * y2)
    roots = np.array([np.roots(v) for v in np.stack([p1 * p2, p2 * D1 * y2 + p1 * D2 * y1 - c, D1 * D2 * y1 * y2], 1)])
    near = c / p1 / p2
    t = roots[np.arange(len(c)), abs(roots - near[:, None]).argmin(1)]
    s = np.sqrt(t)
    s = np.where((s * np.exp(2j * np.pi * f * delay)).real < 0, -s, s)
    zero = 0 * t
    return np.stack([D1, S1, R1, y1 / t, m[:, 1, 0] * (1 - S1 * y1) / s, zero, D2, S2, R2, y2 / t, m[:, 0, 1] * (1 - S2 * y2) / s, zero], 1)


def boxes(known, read):
    """Directivity, source match and tracking from three reflections."""
    a = np.stack([np.ones_like(known), np.array(read) * known, known], -1)
    D, S, q = np.linalg.solve(np.moveaxis(a, 1, 0), np.array(read).T[..., None])[..., 0].T
    return D, S, q + D * S


rms = lambda a: float(np.sqrt(np.mean(abs(np.array(a)) ** 2)))
shaped = lambda q: np.array([complex_of(v) for v in q['s']]).reshape(-1, 2, 2)
report = dict(source=[URL, f'srm-calibration {REV}'], sha256=PIN)

# 1. NIST
held = list(calibrations())
assert len(held) == 10
lengths = lengths_of(held)
DEVICES = ('L3', 'L6', 'Rs')
cases, asked = [], []
for i, (name, f, raw, (gf, gr)) in enumerate(held):
    _, other_f, other_raw, other_switch = held[(i + 5) % len(held)]
    k = f >= 1e9
    assert np.array_equal(other_f, f)
    e, parts = truth(f, raw, gf, gr, lengths)
    there, _ = truth(f, other_raw, *other_switch, lengths)
    # The thru of the other day sets its load matches: what is left over of L1 with the switch terms of that day.
    state = taken_for_flush(there, other_raw['L1'])
    seen = [embed(two(0 * gf + v, 0 * gf, 0 * gf, 0 * gf + v), np.where(np.isin(np.arange(12), (3, 4, 9, 10)), 0, e)) for v in (-1, 1, 0)]
    both = lambda s: [flat(s[k][:, p, p]) for p in (0, 1)]
    cases.append(dict(f=f[k].tolist(), short=both(seen[0]), open=both(seen[1]), load=both(seen[2]), thru=flat(raw['L2'][k]), switches=[flat(gr[k]), flat(gf[k])], state=flat(state[k]), day=[flat(other_switch[1][k]), flat(other_switch[0][k])], devices=[flat(raw[d][k]) for d in DEVICES]))
    asked.append((name, f[k], e[k], raw['L2'][k], {d: (raw[d][k], parts[d][k]) for d in DEVICES}, (gf[k], gr[k])))
wafer, apart = {}, 0.
for (name, f, e, thru, devices, switch), q in zip(asked, product(cases), strict=True):
    ends = complex_of(q['ends']).reshape(-1, 2, 2)
    wafer.setdefault('switch terms from the state, rms error', []).append(rms([ends[:, 1, 1] - switch[0], ends[:, 0, 0] - switch[1]]))
    own = matched(thru, e[:, :3].T, e[:, 6:9].T, q['matched'][0]['delay'], f)
    for d, (m, want) in devices.items():
        at = DEVICES.index(d)
        apart = max(apart, abs(shaped(q['matched'][at]) - correct(m, own)).max())
        for way in (*WAYS, 'day'):
            wafer.setdefault(f'{way} / {d}', []).append(rms(shaped(q[way][at]) - want))
        wafer.setdefault(f'files of another day against those of the same day / {d}', []).append(rms(shaped(q['day'][at]) - shaped(q['files'][at])))
report['wafer'] = {k: dict(median=float(np.median(v)), worst=float(max(v))) for k, v in wafer.items()}

# 2. Coax
raw, defined = {n: archive(n) for n in ('thru', *(f'{k}_p{p}' for k in ('short', 'open', 'match') for p in (1, 2)))}, definitions()
KINDS = ('short', 'open', 'match')
# Only frequencies that every file has: nothing is interpolated.
f = raw['thru'][0][0].f
for n in [n for nets, _ in raw.values() for n in nets] + raw['thru'][1] + [defined[k] for k in (*KINDS, 'thru')]:
    f = np.intersect1d(f, n.f)
f = f[(f >= 1e8) & (f <= 40e9)]


def take(n):
    k = np.searchsorted(n.f, f)
    assert np.array_equal(n.f[k], f)
    return n.s[k]


frequency = rf.Frequency.from_f(f, unit='hz')
mean = lambda nets: np.mean([take(n) for n in nets], 0)
known, real = np.array([take(defined[n])[:, 0, 0] for n in KINDS]), take(defined['thru'])
# The last sweep of the thru takes no part in the calibration.
read = {n: [mean(raw[f'{n}_p1'][0])[:, 0, 0], mean(raw[f'{n}_p2'][0])[:, 1, 1]] for n in KINDS}
thru, held_out = mean(raw['thru'][0][:-1]), take(raw['thru'][0][-1])
a, b = (boxes(known, [read[n][p] for n in KINDS]) for p in (0, 1))
zero, net = np.zeros(len(f), complex), lambda s: rf.Network(frequency=frequency, s=s, z0=50)
with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    cal = TwelveTerm(ideals=[net(two(v, zero, zero, v)) for v in known] + [net(real)], measured=[net(two(read[n][0], zero, zero, read[n][1])) for n in KINDS] + [net(thru)], n_thrus=1)
    cal.run()
c = cal.coefs_12term
terms = np.stack([c[f'{way} {t}'] if t != 'isolation' else zero for way in ('forward', 'reverse') for t in ('directivity', 'source match', 'reflection tracking', 'load match', 'transmission tracking', 'isolation')], 1)
turn = 2 * np.pi * f * 60e-12


def line(z):
    s, q = 1j * np.sin(turn), 2 * np.cos(turn) + 1j * np.sin(turn) * (z + 1 / z)
    return two(s * (z - 1 / z) / q, 2 / q, 2 / q, s * (z - 1 / z) / q)


exact = {'matched line': line(1), '25 ohm line': line(.5), '10 dB pad': two(zero, zero + 10 ** -.5, zero + 10 ** -.5, zero)}
switch = mean(raw['thru'][1][:-1])
gf, gr = switch[:, 1, 0], switch[:, 0, 1]
readings = [*(embed(s, terms) for s in exact.values()), held_out]
named = lambda of: {('load' if n == 'match' else n): of(n) for n in KINDS}
[q0] = [q] = product([dict(f=f.tolist(), known=named(lambda n: flat(known[KINDS.index(n)])), **named(lambda n: [flat(v) for v in read[n]]), thru=flat(thru), switches=[flat(gr), flat(gf)], state=flat(terms), devices=[flat(v) for v in readings])])
own = matched(thru, a, b, q['matched'][0]['delay'], f)
report['coax'] = {'points': len(f), 'largest reflection of the thru': float(max(abs(real[:, 0, 0]).max(), abs(real[:, 1, 1]).max()))}
for at, (d, want) in enumerate([*exact.items(), ('sweep of the thru that took no part', real)]):
    apart = max(apart, abs(shaped(q['matched'][at]) - correct(readings[at], own)).max())
    for way in WAYS:
        off = abs(shaped(q[way][at]) - want).max((1, 2))
        report['coax'][f'{way} / {d}'] = dict(median=float(np.median(off)), worst=float(off.max()))
ends = complex_of(q['ends']).reshape(-1, 2, 2)
report['coax']['switch terms from the state, median error'] = [float(np.median(abs(ends[:, 1, 1] - gf))), float(np.median(abs(ends[:, 0, 0] - gr)))]
report['largest switch term by the thru'] = q['matched'][0]['most'], float(max(abs(gf).max(), abs(gr).max()))
report['verdicts'] = {way: [v['verdict'] for v in q[way]] for way in WAYS}
report['product against NumPy'] = float(apart)

# 3. The same thru again and again
sweeps, ratio, rng = [take(n) for n in raw['thru'][0]], lambda m: m[:, 0, 1] / m[:, 1, 0], np.random.default_rng(1)
noisy = lambda m=thru, size=1e-3: m + size * (rng.normal(size=m.shape) + 1j * rng.normal(size=m.shape))
pairs = []
for lines in [[np.mean(sweeps[:at] + sweeps[at + 1:], 0), sweep] for at, sweep in enumerate(sweeps)] + [[noisy(), noisy()] for _ in sweeps] + [[noisy(size=s), noisy(embed(line(z), terms), s)] for z in (.99, .97, .9, .7) for s in np.geomspace(1e-3, .3, 25)]:
    left = []
    for g in ((0 * gf, 0 * gr), (gf, gr), (gr, gf)):
        q = np.log([ratio(unswitch(m, *g)) / ratio(unswitch(lines[0], *g)) for m in lines])
        left.append(q - q.mean(0))
    size = np.max([1 / (1 / abs(m[:, 0, 1]) ** 2 + 1 / abs(m[:, 1, 0]) ** 2) for m in lines], 0)
    least = [(abs(q) ** 2).sum() for q in left]
    pairs.append((lines, left, [(abs(gf) ** 2 + abs(gr) ** 2) * size, 2 * abs(gf - gr) ** 2 * size], least))
said = product(dict(f=f.tolist(), switches=[flat(gr), flat(gf)], pairs=[dict(lines=[flat(m) for m in lines], left=[[flat(v) for v in q] for q in left], noise=[v.tolist() for v in noise]) for lines, left, noise, _ in pairs]), SWEEPS)
own = [[nearer(left[1], left[0], noise[0]), nearer(left[1], left[2], noise[1])] for _, left, noise, _ in pairs]


def verdict(none, swapped, least):
    if none > 1 or swapped > 1:
        return 'worse' if least[0] < least[2] else 'swapped'
    return 'fine' if none < -1 and swapped < -1 else 'nothing'


differ = [(q['says'][0], verdict(*n, least)) for q, n, (_, _, _, least) in zip(said, own, pairs, strict=True) if q['says'][0] != verdict(*n, least)]
told, own = np.array([q['nearer'] for q in said]), np.array(own)
report['nearer, product against NumPy'] = float((abs(told - own) / np.maximum(1, abs(own))).max())
report['the same part twice, files as they are and turned round'] = {name: [{w: sum(q['says'][k] == w for q in some) for w in ('nothing', 'fine', 'swapped', 'worse')} for k in (0, 1)] for name, some in (('measured', said[:len(sweeps)]), ('made-up noise', said[len(sweeps):2 * len(sweeps)]), ('lines under noise', said[2 * len(sweeps):]))}
report['verdicts that do not follow from NumPy'] = len(differ)
print(json.dumps(report, indent=1))
assert report['product against NumPy'] < SAME and report['nearer, product against NumPy'] < 1e-9, 'the product does not do what its formulas say'
for d in DEVICES:
    files, state, own, none = (report['wafer'][f'{way} / {d}'] for way in WAYS)
    moved = report['wafer'][f'files of another day against those of the same day / {d}']
    assert moved['worst'] < .05 * none['median'] and report['wafer'][f'day / {d}']['worst'] < 1.02 * files['worst'], (d, moved)
    # Without switch terms the error is at least twice as large. Another source may cost a tenth and a sixth of the median.
    assert none['median'] > 2 * files['median'] and state['median'] < 1.1 * files['median'] and own['median'] < 1.2 * files['median'], d
for d in (*exact, 'sweep of the thru that took no part'):
    files, state, own, none = (report['coax'][f'{way} / {d}'] for way in WAYS)
    # The thru itself reflects up to .016, and so much may be left over.
    assert none['median'] > 5 * files['median'] and state['worst'] < .022 and own['worst'] < .024, d
assert all(v['verdict'] in ('fine', None) for way in WAYS for v in q0[way]), 'nothing was wrong here'
same = report['the same part twice, files as they are and turned round']
assert all(c['nothing'] >= .95 * len(sweeps) for name in ('measured', 'made-up noise') for c in same[name]), 'the noise decides'
# A device that differs by more than the files can cause gives no verdict either, and that is not worked out here.
assert not differ, differ[:5]
assert all(c['nothing'] and c['fine'] + c['swapped'] for c in same['lines under noise']) and not same['lines under noise'][0]['swapped'] and not same['lines under noise'][1]['fine'], same['lines under noise']
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'switch-sources.json').write_text(json.dumps(report, indent=2))
