"""Taking pads off a part in line, against scikit-rf and against a derivation of its own in NumPy.

The boards are made up, because no public measurement has an empty board, a bridged board and a part on the same pads.
So this shows that the arithmetic is right and says nothing about how well the method does on a real board.

- Empty board only: scikit-rf's `Open`, which subtracts the admittance matrices.
- Empty and bridged board: worked out here with admittance matrices. scikit-rf's `OpenShort` does not apply, because its
  short goes to ground and this one joins the two ports.

Reference for the method: Koolen et al., 10.1109/BIPOL.1991.160985."""
import json
import subprocess
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.calibration.deembedding import Open

ROOT = Path(__file__).resolve().parents[2]
ALLOWED = 1e-9
Z0, LINE = 50.0, 46.0
f = np.linspace(1e8, 7e9, 277)
w = 2 * np.pi * f
JS = r"""
const { padsFromBoards } = require('./build/packages/calibration/series-part');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 };
const net = (v, k) => v && { sourceId: 'n' + k, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(4 * x.f.length).fill(1) };
process.stdout.write(JSON.stringify(x.jobs.map(j => {
  const p = padsFromBoards(net(j.device, 1), net(j.empty, 2), net(j.bridged, 3) ?? undefined, x.line, j.henries);
  return { ...p, network: undefined, s: [...p.network.data], ok: p.network.mask.every(m => m === 1) };
})));
"""


def chain(*parts):
    """Chain matrix of pieces in a row: ('z', impedance in line) or ('y', admittance to ground)."""
    total = np.tile(np.eye(2, dtype=complex), (len(f), 1, 1))
    for kind, value in parts:
        m = np.tile(np.eye(2, dtype=complex), (len(f), 1, 1))
        m[:, 0, 1 if kind == 'z' else 0] = value if kind == 'z' else 1
        if kind == 'y':
            m[:, 1, 0] = value
        total = total @ m
    return total


def board(part, more=0.0, left=1.44e-13, right=1.3e-13, inductance=1e-10, gap=1.5e-14):
    """Pads on both sides of a gap, with `part` across it and `more` capacitance to ground beside it."""
    across = 1j * w * gap + (0 if part is None else 1 / part)
    half = [('y', 0.5j * w * left), ('z', 0.5j * w * inductance), ('y', 0.5j * w * (left + more))]
    back = [('y', 0.5j * w * (right + more)), ('z', 0.5j * w * inductance), ('y', 0.5j * w * right)]
    return rf.network.a2s(chain(*half, ('z', 1 / across), *back), np.full((len(f), 2), Z0))


def admittance(s):
    one = np.eye(2)
    return np.linalg.solve(one + s, one - s) / Z0


def scattering(y):
    one = np.eye(2)
    return np.linalg.solve(one + Z0 * y, one - Z0 * y)


def pi(y):
    """Branch between the ports and what goes to ground on either side. Both directions are averaged as impedances, as the product does."""
    between = -0.5 * (1 / y[:, 0, 1] + 1 / y[:, 1, 0])
    return 1 / between, y[:, 0, 0] + y[:, 0, 1], y[:, 1, 1] + y[:, 1, 0]


def slope(y, use):
    return float(np.sum(w[use] * y[use].imag) / np.sum(w[use] ** 2))


def reference(device, empty, bridged):
    yd, ye, yb = (pi(admittance(s)) for s in (device, empty, bridged))
    # The low end is a third of the frequency where the part turns from a capacitor to an inductor.
    x = (1 / yd[0]).imag
    k = int(np.argmax((x[1:] >= 0) & (x[:-1] < 0)))
    resonance = f[k] + (f[k + 1] - f[k]) * x[k] / (x[k] - x[k + 1])
    low, fitted = f < resonance / 3, f < resonance * 0.75
    band = f < f[fitted][-1]  # The product reads the inductance below the last point of its fit.
    c = [slope(ye[i], low) for i in (1, 2)]
    bridge = LINE ** 2 * (slope(yb[1], low) + slope(yb[2], low) - sum(c))
    both = 1 / (yb[0] - ye[0])
    inductance = slope(both, band) - bridge
    branch = 1 / (1 / (yd[0] - ye[0]) - (both - 1j * w * bridge))
    y = np.zeros((len(f), 2, 2), complex)
    y[:, 0, 0], y[:, 1, 1] = yd[1] - ye[1] + branch, yd[2] - ye[2] + branch
    y[:, 0, 1] = y[:, 1, 0] = -branch
    return dict(farads=c, bridgeHenries=bridge, henries=inductance, s=scattering(y))


own = 1.22e-10
capacitor = 0.14 + 1j * w * 3.62e-10 + 1 / (1j * w * 5.4e-12)
device, empty = board(capacitor), board(None)
bridged = board(0.01 + 1j * w * own, more=own / LINE ** 2)
flat = lambda a: np.stack([a.real, a.imag], -1).ravel().tolist()
jobs = [dict(device=flat(device), empty=flat(empty), bridged=None, henries=0), dict(device=flat(device), empty=flat(empty), bridged=flat(bridged), henries=0)]
done = subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps(dict(f=f.tolist(), line=LINE, jobs=jobs)), text=True, capture_output=True)
assert done.returncode == 0, done.stderr[-2000:]
first, second = json.loads(done.stdout)
assert first['ok'] and second['ok'], 'a point was not solved'
values = lambda a: (np.array(a['s']).reshape(-1, 4, 2) @ [1, 1j]).reshape(-1, 2, 2)

frequency = rf.Frequency.from_f(f, unit='hz')
net = lambda s, name: rf.Network(frequency=frequency, s=s, z0=Z0, name=name)
opened = Open(net(empty, 'empty')).deembed(net(device, 'device')).s
expected = reference(device, empty, bridged)
relative = lambda key: float(np.max(abs(np.array(second[key]) / np.array(expected[key]) - 1)))
report = dict(points=len(f), made_up_boards=True,
              empty_board_against_scikit_rf=float(abs(values(first) - opened).max()),
              both_boards_against_numpy=float(abs(values(second) - expected['s']).max()),
              values_against_numpy={k: relative(k) for k in ('farads', 'bridgeHenries', 'henries')},
              pads_matter_by=float(abs(device - expected['s']).max()))
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'pads.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
# Otherwise leaving the pads on would pass as well.
assert report['pads_matter_by'] > 0.05, report
assert max(report['empty_board_against_scikit_rf'], report['both_boards_against_numpy'], *report['values_against_numpy'].values()) < ALLOWED, report
