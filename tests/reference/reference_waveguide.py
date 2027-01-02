"""Offset standards of waveguide, whose delay does not grow in proportion to the frequency.

- One standard: phase and loss of an offset short and of a line against the formulas of NIST TN 2109 (Jargon et al., 2020,
  10.6028/NIST.TN.2109, eqs. 2.7, 2.10, 2.11 and 2.13) written here, and against the waveguide of scikit-rf.
- A whole calibration in WR-15, with error boxes and a device that scikit-rf makes: the same kit as waveguide, and as the coaxial
  offsets that come closest to it. One port, two ports with a known thru, and two ports with a thru that is not known.
- Measured files: short, shim, load and open guide of a WR-1.5 test port, 500 to 750 GHz (scikit-rf, the example of a tiered
  calibration). The shim is typed in as 5 mil in a guide 15 mil wide, and the open guide compared with what the files of the
  authors for the same standards make of it."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np
import skrf as rf
from public_data import urlopen
from scipy.optimize import least_squares
from skrf.media import RectangularWaveguide

ROOT = Path(__file__).resolve().parents[2]
REV = 'bae3832d6b31a3da8bb7320656670517dcc2edc6'
BASE = f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/doc/source/examples/metrology/oneport_tiered_calibration/tier1/'
FILES = {
    'ideals/short': '0b230cac38454466bbffc5ee63bc87ec1c3ce8b1', 'ideals/ds': '935797ea0d120a2b2567efc23d891955dbde657e',
    'ideals/load': '2eb8639360baf8c3522cdd061b3d64ec2479a26d', 'ideals/ro': 'ca65170a44e30eb0d721a1d659221a7c0fad5697',
    'measured/short': '144df594e0acb15ee3e4974e9d14aa404a651eb1', 'measured/ds': 'e34017fbefa2f57def59e33068448def04fa1d9a',
    'measured/load': '8fe24e44c60a789296647b72593e781fc815593f', 'measured/ro': '0725c2db6d780b3966612ba94500a46f83ab7a53',
}
C, MU, EPS = 299792458., 4e-7 * np.pi, 1 / (4e-7 * np.pi * 299792458. ** 2)
SIGMA = 9e6  # S/m, the value TN 2109 uses for its kit


def guide(f, a, b, rho):
    """Loss and phase constant of TN 2109 in Np/m and rad/m, and the cut-off frequency."""
    fc = C / (2 * a)
    beta = 2 * np.pi * f / C * np.sqrt(1 - (fc / f) ** 2)
    surface = np.sqrt(np.pi * f * MU * rho)
    alpha = surface * (1 + 2 * b / a * (fc / f) ** 2) / (b * np.sqrt(MU / EPS) * np.sqrt(1 - (fc / f) ** 2))
    return alpha, beta, fc


def offset_loss(a, b, rho):
    """What a kit table holds, in GOhm/s: AN 1287-11, eq. 2C.15."""
    return np.sqrt(np.pi * MU * C / (2 * a) * rho) / b * C / 1e9


def run(tmp, **what):
    path = Path(tmp) / 'job.json'
    path.write_text(json.dumps(what))
    return json.loads(subprocess.check_output(['node', str(ROOT / 'tests/reference/reference_waveguide_cli.cjs'), str(path)], cwd=ROOT))


def values(rows):
    return np.array([[complex(*c) for c in r] if r else [np.nan] * len(next(x for x in rows if x)) for r in rows])


def rms(x):
    return float(np.sqrt(np.mean(np.abs(x) ** 2)))


def one_standard(tmp, report):
    worst = {}
    for name, a, b, band in (('WR-90', 22.86e-3, 10.16e-3, (8.2, 12.4)), ('WR-15', 3.7592e-3, 1.8796e-3, (50, 75)), ('WR-1.5', 381e-6, 190.5e-6, (500, 750))):
        f = np.linspace(*band, 101) * 1e9
        alpha, beta, fc = guide(f, a, b, 1 / SIGMA)
        media = RectangularWaveguide(rf.Frequency.from_f(f, unit='hz'), a=a, b=b, rho=1 / SIGMA, z0_port=None)
        np.testing.assert_allclose(media.gamma.real, alpha, rtol=2e-4)  # scikit-rf rounds its constants
        np.testing.assert_allclose(media.gamma.imag, beta, rtol=1e-6)
        length = 1.3 * np.pi / beta[50]
        offset = dict(delayPs=length / C * 1e12, lossGohmPerS=offset_loss(a, b, 1 / SIGMA), cutoffHz=fc, aspect=b / a)
        short, second, line, load = (np.array([[complex(*c) for c in r] for r in m]) for m in run(tmp, models=[dict(kind=k, hz=f.tolist(), offset=offset) for k in ('short', 'open', 'thru', 'load')])['models'])
        through = np.exp(-(alpha + 1j * beta) * length)
        worst[name] = max(abs(short[:, 0] + through ** 2).max(), abs(second[:, 0] + through ** 2).max(), abs(line - np.stack([0 * f, through, through, 0 * f], 1)).max(), abs(load).max())
        assert worst[name] < 1e-9, worst
    report['one_standard'] = worst


def coax_offset(f, target, top=40e-12):
    """The coaxial offset that comes closest to a short with this reflection."""
    short = lambda t: -np.exp(-4j * np.pi * f * t * 1e-12)
    fits = [least_squares(lambda p: np.r_[(short(p[0]) - target).real, (short(p[0]) - target).imag], [q]) for q in np.linspace(0, top * 1e12, 81)]
    return float(abs(min(fits, key=lambda r: r.cost).x[0]))


def whole_calibration(tmp, report):
    a, b = 3.7592e-3, 1.8796e-3
    f = np.linspace(50, 75, 126) * 1e9
    freq = rf.Frequency.from_f(f, unit='hz')
    alpha, beta, fc = guide(f, a, b, 1 / SIGMA)
    quarter = np.pi / 2 / beta[len(f) // 2]
    line = lambda length: np.exp(-(alpha + 1j * beta) * length)
    two = lambda s11, s21, s22: rf.Network(frequency=freq, s=np.stack([np.stack([s11 + 0 * f, s21], 1), np.stack([s21, s22 + 0 * f], 1)], 1), z0=50)
    rng = np.random.default_rng(5)
    # An analyser: on either side a reflection in front of a lossy cable and another one behind it.
    boxes = [two(.1 * np.exp(1j * rng.uniform(0, 6)), .8 * line(rng.uniform(.02, .05)), .15 * np.exp(-1j * beta * rng.uniform(.01, .03))) for _ in range(2)]

    def store(name, s):
        n = rf.Network(frequency=freq, s=s.reshape(len(f), 1, 1) if s.ndim == 1 else s, z0=50)
        n.write_touchstone(str(Path(tmp) / name), form='ri', format_spec_A='{:.15g}', format_spec_B='{:.15g}', format_spec_freq='{:.15g}', skrf_comment=False)
        return str(Path(tmp) / f'{name}.s{n.nports}p')

    def seen(k, g):
        s = boxes[k].s
        return s[:, 0, 0] + s[:, 0, 1] * s[:, 1, 0] * g / (1 - s[:, 1, 1] * g)

    between = lambda n: (boxes[0] ** n ** boxes[1].flipped()).s
    truth = {'short': -line(quarter / 2) ** 2, 'open': -line(1.5 * quarter) ** 2, 'load': 0j * f}
    device = two(0, line(3e-3), 0) ** two(.25, np.full(len(f), .95 + 0j), -.25) ** two(0, line(7e-3), 0)
    reflect = .6 * np.exp(1j * np.linspace(0, 9, len(f)))
    files = {k: [[store(f'{k}{p}', seen(p, g)), 0] for p in (0, 1)] for k, g in truth.items()}
    thru, dut, one = [store('thru', between(two(0, line(.7 * quarter), 0))), 0, 1], [store('dut', between(device)), 0, 1], [store('one', seen(0, reflect)), 0]
    wave = lambda length: dict(kind='model', offset=dict(delayPs=length / C * 1e12, lossGohmPerS=offset_loss(a, b, 1 / SIGMA), cutoffHz=fc, aspect=b / a))
    guided = dict(short=wave(quarter / 2), open=wave(1.5 * quarter), load=dict(kind='ideal'), thru=wave(.7 * quarter))
    # What can be said of the same kit without a cut-off: the nearest coaxial delays. The second short has to be a file there.
    shift = min(np.linspace(0, 20, 4001), key=lambda t: rms(np.exp(-2j * np.pi * f * t * 1e-12) - line(.7 * quarter)))
    second = store('coax-open', -np.exp(-4j * np.pi * f * coax_offset(f, truth['open']) * 1e-12))
    coax = dict(short=dict(kind='model', offset=dict(delayPs=coax_offset(f, truth['short']))), open=dict(kind='file', pick=[second, 0]), load=dict(kind='ideal'), thru=dict(kind='model', offset=dict(delayPs=float(shift))))
    first = {k: v[0] for k, v in files.items()}
    jobs = {
        'one port': dict(method='sol', dut=one, measured=first, definitions=guided, cutoffHz=fc),
        'one port, coaxial offsets': dict(method='sol', dut=one, measured=first, definitions=coax),
        'two ports': dict(method='solt', dut=dut, measured=files, thru=[thru], definitions=guided, cutoffHz=fc),
        'two ports, coaxial offsets': dict(method='solt', dut=dut, measured=files, thru=[thru], definitions=coax),
    }
    # A thru that is not known: its sign follows from its phase, continued to where it is none. In a guide that is the cut-off.
    exact = {k: dict(kind='file', pick=[store('true-' + k, g), 0]) for k, g in truth.items()} | {'thru': dict(kind='unknown')}
    lengths = np.arange(4, 41, 3) * 1e-3
    for k, length in enumerate(lengths):
        long = [store(f'long{k}', between(two(0, line(length), 0))), 0, 1]
        jobs[f'unknown {k}'] = dict(method='solt', dut=dut, measured=files, thru=[long], definitions=exact, cutoffHz=fc)
        jobs[f'unknown {k}, without'] = dict(method='solt', dut=dut, measured=files, thru=[long], definitions=exact)
    out, res = run(tmp, jobs=jobs)['jobs'], {}
    off = {n: values(q['s']) - (reflect[:, None] if n.startswith('one') else device.s.reshape(len(f), 4)) for n, q in out.items()}
    for name in list(jobs)[:4]:
        res[name] = dict(rms=rms(off[name]), largest=float(abs(off[name]).max()))
    for k, length in enumerate(lengths):
        assert abs(out[f'unknown {k}']['seconds'][0] - length / C) < 1e-15, length
    sign = {w: [round(float(1e3 * length)) for k, length in enumerate(lengths) if abs(off[f'unknown {k}{w}']).max() > .1] for w in ('', ', without')}
    res['unknown thru'] = dict(lengths_mm=[round(float(1e3 * v)) for v in lengths], wrong_sign=sign[''], wrong_sign_without_cutoff=sign[', without'])
    assert res['one port']['largest'] < 1e-9 and res['two ports']['largest'] < 1e-9 and not sign[''], res
    assert res['one port, coaxial offsets']['rms'] > .02 and res['two ports, coaxial offsets']['rms'] > .02, res
    report['whole_calibration'] = res


def measured(tmp, report):
    nets = {}
    for name, blob in FILES.items():
        with urlopen(BASE + name + '.s1p', timeout=60) as response:
            data = response.read(1 << 20)
        assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
        path = Path(tmp) / (name.replace('/', '-') + '.s1p')
        path.write_bytes(data)
        nets[name] = str(path)
    f = rf.Network(nets['ideals/ds']).f
    nominal = rf.Network(nets['ideals/ds']).s[:, 0, 0]
    shim = dict(kind='model', offset=dict(delayPs=5 * 25.4e-6 / C * 1e12, cutoffHz=C / (2 * 15 * 25.4e-6)))
    best = coax_offset(f, nominal, 2e-12)
    kinds = {'authors’ file': dict(kind='file', pick=[nets['ideals/ds'], 0]), 'waveguide, 5 mil': shim, 'closest coaxial offset': dict(kind='file', pick=None)}
    coax = -np.exp(-4j * np.pi * f * best * 1e-12)
    n = rf.Network(frequency=rf.Frequency.from_f(f, unit='hz'), s=coax.reshape(-1, 1, 1), z0=50)
    n.write_touchstone(str(Path(tmp) / 'coax-shim'), form='ri', skrf_comment=False)
    kinds['closest coaxial offset']['pick'] = [str(Path(tmp) / 'coax-shim.s1p'), 0]
    jobs = {k: dict(method='sol', dut=[nets['measured/ro'], 0], measured=dict(short=[nets['measured/short'], 0], open=[nets['measured/ds'], 0], load=[nets['measured/load'], 0]), definitions=dict(short=dict(kind='ideal'), open=d, load=dict(kind='ideal'), thru=dict(kind='ideal'))) for k, d in kinds.items()}
    jobs['waveguide, 5 mil']['cutoffHz'] = C / (2 * 15 * 25.4e-6)
    out = {k: values(q['s'])[:, 0] for k, q in run(tmp, jobs=jobs)['jobs'].items()}
    typed = np.array([[complex(*c) for c in r] for r in run(tmp, models=[dict(kind='open', hz=f.tolist(), offset=shim['offset'])])['models'][0]])[:, 0]
    base = out['authors’ file']
    res = {'shim against the authors’ file, waveguide': rms(typed - nominal), 'shim against the authors’ file, closest coaxial offset': rms(coax - nominal),
           'open guide, waveguide': rms(out['waveguide, 5 mil'] - base), 'open guide, closest coaxial offset': rms(out['closest coaxial offset'] - base)}
    assert res['shim against the authors’ file, waveguide'] < .02 and res['shim against the authors’ file, closest coaxial offset'] > .15, res
    assert res['open guide, waveguide'] < res['open guide, closest coaxial offset'] / 3, res
    report['measured'] = res


if __name__ == '__main__':
    result = {}
    with tempfile.TemporaryDirectory() as folder:
        one_standard(folder, result)
        whole_calibration(folder, result)
        measured(folder, result)
    print(json.dumps(result, indent=1, ensure_ascii=False))
