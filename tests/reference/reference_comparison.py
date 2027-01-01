"""The comparison of calibrations (Williams, Marks and Davidson 1991, 10.1109/ARFTG.1991.324040) on a real circuit board.

Is the arithmetic right? The matrices X and Y are worked out here in another way: not from corrected devices as in the
product, but from the error boxes themselves. Those of the lines come from scikit-rf's NISTMultilineTRL, those of LRM and
LRRM from the equations of Hayden's patent (hayden_lrrm.py). Equations (3) to (19) are then applied with NumPy.
Does the bound hold? Every board that was measured, standards included, is corrected with both methods: the S-parameters
may differ by the bound at most, as in figures 5 and 6 of the paper.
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
from public_data import urlopen
from reference_published_tug import by_all_lines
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
}
LENGTHS = np.array([0, .5, 4, 5.5, 6.5, 8.5]) * 1e-3
OHMS = 49.0
JS = r"""
const { compareMethods } = require('./build/packages/calibration/compare'), { runCalibration, withDevice, lineOf } = require('./build/packages/calibration/workflow');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const net = v => ({ sourceId: 'n' + ++id, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(4 * x.f.length).fill(1) });
const n = Object.fromEntries(Object.entries(x.nets).map(([k, v]) => [k, net(v)])), two = k => ({ network: n[k], ports: [0, 1] }), ends = k => [0, 1].map(p => ({ network: n[k], ports: [p] }));
const dut = two('dut'), load = ends('match'), loadOhms = x.ohms, measured = { short: ends('short'), open: ends('open'), load }, line = (...k) => ({ dut, lines: [0, ...k].map(i => ({ lengthM: x.lengths[i], picks: [two('line' + i)] })), reflect: [ends('open')], reflectKind: 'open', plane: 'thru-midpoint', load, loadOhms });
const jobs = { mtrl: { method: 'mtrl', ...line(1, 2, 3, 4, 5) }, lrm: { method: 'lrm', dut, thru: two('line0'), measured, loadOhms }, lrrm: { method: 'lrrm', dut, thru: two('line0'), measured, loadOhms }, 'trl 5.5 mm': { method: 'trl', ...line(3) }, 'trl 6.5 mm': { method: 'trl', ...line(4) } };
(async () => {
  const q = await compareMethods(Object.entries(jobs).map(([key, job]) => ({ key, job, given: false, benchmark: key === 'mtrl' }))), boards = {};
  for (const [key, job] of Object.entries(jobs)) { boards[key] = {}; for (const b of ['dut', 'match', 'open', 'short', 'line0', 'line2', 'line3', 'line5']) boards[key][b] = (await runCalibration(withDevice(job, { network: { ...n[b], sourceId: 'copy of ' + b }, ports: [0, 1] }))).rows.map(r => r.s ? r.s.flat().flatMap(z => [z.re, z.im]) : null); }
  process.stdout.write(JSON.stringify({ rows: Object.fromEntries(q.rows.map(r => [r.key, { deviation: r.deviation, reason: r.reason, load: r.outcome?.load }])), benchmark: q.benchmark, farads: lineOf(jobs.mtrl).farads, boards }));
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
done = subprocess.run(['node', '-e', JS], cwd=ROOT, text=True, capture_output=True, input=json.dumps(dict(f=f.tolist(), ohms=OHMS, lengths=LENGTHS.tolist(), nets={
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
    seen, device = np.array([cascade(b) for b in base]), np.array([cascade(correct(b)) for b in base])
    left = []
    for k in range(len(f)):
        rows = [np.hstack([np.kron(np.eye(2), t[k].T), -np.kron(m[k], np.eye(2))]) for m, t in zip(seen, device)]
        left.append(np.linalg.svd(np.vstack(rows))[2][-1].conj()[:4].reshape(2, 2))
    left = np.array(left)
    left = left / np.sqrt(np.linalg.det(left))[:, None, None]
    return left, np.linalg.solve(left @ device[0], seen[0])


def multiline(lengths):
    cal = NISTMultilineTRL([lines[0], opened, *lines[1:]], [1], lengths, er_est=2.5, refl_offset=[0])
    cal.run()
    return cal


with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    # scikit-rf lets the first line alone set the transmission. Like the product, all of them do here.
    cal, correct = by_all_lines(f, multiline, lines, LENGTHS)
    gamma = cal.gamma
    trl = boxes(correct)
both = lambda n: (n.s[:, 0, 0], n.s[:, 1, 1])
line_ohms = gamma / (1j * w * got['farads'])
G = (50 - line_ohms) / (50 + line_ohms)  # (8)


def reference(length):  # (7)
    out = np.exp(-gamma * length)
    return (np.array([[out, G * out], [G / out, 1 / out]]) / np.sqrt(1 - G ** 2)).transpose(2, 0, 1)


report, clear = {}, np.array(got['rows']['lrm']['deviation']['clear'])
for method, second, lossless in (('lrm', match, short), ('lrrm', opened, opened)):
    x, y, _ = hayden_lrrm.solve(w, lines[0].s, both(short), both(second), both(match)[0], both(lossless)[0], OHMS)
    left, right = boxes(lambda s: hayden_lrrm.correct(s, x, y))
    X = np.linalg.solve(left, trl[0])                             # T(method) = X T(lines) Y-bar
    bar = trl[1] @ np.linalg.inv(right)
    Y = P @ np.linalg.inv(bar) @ P
    phase = np.array([np.unwrap(np.angle(m[:, 0, 0] / m[:, 1, 1])) for m in (X, Y)])
    phase -= 2 * np.pi * np.round(phase[:, :1] / (2 * np.pi))
    length = float((phase.sum(0) / 4)[clear].sum() / gamma.imag[clear].sum())  # (10), (12), (13)
    d, e = X @ reference(length), Y @ reference(length)
    sign = np.where(d[:, 1, 1].real < 0, -1, 1)[:, None, None]
    d, e = d * sign, e * sign
    a = lambda m, i, j: abs(m[:, i, j])
    bound = np.max([abs(d[:, 0, 0] - d[:, 1, 1]) + a(d, 1, 0) + a(d, 0, 1) + a(e, 1, 0), abs(e[:, 0, 0] - d[:, 1, 1]) + a(d, 1, 0) + a(e, 1, 0),
                    abs(d[:, 0, 0] - e[:, 1, 1]) + a(e, 1, 0) + a(d, 1, 0), abs(e[:, 0, 0] - e[:, 1, 1]) + a(e, 1, 0) + a(e, 0, 1) + a(d, 1, 0)], axis=0)  # (15) to (19)
    mine = got['rows'][method]['deviation']
    assert np.array_equal(mine['hz'], f)
    report[method] = dict(seconds=mine['seconds'], seconds_here=length * gamma[-1].imag / w[-1], largest_difference_of_the_bound=float(abs(np.array(mine['most']) / bound - 1)[clear].max()))

# What the boards themselves show. The planes are those of the thru in all methods, so the shift of the planes is not
# taken out here; it is far smaller than the rest.
array = lambda v: np.array([r if r else [np.nan] * 8 for r in v]).reshape(-1, 4, 2) @ [1, 1j]
for method in ('lrm', 'lrrm', 'trl 5.5 mm', 'trl 6.5 mm'):
    q, here = got['rows'][method]['deviation'], {}
    at, bound = np.searchsorted(f, q['hz']), np.full(len(f), np.nan)  # one line alone has no result near half a wave
    bound[at] = q['most']
    low = clear & (bound < .2)
    for board, rows in got['boards'][method].items():
        m, b = array(rows), array(got['boards']['mtrl'][board])
        off = abs(m - b)
        if board.startswith(('line', 'dut')):
            off[:, 1:3] = (off / abs(b))[:, 1:3]
        else:
            off = off[:, [0, 3]]
        here[board] = float((off.max(1) / bound)[low].max())
    report.setdefault(method, {}).update(
        points_below_20_percent=int(low.sum()), largest_part_of_the_bound=here,
        **{f'largest up to {top} GHz': float(np.nanmax(bound[clear & (f <= top * 1e9)])) for top in (5, 10, 20, 50)})
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'comparison.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
for method in ('lrm', 'lrrm'):
    # scikit-rf weights the lines in another way, which is all that is left.
    assert report[method]['largest_difference_of_the_bound'] < .005 and abs(report[method]['seconds'] - report[method]['seconds_here']) < 2e-15, (method, report[method])
for method, q in report.items():
    assert q['points_below_20_percent'] >= 10 and all(v < 1 for v in q['largest_part_of_the_bound'].values()), (method, q)
for method in ('trl 5.5 mm', 'trl 6.5 mm'):
    assert report[method]['largest up to 10 GHz'] < .05 and max(report[method]['largest_part_of_the_bound'].values()) > .8, (method, report[method])
assert report['lrrm']['largest up to 10 GHz'] < report['lrm']['largest up to 10 GHz'] < .4
