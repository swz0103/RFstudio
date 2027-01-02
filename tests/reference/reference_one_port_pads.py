"""Taking a pad off a part on one port, against NumPy, scikit-rf and measured boards.

1. Made-up pads: the arithmetic. What is left against the chain matrix of the pad, put together here from its open and its
   short, and taken off as a matrix; the other way to put the pad together against scikit-rf's `OpenShort`; the values of
   the pad against a fit worked out here; how much an error grows against small steps of every reading.
2. NIST mds2-3404 (10.18434/mds2-3404): a resistor to ground (Rg), an empty pad (Og) and a shorted one (S1) on one wafer, all
   measured. What is right comes from a multiline TRL calibration with nine lines, which the method does not see.
3. Parts of known value, put by calculation behind the pad that the calibration of 2. found: the shape of a real pad.
4. scikit-rf's microstrip boards: a 50 ohm end, an open and a short behind 50 mm of line and a connector. That is no pad and
   the line is not the same from both ends; it shows where the limits on the growth of an error cut.

Method: Konstantinou et al., 10.1017/S1759078721000210, eq. 9 and 10; the other way: Koolen et al., 10.1109/BIPOL.1991.160985."""
import hashlib, io, json, os, subprocess, sys, urllib.parse, warnings, zipfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.calibration import TUGMultilineTRL
from skrf.calibration.deembedding import OpenShort
from public_data import urlopen

warnings.filterwarnings('ignore')
ROOT = Path(__file__).resolve().parents[2]
ALLOWED, Z0 = 1e-9, 50.0
JS = r"""
const { padsFromOpenShort, spread } = require('./build/packages/calibration/series-part');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const net = (v, f, k) => ({ sourceId: 'n' + k, ports: 1, waveDef: 'power', z0: [{ re: 50, im: 0 }], freqHz: Float64Array.from(f), data: Float64Array.from(v), mask: new Uint8Array(f.length).fill(1) });
process.stdout.write(JSON.stringify(x.map(j => { const p = padsFromOpenShort(net(j.part, j.f, 1), net(j.open, j.f, 2), net(j.short, j.f, 3)); return { ...p, hz: [...p.hz], growth: [...p.growth], spread: spread(p), s: [...p.network.data], other: [...p.other.data], marked: [...p.network.quality ?? new Uint8Array(p.hz.length)], network: undefined }; })));
"""


def product(jobs):
    flat = lambda s: np.stack([s.real, s.imag], -1).ravel().tolist()
    done = subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps([dict(f=f.tolist(), part=flat(m), open=flat(o), short=flat(s)) for f, m, o, s in jobs]), text=True, capture_output=True, env={**os.environ, 'NODE_OPTIONS': '--max-old-space-size=2048'})
    assert done.returncode == 0, done.stderr[-2000:]
    out = json.loads(done.stdout)
    for q in out:
        for k in ('s', 'other'):
            q[k] = np.array(q[k], float).reshape(-1, 2) @ [1, 1j]
        for k in ('hz', 'growth', 'marked'):
            q[k] = np.array(q[k], float)
    return out


ohm = lambda s: Z0 * (1 + s) / (1 - s)
wave = lambda z: (z - Z0) / (z + Z0)
behind = lambda h, z: (h[:, 0, 0] * z + h[:, 0, 1]) / (h[:, 1, 0] * z + h[:, 1, 1])


def taken_off(m, o, s):
    """The chain matrix of a pad that is the same from both ends, from its open and its short, taken off as a matrix."""
    a = np.sqrt(ohm(o) / (ohm(o) - ohm(s)) + 0j)
    h = np.stack([np.stack([a, a * ohm(s)], -1), np.stack([a / ohm(o), a], -1)], -2)
    return wave(behind(np.linalg.inv(h), ohm(m)))


# 1. Made-up pads: lossy lines and a lumped one, and a part that is no simple circuit.
f = np.linspace(1e8, 4e10, 400)
w = 2 * np.pi * f


def line(zc, seconds, loss):
    g = loss * np.sqrt(f / 1e9) + 1j * w * seconds
    return np.stack([np.stack([np.cosh(g), zc * np.sinh(g)], -1), np.stack([np.sinh(g) / zc, np.cosh(g)], -1)], -2)


lumped = np.tile(np.eye(2, dtype=complex), (len(f), 1, 1))
z, y = .1 + 1j * w * 4e-11, 1j * w * 3e-14
lumped[:, 0, 0] = lumped[:, 1, 1] = 1 + z * y
lumped[:, 0, 1], lumped[:, 1, 0] = z, y * (2 + z * y)
part = 1 / (1 / (3 + 1j * w * 2e-10 + 1 / (1j * w * 4e-13)) + 1j * w * 2e-14)
rows = {}
jobs = [(f, *(wave(q) for q in (behind(h, part), h[:, 0, 0] / h[:, 1, 0], h[:, 0, 1] / h[:, 1, 1]))) for h in (line(42, 2e-12, .004), line(60, 4e-12, .01), lumped)]
for name, job, q in zip(('line_42_ohm_2_ps', 'line_60_ohm_4_ps', 'lumped_pi'), jobs, product(jobs)):
    _, m, o, s = job
    net = lambda v: rf.Network(frequency=rf.Frequency.from_f(f, unit='hz'), s=v[:, None, None], z0=Z0)
    koolen = OpenShort(net(o), net(s)).deembed(net(m)).s[:, 0, 0]
    step, slope = 1e-6, 0
    for k in range(3):
        bump = [step * (k == j) for j in range(3)]
        slope = slope + abs(taken_off(m + bump[0], o + bump[1], s + bump[2]) - taken_off(m - bump[0], o - bump[1], s - bump[2])) / 2 / step
    # An eighth of a wave is where the short becomes the larger impedance; weights from how an error moves each reading.
    low = np.cumsum(abs(ohm(s)) >= abs(ohm(o))) == 0
    fit = lambda v, by: float(np.polyfit((w[low] / w[-1]) ** 2, v[low], 1, w=(w * by)[low])[1])
    farads, henries = fit((1 / ohm(o)).imag / w, abs(1 + o) ** 2), fit(ohm(s).imag / w, abs(1 - s) ** 2)
    rows[name] = dict(points=len(q['hz']), against_the_part=float(abs(q['s'] - wave(part)).max()), against_numpy=float(abs(q['s'] - taken_off(m, o, s)).max()), other_way_against_scikit_rf=float(abs(q['other'] - koolen).max()),
                      growth_against_small_steps=float(abs(q['growth'] / slope - 1).max()), values_against_numpy=max(abs(q['farads'] / farads - 1), abs(q['henries'] / henries - 1)),
                      pad_matters_by=float(abs(m - wave(part)).max()), two_ways_apart=float(abs(q['s'] - q['other']).max()), largest_growth=float(q['growth'].max()))

# 2. Measured on one wafer.
with urlopen('https://data.nist.gov/od/ds/mds2-3404/V2.zip', timeout=90) as r:
    data = r.read(64 * 1024 * 1024 + 1)
assert hashlib.sha256(data).hexdigest() == '7bd942ca23ff2910a17414dd291c6a3288473661f35f62e91a753140d4ac11b7', 'NIST archive changed'
with zipfile.ZipFile(io.BytesIO(data)) as archive:
    entries = {Path(e).name: e for e in archive.namelist()}
    table = {}
    for n in ('Rg', 'Og', 'S1', *(f'L{i}' for i in range(1, 10))):
        t = np.array([[float(x) for x in l.split()] for l in archive.read(entries[f'Ref_{n}_g25_HF_0.s2p']).decode().splitlines() if l.strip() and l[0] not in '#!'])
        # Every 0.1 GHz from 1 GHz: the whole file has over ten thousand points.
        at = np.round(t[:, 0] * 10)
        keep = (abs(t[:, 0] - at / 10) < 1e-7) & (at >= 10)
        table[n] = t[keep][np.unique(at[keep], return_index=True)[1]]
    impedance = np.loadtxt(io.BytesIO(archive.read(next(e for e in archive.namelist() if Path(e).name == 'Z.txt'))))
hz = table['L1'][:, 0] * 1e9
S = {n: (t[:, 1::2] + 1j * t[:, 2::2]).reshape(-1, 2, 2).transpose(0, 2, 1) for n, t in table.items()}
length = np.array([.4128, .4788, .7892, 1.427, 1.9474, 4.3168, 5.912, 6.9606, 8.9927]) * 1e-3
line_z = np.interp(hz, impedance[:, 0] * 1e9, impedance[:, 1]) + 1j * np.interp(hz, impedance[:, 0] * 1e9, impedance[:, 2])
nets = {n: rf.Network(frequency=rf.Frequency.from_f(hz, unit='hz'), s=v, z0=Z0) for n, v in S.items()}
trl = TUGMultilineTRL(line_meas=[nets[f'L{i}'] for i in range(1, 10)], line_lengths=list(length - length[0]), er_est=6.3 - 1j, reflect_meas=[nets['Og'], nets['S1']], reflect_est=[1, -1], reflect_offset=[0, 0])
trl.run()


def truth(name):
    """Seen from the middle of the shortest line, in 50 ohm."""
    n = rf.Network(frequency=nets[name].frequency, s=trl.apply_cal(nets[name]).s, z0=np.repeat(line_z[:, None], 2, 1), s_def='traveling')
    n.renormalize(Z0)
    return n.s


bands = [hz <= top for top in (10e9, 30e9, 67.1e9)]
error = lambda a, b: [round(float(abs(a - b)[u].max()), 4) for u in bands]
right = truth('Rg')
measured = dict(points=len(hz))
found = product([(hz, *(S[n][:, p, p] for n in ('Rg', 'Og', 'S1'))) for p in (0, 1)])
for p, q in enumerate(found):
    assert len(q['hz']) == len(hz) and not q['marked'].any()
    wrong, between = abs(q['s'] - right[:, p, p]), abs(q['s'] - q['other'])
    measured[f'port_{p + 1}'] = dict(largest_error_to_10_30_67_GHz=dict(nothing_off=error(S['Rg'][:, p, p], right[:, p, p]), open_then_short=error(q['other'], right[:, p, p]), this_method=error(q['s'], right[:, p, p])),
                                     farads=q['farads'], henries=q['henries'], largest_growth=round(float(q['growth'].max()), 2), largest_reflection=q['largest'], above_10_GHz_error_below_the_two_ways=round(float(np.mean((wrong < between)[hz > 10e9])), 3))

# 3. Known parts behind the left pad of 2., as the calibration found it; readings with noise of 0.0002.
k, rng = trl.coefs, np.random.default_rng(1)
box = lambda g: k['forward directivity'] + k['forward reflection tracking'] * g / (1 - k['forward source match'] * g)
noise = lambda: 2e-4 * (rng.normal(size=len(hz)) + 1j * rng.normal(size=len(hz))) / np.sqrt(2)
# The box sees the impedance of the line, and its definition of waves (Marks and Williams, 10.6028/jres.097.024): impedances do not care.
seen = lambda z: box(1 - 2 * line_z / (z + line_z) if z is not None else np.ones(len(hz))) + noise()
W = 2 * np.pi * hz
parts = {'50 ohm': 50 + 0 * W, '0.5 ohm, 100 pH, 0.5 pF': .5 + 1j * W * 1e-10 + 1 / (1j * W * .5e-12), '1 ohm, 0.3 nH': 1 + 1j * W * 3e-10, '5 ohm, 50 fF': 5 + 1 / (1j * W * 50e-15), '1 kohm with 5 fF across': 1 / (1e-3 + 1j * W * 5e-15)}
empty, shorted = seen(None), seen(0 * W)
known = {}
for (name, z), q in zip(parts.items(), product([(hz, seen(z), empty, shorted) for z in parts.values()])):
    known[name] = dict(open_then_short=error(q['other'], wave(z)), this_method=error(q['s'], wave(z)))

# 4. Long lines: where an error grows, and what that does to a 50 ohm end.
REVISION, BASE = 'bae3832d6b31a3da8bb7320656670517dcc2edc6', 'doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/'
SHA = {'P1-MSL_Load_50.s1p': '53cb8bcdfed7e350c716a44554955156361addb7', 'P1-MSL_Open_50.s1p': 'd86553ec61b1a1e882026c888729963557ceddba', 'P1-MSL_Short_50.s1p': '15ddde948214b8501ac5c04c739220f58a2b3ae7', 'P2-MSL_Load_50.s1p': '745ed063e949a7aaba7a962940cdd54a44f92a6a', 'P2-MSL_Open_50.s1p': '93c2cdb70c8c01ef5758554ad0ca2f5ff9a85fd8', 'P2-MSL_Short_50.s1p': 'c84aafd1e201a278b677296af36a0e45e123d561'}
boards = {}
for name, sha in SHA.items():
    with urlopen('https://raw.githubusercontent.com/scikit-rf/scikit-rf/' + REVISION + '/' + urllib.parse.quote(BASE + name), timeout=60) as r:
        raw = r.read(2 * 1024 * 1024 + 1)
    assert hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest() == sha, name
    rowsof = np.array([[float(x) for x in l.split()] for l in raw.decode('latin-1').splitlines() if l.strip() and l[0] not in '#!'])
    option = next(l for l in raw.decode('latin-1').splitlines() if l.startswith('#')).upper().split()
    assert option == ['#', 'GHZ', 'S', 'RI', 'R', '50.0'], option
    boards[name] = rowsof[:, 0] * 1e9, rowsof[:, 1] + 1j * rowsof[:, 2]
long = {}
for side, q in zip(('P1', 'P2'), product([(boards[f'{s}-MSL_Load_50.s1p'][0], *(boards[f'{s}-MSL_{x}_50.s1p'][1] for x in ('Load', 'Open', 'Short'))) for s in ('P1', 'P2')])):
    use, sure = q['hz'] >= 5e7, q['marked'] == 0
    long[side] = dict(points=len(boards[f'{side}-MSL_Load_50.s1p'][0]), no_result=len(boards[f'{side}-MSL_Load_50.s1p'][0]) - len(q['hz']), marked=int((~sure).sum()), median_growth=round(float(np.median(q['growth'])), 2), largest_reflection_of_the_50_ohm_end=dict(not_marked=round(float(abs(q['s'])[use & sure].max()), 3), marked=round(float(abs(q['s'])[use & ~sure].max()), 3)), median=round(float(np.median(abs(q['s'])[use])), 3))

report = dict(made_up=rows, nist=measured, known_parts_behind_the_real_pad=known, long_lines=long)
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'one-port-pads.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
for q in rows.values():
    # Otherwise leaving the pad on, or taking the other way, would pass as well.
    assert q['points'] == len(f) and q['pad_matters_by'] > .05 and q['two_ways_apart'] > .01, report
    assert max(q['against_the_part'], q['against_numpy'], q['other_way_against_scikit_rf'], q['values_against_numpy']) < ALLOWED and q['growth_against_small_steps'] < 1e-6, report
for p in ('port_1', 'port_2'):
    q = measured[p]['largest_error_to_10_30_67_GHz']
    assert all(a < b for a, b in zip(q['this_method'], (.006, .018, .06))) and q['this_method'][2] < q['open_then_short'][2] / 4, report
for q in known.values():
    assert all(a < b for a, b in zip(q['this_method'], (.02, .025, .04))) and q['this_method'][2] < q['open_then_short'][2] / 5, report
for q in long.values():
    assert q['marked'] + q['no_result'] < .03 * q['points'] and q['largest_reflection_of_the_50_ohm_end']['not_marked'] < .6 < q['largest_reflection_of_the_50_ohm_end']['marked'], report
