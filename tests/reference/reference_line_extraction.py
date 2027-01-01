"""Impedance, loss and permittivity of measured lines: the product against an independent calculation with NumPy, and against
what the dimensions of the board say.

Data: two FR-4 boards of scikit-rf (100 and 200 mm, connectors still in the files) and two lines on a wafer (calibrated
probes, Cascade). NumPy takes the propagation from the eigenvalues of T(long) inv(T(short)) (Bianco and Parodi 1976,
10.1109/TIM.1976.6312235) with numpy.linalg.eig, and fits the shunt admittance with iteratively reweighted least squares
(Kjartansson 1979, 10.1029/JB084iB09p04737; Huber 1964, 10.1214/aoms/1177703732). Nothing of the product is used for it.

Below 6 GHz the connectors of the boards are still fair, and the impedance comes within a tenth of the one that the published
dimensions give. Above, the files say by themselves that connectors are in them: the readings scatter by a fifth and more."""
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.network import s2a

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tests'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from public_data import urlopen  # noqa: E402

C0 = 299792458.
REV = 'bae3832d6b31a3da8bb7320656670517dcc2edc6'
BASE = f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/doc/source/examples/networktheory/'
FILES = {'CPWG100.s2p': '7643f7cf9c3d7ee8e1da867be657d9e0a0733ebd', 'CPWG200.s2p': 'e3f0ec6366509fdf07ff64f7f7230515f72f8f4d',
         'MSL100.s2p': 'e0c3d5405a5cc1dc02dcae4b0c150932b7a65328', 'MSL200.s2p': '5f88d560a85fa50f84c135b2789fc7e14601cfb1'}
WAFER = ROOT / 'tests/fixtures/measured/wafer-lines'
DIMENSIONS = {'MSL': (dict(kind='microstrip', height=1.55, thickness=.05, gap=0), 3.0), 'CPWG': (dict(kind='cpwg', height=1.55, thickness=.05, gap=.5), 1.7)}
NODE = """const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{characterizeLine}=require('./build/packages/analysis/line-sweep'),{lineOf}=require('./build/packages/rf-tools/line-size');
const q=JSON.parse(fs.readFileSync(0,'utf8')),read=(p,i)=>parseTouchstone(path.basename(p),fs.readFileSync(p,'utf8'),p+i);
const ohms=q.lines.map(([s,w,eeff])=>{let lo=1,hi=12;for(let k=0;k<60;k++){const er=(lo+hi)/2;if(lineOf({...s,er},w).eeff<eeff)lo=er;else hi=er}return lineOf({...s,er:lo},w).z0});
process.stdout.write(JSON.stringify({ohms,runs:q.runs.map(r=>{const o=characterizeLine({longer:read(r.long,1),lengthM:r.length,...(r.short?{shorter:{network:read(r.short,2),lengthM:r.shorter}}:{}),calibratedEnds:true});
return {law:o.law,rows:o.rows.map(p=>p.status==='ok'?[p.gammaPerM.re,p.gammaPerM.im,p.line.ohms.re,p.line.ohms.im,p.weak?1:0]:null)}})}))"""


def abcd(n):
    return s2a(n.s, n.z0)


def numpy_reading(long, short, length):
    """Propagation per metre, impedance, loss tangent and scatter."""
    w = 2 * np.pi * long.f
    t = abcd(long) @ np.linalg.inv(abcd(short)) if short else abcd(long)
    through = long.s[:, 1, 0] / (short.s[:, 1, 0] if short else 1)
    if short:
        lam = np.linalg.eigvals(t) / np.sqrt(np.linalg.det(t) + 0j)[:, None]
    else:
        half, root = (t[:, 0, 0] + t[:, 1, 1]) / 2, np.sqrt(t[:, 0, 1] * t[:, 1, 0])
        lam = np.stack([half - root, half + root], 1)
    lam = lam[np.arange(len(w)), np.argmin(abs(lam - through[:, None]), 1)]
    gamma = (-np.log(abs(lam)) - 1j * np.unwrap(np.angle(lam))) / length
    slope = np.polyfit(w, gamma.imag, 1)
    gamma += 1j * 2 * np.pi / length * np.round(-slope[1] * length / 2 / np.pi)
    z = np.sqrt(t[:, 0, 1] / t[:, 1, 0])
    z = np.where(z.real < 0, -z, z)
    y, weight, x = np.log(gamma / z / (1j * w)), abs(np.sinh(gamma * length)), np.log(w / 2e9 / np.pi)
    zero, one = np.zeros(len(w)), np.ones(len(w))
    m, b, s = np.r_[np.c_[one, -x], np.c_[zero, -np.pi / 2 * one]], np.r_[y.real, y.imag], np.r_[weight, weight]
    robust = np.ones(len(b))
    for _ in range(50):
        k = s * np.sqrt(robust)
        fit = np.linalg.lstsq(m * k[:, None], b * k, rcond=None)[0]
        raw = fit[1]
        if raw < 0:
            fit = np.array([np.sum((k * k * b)[:len(w)]) / np.sum((k * k)[:len(w)]), 0.])
        off = abs(b - m @ fit) * s
        robust = np.minimum(1, 1.345 * np.median(off) / .6745 / np.maximum(off, 1e-300))
    law = 1j * w * np.exp(fit[0] - fit[1] * (x + 1j * np.pi / 2))
    return gamma, gamma / law, np.tan(raw * np.pi / 2), np.sqrt(np.sum(off ** 2) / np.sum(weight ** 2))


def main():
    with tempfile.TemporaryDirectory(prefix='rf-studio-line-extraction-') as folder:
        folder = Path(folder)
        for name, sha in FILES.items():
            data = urlopen(BASE + name, timeout=60).read()
            assert hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest() == sha, name
            (folder / name).write_bytes(data)
            net = rf.Network(str(folder / name))
            net['0.1-6ghz'].write_touchstone(str(folder / ('low_' + name[:-4])), form='ri', write_z0=False)
        runs = []
        for part in ('low_', ''):
            for kind in ('MSL', 'CPWG'):
                a, b = folder / f'{part}{kind}200.s2p', folder / f'{part}{kind}100.s2p'
                runs += [dict(name=f'{part}{kind} pair', long=str(a), length=.2, short=str(b), shorter=.1), dict(name=f'{part}{kind} 100 mm', long=str(b), length=.1), dict(name=f'{part}{kind} 200 mm', long=str(a), length=.2)]
        a, b = WAFER / 'Cascade_line_1800u.s2p', WAFER / 'Cascade_line_0450u.s2p'
        runs += [dict(name='wafer pair', long=str(a), length=1.8e-3, short=str(b), shorter=.45e-3), dict(name='wafer 450 um', long=str(b), length=.45e-3), dict(name='wafer 1800 um', long=str(a), length=1.8e-3)]
        mine = [numpy_reading(rf.Network(r['long']), rf.Network(r['short']) if 'short' in r else None, r['length'] - r.get('shorter', 0)) for r in runs]
        eeff = {}
        for r, (gamma, *_ ) in zip(runs, mine):
            f = rf.Network(r['long']).f
            if r['name'].startswith('low_') and r['name'].endswith('pair'):
                at = abs(f - 2e9) < 1e9
                eeff[r['name'][4:-5]] = float(np.median((C0 * gamma.imag / 2 / np.pi / f)[at] ** 2))
        out = json.loads(subprocess.run(['node', '-e', NODE], cwd=ROOT, input=json.dumps(dict(runs=runs, lines=[[*DIMENSIONS[k], eeff[k]] for k in ('MSL', 'CPWG')])), text=True, capture_output=True, check=True).stdout)
    board = dict(zip(('MSL', 'CPWG'), out['ohms']))
    table, worst = [], 0.
    for r, got, (gamma, z, loss, scatter) in zip(runs, out['runs'], mine):
        assert all(got['rows']), r['name'] + ': a frequency without an answer'
        rows = np.array(got['rows'])
        other = max(np.max(abs(rows[:, 0] + 1j * rows[:, 1] - gamma) / abs(gamma)), np.max(abs(rows[:, 2] + 1j * rows[:, 3] - z) / abs(z)))
        worst = max(worst, other)
        clear = rows[:, 4] == 0
        table.append(dict(name=r['name'], ohms=round(float(np.median(rows[clear, 2])), 2), loss_tangent=round(got['law']['rawLossTangent'], 4), scatter=round(got['law']['misfit'], 3), against_numpy=float(other)))
        assert abs(got['law']['misfit'] - scatter) < 1e-6 and abs(got['law']['rawLossTangent'] - loss) < 1e-6, r['name']
    print(json.dumps(dict(from_dimensions={k: round(v, 2) for k, v in board.items()}, lines=table), indent=1))
    assert worst < 1e-6, worst
    for q in table:
        if q['name'].startswith('low_'):
            assert abs(q['ohms'] / board[q['name'][4:].split()[0]] - 1) < .1, q
        if q['name'].startswith('wafer'):
            assert abs(q['ohms'] - 50) < 1 and q['scatter'] < .05, q
        elif not q['name'].startswith('low_'):
            assert q['scatter'] > .15, q
    print('PASS: lines read as NumPy reads them, every frequency answered')


if __name__ == '__main__':
    main()
