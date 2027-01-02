"""The search for an adapter that a calibration forgot, on real measurements.

No state file of an analyzer is published, so the twelve terms are made here the way an analyzer makes them, by
scikit-rf from published raw readings, with one mistake: the thru is taken for one without length. The product gets
those terms and nothing else. What it has to find is known from elsewhere.

- Coax up to 40 GHz (Hatab et al., the files of SRM). The thru is an adapter with two female ends, and its S-parameters
  are traceable to METAS. Short, open and load have definitions of the same kind. The thru was measured several times:
  the last sweep takes no part and is corrected as the device. The set also has the switch terms of the analyzer: with
  them the product finds the reflections of the adapter as well. That is compared with a calculation in NumPy of its own.
- Circuit board up to 50 GHz (the microstrip files of the same work). Each line in turn takes the place of the thru.
  Its length in time is known from a multiline TRL of the other lines.

The equations of the search are proved without rounding by adapter_derivation.py; this is about real hardware, where
the adapter has reflections and connections do not repeat."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import urllib.parse
import warnings
import zipfile
from io import BytesIO
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np
import skrf as rf
from public_data import urlopen
from skrf.calibration import NISTMultilineTRL, TwelveTerm
from skrf.io import read_zipped_touchstones

ROOT = Path(__file__).resolve().parents[2]
BASE = 'https://raw.githubusercontent.com/ZiadHatab/srm-calibration/0141813e80e4376f3129e9cd9efb169f536cc944/'
COAX = {
    'thru.zip': 'b7691347f1df68fd1fc3f5237aadba4b9c2e1e78',
    'short_p1.zip': '981755b9d8fe1541c2645bb0658e4d4aef9f6b90', 'short_p2.zip': '11ccc1a2c14177d87531a70713a2b064658d1a1d',
    'open_p1.zip': 'dfc5aea9e9052a22549d46c41cd3d92c38826e2f', 'open_p2.zip': '1d5a2a8b27306bcc80af300ef08f8c37f7892645',
    'match_p1.zip': 'e618063eb83745025613df23e21b1eddb0ec2b2d', 'match_p2.zip': 'ae05b1d7a93664b841f178bcde009b37ee94b074',
    'Thru(ff)_101504.s2p': '643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6', 'short(f)_101180.s1p': 'a94ed915f2fe98e5546f951f63b71252b28ee3de',
    'open(f)_101165.s1p': 'df0b62dd407c24cf167f39791b75c488bcdc56dd', 'match(f)_101170.s1p': '27dd4b4bec611629c2fcf46490fef436565ec41b',
}
BOARD = {
    'trl_line_0_0mm.s2p': 'b17ca8c6541f96f4ef4c68d47de6adfb966f3fee', 'trl_line_0_5mm.s2p': '271a84acfb46fadcc42acd9b3716fe5c94b68167',
    'trl_line_4_0mm.s2p': 'e078fb3f9b5f4a5ab29bc6ca22107b4447ead6f0', 'trl_line_5_5mm.s2p': '3d265571b099e3895aeef6c4080c44a8cd6ca7c8',
    'trl_line_6_5mm.s2p': '0a8eb169e01316959b295f4faa8656513d1d5b0d', 'trl_line_8_5mm.s2p': '3cf8bbd8eabf7d9a47b6dfb8c261f3581ab59555',
    'srm_short.s2p': 'c1d8126db143e0b45360332e522abd8420b3f0e2',
}
LENGTHS = np.array([0, .5, 4, 5.5, 6.5, 8.5]) * 1e-3
TERMS = ('directivity', 'source match', 'reflection tracking', 'load match', 'transmission tracking', 'isolation')
JS = r"""
const { AdapterCheck, findAdapter } = require('./build/packages/calibration/adapter');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 };
process.stdout.write(JSON.stringify(x.map(q => {
  const at = k => ({ re: q.switches[2 * k], im: q.switches[2 * k + 1] }), switches = q.switches && q.f.map((_, k) => ({ forward: at(2 * k), reverse: at(2 * k + 1) }));
  const freqHz = Float64Array.from(q.f), state = { freqHz, terms: Float64Array.from(q.terms) }, { t, whole, ...a } = findAdapter(state, switches);
  const order = ['directivity', 'sourceMatch', 'reflectionTracking', 'loadMatch', 'transmissionTracking', 'isolation'];
  const judged = q.devices.map((d, i) => { const [j] = new AdapterCheck(state, switches).judge([{ sourceId: 'd' + i, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz, data: Float64Array.from(d), mask: new Uint8Array(4 * freqHz.length).fill(1) }], q.asked);
    return { fate: j.fate, before: j.before, after: j.after, data: Array.from(j.network.data) }; });
  return { ...a, other: Math.min(a.other, 1e99), t: Array.from(t), judged, ...(whole ? { reflects: whole.reflects, whole: whole.terms.flatMap(e => [e.forward, e.reverse].flatMap(d => order.flatMap(k => [d[k].re, d[k].im]))) } : {}) };
})));
"""
flat = lambda a: np.stack([np.real(a), np.imag(a)], -1).ravel().tolist()
complex_of = lambda v: np.array(v)[::2] + 1j * np.array(v)[1::2]


def fetch(folder, name, blob):
    with urlopen(BASE + folder + urllib.parse.quote(name), timeout=60) as response:
        data = response.read(8 * 1024 * 1024 + 1)
    assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
    return data


def touchstone(data, ports):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / f'n.s{ports}p'
        path.write_bytes(data)
        return rf.Network(str(path))


def network(frequency, s):
    return rf.Network(frequency=frequency, s=s, z0=50)


def ends(one, two):
    s = np.zeros((len(one), 2, 2), complex)
    s[:, 0, 0], s[:, 1, 1] = one, two
    return s


def through(s21):
    s = np.zeros((len(s21), 2, 2), complex)
    s[:, 0, 1] = s[:, 1, 0] = s21
    return s


def calibrate(frequency, known, measured, thru, assumed):
    """The twelve terms of an analyzer that takes its thru for `assumed`."""
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        cal = TwelveTerm(ideals=[network(frequency, ends(k, k) if k.ndim == 1 else ends(*k)) for k in known] + [network(frequency, assumed)],
                         measured=[network(frequency, ends(*m)) for m in measured] + [network(frequency, thru)], n_thrus=1)
        cal.run()
    return cal


def posed(cal, f, devices, asked=False):
    c, zero = cal.coefs_12term, np.zeros(len(f), complex)
    rows = np.stack([c[f'{way} {t}'] if t != 'isolation' else zero for way in ('forward', 'reverse') for t in TERMS], 1)
    return dict(f=f.tolist(), terms=flat(rows), devices=[flat(cal.apply_cal(d).s) for d in devices], asked=asked)


def whole_solution(f, terms, gf, gr):
    """The twelve terms of a calibration that took its thru for flush, and the switch terms: what was in the thru, with its
    reflections, and the terms as they should be. Equations (15) to (17) of docs/DERIVATIONS.md, apart from the program."""
    D, S, R, LF, TF, _, D2, S2, R2, LR, TR, _ = terms.T
    # Reading of a flush thru: the far load match is all that either port sees.
    m11, m21, m22, m12 = D + R * LF / (1 - S * LF), TF / (1 - S * LF), D2 + R2 * LR / (1 - S2 * LR), TR / (1 - S2 * LR)
    den = 1 - m12 * m21 * gf * gr
    free = np.array([[m11 - m12 * m21 * gf, m12 * (1 - m11 * gr)], [m21 * (1 - m22 * gf), m22 - m12 * m21 * gr]]) / den
    k = np.sqrt(R * R2)
    n = np.moveaxis(np.array([[(free[0, 0] - D) / R, free[0, 1] / k], [free[1, 0] / k, (free[1, 1] - D2) / R2]]), 2, 0)
    box = np.zeros_like(n)
    box[:, 0, 0], box[:, 1, 1] = S, S2
    a = np.linalg.solve(np.eye(2) + n @ box, n)
    square = a[:, 0, 1] * a[:, 1, 0]
    lines = [(np.unwrap(np.angle(square)) / 2 - np.pi * turns) for turns in range(-3, 4)]
    phase = min(lines, key=lambda p: ((p - f * (p @ f) / (f @ f)) ** 2).sum())
    t = np.sqrt(abs(square)) * np.exp(1j * phase)
    new, inner = terms.copy(), a[:, 0, 0] * a[:, 1, 1] - square
    new[:, 3], new[:, 9] = S2 + R2 * gf / (1 - D2 * gf), S + R * gr / (1 - D * gr)
    new[:, 4] = m21 * (1 - S * a[:, 0, 0] - new[:, 3] * a[:, 1, 1] + S * new[:, 3] * inner) / t
    new[:, 10] = m12 * (1 - S2 * a[:, 1, 1] - new[:, 9] * a[:, 0, 0] + S2 * new[:, 9] * inner) / t
    return t, a[:, 0, 0], a[:, 1, 1], new


def delay(f, t):
    """Of a transmission whose phase is unwrapped from the lowest frequency, as a line through 0 Hz."""
    p = np.unwrap(np.angle(t))
    return float(-(p * f).sum() / (f * f).sum() / 2 / np.pi)


# Coax.
files = {name: fetch('Coaxial_40ghz_measurements/', name, blob) for name, blob in COAX.items()}
raw = {}
for name in [n for n in files if n.endswith('.zip')]:
    with zipfile.ZipFile(BytesIO(files[name])) as z:
        assert sum(i.file_size for i in z.infolist()) <= 64 * 1024 * 1024
        inside = sorted(read_zipped_touchstones(z).items())
        raw[name[:-4]] = [n for k, n in inside if name[:-4] + '_S_param' in k]
        if name == 'thru.zip':
            raw['switch'] = [n for k, n in inside if 'switch' in k]  # S21: forward, S12: reverse
defined = {k: touchstone(files[n], p) for k, n, p in (('thru', 'Thru(ff)_101504.s2p', 2), ('short', 'short(f)_101180.s1p', 1), ('open', 'open(f)_101165.s1p', 1), ('match', 'match(f)_101170.s1p', 1))}
f = raw['thru'][0].f  # only frequencies that every file has: nothing is interpolated
for n in [n for v in raw.values() for n in v] + list(defined.values()):
    f = np.intersect1d(f, n.f)
    assert np.all(n.z0 == 50)
f = f[(f % 5e8 == 0) & (f <= 40e9)]  # a state file has equal steps
assert np.array_equal(f, np.arange(1, 81) * 5e8)
take = lambda n: n.s[np.searchsorted(n.f, f)]
mean = lambda nets: np.mean([take(n) for n in nets], 0)
frequency = rf.Frequency.from_f(f, unit='hz')
known = [take(defined[k])[:, 0, 0] for k in ('short', 'open', 'match')]
measured = [(mean(raw[k + '_p1'])[:, 0, 0], mean(raw[k + '_p2'])[:, 1, 1]) for k in ('short', 'open', 'match')]
thru, held, adapter = mean(raw['thru'][:-1]), network(frequency, take(raw['thru'][-1])), take(defined['thru'])
coax = {
    'forgotten': posed(calibrate(frequency, known, measured, thru, through(np.ones(len(f), complex))), f, [held], asked=True),
    'not forgotten': posed(calibrate(frequency, known, measured, thru, adapter), f, [held]),
}
switch = mean(raw['switch'])
gf, gr = switch[:, 1, 0], switch[:, 0, 1]
coax |= {k + ', with switch terms': dict(v, switches=flat(np.stack([gf, gr], 1))) for k, v in list(coax.items())}
cases = [('coax, ' + k, v) for k, v in coax.items()]

# Board.
nets = {name: touchstone(fetch('Microstrip_measurements/', name, blob), 2) for name, blob in BOARD.items()}
lines, g = [nets[n] for n in BOARD if n.startswith('trl')], nets['trl_line_0_0mm.s2p'].f
assert all(np.array_equal(n.f, g) for n in nets.values())
board = {}
for i in range(1, len(lines)):
    rest = [k for k in range(len(lines)) if k != i]
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        trl = NISTMultilineTRL(measured=[lines[rest[0]], nets['srm_short.s2p']] + [lines[k] for k in rest[1:]], Grefls=[-1], l=LENGTHS[rest],
                               er_est=3.0, switch_terms=None)
        trl.run()
    own = trl.apply_cal(lines[i]).s
    # Three reflections as the multiline TRL sees them give back its own one-port terms; the thru is the line left out.
    made = [np.full(len(g), v, complex) for v in (-1, 1, 0)]
    shown = [np.stack([trl.embed(network(lines[0].frequency, ends(v, v))).s[:, p, p] for p in (0, 1)]) for v in made]
    board[i] = (own[:, 1, 0], np.exp(-trl.gamma * LENGTHS[i]))
    cases.append((f'board, {LENGTHS[i] * 1e3:g} mm', posed(calibrate(lines[0].frequency, made, shown, lines[i].s, through(np.ones(len(g), complex))), g, [])))

done = subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps([c for _, c in cases]), text=True, capture_output=True)
assert done.returncode == 0, done.stderr[-2000:]
found = dict(zip([n for n, _ in cases], json.loads(done.stdout)))
report = {}
for name, a in found.items():
    t = complex_of(a['t'])
    report[name] = dict(picoseconds=a['seconds'] * 1e12, none=a['none'], odd=a.get('odd'), apart=a['apart'], bend_degrees=np.degrees(a['bend']), flip_degrees=np.degrees(a['flip']),
                        load_match_of_other_solution=a['other'], per_reflection=a['reflect'])
    if 'whole' in a:
        mine, r1, r2, new = whole_solution(f, complex_of(coax[name[6:]]['terms']).reshape(-1, 12), gf, gr)
        report[name].update(difference_of_t_from_numpy=float(abs(t - mine).max()), difference_of_terms_from_numpy=float(abs(complex_of(a['whole']).reshape(-1, 12) - new).max()),
                            largest_reflections=a['reflects'], numpy_reflections=[float(abs(r1).max()), float(abs(r2).max())],
                            error_of_reflections=float(max(abs(r1 - adapter[:, 0, 0]).max(), abs(r2 - adapter[:, 1, 1]).max())))
    if name.startswith('coax, forgotten'):
        true = adapter[:, 1, 0]
        report[name].update(points=len(f), true_picoseconds=delay(f, true) * 1e12, largest_error_of_t=float(abs(t - true).max()), median_error_of_t=float(np.median(abs(t - true))),
                            reflection_of_adapter=float(abs(adapter[:, [0, 1], [0, 1]]).max()))
    if name.startswith('coax'):
        j = a['judged'][0]
        s = complex_of(j['data']).reshape(-1, 2, 2)
        report[name]['held_out_sweep'] = dict(fate=j['fate'], before=j.get('before'), after=j.get('after'), largest_error=float(abs(s - adapter).max()), median_error=float(np.median(abs(s - adapter))))
    if name.startswith('board'):
        own, model = board[int(np.flatnonzero(np.isclose(LENGTHS * 1e3, float(name.split()[1])))[0])]
        report[name].update(true_picoseconds=delay(g, model) * 1e12, largest_error_of_t=float(abs(t - own).max()), median_error_of_t=float(np.median(abs(t - own))))
print(json.dumps(report, indent=1))
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'forgotten-adapter.json').write_text(json.dumps(report, indent=2))

for name, a in report.items():
    assert a['odd'] is None and a['load_match_of_other_solution'] > 1, (name, a)
    assert a['flip_degrees'] > 50 * a['bend_degrees'], (name, a)
    if 'largest_reflections' in a:
        assert a['difference_of_t_from_numpy'] < 1e-12 and a['difference_of_terms_from_numpy'] < 1e-12, (name, a)
        assert np.allclose(a['largest_reflections'], a['numpy_reflections'], rtol=0, atol=1e-12), (name, a)
    if 'largest_error_of_t' in a:
        assert not a['none'] and abs(a['picoseconds'] - a['true_picoseconds']) < .5, (name, a)
        assert a['largest_error_of_t'] < .03 and a['median_error_of_t'] < .01, (name, a)
held, fine = report['coax, forgotten']['held_out_sweep'], report['coax, not forgotten']
assert held['fate'] == 'taken' and held['largest_error'] < .03 and held['median_error'] < .01, held
# With the switch terms the largest errors of the adapter and of the sweep that was held out have to be smaller.
best = report['coax, forgotten, with switch terms']
assert best['largest_error_of_t'] < .8 * report['coax, forgotten']['largest_error_of_t'] and best['held_out_sweep']['fate'] == 'taken', best
assert best['held_out_sweep']['largest_error'] < .8 * held['largest_error'] and best['held_out_sweep']['median_error'] < .01, best
# A calibration in which nothing was forgotten: what is found comes from its standards, and no file may be changed for it.
for fine in (fine, report['coax, not forgotten, with switch terms']):
    assert abs(fine['picoseconds']) < .1 and fine['held_out_sweep']['fate'] in ('unclear', 'right', 'free') and fine['held_out_sweep']['largest_error'] < .005, fine
