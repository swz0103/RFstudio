"""The line sizes of the product against two measured FR-4 boards (scikit-rf, 2017: a microstrip and a grounded coplanar
pair of 100 and 200 mm, milled, dimensions published with the files).

The permittivity of the laminate comes from the microstrip pair alone: one number at 1 GHz, with the loss tangent the
authors give and the causal model of Djordjevic, Biljic, Likar-Smiljanic and Sarkar (2001, 10.1109/15.974647) for the
other frequencies. Everything else is predicted. Two things are held against the measurement:
- the effective permittivity of the microstrip over frequency (Kirschning and Jansen 1982);
- that of the coplanar line, whose copper is a tenth of the gap (Zhao and others 2018, Hasnain and others 1986).
What the same prediction gives without the thickness of the copper and without dispersion is printed next to it."""
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.network import s2t
from scipy.optimize import brentq

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tests'))
from public_data import urlopen  # noqa: E402

REV = 'bae3832d6b31a3da8bb7320656670517dcc2edc6'
BASE = f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/doc/source/examples/networktheory/'
FILES = {'CPWG100.s2p': '7643f7cf9c3d7ee8e1da867be657d9e0a0733ebd', 'CPWG200.s2p': 'e3f0ec6366509fdf07ff64f7f7230515f72f8f4d',
         'MSL100.s2p': 'e0c3d5405a5cc1dc02dcae4b0c150932b7a65328', 'MSL200.s2p': '5f88d560a85fa50f84c135b2789fc7e14601cfb1'}
MICROSTRIP = dict(kind='microstrip', height=1.55, thickness=.05, gap=0), 3.0
COPLANAR = dict(kind='cpwg', height=1.55, thickness=.05, gap=.5), 1.7
TAN, ONE = .0167, 1.  # Loss tangent at 1 GHz, as published with the files.
AT = (1., 2., 3., 4., 5., 6., 7., 8., 9., 9.5)
NODE = """const {lineOf,permittivityAt}=require('./build/packages/rf-tools/line-size'),fs=require('node:fs');
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(([s,w,f])=>f===null?lineOf(s,w).eeff:permittivityAt(s,w,f).eeff)))"""


def product(rows):
    return json.loads(subprocess.run(['node', '-e', NODE], cwd=ROOT, input=json.dumps(rows), text=True, capture_output=True, check=True).stdout)


def one(line, er, ghz):
    return product([[dict(line[0], er=er), line[1], ghz]])[0]


def laminate(er, ghz):
    """Permittivity that goes with a constant loss tangent, er at 1 GHz"""
    low, high = 1e-6, 1e3  # GHz, far outside the measurement on both sides
    log = lambda f: np.log((high + 1j * f) / (low + 1j * f))
    step = -TAN * er / log(ONE).imag
    return float(er + step * (log(ghz) - log(ONE)).real)


def measured(short, long):
    """Effective permittivity from two lines that differ by 100 mm. The launches drop out of the eigenvalues of T2·T1⁻¹."""
    f = short.f
    pair = np.linalg.eigvals(s2t(long.s) @ np.linalg.inv(s2t(short.s)))
    turn = -np.unwrap(np.angle(long.s[:, 1, 0] / short.s[:, 1, 0]))
    half = np.angle(pair[:, 0] / pair[:, 1]) / 2
    phase = np.array([min((s * h + np.pi * np.round((t - s * h) / np.pi) for s in (1, -1)), key=lambda v: abs(v - t)) for h, t in zip(half, turn)])
    eeff = (phase * 299792458 / (2 * np.pi * f * .1)) ** 2
    return [float(np.median(eeff[abs(f / 1e9 - g) < .04 * g])) for g in AT]


with tempfile.TemporaryDirectory() as tmp:
    net = {}
    for name, blob in FILES.items():
        data = urlopen(BASE + name, timeout=60).read()
        assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob
        (Path(tmp) / name).write_bytes(data)
        net[name] = rf.Network(str(Path(tmp) / name))[1:]
strip, coplanar = (measured(net[n + '100.s2p'], net[n + '200.s2p']) for n in ('MSL', 'CPWG'))
er = brentq(lambda e: one(MICROSTRIP, e, ONE) - strip[0], 2, 8, xtol=1e-9)
still = brentq(lambda e: one(MICROSTRIP, e, None) - strip[0], 2, 8, xtol=1e-9)
off = lambda rows, real: [round(100 * (a / b - 1), 2) for a, b in zip(product(rows), real)]
flat = dict(COPLANAR[0], thickness=0)
result = {
    'permittivity_at_1GHz': round(er, 4), 'frequencies_GHz': AT,
    'microstrip_percent': off([[dict(MICROSTRIP[0], er=laminate(er, g)), MICROSTRIP[1], g] for g in AT], strip),
    'microstrip_without_dispersion': off([[dict(MICROSTRIP[0], er=laminate(still, g)), MICROSTRIP[1], None] for g in AT], strip),
    'coplanar_percent': off([[dict(COPLANAR[0], er=laminate(er, g)), COPLANAR[1], g] for g in AT], coplanar),
    'coplanar_without_dispersion': off([[dict(COPLANAR[0], er=laminate(er, g)), COPLANAR[1], None] for g in AT], coplanar),
    'coplanar_without_copper_or_dispersion': off([[dict(flat, er=laminate(still, g)), COPLANAR[1], None] for g in AT], coplanar)}
print(json.dumps(result, indent=1))
worst = lambda key: max(map(abs, result[key]))
assert worst('microstrip_percent') < 1, 'the microstrip drifts away from the measurement'
assert worst('coplanar_percent') < 2, 'the coplanar line does not follow from the microstrip on the same laminate'
# A prediction that leaves something out has to be worse, or this comparison could not see it.
assert worst('microstrip_without_dispersion') > 3 * worst('microstrip_percent')
assert worst('coplanar_without_dispersion') > 1.5 * worst('coplanar_percent')
