"""The comparison of calibrations (Williams, Marks and Davidson 1991, 10.1109/ARFTG.1991.324040) on a real circuit board.

Is the arithmetic right? The matrices X and Y are worked out here in another way: from the error boxes, which are found from
what the product makes of eight boards, or come from elsewhere altogether: those of the lines from a multiline
TRL in numpy that is told how much each line counts (reference_multiline_robust.py) and with equal lines is held against
scikit-rf's NISTMultilineTRL, those of LRM and LRRM from the equations of Hayden's patent (hayden_lrrm.py), the ten terms of SOLT from
scikit-rf. Equations (3) to (13) are then applied with NumPy, and the largest difference is looked for among devices without
losses, each of which is carried through as a whole matrix; the product uses a formula for part of it.
Is there nothing worse? Devices with losses, drawn at random, must stay below.
Is it better than the first-order bound (14) to (19) that was used before? Both are held against every board that was
measured, standards included, corrected with both methods, as in figures 5 and 6 of the paper.
What the benchmark does by itself is worked out again with the same numpy, one line left out at a time, and held against two
calibrations that share no line, on this board and two others from the same group.
Data: the microstrip board of Hatab et al. (see reference_load_value.py), 1 to 50 GHz; the load has 49 ohms at 0 Hz."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import warnings
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import hayden_lrrm
import numpy as np
import skrf as rf
from line_sets import GRAZ_LENGTHS, graz
from public_data import urlopen
from reference_multiline_robust import weighted
from reference_published_tug import by_all_lines
from skrf.calibration import SOLT, NISTMultilineTRL

ROOT = Path(__file__).resolve().parents[2]
REV = '0141813e80e4376f3129e9cd9efb169f536cc944'
BASE = f'https://raw.githubusercontent.com/ZiadHatab/srm-calibration/{REV}/Microstrip_measurements/'
FILES = {
    'trl_line_0_0mm.s2p': 'b17ca8c6541f96f4ef4c68d47de6adfb966f3fee', 'trl_line_0_5mm.s2p': '271a84acfb46fadcc42acd9b3716fe5c94b68167',
    'trl_line_4_0mm.s2p': 'e078fb3f9b5f4a5ab29bc6ca22107b4447ead6f0', 'trl_line_5_5mm.s2p': '3d265571b099e3895aeef6c4080c44a8cd6ca7c8',
    'trl_line_6_5mm.s2p': '0a8eb169e01316959b295f4faa8656513d1d5b0d', 'trl_line_8_5mm.s2p': '3cf8bbd8eabf7d9a47b6dfb8c261f3581ab59555',
    'srm_open.s2p': '9bdc07d2183f3c1b2c9cbda38533b1bbb0e1b171', 'srm_short.s2p': 'c1d8126db143e0b45360332e522abd8420b3f0e2',
    'srm_match.s2p': 'cb588a5950a0f87ed3173c437e82558591769841', 'dut_stepline.s2p': '3e885099f206e20496ef6efc3d735a60126210a9',
}
LENGTHS = np.array([0, .5, 4, 5.5, 6.5, 8.5]) * 1e-3
OHMS = 49.0
JS = r"""
const { compareMethods, floorOf, deviate, placed, seen } = require('./build/packages/calibration/compare'), { runCalibration, withDevice, lineOf } = require('./build/packages/calibration/workflow');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const net = v => ({ sourceId: 'n' + ++id, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(4 * x.f.length).fill(1) });
const n = Object.fromEntries(Object.entries(x.nets).map(([k, v]) => [k, net(v)])), two = k => ({ network: n[k], ports: [0, 1] }), ends = k => [0, 1].map(p => ({ network: n[k], ports: [p] }));
const dut = two('dut'), load = ends('match'), loadOhms = x.ohms, measured = { short: ends('short'), open: ends('open'), load }, line = (...k) => ({ dut, lines: [0, ...k].map(i => ({ lengthM: x.lengths[i], picks: [two('line' + i)] })), reflect: [ends('open')], reflectKind: 'open', plane: 'thru-midpoint', load, loadOhms });
const jobs = { mtrl: { method: 'mtrl', ...line(1, 2, 3, 4, 5) }, lrm: { method: 'lrm', dut, thru: two('line0'), measured, loadOhms }, lrrm: { method: 'lrrm', dut, thru: two('line0'), measured, loadOhms }, 'trl 5.5 mm': { method: 'trl', ...line(3) }, 'trl 6.5 mm': { method: 'trl', ...line(4) },
  solt: { method: 'solt', dut, thru: [two('line0')], measured, definitions: Object.fromEntries(['short', 'open', 'load', 'thru'].map(k => [k, { kind: 'ideal' }])) } };
(async () => {
  const q = await compareMethods(Object.entries(jobs).map(([key, job]) => ({ key, job, given: false, benchmark: key === 'mtrl' }))), boards = {};
  for (const [key, job] of Object.entries(jobs)) { boards[key] = {}; for (const b of ['dut', 'match', 'open', 'short', 'line0', 'line2', 'line3', 'line5']) boards[key][b] = (await runCalibration(withDevice(job, { network: { ...n[b], sourceId: 'copy of ' + b }, ports: [0, 1] }))).rows.map(r => r.s ? r.s.flat().flatMap(z => [z.re, z.im]) : null); }
  // Two calibrations that share no line, over every way to split the lines, against what the scatter of all of them says.
  const halves = {}, none = async () => {}, go = () => true, same = () => fifty, apart = l => Math.min(...l.lines.map(v => v.lengthM));
  for (const q of x.sets) {
    const own = v => ({ ...net([]), freqHz: Float64Array.from(q.f), data: Float64Array.from(v), mask: new Uint8Array(4 * q.f.length).fill(1) }), nets = q.lines.map(own), r = own(q.reflect), all = [...nets.keys()], n = all.length, ratio = [];
    const job = ids => ({ method: ids.length > 2 ? 'mtrl' : 'trl', dut: { network: nets[0], ports: [0, 1] }, lines: ids.map(i => ({ lengthM: q.lengths[i], picks: [{ network: nets[i], ports: [0, 1] }] })), reflect: [[{ network: r, ports: [0] }, { network: r, ports: [1] }]], reflectKind: q.kind, plane: 'thru-midpoint' });
    const probes = [[0, 0], [.4, 0], [0, .4]].map(([a, b]) => ({ network: own(q.lines[0].map((v, i) => v + (i % 8 === 0 ? a : i % 8 === 6 ? b : 0))), ports: [0, 1] })), floor = await floorOf(job(all), undefined, 50, same, none, go), says = new Map(floor.hz.map((f, i) => [f, floor.clear[i] ? floor.most[i] / Math.SQRT2 : NaN]));
    for (let m = 1; m < 1 << n; m += 2) { // the first line is in one half only
      const one = all.filter(i => m >> i & 1), other = all.filter(i => !(m >> i & 1)); if (Math.abs(one.length - other.length) > 1 || other.length < 2) continue;
      let [a, b] = [job(one), job(other)]; if (apart(a) > apart(b)) [a, b] = [b, a];
      const base = await seen(a, probes, none), far = await seen(b, probes, none), sure = new Map(far.map(v => [v.hz, v.clear])), d = await deviate(placed(far, base, apart(b) - apart(a), 50, same), base, 50, same);
      d.hz.forEach((f, i) => { const u = says.get(f) * Math.sqrt(n / one.length + n / other.length); if (d.clear[i] && sure.get(f) && u > 0) ratio.push(d.most[i] / u); });
    }
    ratio.sort((a, b) => a - b); halves[q.name] = { points: ratio.length, ...Object.fromEntries([5, 50, 95].map(p => ['p' + p, ratio[Math.floor(p / 100 * (ratio.length - 1))]])) };
  }
  // How much each line counts when one of them is left out, and with the other reflect.
  const moved = []; for (const j of [...jobs.mtrl.lines.map((_, i) => ({ lines: jobs.mtrl.lines.filter((_, k) => k !== i) })), { reflect: [ends('short')], reflectKind: 'short' }]) { const o = await runCalibration({ ...jobs.mtrl, load: undefined, ...j }); moved.push({ lengths: o.lengths, weights: o.rows.map(r => r.weights) }); }
  process.stdout.write(JSON.stringify({ halves, rows: Object.fromEntries(q.rows.map(r => [r.key, { deviation: r.deviation && { ...r.deviation, rest: r.deviation.hz.map((_, i) => r.deviation.rest(i)) }, reason: r.reason, load: r.outcome?.load }])), benchmark: q.benchmark, floor: q.floor, farads: lineOf(jobs.mtrl).farads, boards, lines: (o => ({ lengths: o.lengths, weights: o.rows.map(r => r.weights) }))(await runCalibration(jobs.mtrl)), moved }));
})();
"""
with tempfile.TemporaryDirectory() as tmp:
    for name, blob in FILES.items():
        with urlopen(BASE + name, timeout=60) as response:
            data = response.read(8 * 1024 * 1024 + 1)
        assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
        (Path(tmp) / name).write_bytes(data)
    nets = {name: rf.Network(str(Path(tmp) / name)) for name in FILES}
lines = [n for name, n in nets.items() if name.startswith('trl_line')]
opened, short, match, dut = (nets[k] for k in ('srm_open.s2p', 'srm_short.s2p', 'srm_match.s2p', 'dut_stepline.s2p'))
f, w = dut.f, 2 * np.pi * dut.f
assert len(f) == 197 and all(np.array_equal(n.f, f) for n in nets.values()), 'nothing is interpolated'

flat = lambda a: np.stack([a.real, a.imag], -1).ravel().tolist()
sets = [('board', f, [n.s for n in lines], opened.s, LENGTHS, 'open')] + [(*q, np.array(GRAZ_LENGTHS), 'short') for q in graz()]
few = lambda x: slice(None, None, -(-len(x) // 100))  # a hundred frequencies each
done = subprocess.run(['node', '-e', JS], cwd=ROOT, text=True, capture_output=True, input=json.dumps(dict(f=f.tolist(), ohms=OHMS, lengths=LENGTHS.tolist(),
    sets=[dict(name=name, f=x[few(x)].tolist(), lines=[flat(s[few(x)]) for s in ls], reflect=flat(r[few(x)]), lengths=(a - a[0]).tolist(), kind=kind) for name, x, ls, r, a, kind in sets], nets={
    **{f'line{i}': flat(n.s) for i, n in enumerate(lines)}, 'short': flat(short.s), 'open': flat(opened.s), 'match': flat(match.s), 'dut': flat(dut.s)})))
assert done.returncode == 0, done.stderr[-2000:]
got = json.loads(done.stdout)
assert got['benchmark'] == 'mtrl'

# The error boxes as cascade matrices (2): reading = left @ device @ right.
P = np.array([[0, 1], [1, 0]])


def cascade(s):
    return np.array([[s[:, 0, 1] * s[:, 1, 0] - s[:, 0, 0] * s[:, 1, 1], s[:, 0, 0]], [-s[:, 1, 1], np.ones(len(s))]]).transpose(2, 0, 1) / s[:, 1, 0][:, None, None]


def boxes(correct):
    """Error boxes of any correction, from what it makes of three readings: left @ T = reading @ right^-1."""
    base = np.zeros((3, len(f), 2, 2), complex)
    base[:, :, 0, 1] = base[:, :, 1, 0] = .7
    base[1, :, 0, 0] = .3
    base[2, :, 1, 1] = .3j
    return boxes_between(base, [correct(b) for b in base])


def boxes_between(readings, devices):
    """The same from readings and what was made of them, the first of which lets something through."""
    scale = [d[:, 1, 0][:, None, None] for d in devices]  # a board that lets little through has a large cascade matrix
    seen, device = np.array([cascade(b) * q for b, q in zip(readings, scale)]), np.array([cascade(d) * q for d, q in zip(devices, scale)])
    left = []
    for k in range(len(f)):
        rows = [np.hstack([np.kron(np.eye(2), t[k].T), -np.kron(m[k], np.eye(2))]) for m, t in zip(seen, device)]
        left.append(np.linalg.svd(np.vstack(rows))[2][-1].conj()[:4].reshape(2, 2))
    left = np.array(left)
    left = left / np.sqrt(np.linalg.det(left))[:, None, None]
    return left, np.linalg.solve(left @ device[0], seen[0])


def multiline(lengths, ids=range(len(LENGTHS))):
    first, *others = [lines[i] for i in ids]
    cal = NISTMultilineTRL([first, opened, *others], [1], lengths, er_est=2.5, refl_offset=[0])
    cal.run()
    return cal


def in_ohms(correct, gamma):
    """The same with 50 ohm as the reference; the capacitance of the line is that of the product."""
    line = gamma / (1j * w * got['farads'])
    return lambda s: np.array([rf.network.renormalize_s(m, a, 50, s_def='pseudo', s_def_old='pseudo') for m, a in zip(correct(s)[:, None], line)])[:, 0]


with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    # scikit-rf lets the first line alone set the transmission. Like the product, all of them do here.
    cal, library = by_all_lines(f, multiline, lines, LENGTHS)


def solver(lengths, weights, ids=range(len(LENGTHS)), reflect=opened, sign=1):
    """The multiline TRL of numpy: what it makes of a reading, and the propagation. Planes in the middle of the first line."""
    lengths = np.array(lengths) - lengths[0]
    take = lambda s: weighted([lines[i].s for i in ids], reflect.s[:, 0, 0], reflect.s[:, 1, 1], s, lengths, np.array(weights), cal.gamma, sign)
    return lambda s: take(s)[0], take(dut.s)[1]


clear = np.array(got['rows']['lrm']['deviation']['clear'])
alike = float(abs(solver(got['lines']['lengths'], np.ones((len(f), len(lines))))[0](dut.s) - library(dut.s)).max((1, 2))[clear].max())
correct, gamma = solver(got['lines']['lengths'], np.array(got['lines']['weights']))
trl = boxes(correct)
both = lambda n: (n.s[:, 0, 0], n.s[:, 1, 1])
line_ohms = gamma / (1j * w * got['farads'])
G = (50 - line_ohms) / (50 + line_ohms)  # (8)


def reference(length):  # (7)
    out = np.exp(-gamma * length)
    return (np.array([[out, G * out], [G / out, 1 / out]]) / np.sqrt(1 - G ** 2)).transpose(2, 0, 1)


def toward(own, trl):
    """X and Y of (3) for a method with these boxes, held against the lines at the reference impedance of the files."""
    X = np.linalg.solve(own[0], trl[0])                             # T(method) = X T(lines) Y-bar
    Y = P @ np.linalg.inv(trl[1] @ np.linalg.inv(own[1])) @ P
    turns = [m[:, 0, 0] / m[:, 1, 1] for m in (X, Y)]
    if own[0] is first:  # SOLT: the transmissions have a say of their own, that of a device that reflects nothing and lets little through
        turns += [np.linalg.det(trl[0]) * np.linalg.det(trl[1]) / (trl[0] @ np.diag([0, 1]) @ trl[1])[:, 1, 1] ** 2 / (terms[0][4] * terms[1][4])[:, 0]]
    phase = np.array([np.unwrap(np.angle(q)) for q in turns])
    phase -= 2 * np.pi * np.round(phase[:, :1] / (2 * np.pi))
    length = float((phase.sum(0) / (4 if len(turns) == 2 else 8))[clear].sum() / gamma.imag[clear].sum())  # (10), (12), (13)
    return X @ reference(length), Y @ reference(length), length


def first_order(d, e):
    """The bound (15) to (19)."""
    d, e = (m / np.sqrt(np.linalg.det(m))[:, None, None] for m in (d, e))
    d, e = (m * np.where(m[:, 1, 1].real < 0, -1, 1)[:, None, None] for m in (d, e))
    a = lambda m, i, j: abs(m[:, i, j])
    return np.max([abs(d[:, 0, 0] - d[:, 1, 1]) + a(d, 1, 0) + a(d, 0, 1) + a(e, 1, 0), abs(e[:, 0, 0] - d[:, 1, 1]) + a(d, 1, 0) + a(e, 1, 0),
                   abs(d[:, 0, 0] - e[:, 1, 1]) + a(e, 1, 0) + a(d, 1, 0), abs(e[:, 0, 0] - e[:, 1, 1]) + a(e, 1, 0) + a(e, 0, 1) + a(d, 1, 0)], axis=0)


def square(a, b, c, d):
    return np.stack([np.stack([a, b], -1), np.stack([c, d], -1)], -2)


def chain(s):  # (2)
    a, b, c, d = s[..., 0, 0], s[..., 0, 1], s[..., 1, 0], s[..., 1, 1]
    return square(b * c - a * d, a, -d, np.ones_like(a)) / c[..., None, None]


def unchain(t):
    a, b, c, d = t[..., 0, 0], t[..., 0, 1], t[..., 1, 0], t[..., 1, 1]
    return square(b, a * d - b * c, np.ones_like(a), -c) / d[..., None, None]


def two_boxes(x, y):
    """What the method makes of any device, as whole matrices (3). Devices come as (..., frequency, device, 2, 2)."""
    bar = np.linalg.inv(P @ y @ P)
    return lambda s: unchain(x[:, None] @ chain(s) @ bar[:, None])


def ten_terms(r, trl):
    """The same for SOLT: the device is read through the boxes of the lines and corrected with the terms of scikit-rf."""
    left, right = trl[0] @ r, np.linalg.inv(P @ r @ P) @ trl[1]
    (d1, s1, r1, l1, t1), (d2, s2, r2, l2, t2) = terms

    def carry(s):
        m = unchain(left[:, None] @ chain(s) @ right[:, None])
        a, b, c, d = (m[..., 0, 0] - d1) / r1, (m[..., 1, 1] - d2) / r2, m[..., 1, 0] / t1, m[..., 0, 1] / t2
        return square(a * (1 + b * s2) - l1 * c * d, d * (1 + a * (s1 - l2)), c * (1 + b * (s2 - l1)), b * (1 + a * s1) - l2 * c * d) / ((1 + a * s1) * (1 + b * s2) - c * d * l1 * l2)[..., None, None]
    return carry


def lossless(angle, size, other):
    """A reciprocal device without losses."""
    s21 = 1j * np.sin(size) * np.exp(.5j * (angle + other))
    return square(np.cos(size) * np.exp(1j * angle), s21, s21, np.cos(size) * np.exp(1j * other))


def passive(number, seed):
    """Devices drawn at random: U diag(a, b) V* with 0 <= a, b <= 1."""
    rng = np.random.default_rng(seed)
    u, _, v = np.linalg.svd(rng.normal(size=(number, 2, 2)) + 1j * rng.normal(size=(number, 2, 2)))
    return np.broadcast_to((u * rng.uniform(size=(number, 1, 2)) ** .3) @ v, (len(f), number, 2, 2))


def apart(made, s):
    """Difference of both reflections, and of both transmissions relative to themselves."""
    d = abs(made - s)
    return np.stack([d[..., 0, 0], d[..., 1, 1], d[..., 1, 0] / abs(s[..., 1, 0]), d[..., 0, 1] / abs(s[..., 0, 1])])


def furthest(carry):
    """Largest difference among devices without losses, by looking everywhere and then ever closer, and the devices that show it."""
    small = 1e-3  # a device that lets nothing through has no cascade matrix, and with too little the digits are lost
    grid = np.stack(np.meshgrid(np.arange(24) * np.pi / 12, np.linspace(small, np.pi / 2, 10), np.arange(24) * np.pi / 12, indexing='ij'), -1).reshape(8, -1, 3)
    ways = np.array([(i, j, k) for i in (-1, 0, 1) for j in (-1, 0, 1) for k in (-1, 0, 1)], float)

    place = lambda *w: int(np.flatnonzero((ways == w).all(1))[0])
    unit = np.eye(3)

    def closer(at, step, times):
        further = at
        for _ in range(times):
            tried = np.concatenate([at[..., None, :] + ways * step[..., None, :], further[..., None, :]], -2)
            tried[..., 1] = np.clip(tried[..., 1], small, np.pi / 2)
            s = lossless(*np.moveaxis(tried, -1, 0))  # (4, start, frequency, 28, 2, 2)
            v = apart(carry(s), s)[range(4), range(4)]
            # Where the parabola through these points has its top is tried in the next round.
            slope = np.stack([v[..., place(*u)] - v[..., place(*-u)] for u in unit], -1) / 2
            bend = np.stack([np.stack([v[..., place(*u)] + v[..., place(*-u)] - 2 * v[..., 13] if i == j else (v[..., place(*(u + w))] - v[..., place(*(u - w))] - v[..., place(*(w - u))] + v[..., place(*(-u - w))]) / 4
                                       for j, w in enumerate(unit)], -1) for i, u in enumerate(unit)], -2)
            further = tried[..., 13, :] + step * np.clip(np.nan_to_num(-(np.linalg.pinv(bend) @ slope[..., None])[..., 0]), -3, 3)
            pick = v.argmax(-1)
            at = np.take_along_axis(tried, pick[..., None, None], -2)[..., 0, :]
            step = np.where((pick == 13)[..., None], step / 2, step)
        return v.max(-1), at, step
    # The best of each eighth of the angles of S11, as there may be more than one top.
    at = []
    for part in grid:
        s = np.broadcast_to(lossless(*part.T), (len(f), len(part), 2, 2))
        at.append(part[apart(carry(s), s).argmax(-1)])  # (4, frequency, 3)
    at = np.stack(at, 1)
    v, at, step = closer(at, np.broadcast_to([np.pi / 24, np.pi / 36, np.pi / 24], at.shape), 12)
    best = v.argmax(1)[:, None]
    at, step = (np.take_along_axis(q, best[..., None], 1) for q in (at, step))
    v, at, _ = closer(at, step, 40)
    return v[:, 0].max(0), lossless(*np.moveaxis(at[:, 0], -1, 0))


made = lambda s: rf.Network(f=f, f_unit='hz', s=s, z0=50)
report = {}
own = {}
for method, opens in (('lrm', None), ('lrrm', both(opened))):
    x, y, _ = hayden_lrrm.solve(w, lines[0].s, both(short), both(match), OHMS, opens)
    own[method] = boxes(lambda s: hayden_lrrm.correct(s, x, y))
with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    for name, k in (('trl 5.5 mm', 3), ('trl 6.5 mm', 4)):
        one_line = lambda lengths: multiline(lengths, [0, k])
        alone, corrected = by_all_lines(f, one_line, [lines[0], lines[k]], LENGTHS[[0, k]])
        own[name] = boxes(in_ohms(corrected, alone.gamma))
    flat_board = lambda g, t: made(np.broadcast_to(np.array([[g, t], [t, g]], complex), (len(f), 2, 2)))
    solt = SOLT(measured=[short, opened, match, lines[0]], ideals=[flat_board(-1, 0), flat_board(1, 0), flat_board(0, 0), flat_board(0, 1)], n_thrus=1)
    solt.run()
terms = [[solt.coefs[f'{way} {k}'][:, None] for k in ('directivity', 'source match', 'reflection tracking', 'load match', 'transmission tracking')] for way in ('forward', 'reverse')]
first, second = (square(t[:, 0] - d[:, 0] * m[:, 0], d[:, 0], -m[:, 0], np.ones(len(f))) for d, m, t, _, _ in terms)
own['solt'] = first, np.linalg.inv(P @ second @ P)
# The boxes of the product itself, from the eight boards. SOLT has none, and its terms are the same everywhere.
raw = dict(dut=dut, match=match, open=opened, short=short, **{f'line{k}': lines[k] for k in (0, 2, 3, 5)})
matrices = lambda method: [np.array([r if r else [np.nan] * 8 for r in got['boards'][method][b]]).reshape(-1, 4, 2) @ [1, 1j] for b in raw]
found = {method: boxes_between([n.s for n in raw.values()], [m.reshape(-1, 2, 2) for m in matrices(method)]) for method in ('mtrl', 'lrm', 'lrrm', 'trl 5.5 mm', 'trl 6.5 mm')}
to_line = reference(0)  # what the product makes of the lines is at 50 ohm; the planes move along the line itself
found['mtrl'] = found['mtrl'][0] @ np.linalg.inv(to_line), P @ to_line @ P @ found['mtrl'][1]
for method, boxed in own.items():
    with np.errstate(all='ignore'):
        elsewhere, _ = furthest(ten_terms(reference(toward(boxed, trl)[2]), trl) if method == 'solt' else two_boxes(*toward(boxed, trl)[:2]))
    d, e, length = toward(found.get(method, boxed), found['mtrl'])
    mine, held = got['rows'][method]['deviation'], (abs(d[:, 1, 0] / d[:, 1, 1]) < 1) & (abs(e[:, 1, 0] / e[:, 1, 1]) < 1)
    assert np.array_equal(mine['hz'], f)
    use = clear & np.array(mine['clear'])
    most, rest = (np.array([np.inf if v is None else v for v in mine[k]], float) for k in ('most', 'rest'))
    shown = np.array([complex(z['re'], z['im']) for z in mine['shown']])
    with np.errstate(all='ignore'):
        carry = ten_terms(reference(length), found['mtrl']) if method == 'solt' else two_boxes(d, e)
        here, devices = furthest(carry)
        # Two boxes that are transformers show z times the impedance of any part, and z is A / D of the chain matrix.
        z = 50 * sum(q[:, 0, 0] / q[:, 1, 1] for q in (rf.network.s2a(unchain(m), 50) for m in (d, e))) / 2
        g = ((z - 50) / (z + 50) / np.sqrt(1 - ((z - 50) / (z + 50)) ** 2))[:, None], (1 / np.sqrt(1 - ((z - 50) / (z + 50)) ** 2))[:, None]
        back = square(g[1], -g[0], -g[0], g[1])
        at_same = lambda s: unchain(back @ chain(carry(s)) @ np.linalg.inv(P @ back @ P))
        left, _ = furthest(at_same)
        some = passive(3000, 11)
        drawn = apart(carry(some), some).max((0, 2))
        bound = first_order(d, e)
        x1, y1 = back[:, 0] @ d, back[:, 0] @ e
        held1 = (abs(x1[:, 1, 0] / x1[:, 1, 1]) < 1) & (abs(y1[:, 1, 0] / y1[:, 1, 1]) < 1)
    assert np.array_equal(np.isfinite(most), held) and np.array_equal(np.isfinite(rest), held1), method
    limit, limit1, whole = use & held, use & held1, lambda v: float(v) if np.isfinite(v) else None
    report[method] = dict(
        points=int(use.sum()), without_limit=int((use & ~held).sum()), seconds=mine['seconds'], seconds_here=length * gamma[-1].imag / w[-1],
        largest_difference=float(abs(most / here - 1)[limit].max()), least=float((most / here)[limit].min()), median_difference_with_boxes_from_elsewhere=float(np.median(abs(most / elsewhere - 1)[limit])),
        largest_difference_of_the_rest=float(abs(rest / left - 1)[limit1].max()), largest_difference_of_the_impedance=float(abs(shown / z - 1)[use].max()),
        passive_devices_reach=float((drawn / most)[limit].max()),
        **{f'up to {top} GHz': dict(largest=whole(most[use & (f <= top * 1e9)].max()), median_over_first_order=float(np.median((most / bound)[use & (f <= top * 1e9)])),
                                    largest_rest=whole(rest[use & (f <= top * 1e9)].max())) for top in (5, 10, 20, 50)})
    if method == 'solt':  # the device that was found, read and corrected by scikit-rf itself
        at = [found['mtrl'][0] @ reference(length) @ chain(s) @ np.linalg.inv(P @ reference(length) @ P) @ found['mtrl'][1] for s in devices]
        again = np.max([apart(solt.apply_cal(made(unchain(m))).s, s)[k] for k, (m, s) in enumerate(zip(at, devices))], axis=0)
        report[method]['found_device_corrected_by_scikit_rf'] = float(abs(again / here - 1)[limit].max())
    # What the boards themselves show. The planes are those of the thru in all methods, so the shift of the planes is not taken out here; it is far smaller than the rest.
    here, above = {}, [0, 0, 0]
    for board, m, b in zip(raw, matrices(method), matrices('mtrl')):
        off = abs(m - b)
        off = np.column_stack([off[:, 0], off[:, 3], *((off / abs(b))[:, 1:3].T if board.startswith(('line', 'dut')) else [])]).max(1)
        here[board] = float((off / most)[limit].max())
        above = [v + int(n) for v, n in zip(above, (limit.sum(), (off > most)[limit].sum(), (off > bound)[limit].sum()))]
    report[method].update(largest_part_shown_by_a_board=here, boards_and_frequencies=above[0], above_the_largest=above[1], above_first_order=above[2])

# How much the lines move by themselves: one left out at a time and the short in place of the open, all with numpy.
with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    squares = np.zeros(len(f))
    for gone in range(len(lines)):
        ids = [i for i in range(len(lines)) if i != gone]
        moved = boxes(in_ohms(*solver(**got['moved'][gone], ids=ids)))
        d, e, _ = toward(moved, trl)
        squares += 2 * (len(lines) - 1) / len(lines) * furthest(two_boxes(d, e))[0] ** 2
    with_short = boxes(in_ohms(*solver(**got['moved'][-1], reflect=short, sign=-1)))
    d, e, _ = toward(with_short, trl)
    squares += furthest(two_boxes(d, e))[0] ** 2
floor = got['floor']
at, sure = np.searchsorted(f, floor['hz']), np.array(floor['clear'])
mine = np.array([np.nan if v is None else v for v in floor['most']], float)
off = abs(mine / np.sqrt(squares[at]) - 1)[sure]
report['floor'] = dict(lines=floor['lines'], reflect=floor.get('reflect'), points=int(sure.sum()), median_difference=float(np.median(off)), largest_difference=float(off.max()),
                       **{f'median up to {top} GHz': float(np.median(mine[sure & (f[at] <= top * 1e9)])) for top in (5, 10, 20, 50)}, halves=got['halves'])
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'comparison.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
# scikit-rf weights the lines in another way, which is all that is left.
print(json.dumps(dict(numpy_from_scikit_rf_with_equal_lines=alike)))
assert alike < .002, alike
for method, q in report.items():
    if method == 'floor':
        continue
    # The search stops a little short of a device that lets nothing through, so what it finds may be a little less.
    assert q['largest_difference'] < 5e-4 and q['least'] > 1 - 1e-4 and q['largest_difference_of_the_rest'] < 5e-4 and q['largest_difference_of_the_impedance'] < 1e-5, (method, q)
    assert q['passive_devices_reach'] < 1 + 1e-9 and q['points'] == 195, (method, q)
    # A board read with some noise may seem to give back a little more than it gets.
    assert max(q['largest_part_shown_by_a_board'].values()) < 1.05 and q['above_the_largest'] < .01 * q['boards_and_frequencies'], (method, q)
for method in ('lrm', 'lrrm', 'solt'):
    assert report[method]['median_difference_with_boxes_from_elsewhere'] < .01 and abs(report[method]['seconds'] - report[method]['seconds_here']) < 1e-17 + 1e-4 * abs(report[method]['seconds']), (method, report[method])
assert report['solt']['above_first_order'] > 0 == report['solt']['above_the_largest'] and report['solt']['found_device_corrected_by_scikit_rf'] < 1e-3, 'the first-order bound is none for SOLT'
for method in ('trl 5.5 mm', 'trl 6.5 mm'):
    assert report[method]['up to 10 GHz']['largest'] < .05 and max(report[method]['largest_part_shown_by_a_board'].values()) > .8, (method, report[method])
assert report['lrrm']['up to 10 GHz']['largest'] < report['lrm']['up to 10 GHz']['largest'] < .4
assert report['floor']['lines'] == 6 and report['floor']['reflect'] == 'short' and report['floor']['median_difference'] < .002 and report['floor']['largest_difference'] < .02, report['floor']
assert all(.9 < q['p50'] < 1.1 and q['p5'] > .4 and q['p95'] < 2.5 for q in report['floor']['halves'].values()), report['floor']['halves']
