"""LRM, LRRM and the impedance of TRL lines on a real circuit board (Hatab et al., the microstrip files of SRM).

Only the resistance of the load at 0 Hz is told: 49 ohms, what the authors measured and use themselves
(example_ms_w_model_fit.py). Everything else about the load has to come out of the files.

Is the arithmetic right?
- LRM and LRRM against the equations of Hayden's patent (hayden_lrrm.py).
- The capacitance of the lines against the same least squares worked out here with SciPy, on scikit-rf's multiline
  TRL: a resistor with an inductance and a capacitance, with or without a short line in front. And the finished device against scikit-rf's NISTMultilineTRL when it is given that capacitance.
Is the result right?
- The impedance of the lines against the authors' simulation of their cross section, and whether it stays the same when
  the files end earlier, or when only one line is used. Their phase constant is 2.4 % below the simulated one: with the
  measured one and the simulated inductance, which the board material does not change, it would be 53.9 instead of 52.6 ohms.
- The step in the line against a multiline TRL that takes its impedance from that simulation. Both use the same lines, so
  this shows what the load does, not that either is the truth."""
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
from public_data import urlopen
from reference_published_tug import by_all_lines
from scipy.optimize import least_squares
from skrf.calibration import NISTMultilineTRL

ROOT = Path(__file__).resolve().parents[2]
REV = '0141813e80e4376f3129e9cd9efb169f536cc944'
BASE = f'https://raw.githubusercontent.com/ZiadHatab/srm-calibration/{REV}/Microstrip_measurements/'
FILES = {
    'trl_line_0_0mm.s2p': 'b17ca8c6541f96f4ef4c68d47de6adfb966f3fee', 'trl_line_0_5mm.s2p': '271a84acfb46fadcc42acd9b3716fe5c94b68167',
    'trl_line_4_0mm.s2p': 'e078fb3f9b5f4a5ab29bc6ca22107b4447ead6f0', 'trl_line_5_5mm.s2p': '3d265571b099e3895aeef6c4080c44a8cd6ca7c8',
    'trl_line_6_5mm.s2p': '0a8eb169e01316959b295f4faa8656513d1d5b0d', 'trl_line_8_5mm.s2p': '3cf8bbd8eabf7d9a47b6dfb8c261f3581ab59555',
    'srm_open.s2p': '9bdc07d2183f3c1b2c9cbda38533b1bbb0e1b171', 'srm_short.s2p': 'c1d8126db143e0b45360332e522abd8420b3f0e2',
    'srm_match.s2p': 'cb588a5950a0f87ed3173c437e82558591769841', 'dut_stepline.s2p': '3e885099f206e20496ef6efc3d735a60126210a9',
    'microstrip_sim_gamma_z0.csv': '75ab43657ed2437ac84adeb71a0297bc662e2a18',
}
LENGTHS = np.array([0, .5, 4, 5.5, 6.5, 8.5]) * 1e-3
OHMS = 49.0
JS = r"""
const { runCalibration } = require('./build/packages/calibration/workflow');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const net = v => ({ sourceId: 'n' + ++id, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(4 * x.f.length).fill(1) });
const n = Object.fromEntries(Object.entries(x.nets).map(([k, v]) => [k, net(v)])), two = k => ({ network: n[k], ports: [0, 1] }), ends = k => [0, 1].map(p => ({ network: n[k], ports: [p] }));
const upTo = (v, to) => v && typeof v === 'object' ? Array.isArray(v) ? v.map(q => upTo(q, to)) : v.network ? { ...v, network: { ...v.network, sourceId: 'n' + ++id, freqHz: v.network.freqHz.slice(0, to), data: v.network.data.slice(0, 8 * to), mask: v.network.mask.slice(0, 4 * to) } } : Object.fromEntries(Object.entries(v).map(([k, q]) => [k, upTo(q, to)])) : v;
(async () => {
  const out = [], dut = two('dut'), load = ends('match'), loadOhms = x.ohms;
  for (const j of x.jobs) {
    const given = j.lines ? { method: j.lines.length > 2 ? 'mtrl' : 'trl', dut, lines: j.lines.map(k => ({ lengthM: x.lengths[k], picks: [two('line' + k)] })), reflect: [ends('open')], reflectKind: 'open', plane: 'thru-midpoint', load, loadOhms }
      : { method: j.method, dut, thru: two('line0'), measured: { short: ends('short'), open: ends('open'), load }, loadOhms, ...(j.plain ? { admittance: () => ({ re: 50 / x.ohms, im: 0 }) } : {}) };
    const o = await runCalibration(j.to ? upTo(given, j.to) : given);
    out.push({ load: o.load, line: o.line, lost: o.lineLost, rows: o.rows.map(r => r.s ? { s: r.s.flat().flatMap(z => [z.re, z.im]), fine: !r.weak && !r.suspect } : null) });
  }
  process.stdout.write(JSON.stringify(out));
})();
"""
with tempfile.TemporaryDirectory() as tmp:
    for name, blob in FILES.items():
        with urlopen(BASE + name, timeout=60) as response:
            data = response.read(8 * 1024 * 1024 + 1)
        assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
        (Path(tmp) / name).write_bytes(data)
    nets = {name: rf.Network(str(Path(tmp) / name)) for name in FILES if name.endswith('.s2p')}
    simulated = np.loadtxt(Path(tmp) / 'microstrip_sim_gamma_z0.csv', delimiter=',', skiprows=1)
lines = [n for name, n in nets.items() if name.startswith('trl_line')]
opened, short, match, dut = (nets[k] for k in ('srm_open.s2p', 'srm_short.s2p', 'srm_match.s2p', 'dut_stepline.s2p'))
f = dut.f
assert all(np.array_equal(n.f, f) and np.all(n.z0 == 50) for n in nets.values()), 'nothing is interpolated'
w = 2 * np.pi * f
z_simulated = np.interp(f, simulated[:, 0], simulated[:, 3]) + 1j * np.interp(f, simulated[:, 0], simulated[:, 4])

flat = lambda a: np.stack([a.real, a.imag], -1).ravel().tolist()
jobs = [dict(method='lrm'), dict(method='lrrm'), dict(lines=[0, 1, 2, 3, 4, 5]), dict(lines=[0, 3]), dict(lines=[0, 4]), dict(lines=[0, 1]), dict(method='lrm', plain=True), dict(method='lrrm', plain=True)]
TOPS = (10, 15, 20, 30, 40)
jobs += [dict(lines=[0, 1, 2, 3, 4, 5], to=int(np.sum(f <= top * 1e9))) for top in TOPS]
done = subprocess.run(['node', '-e', JS], cwd=ROOT, text=True, capture_output=True, input=json.dumps(dict(
    f=f.tolist(), ohms=OHMS, lengths=LENGTHS.tolist(), jobs=jobs,
    nets={**{f'line{i}': flat(n.s) for i, n in enumerate(lines)}, 'short': flat(short.s), 'open': flat(opened.s), 'match': flat(match.s), 'dut': flat(dut.s)})))
assert done.returncode == 0, done.stderr[-2000:]
answer = json.loads(done.stdout)


def taken(a):
    """S-parameters and the points that the product calls good."""
    s = np.array([r['s'] if r else [np.nan] * 8 for r in a['rows']]).reshape(-1, 4, 2)
    return (s[..., 0] + 1j * s[..., 1]).reshape(-1, 2, 2), np.array([bool(r and r['fine']) for r in a['rows']])


def multiline(lengths):
    cal = NISTMultilineTRL([lines[0], opened, *lines[1:]], [1], lengths, er_est=2.5, refl_offset=[0])
    cal.run()
    return cal


# scikit-rf lets the first line alone set the transmission. Like the product, all of them do here.
with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    cal, relative_to_the_lines = by_all_lines(f, multiline, lines, LENGTHS)


def relative_to_50(s, line):
    """Pseudo-waves relative to the impedance of the lines, taken to 50 ohm."""
    n = rf.Network(f=f, f_unit='hz', s=relative_to_the_lines(s), z0=np.stack([line, line], 1), s_def='pseudo')
    n.renormalize(50, s_def='pseudo')
    return n.s


worst = lambda a, b, where: float(abs(a - b).max((1, 2))[where].max())
held = relative_to_50(dut.s, z_simulated)
report = dict(revision=REV, points=len(f), from_hz=f[0], to_hz=f[-1], ohms=OHMS)

# 1. LRM and LRRM.
both = lambda n: (n.s[:, 0, 0], n.s[:, 1, 1])
apart = lambda s, fine: {f'{top} GHz': worst(s, held, fine & (f <= top * 1e9)) for top in (5, 10, 20, 50)}
for (method, opens), got, bare in zip((('lrm', None), ('lrrm', both(opened))), answer, answer[6:]):
    s, fine = taken(got)
    x, y, henries = hayden_lrrm.solve(w, lines[0].s, both(short), both(match), OHMS, opens)
    report[method] = dict(henries=got['load']['henries'], henries_from_hayden=henries, fine_points=int(fine.sum()), difference_from_hayden=worst(s, hayden_lrrm.correct(dut.s, x, y), fine),
                          difference_from_multiline=apart(s, fine), without_the_inductance=apart(*taken(bare)))

# 2. The impedance of the lines: C of gamma / (jwC) so that the loads are resistors of known value with an inductance in line
# and a capacitance across both, or the same behind a short line; the lower BIC decides. One C for both ports.
loads = [match.s[:, p, p] for p in (0, 1)]
gamma, corrected = cal.gamma, relative_to_the_lines(match.s)
turn = [abs(np.sin(gamma.imag * (a - b))) for i, a in enumerate(LENGTHS) for b in LENGTHS[:i]]
weight = np.max(turn, axis=0)
first = np.average(gamma.imag / w, weights=weight ** 2) / OHMS


def missed(x, size):
    zc, out = gamma / (1j * w * first * np.exp(x[0])), []
    for p in (0, 1):
        # Inductance in nH, capacitance in pF, the line in ln(Z / R) and ps.
        nh, pf, *ahead = x[1 + p * size:1 + (p + 1) * size]
        z = 1 / (1 / (OHMS + 1j * w * nh * 1e-9) + 1j * w * pf * 1e-12)
        if ahead:
            z0, t = OHMS * np.exp(ahead[0]), np.tan(w * ahead[1] * 1e-12)
            z = z0 * (z + 1j * z0 * t) / (z0 + 1j * z * t)
        d = weight * ((z - zc) / (z + zc) - corrected[:, p, p])
        out += [d.real, d.imag]
    return np.concatenate(out)


def lowest(size, count):
    low, high = ([-1] + [-.5, 0, -1.5, 0][:size] * 2), ([1] + [1.5, .5, 1.5, 9][:size] * 2)
    rng = np.random.default_rng(3)
    tries = [least_squares(missed, [0, *rng.uniform(low[1:], high[1:])], args=(size,), bounds=(low, high), x_scale=np.array(high, float)) for _ in range(count)]
    return min(tries, key=lambda q: q.cost)


found = {size: lowest(size, count) for size, count in ((2, 6), (4, 24))}
many = 4 * len(f)
bic = {size: many * np.log(2 * q.cost / many) + len(q.x) * np.log(many) for size, q in found.items()}
here = float(first * np.exp(found[min(bic, key=bic.get)].x[0]))
line = answer[2]['line']
s, fine = taken(answer[2])
at = abs(f - 10e9).argmin()
impedance = gamma / (1j * w * line['farads'])
report['lines'] = dict(farads_per_m=line['farads'], farads_per_m_worked_out_here=here, ohms=line['ohms'], ports=line['ports'],
                       ohms_at_10_ghz=float(impedance[at].real), simulated_at_10_ghz=float(z_simulated[at].real), misfit=line['misfit'], parts=line['parts'],
                       ohms_at_10_ghz_when_files_end_at={f'{top} GHz': float((gamma[at] / (1j * w[at] * got['line']['farads'])).real) for top, got in zip(TOPS, answer[8:])},
                       fine_points=int(fine.sum()), difference_from_scikit_rf=worst(s, relative_to_50(dut.s, impedance), fine),
                       difference_from_simulated_impedance=apart(s, fine))
for name, got in (('line_5.5mm', answer[3]), ('line_6.5mm', answer[4]), ('line_0.5mm', answer[5])):
    s, fine = taken(got)
    report[name] = dict(ohms=got['line']['ohms'], ports=got['line']['ports'], fine_points=int(fine.sum()))

out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'load-value.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
assert len(f) == 197
# The two loads of this board are not quite alike, and LRRM takes them for equal: 0.14 up to 20 GHz. With the short and the open alone it
# was 0.10, but on the coaxial set, where the loads are alike and short and open look alike at some frequencies, 0.23 instead of 0.006.
for method, limits in (('lrm', {'5 GHz': .11, '20 GHz': .22}), ('lrrm', {'5 GHz': .08, '20 GHz': .15})):
    q = report[method]
    assert q['fine_points'] >= 190 and abs(q['henries'] / q['henries_from_hayden'] - 1) < 1e-9 and q['difference_from_hayden'] < 1e-9, (method, q)
    assert all(q['difference_from_multiline'][k] < v for k, v in limits.items()), (method, q)
    assert all(q['difference_from_multiline'][k] < q['without_the_inductance'][k] for k in ('20 GHz', '50 GHz')), (method, q)
q = report['lines']
assert abs(q['farads_per_m'] / here - 1) < 2e-3, q  # the two programs weight the lines in different ways
assert q['fine_points'] >= 190 and q['difference_from_scikit_rf'] < .002 and q['difference_from_simulated_impedance']['50 GHz'] < .02, q
assert abs(q['ohms_at_10_ghz'] / q['simulated_at_10_ghz'] - 1) < .01 and abs(q['ports'][0] / q['ports'][1] - 1) < .02, q
assert all(abs(v / q['ohms_at_10_ghz'] - 1) < .02 for v in q['ohms_at_10_ghz_when_files_end_at'].values()), q
for name in ('line_5.5mm', 'line_6.5mm', 'line_0.5mm'):
    assert abs(report[name]['ohms'] / q['ohms'] - 1) < .01, (name, report[name])
