"""Taking pads off a part in line, against scikit-rf and against measured boards of NIST.

1. Made-up boards: the arithmetic. Half of a bridged board on either side against scikit-rf's `SplitPi` (admittance to
   ground outside) and `SplitTee` (impedance in line outside); the capacitors of an empty board against a fit and a
   removal worked out here with NumPy.
2. NIST mds2-3404 (10.18434/mds2-3404): an empty board (Og), pads joined by a short line (L1), a resistor and a capacitor
   in line, all on one wafer. What is right comes from a multiline TRL calibration with the other eight lines, which the
   halving does not see. These are probe pads on a wafer, not solder pads on a board.

Method: Song et al., 10.1109/EPEP.2001.967628; the two halves: Nan et al., 10.1109/RFIC.2007.380889, and Kobrinsky et al.,
10.1109/TADVP.2004.841672, as scikit-rf has them."""
import hashlib, io, json, os, subprocess, sys, warnings, zipfile
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.calibration import TUGMultilineTRL
from skrf.calibration.deembedding import SplitPi, SplitTee
from public_data import urlopen

warnings.filterwarnings('ignore')
ROOT = Path(__file__).resolve().parents[2]
ALLOWED, Z0 = 1e-9, 50.0
JS = r"""
const { padsFromBridge, padShunt, removePads, spread } = require('./build/packages/calibration/series-part');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 };
const net = (v, f, k) => ({ sourceId: 'n' + k, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz: Float64Array.from(f), data: Float64Array.from(v), mask: new Uint8Array(4 * f.length).fill(1) });
const out = n => { if (!n.mask.every(m => m === 1)) throw Error('a point was not solved'); return [...n.data]; };
process.stdout.write(JSON.stringify(x.map(j => {
  const device = net(j.device, j.f, 1);
  if (j.empty) { const c = padShunt(net(j.empty, j.f, 2)); return { ...c, s: out(removePads(device, c.farads)) }; }
  const p = padsFromBridge(device, net(j.bridged, j.f, 3), j.bridge ?? 0); return { farads: p.farads, henries: p.henries, to: p.to, uneven: p.uneven, spread: spread(p), s: out(p.network), other: out(p.other) };
})));
"""
flat = lambda s: np.stack([s.real, s.imag], -1).ravel().tolist()
values = lambda v: (np.array(v).reshape(-1, 4, 2) @ [1, 1j]).reshape(-1, 2, 2)


def product(jobs):
    done = subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps([{k: flat(v) if k in ('device', 'empty', 'bridged') else v for k, v in j.items()} for j in jobs]), text=True, capture_output=True)
    assert done.returncode == 0, done.stderr[-2000:]
    return json.loads(done.stdout)


def network(f, s):
    return rf.Network(frequency=rf.Frequency.from_f(f, unit='hz'), s=s, z0=Z0)


def apart(a, b, use=slice(None)):
    return float(abs(a - b)[use].max())


def chain(*parts):
    """Chain matrix of pieces in a row: ('z', impedance in line) or ('y', admittance to ground)."""
    total = np.eye(2)[None]
    for kind, value in parts:
        m = np.tile(np.eye(2, dtype=complex), (len(value), 1, 1))
        m[:, 0, 1] = value if kind == 'z' else 0
        m[:, 1, 0] = value if kind == 'y' else 0
        total = total @ m
    return total


def scattering(a):
    return rf.network.a2s(a, np.full((len(a), 2), Z0))


def capacitors(f, s):
    """Susceptance to ground over w, as a straight line in w^2, at 0 Hz. Weights from how an error of S moves the reading."""
    y = np.linalg.solve(np.eye(2) + s, np.eye(2) - s) / Z0
    between = -0.5 * (1 / y[:, 0, 1] + 1 / y[:, 1, 0])
    w = 2 * np.pi * f
    weight = w * abs(between / (2 * Z0 + between))
    return [float(np.polyfit((w / w[-1]) ** 2, (y[:, i, i] + y[:, i, 1 - i]).imag / w, 1, w=weight)[1]) for i in (0, 1)]


# 1. Made-up boards: pads on both sides of a gap with a part, a bridge or nothing across it. Halving takes both sides for
# the same; when they are not, scikit-rf keeps A and B of the chain matrix and the product B and C, which is another answer.
# The empty board has unlike pads.
f = np.linspace(1e8, 7e9, 277)
w = 2 * np.pi * f


def board(part, left=1.4e-13, right=1.4e-13, inductance=1e-10, gap=1.5e-14):
    across = 1j * w * gap + (0 if part is None else 1 / part)
    return scattering(chain(('y', 0.5j * w * left), ('z', 0.5j * w * inductance), ('y', 0.5j * w * left), ('z', 1 / across), ('y', 0.5j * w * right), ('z', 0.5j * w * inductance), ('y', 0.5j * w * right)))


own = 1.22e-10
device, empty, bridged = board(0.14 + 1j * w * 3.62e-10 + 1 / (1j * w * 5.4e-12)), board(None, left=1.44e-13, right=1.3e-13), board(0.01 + 1j * w * own)
halved, back, opened = product([dict(f=f.tolist(), device=device, bridged=bridged), dict(f=f.tolist(), device=device, bridged=bridged, bridge=own), dict(f=f.tolist(), device=device, empty=empty)])
thru, part = network(f, bridged), network(f, device)
pi, tee = SplitPi(thru).deembed(part).s, SplitTee(thru).deembed(part).s
half = ('z', 0.5j * w * own)
with_bridge = scattering(chain(half) @ rf.network.s2a(pi, np.full((len(f), 2), Z0)) @ chain(half))
c = capacitors(f, empty)
bare = scattering(chain(('y', -1j * w * c[0])) @ rf.network.s2a(device, np.full((len(f), 2), Z0)) @ chain(('y', -1j * w * c[1])))
made_up = dict(points=len(f), halves_against_scikit_rf=apart(values(halved['s']), pi), other_halves_against_scikit_rf=apart(values(halved['other']), tee), bridge_put_back=apart(values(back['s']), with_bridge),
               empty_board_against_numpy=apart(values(opened['s']), bare), capacitors_against_numpy=float(max(abs(np.array(opened['farads']) / c - 1))), pads_matter_by=apart(device, pi), two_halvings_apart=apart(pi, tee))

# 2. Measured on one wafer.
with urlopen('https://data.nist.gov/od/ds/mds2-3404/V2.zip', timeout=90) as r:
    data = r.read(64 * 1024 * 1024 + 1)
assert hashlib.sha256(data).hexdigest() == '7bd942ca23ff2910a17414dd291c6a3288473661f35f62e91a753140d4ac11b7', 'NIST archive changed'
names = ['Cs', 'Rs', 'Og', 'S1', *(f'L{i}' for i in range(1, 10))]
with zipfile.ZipFile(io.BytesIO(data)) as archive:
    entries = {Path(e).name: e for e in archive.namelist()}
    table = {}
    for n in names:
        rows = np.array([[float(x) for x in l.split()] for l in archive.read(entries[f'Ref_{n}_g25_HF_0.s2p']).decode().splitlines() if l.strip() and l[0] not in '#!'])
        # Every 0.1 GHz from 1 GHz: the whole file has over ten thousand points.
        at = np.round(rows[:, 0] * 10)
        keep = (abs(rows[:, 0] - at / 10) < 1e-7) & (at >= 10)
        _, first = np.unique(at[keep], return_index=True)
        table[n] = rows[keep][first]
    impedance = np.loadtxt(io.BytesIO(archive.read(next(e for e in archive.namelist() if Path(e).name == 'Z.txt'))))
hz = table['L1'][:, 0] * 1e9
s = {n: (t[:, 1::2] + 1j * t[:, 2::2]).reshape(-1, 2, 2).transpose(0, 2, 1) for n, t in table.items()}
length = np.array([.4128, .4788, .7892, 1.427, 1.9474, 4.3168, 5.912, 6.9606, 8.9927]) * 1e-3
line_z = np.interp(hz, impedance[:, 0] * 1e9, impedance[:, 1]) + 1j * np.interp(hz, impedance[:, 0] * 1e9, impedance[:, 2])
net = {n: network(hz, v) for n, v in s.items()}
trl = TUGMultilineTRL(line_meas=[net[f'L{i}'] for i in range(2, 10)], line_lengths=list(length[1:] - length[1]), er_est=6.3 - 1j, reflect_meas=[net['Og'], net['S1']], reflect_est=[1, -1], reflect_offset=[0, 0])
trl.run()


def truth(name):
    """Seen from the middle of L1, in 50 ohm."""
    moved = trl.apply_cal(net[name]).s * np.exp(trl.gamma * (length[0] - length[1]))[:, None, None]
    n = rf.Network(frequency=net[name].frequency, s=moved, z0=np.repeat(line_z[:, None], 2, 1), s_def='traveling')
    n.renormalize(Z0)
    return n.s


bands = [hz <= top for top in (10e9, 30e9, 67.1e9)]
error = lambda a, b: [round(apart(a, b, u), 4) for u in bands]
measured = dict(points=len(hz))
for name in ('Rs', 'Cs'):
    halved, opened = product([dict(f=hz.tolist(), device=s[name], bridged=s['L1']), dict(f=hz.tolist(), device=s[name], empty=s['Og'])])
    right, mine, other = truth(name), values(halved['s']), values(halved['other'])
    wrong, between = abs(mine - right).max((1, 2)), abs(mine - other).max((1, 2))
    measured[name] = dict(largest_error_to_10_30_67_GHz=dict(nothing_off=error(s[name], right), empty_board=error(values(opened['s']), right), half_of_bridged_board=error(mine, right)),
                          against_scikit_rf=apart(mine, SplitPi(net['L1']).deembed(net[name]).s), above_10_GHz_error_below_the_two_halvings=round(float(np.mean((wrong < between)[hz > 10e9])), 3), uneven=halved['uneven'])
report = dict(made_up=made_up, nist=measured)
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'pads.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
# Otherwise leaving the pads on, or taking the other halves, would pass as well.
assert made_up['pads_matter_by'] > 0.05 and made_up['two_halvings_apart'] > 0.001, report
assert max(made_up[k] for k in ('halves_against_scikit_rf', 'other_halves_against_scikit_rf', 'bridge_put_back', 'empty_board_against_numpy', 'capacitors_against_numpy')) < ALLOWED, report
for name, limits in (('Rs', (.008, .032, .18)), ('Cs', (.005, .021, .21))):
    found = measured[name]['largest_error_to_10_30_67_GHz']
    assert all(a < b for a, b in zip(found['half_of_bridged_board'], limits)), report
    assert all(a < b / 2 for a, b in zip(found['half_of_bridged_board'][:2], found['empty_board'])), report
    assert measured[name]['against_scikit_rf'] < .002 and measured[name]['above_10_GHz_error_below_the_two_halvings'] > .95, report
