"""LRM and LRRM on raw 40 GHz coaxial measurements with traceable standards (Hatab et al., the files of SRM).

Four questions are kept apart:
- Is the arithmetic right? The same readings go through scikit-rf's LRM. Its LRRM leaves the loads out of the relation between
  the ports, so there the question is which result is nearer to the definitions.
- Is the load right that the product finds by itself? Only its resistance at 0 Hz is told. The equations of Hayden's
  patent, written out in hayden_lrrm.py, have to find the same inductance and the same devices.
- Loads that differ: the match on port 1 and the mismatch on port 2, each with its definition. LRM has to agree with the same
  calibration worked out another way (two_loads.py), and both methods with the definitions.
- Is the result right? A mismatch, an offset short and (for LRM) an open take no part in the calibration. What comes
  out is compared with the definition of their manufacturer.

The analyzer was not calibrated when these readings were taken, so its switch terms, measured with the thru, are given
to both programs. The thru is 77 ps long. Where it is an odd number of half waves its middle is not defined, so points
within 20 degrees of that are left out. Where the first and the third question need the value of the load, it is the
definition of its manufacturer."""
import json
import subprocess
import warnings
from pathlib import Path

import numpy as np
import hayden_lrrm
import two_loads
import skrf as rf
from skrf.calibration import LRM, LRRM, OnePort, unterminate
from srm_coax import RAW, REV, archive, definitions

ROOT = Path(__file__).resolve().parents[2]
# Largest distance from the definition that is let through. An open belongs to the standards of LRRM.
ALLOWED = {
    'lrm': {'mismatch': 0.01, 'offsetshort': 0.05, 'open': 0.05},
    'lrrm': {'mismatch': 0.01, 'offsetshort': 0.05},
}
# With the load that the product finds: the mismatch, at worst and in the middle. Without the inductance of the load
# it is 0.051 and 0.019 (LRM) and 0.052 and 0.020 (LRRM).
ALONE = {'lrm': (0.045, 0.012), 'lrrm': (0.047, 0.013)}
# Loads that differ. Taken for the same, the offset short is 0.31 (LRM) and 0.16 (LRRM) away.
DIFFER = {'mismatch on port 1': 0.01, 'offsetshort': 0.05, 'open': 0.05}
SAME = 1e-9  # between two programs
JS = r"""
const { runCalibration } = require('./build/packages/calibration/workflow');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const pick = (ports, v) => ({ ports: ports === 2 ? [0, 1] : [0], network: { sourceId: 'n' + ++id, ports, waveDef: 'power',
  z0: Array(ports).fill(fifty), freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(ports * ports * x.f.length).fill(1) } });
const both = v => v.map(r => pick(1, r));
(async () => {
  const out = [];
  for (const dut of x.duts) {
    const o = await runCalibration({ method: x.method, dut: pick(2, dut), thru: pick(2, x.thru), switches: both(x.switches),
      measured: { short: both(x.short), open: both(x.open), load: both(x.load) }, loadOhms: x.ohms, ...(x.known ? { value: both(x.known) } : {}) });
    out.push({ load: o.load, rows: o.rows.map(r => r.s ? { s: r.s.flat().flatMap(z => [z.re, z.im]), fine: !r.weak && !r.suspect } : null) });
  }
  process.stdout.write(JSON.stringify(out));
})();
"""


raw = {name: archive(name) for name in RAW}
defined = definitions()

# Only frequencies that every file has: nothing is interpolated.
f = raw['thru'][0][0].f
for nets in [s for s, _ in raw.values()] + [raw['thru'][1], list(defined.values())]:
    for n in nets:
        f = np.intersect1d(f, n.f)
        assert np.all(n.z0 == 50)
f = f[(f >= 1e8) & (f <= 40e9)]


def take(n):
    k = np.searchsorted(n.f, f)
    assert np.array_equal(n.f[k], f)
    return n.s[k]


known_thru = take(defined['thru'])
clear = 180 - abs(np.degrees(np.angle(known_thru[:, 1, 0]))) > 20
f, known_thru = f[clear], known_thru[clear]
w, count = 2 * np.pi * f, len(f)
assert count >= 70, count

frequency = rf.Frequency.from_f(f, unit='hz')
net = lambda s: rf.Network(frequency=frequency, s=s, z0=50)


def ends(one, two):
    """Two pieces that do not touch, one on each port."""
    s = np.zeros((count, 2, 2), complex)
    s[:, 0, 0], s[:, 1, 1] = one, two
    return s


mean = lambda nets: np.mean([take(n) for n in nets], axis=0)
pair = lambda name: (mean(raw[name + '_p1'][0])[:, 0, 0], mean(raw[name + '_p2'][0])[:, 1, 1])
# The last sweep of the thru takes no part in the calibration.
thru, held = mean(raw['thru'][0][:-1]), take(raw['thru'][0][-1])
switch = mean(raw['thru'][1][:-1])
forward, reverse = switch[:, 1, 0], switch[:, 0, 1]
read = {k: pair(k) for k in ('short', 'open', 'match', 'mismatch', 'offsetshort')}
devices = {'mismatch': ends(*read['mismatch']), 'offsetshort': ends(*read['offsetshort']), 'open': ends(*read['open']), 'thru': held}


def product(method, known=None, ohms=None, load=read['match']):
    """`known`: what the load of each port is."""
    flat = lambda a: np.stack([np.real(a), np.imag(a)], -1).ravel().tolist()
    job = dict(method=method, ohms=ohms, f=f.tolist(), known=known and [flat(v) for v in known], thru=flat(thru),
               switches=[flat(reverse), flat(forward)], duts=[flat(d) for d in devices.values()],
               short=[flat(v) for v in read['short']], open=[flat(v) for v in read['open']], load=[flat(v) for v in load])
    done = subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps(job), text=True, capture_output=True)
    assert done.returncode == 0, done.stderr[-2000:]
    answer = json.loads(done.stdout)
    assert all(r for a in answer for r in a['rows']), 'a point was not solved'
    s = {k: np.array([r['s'] for r in a['rows']]).reshape(-1, 4, 2) for k, a in zip(devices, answer)}
    return {k: (v[..., 0] + 1j * v[..., 1]).reshape(-1, 2, 2) for k, v in s.items()}, np.array([r['fine'] for r in answer[0]['rows']]), answer[0]['load']


# Both methods refer to the middle of the thru. Half of the defined thru leads from there to the connector.
chain = rf.network.s2a(known_thru, np.full((count, 2), 50))
root = np.sqrt(np.linalg.det(chain) + 0j)
half = (chain + root[:, None, None] * np.eye(2)) / np.sqrt(np.trace(chain, axis1=1, axis2=2) + 2 * root)[:, None, None]


def through(matrix, gamma):
    y = (1 - gamma) / (1 + gamma) / 50
    y = 50 * (matrix[:, 1, 0] + matrix[:, 1, 1] * y) / (matrix[:, 0, 0] + matrix[:, 0, 1] * y)
    return (1 - y) / (1 + y)


to_connector = lambda gamma: through(half, gamma)
to_middle = lambda gamma: through(np.linalg.inv(half), gamma)
truth = {k: take(defined[k])[:, 0, 0] for k in ('short', 'open', 'match', 'mismatch', 'offsetshort')}
middle = {k: to_middle(v) for k, v in truth.items()}

report = dict(revision=REV, points=count, from_hz=f[0], to_hz=f[-1], switch_terms=float(abs(switch[:, [0, 1], [1, 0]]).max()), methods={})
results = {m: product(m, (middle['match'],) * 2) for m in ALLOWED}

# 1. The arithmetic.
switches = tuple(rf.Network(frequency=frequency, s=g, z0=50) for g in (forward, reverse))
same = lambda g: net(ends(g, g))
measured = {'thru': net(thru), **{k: net(ends(*read[k])) for k in ('short', 'open', 'match')}}


def line(s21):
    s = np.zeros((count, 2, 2), complex)
    s[:, 0, 1] = s[:, 1, 0] = s21
    return net(s)


def distance(ours, theirs, shift, fine):
    return max(float(abs(ours[k] - theirs.apply_cal(net(devices[k])).s / shift[:, None, None]).max((1, 2))[fine].max()) for k in devices)


with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    lrm = LRM(measured=[measured['thru'], measured['short'], measured['match']],
              ideals=[line(np.ones(count) + 0j), same(middle['short']), same(middle['match'])], switch_terms=switches)
    lrm.run()
    # scikit-rf works out the inductance of the load itself, and divides by zero when the thru has no length. So its
    # planes are set 2.5 ps outside the middle, and the load that it found goes into the product.
    shift = np.exp(-1j * w * 5e-12)
    lrrm = LRRM(measured=[measured['thru'], measured['short'], measured['open'], measured['match']],
                ideals=[line(shift), *(same(middle[k] * shift) for k in ('short', 'open')), same(np.zeros(count) + 0j)],
                switch_terms=switches, match_fit='l')
    lrrm.run()
ours, fine, _ = results['lrm']
differences = {'lrm': distance(ours, lrm, np.ones(count), fine)}
# scikit-rf settles LRRM by the short and the open alone and takes the load of port 1. The product uses the loads of both
# ports as well, so the two differ, and what counts is which one is nearer to the definitions. Both use the same load here.
ours, fine, _ = product('lrrm', (lrrm.solved_m.s[:, 0, 0] / shift,) * 2)
away_from = lambda s, k: np.stack([abs(to_connector(s[:, p, p]) - truth[k]) for p in (0, 1)])
against = {k: dict(product=away_from(ours[k], k), scikit_rf=away_from(lrrm.apply_cal(net(devices[k])).s / shift[:, None, None], k)) for k in ('mismatch', 'offsetshort')}
report['lrrm_with_the_load_of_scikit_rf'] = {k: {who: dict(max=float(v.max()), median=float(np.median(v))) for who, v in q.items()} for k, q in against.items()}

# 2. The load that the product finds by itself. Its resistance at 0 Hz is what the definition says at the lowest frequency.
ohms = float((50 * (1 + truth['match'][0]) / (1 - truth['match'][0])).real)
clean = lambda s: unterminate(net(s), *switches).s
x_thru, alone = clean(thru), {}
for method in ('lrm', 'lrrm'):
    ours, fine, load = product(method, ohms=ohms)
    x, y, henries = hayden_lrrm.solve(w, x_thru, read['short'], read['match'], ohms, read['open'] if method == 'lrrm' else None)
    found = lambda s: max(abs(np.stack([to_connector(s[:, p, p]) for p in (0, 1)]) - truth['mismatch']), key=lambda v: v.max())
    bare, _, _ = product(method, (np.full(count, (ohms - 50) / (ohms + 50)) + 0j,) * 2)
    alone[method] = dict(ohms=ohms, henries=load['henries'], henries_from_hayden=henries, points=load['points'],
                         difference_from_hayden=max(float(abs(ours['thru'] - hayden_lrrm.correct(clean(held), x, y)).max((1, 2))[fine].max()),
                                                    *(float(abs(ours[k][:, 0, 0] - hayden_lrrm.reflection(read[k][0], x))[fine].max()) for k in ('mismatch', 'offsetshort', 'open'))),
                         mismatch={k: dict(max=float(v[fine].max()), median=float(np.median(v[fine]))) for k, v in (('with', found(ours['mismatch'])), ('without', found(bare['mismatch'])))})

# 3. Loads that are not alike: nothing but their definitions tells them apart. Taking both for the match, as all of this was once
# done, shows what it would cost.
uneven, unlike = (read['match'][0], read['mismatch'][1]), (middle['match'], middle['mismatch'])
terms, _ = two_loads.solve(x_thru, read['short'], uneven, unlike)
kept = {k: s for k, s in devices.items() if k != 'mismatch'}
report['loads_that_differ'] = {}
for method in ALLOWED:
    ours, fine, _ = product(method, unlike, load=uneven)
    wrong, _, _ = product(method, (middle['match'],) * 2, load=uneven)
    away = lambda s, k, ports=(0, 1): max(float(abs(to_connector(s[k][:, p, p]) - truth[k])[fine].max()) for p in ports)
    report['loads_that_differ'][method] = dict(
        fine_points=int(fine.sum()),
        distance_from_definition={'offsetshort': away(ours, 'offsetshort'), 'mismatch on port 1': away(ours, 'mismatch', (0,)), **({'open': away(ours, 'open')} if method == 'lrm' else {})},
        offsetshort_when_taken_for_equal=away(wrong, 'offsetshort'), held_out_thru=float(abs(ours['thru'] - [[0, 1], [1, 0]]).max((1, 2))[fine].max()),
        **({'difference_from_the_other_way': max(float(abs(ours[k] - two_loads.correct(terms, clean(s) if k == 'thru' else s)).max((1, 2))[fine].max()) for k, s in kept.items())} if method == 'lrm' else {}))

# 4. The result. The same pieces through a SOL calibration with all three definitions show what the readings allow.
one_port = lambda g: rf.Network(frequency=frequency, s=g[:, None, None], z0=50)
sol = {k: 0.0 for k in ('mismatch', 'offsetshort')}
for port in (0, 1):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        cal = OnePort(ideals=[one_port(truth[k]) for k in ('short', 'open', 'match')], measured=[one_port(read[k][port]) for k in ('short', 'open', 'match')])
        cal.run()
    for k in sol:
        sol[k] = max(sol[k], float(abs(cal.apply_cal(one_port(read[k][port])).s[:, 0, 0] - truth[k]).max()))
report['sol_distance_from_definition'] = sol
for method, allowed in ALLOWED.items():
    ours, fine, _ = results[method]
    away = {k: np.stack([abs(to_connector(ours[k][:, p, p]) - truth[k])[fine] for p in (0, 1)]) for k in allowed}
    report['methods'][method] = dict(
        fine_points=int(fine.sum()), **({'difference_from_scikit_rf': differences[method]} if method in differences else {}),
        distance_from_definition={k: dict(max=float(v.max()), median=float(np.median(v)), allowed=allowed[k]) for k, v in away.items()},
        held_out_thru=float(abs(ours['thru'] - [[0, 1], [1, 0]]).max((1, 2))[fine].max()),
        load_found_by_the_product=alone[method])
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'lrm-lrrm.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
for method, found in report['methods'].items():
    assert found['fine_points'] >= 65, (method, found['fine_points'])
    assert found.get('difference_from_scikit_rf', 0) < SAME, (method, found)
    for k, v in found['distance_from_definition'].items():
        assert v['max'] < v['allowed'], (method, k, v)
    own = found['load_found_by_the_product']
    assert abs(own['henries'] / own['henries_from_hayden'] - 1) < SAME, (method, own)
    assert own['difference_from_hayden'] < SAME, (method, own)
    with_it, without = own['mismatch']['with'], own['mismatch']['without']
    assert with_it['max'] < ALONE[method][0] and with_it['median'] < ALONE[method][1], (method, own)
    assert with_it['max'] < without['max'] and with_it['median'] < without['median'], (method, own)
for method, q in report['loads_that_differ'].items():
    assert q['fine_points'] >= 65 and q.get('difference_from_the_other_way', 0) < SAME, (method, q)
    assert all(v < DIFFER[k] for k, v in q['distance_from_definition'].items()), (method, q)
    assert q['offsetshort_when_taken_for_equal'] > 2 * q['distance_from_definition']['offsetshort'], (method, q)
for k, q in report['lrrm_with_the_load_of_scikit_rf'].items():
    assert q['product']['max'] < q['scikit_rf']['max'], (k, q)
