"""The numbers of a calibration standard that the extraction gives, on measured standards (Hatab et al., the files of SRM).

Are they the closest ones?
- The same model written here as chain matrices in NumPy, and SciPy's least squares from many starts: nothing closer may
  exist, for any order of the polynomial, with and without an impedance of the line of its own, and any of the four circuits of a load.
- The order and the circuit by Akaike's criterion with the correction of Hurvich and Tsai, worked out here, where no form
  comes as close as a tenth of the accepted difference.
Are they good enough?
- Every second point of a file is left out of the fit. What the model is off there has to be what it is off on the others.
- On a circuit board the load goes into a calibration (short, open, load, reciprocal line, by scikit-rf) as its readings, as its
  closest numbers, and as the plain resistor of 49 ohms that the authors measured. A step in a line, which no fit has seen, is
  compared with a multiline TRL that takes the impedance of the lines from the authors' simulation of their cross section."""
import hashlib
import json
import multiprocessing
import os
import sys
import tempfile
import urllib.parse
import warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'e2e'))
import numpy as np
import skrf as rf
from kit_abcd_reference import model
from kit_page import extracted
from public_data import urlopen
from scipy.optimize import least_squares
from skrf.calibration import NISTMultilineTRL, UnknownThru

ROOT = Path(__file__).resolve().parents[2]
REV = '0141813e80e4376f3129e9cd9efb169f536cc944'
BASE = f'https://raw.githubusercontent.com/ZiadHatab/srm-calibration/{REV}/'
COAX = {
    'open(f)_101165.s1p': ('open', 'df0b62dd407c24cf167f39791b75c488bcdc56dd'), 'short(f)_101180.s1p': ('short', 'a94ed915f2fe98e5546f951f63b71252b28ee3de'),
    'match(f)_101170.s1p': ('load', '27dd4b4bec611629c2fcf46490fef436565ec41b'), 'Thru(ff)_101504.s2p': ('thru', '643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6'),
    'MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p': ('load', '52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0'),
    'OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p': ('short', '0620702ec0781114fd76e33ac77473a90b9b5970'),
}
BOARD = {
    'trl_line_0_0mm.s2p': 'b17ca8c6541f96f4ef4c68d47de6adfb966f3fee', 'trl_line_0_5mm.s2p': '271a84acfb46fadcc42acd9b3716fe5c94b68167',
    'trl_line_4_0mm.s2p': 'e078fb3f9b5f4a5ab29bc6ca22107b4447ead6f0', 'trl_line_5_5mm.s2p': '3d265571b099e3895aeef6c4080c44a8cd6ca7c8',
    'trl_line_6_5mm.s2p': '0a8eb169e01316959b295f4faa8656513d1d5b0d', 'trl_line_8_5mm.s2p': '3cf8bbd8eabf7d9a47b6dfb8c261f3581ab59555',
    'srm_open.s2p': '9bdc07d2183f3c1b2c9cbda38533b1bbb0e1b171', 'srm_short.s2p': 'c1d8126db143e0b45360332e522abd8420b3f0e2',
    'srm_match.s2p': 'cb588a5950a0f87ed3173c437e82558591769841', 'dut_stepline.s2p': '3e885099f206e20496ef6efc3d735a60126210a9',
    'microstrip_sim_gamma_z0.csv': '75ab43657ed2437ac84adeb71a0297bc662e2a18',
}
LENGTHS = np.array([0, .5, 4, 5.5, 6.5, 8.5]) * 1e-3
TOPS = (6, 18, 40)
LONGEST = 500  # ps; points at equal distances look the same with half a turn more from one to the next


def fetch(folder, name, blob, tmp):
    with urlopen(BASE + folder + '/' + urllib.parse.quote(name), timeout=60) as response:
        data = response.read(8 * 1024 * 1024 + 1)
    assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
    (Path(tmp) / name).write_bytes(data)


def between(x, low, high):
    return low + (high - low) * (np.sin(x) + 1) / 2


def forms(kind):
    """Name, how many numbers are free, and the definition that a list of searched numbers stands for."""
    def reflect(order, own):
        letter, unit = ('C', lambda w: 1 / (50 * w)) if kind == 'open' else ('L', lambda w: 50 / w)
        return lambda x, top: dict(offset=dict(delayPs=x[0] ** 2, lossGohmPerS=x[1] ** 2, offsetZ0=50 * between(x[2], .3, 1.5) if own else 50.), parametersSI={
            f'{letter}{i}': x[2 + own + i] * unit(2 * np.pi * top) / top ** i if i <= order else 0. for i in range(4)})

    def load(line, coil):
        def made(x, top):
            r, v, *rest = x
            offset = dict(delayPs=rest[0] ** 2, lossGohmPerS=rest[1] ** 2, offsetZ0=50 * between(rest[2], .3, 1.5)) if line else dict(delayPs=0., lossGohmPerS=0., offsetZ0=50.)
            return dict(offset=offset, parametersSI=dict(loadRealOhm=50 * between(r, .2, 5), loadImagOhm=0. if coil else 50 * v, loadHenries=50 * v / (2 * np.pi * top) if coil else 0.))
        return made
    if kind == 'thru':
        return [('line', 3, lambda x, top: dict(offset=dict(delayPs=x[0] ** 2, lossGohmPerS=x[1] ** 2, offsetZ0=50 * between(x[2], .2, 5)), parametersSI={}))]
    if kind == 'load':
        return [(f'{"line, " if line else ""}{"inductance" if coil else "reactance"}', 5 if line else 2, load(line, coil)) for coil in (False, True) for line in (False, True)]
    return [(f'order {order}{", line of its own" if own else ""}', 3 + order + own, reflect(order, own)) for order in range(4) for own in (False, True)]


def start(rng, name, kind, free, f, s):
    """Somewhere at random. What the phase of a reflection turns is shared between the line and its end, up to two and a half times of it in the line."""
    loss = rng.uniform(0, 2)
    if kind == 'load':
        return [rng.uniform(-1.2, -.4), rng.uniform(-.3, .3), *([rng.uniform(0, 10), loss, rng.uniform(-.5, 1)] if free == 5 else [])]
    turns = max(0., -np.polyfit(f, np.unwrap(np.angle(s[:, -1, 0])), 1)[0] / (2 * np.pi))
    if kind == 'thru':
        return [np.sqrt(turns * 1e12 * rng.uniform(.8, 1.2)), loss, rng.uniform(-1.2, .2)]
    line = rng.uniform(0, 2.5) * turns / 2
    own = 'own' in name
    return [np.sqrt(line * 1e12), loss, *([rng.uniform(0, .35)] if own else []), 2 * np.pi * f[-1] * (turns / 2 - line), *(rng.uniform(-.1, .1, free - 3 - own))]


def criterion(rms, count, free):
    """Akaike's criterion of a least squares fit with the correction for few points; the variance is one number more."""
    k = free + 1
    return count * np.log(rms ** 2 / 2) + 2 * k + 2 * k * (k + 1) / (count - k - 1)


def closest(kind, f, s, starts):
    """Root mean square and criterion of every form, by SciPy."""
    out, rng = {}, np.random.default_rng(1)
    for name, free, made in forms(kind):
        def missed(x):
            d = (model(dict(made(x, f[-1]), kind=kind, referenceZ0=50.), f) - s).ravel()
            return np.concatenate([d.real, d.imag])
        sums = []
        for _ in range(starts):
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                try:
                    q = least_squares(missed, start(rng, name, kind, free, f, s), method='lm', max_nfev=200 * free)
                except (ValueError, FloatingPointError):
                    continue
            if free == 2 or q.x[2 if kind == 'load' else 0] ** 2 <= LONGEST:
                sums.append(2 * q.cost)
        rms = float(np.sqrt(min(sums) / s.size))
        out[name] = (rms, criterion(rms, 2 * s.size, free))
    return out


def form(kind, fit):
    p = fit['parametersSI']
    if kind == 'thru':
        return 'line'
    if kind == 'load':
        return f'{"line, " if fit["offset"]["delayPs"] else ""}{"inductance" if "loadHenries" in p else "reactance"}'
    return f'order {max([i for i in range(4) if p[("C" if kind == "open" else "L") + str(i)]], default=0)}{", line of its own" if fit["offset"]["offsetZ0"] != 50 else ""}'


rms = lambda d: float(np.sqrt(np.mean(np.abs(d) ** 2)))


def one(job):
    """One file up to one frequency: the extraction from every second point against SciPy's answer and against the points between."""
    path, kind, top = job
    n = rf.Network(str(path))
    n = n[(n.f >= 1e8) & (n.f <= top * 1e9)]
    half = path.parent / f'half-{os.getpid()}.s{n.nports}p'
    n[::2].write_touchstone(str(half.with_suffix('')), r_ref=50)
    fit = extracted(half, kind, .01, 50)
    found, chosen, free = closest(kind, n[::2].f, n[::2].s, 20), form(kind, fit), {k: v for k, v, _ in forms(kind)}
    # A tenth of the accepted .01 is close enough: then the first one, and the criterion only where there is none.
    near = [k for k in found if found[k][0] <= .001]
    best = near[0] if near else min(found, key=lambda k: found[k][1])
    assert abs(rms(model(fit, n.f[::2]) - n.s[::2]) - fit['rmsError']) < 1e-9, path.name
    return dict(file=path.name, to_GHz=top, form=chosen, rms=fit['rmsError'], rms_scipy=found[chosen][0], accepted=fit['accepted'], largest=fit['maxError'],
                between=rms(model(fit, n.f[1::2]) - n.s[1::2]), best=best, criterion_above_best=float(criterion(fit['rmsError'], 2 * n[::2].s.size, free[chosen]) - found[best][1]))


with tempfile.TemporaryDirectory() as tmp:
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda q: fetch(*q, tmp), [('Coaxial_40ghz_measurements', n, b) for n, (_, b) in COAX.items()] + [('Microstrip_measurements', n, b) for n, b in BOARD.items()]))
    with multiprocessing.get_context('fork').Pool(4) as pool:
        coax = pool.map(one, [(Path(tmp) / name, kind, top) for name, (kind, _) in COAX.items() for top in TOPS], chunksize=1)
    for row in coax:
        print('KIT_CLOSEST ' + json.dumps(row), flush=True)
    for row in coax:
        # Nothing closer exists. Where two forms are equally good the criterion may be met by either.
        assert row['rms'] <= row['rms_scipy'] * (1 + 1e-4) + 1e-12, row
        assert row['form'] == row['best'] or row['rms'] > .001 and abs(row['criterion_above_best']) < .1, row
        # The points that were left out are met as well as the others.
        assert row['between'] <= 1.25 * row['rms'] + 2e-4, row

    nets = {name: rf.Network(str(Path(tmp) / name)) for name in BOARD if name.endswith('.s2p')}
    simulated = np.loadtxt(Path(tmp) / 'microstrip_sim_gamma_z0.csv', delimiter=',', skiprows=1)
    lines = [n for name, n in nets.items() if name.startswith('trl_line')]
    opened, short, match, dut = (nets[k] for k in ('srm_open.s2p', 'srm_short.s2p', 'srm_match.s2p', 'dut_stepline.s2p'))
    impedance = np.interp(dut.f, simulated[:, 0], simulated[:, 3]) + 1j * np.interp(dut.f, simulated[:, 0], simulated[:, 4])
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        trl = NISTMultilineTRL([lines[0], opened, *lines[1:]], [1], LENGTHS, er_est=2.5, refl_offset=[0], z0_line=impedance, z0_ref=50)
        trl.run()
        known = {k: trl.apply_cal(n).s for k, n in dict(open=opened, short=short, load=match, line=lines[2], step=dut).items()}
    board, use = {}, dut.f >= 1e8
    f = dut.f[use]
    net = lambda s: rf.Network(f=f, f_unit='Hz', s=s, z0=50)
    for top in (6, 20, 50):
        k = f <= top * 1e9
        fits = []
        for p in (0, 1):
            path = Path(tmp) / f'load{p}.s1p'
            rf.Network(f=f[k], f_unit='Hz', s=known['load'][use][k, p, p][:, None, None], z0=50).write_touchstone(str(path.with_suffix('')))
            fits.append(extracted(path, 'load', .01, 60))
        given = {'the readings': [known['load'][use][:, p, p] for p in (0, 1)], 'closest numbers': [np.r_[model(q, f[k])[:, 0, 0], np.zeros(np.sum(~k))] for q in fits], '49 ohms': [np.full(len(f), -1 / 99.)] * 2}
        rows = {}
        for name, load in given.items():
            ideal = known['load'][use] * 0
            ideal[:, 0, 0], ideal[:, 1, 1] = load
            alone = lambda s: np.stack([np.stack([s[:, 0, 0], 0 * f], 1), np.stack([0 * f, s[:, 1, 1]], 1)], 1)
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                cal = UnknownThru(measured=[net(n.s[use]) for n in (short, opened, match, lines[2])], ideals=[net(alone(known['short'][use])), net(alone(known['open'][use])), net(ideal), net(known['line'][use])])
                cal.run()
                missed = (cal.apply_cal(net(dut.s[use])).s - known['step'][use])[k]
            rows[name] = dict(reflection=rms(missed[:, [0, 1], [0, 1]]), transmission=rms(missed[:, [1, 0], [0, 1]]))
        board[f'to {top} GHz'] = dict(load_largest=[q['maxError'] for q in fits], load_form=[form('load', q) for q in fits], step=rows)
        print(f'KIT_BOARD to {top} GHz ' + json.dumps(board[f'to {top} GHz']), flush=True)
        near, plain = rows['closest numbers'], rows['49 ohms']
        assert near['reflection'] < {6: .006, 20: .016, 50: .03}[top] and near['transmission'] < {6: .003, 20: .008, 50: .015}[top], rows
        assert near['reflection'] < plain['reflection'] and near['transmission'] < plain['transmission'], rows
out = ROOT / 'release' / 'public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'kit-closest-reference.json').write_text(json.dumps(dict(revision=REV, coax=coax, board=board), indent=2))
