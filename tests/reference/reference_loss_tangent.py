"""The loss tangent of the board in the impedance of TRL lines, on simulated boards whose answer is known.

One board is FR-4: scikit-rf's microstrip tells the effective permittivity, the impedance and both kinds of loss of a 2.9 mm wide line on 1.55 mm,
with dispersion. The other is a thin film of gold on a ceramic without loss, whose impedance changes most with the frequency. Losses of the conductor give the resistance per length and as much internal reactance, those of the board the
conductance (R. B. Marks and D. F. Williams, J. Res. NIST 97(5), 1992, 10.6028/jres.097.024), and the boards are put together from chain matrices here. The product gets
S-parameter files alone, as an analyzer without any error of its own would write them for a board with two unlike connectors.

What is asked:
- How far is the corrected device from the one that was put in, with the impedance as one typed number, with the loss tangent of the laminate
  beside it, and with the impedance from a load of known resistance, without and with the loss tangent? Part of the field is in
  the air, so the lines themselves have less than what the data sheet says: that difference is part of the test.
- The same for LRM and LRRM that get one more line.
- Is the arithmetic right? The typed impedance as a capacitance against the same mean worked out here from the lines themselves."""
import json
import subprocess
import warnings
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.media import MLine

ROOT, OHMS = Path(__file__).resolve().parents[2], 49.9
JS = r"""
const { runCalibration, loadOf } = require('./build/packages/calibration/workflow'), x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const n = Object.fromEntries(Object.entries(x.nets).map(([k, v]) => [k, { sourceId: 'n' + ++id, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(4 * x.f.length).fill(1) }]));
const two = k => ({ network: n[k], ports: [0, 1] }), ends = k => [0, 1].map(p => ({ network: n[k], ports: [p] }));
(async () => {
  const out = [];
  for (const j of x.jobs) {
    const more = j.tangent === undefined ? {} : { lossTangent: j.tangent }, load = ends('load'), job = j.method === 'trl' || j.method === 'mtrl'
      ? { method: j.method, dut: two('dut'), lines: j.lines.map(k => ({ lengthM: x.lengths[k], picks: [two('line' + k)] })), reflect: [ends('short')], reflectKind: 'short', plane: 'thru-midpoint', ...(j.ohms ? { lineOhms: j.ohms } : { load, loadOhms: x.ohms }), ...more }
      : { method: j.method, dut: two('dut'), thru: two('line0'), measured: { short: ends('short'), open: ends('open'), load }, loadOhms: x.ohms, line: two('line1'), ...more };
    const o = await runCalibration(job); out.push({ level: o.level, line: o.line, lost: o.lineLost ?? loadOf(job)?.lost, rows: o.rows.map(r => r.s && !r.weak ? r.s.flat().flatMap(z => [z.re, z.im]) : null), gamma: o.rows.map(r => r.gamma ? [r.gamma.re, r.gamma.im] : null) });
  }
  process.stdout.write(JSON.stringify(out));
})();
"""


def microstrip(width):
    """Resistance and reactance, conductance and susceptance per metre of a line on FR-4."""
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        m = MLine(rf.Frequency.from_f(f, unit='hz'), w=width, h=1.55e-3, t=35e-6, ep_r=4.4, rho=1.72e-8, tand=TAN, rough=2e-6, diel='frequencyinvariant')
        ohms, beta, metal, board = np.real(m.zl_eff) * np.ones(len(f)), m.gamma.imag, np.real(m.alpha_conductor), np.real(m.alpha_dielectric)
    return 2 * metal * ohms * (1 + 1j) + 1j * beta * ohms, 2 * board / ohms + 1j * beta / ohms


def thin(width):
    """A line of gold, half a micrometre thick, on a ceramic without loss: 50 ohms and 7.5 ps/mm where the losses no longer count."""
    ohms, slow = 50 * np.sqrt(5e-5 / width), 7.5e-9
    return 2.2e-8 / (width * 5e-7) + 1j * w * slow * ohms, 1j * w * slow / ohms


def medium(width):
    """Propagation constant, complex impedance and loss tangent."""
    series, shunt = LINE(width)
    return np.sqrt(series * shunt), np.sqrt(series / shunt), shunt.real / shunt.imag


def chain(a, b, c, d):
    return np.moveaxis(np.array([[a * np.ones(len(f)), b * np.ones(len(f))], [c * np.ones(len(f)), d * np.ones(len(f))]], complex), -1, 0)


def line(length, width=None):
    g, z, _ = medium(width or WIDTH)
    return chain(np.cosh(g * length), z * np.sinh(g * length), np.sinh(g * length) / z, np.cosh(g * length))


series, shunt = lambda z: chain(1, z, 0, 1), lambda y: chain(1, 0, y, 1)
flat = lambda a: np.stack([a.real, a.imag], -1).ravel().tolist()


def scattering(a):
    (a, b), (c, d) = np.moveaxis(a, 0, -1)
    total = a + b / 50 + c * 50 + d
    return np.moveaxis(np.array([[a + b / 50 - c * 50 - d, 2 * (a * d - b * c)], [2 * np.ones(len(f)), -a + b / 50 - c * 50 + d]]) / total, -1, 0)


def ended(box, y):
    """Reflection at the connector of a board that ends in an admittance."""
    v, i = box[:, 0, 0] + box[:, 0, 1] * y, box[:, 1, 0] + box[:, 1, 1] * y
    return (v - 50 * i) / (v + 50 * i)


def study():
    turned = np.array([[1, -1], [-1, 1]])
    left, right = shunt(1j * w * 9e-14 * SIZE) @ series(1j * w * 3e-10 * SIZE) @ line(HALVES[0]), line(HALVES[1]) @ series(1j * w * 2e-10 * SIZE) @ shunt(1j * w * 1.3e-13 * SIZE)
    part = line(LENGTHS[1] * .7, 2 * WIDTH) @ series(1 / (1 / (.3 + 1j * w * 4e-10 * SIZE) + 1j * w * 1e-15)) @ line(LENGTHS[1] * .4, .4 * WIDTH) @ shunt(1j * w * 2e-13 * SIZE)
    nets = {'dut': scattering(left @ part @ right), **{f'line{k}': scattering(left @ line(length) @ right) for k, length in enumerate(LENGTHS)}}
    for name, y in {'short': 1 / (.02 + 1j * w * 8e-11 * SIZE), 'open': 1j * w * 6e-14 * SIZE, 'load': 1 / (OHMS + 1j * w * 5e-10 * SIZE) + 1j * w * 4e-14 * SIZE}.items():
        s = np.zeros((len(f), 2, 2), complex)
        s[:, 0, 0], s[:, 1, 1] = ended(left, y), ended(np.linalg.inv(right) * turned, y)  # the right half from its connector
        nets[name] = s
    gamma, zc, effective = medium(WIDTH)
    clear = lambda lines: np.max([np.abs(np.sin(gamma.imag * (b - a))) for a in LENGTHS[lines] for b in LENGTHS[lines]], 0) ** 2
    jobs = {}
    for method, lines in (('trl', [0, 1]), ('mtrl', [0, 1, 2])):
        weight = clear(lines)
        mean = float(np.sum(weight * zc.real) / weight.sum())  # the number somebody would type: the real part, on average
        jobs |= {f'{method}, typed': dict(method=method, lines=lines, ohms=mean), f'{method}, typed, loss tangent': dict(method=method, lines=lines, ohms=mean, tangent=TAN),
                 f'{method}, load': dict(method=method, lines=lines), f'{method}, load, loss tangent': dict(method=method, lines=lines, tangent=TAN)}
    for method in ('lrm', 'lrrm'):
        jobs |= {f'{method} and a line': dict(method=method), f'{method} and a line, loss tangent': dict(method=method, tangent=TAN)}
    done = subprocess.run(['node', '-e', JS], cwd=ROOT, text=True, capture_output=True, input=json.dumps(dict(f=f.tolist(), ohms=OHMS, lengths=LENGTHS.tolist(), jobs=list(jobs.values()), nets={k: flat(v) for k, v in nets.items()})))
    assert done.returncode == 0, done.stderr[-2000:]
    true, out = scattering(part), {'loss tangent of the lines': [float(effective.min()), float(effective.max())]}
    for (name, job), a in zip(jobs.items(), json.loads(done.stdout)):
        assert not a.get('lost'), (name, a.get('lost'))
        use = np.array([r is not None for r in a['rows']])
        s = np.array([r or [np.nan] * 8 for r in a['rows']]).reshape(-1, 4, 2) @ [1, 1j]
        off = abs(s.reshape(-1, 2, 2) - true).max((1, 2))[use]
        out[name] = dict(points=int(use.sum()), rms=float(np.sqrt(np.mean(off**2))), largest=float(off.max()))
        if 'level' in a:  # the same mean, from the propagation constants that the lines were made with
            weight, lossless = clear(job['lines']), gamma / (1j * w * (1 - 1j * TAN))
            out[name]['capacitance_apart'] = float(abs(a['level']['farads'] / (np.sum(weight * lossless.real) / weight.sum() / job['ohms']) - 1))
    return out


report = {}
f, TAN, LINE, WIDTH, LENGTHS, HALVES, SIZE = np.linspace(5e7, 8e9, 160), .02, microstrip, 2.9e-3, np.array([0, 9, 30]) * 1e-3, (21e-3, 17e-3), 1
w = 2 * np.pi * f
report['FR-4 to 8 GHz'] = study()
f, TAN, LINE, WIDTH, LENGTHS, HALVES, SIZE = np.linspace(2e8, 4e10, 200), 0, thin, 5e-5, np.array([0, 1.5, 5]) * 1e-3, (.9e-3, 1.1e-3), .1
w = 2 * np.pi * f
report['thin film to 40 GHz'] = study()
print(json.dumps(report, indent=1))
board, film = report.values()
for q in (board, film):
    assert all(v['capacitance_apart'] < 1e-12 for v in q.values() if 'capacitance_apart' in v)
for method in ('trl', 'mtrl', 'lrm', 'lrrm'):
    name = f'{method}, load' if 'trl' in method else f'{method} and a line'
    assert board[name + ', loss tangent']['rms'] < .72 * board[name]['rms'] and board[name + ', loss tangent']['largest'] < board[name]['largest'], name
    assert film[name]['largest'] < 1e-12 and film[name + ', loss tangent'] == film[name], 'a loss tangent of zero is none'
for method in ('trl', 'mtrl'):  # A typed number: everything on the thin film, next to nothing on FR-4.
    assert film[f'{method}, typed']['rms'] > .008 and film[f'{method}, typed, loss tangent']['largest'] < 1e-12
    assert .9 < board[f'{method}, typed, loss tangent']['rms'] / board[f'{method}, typed']['rms'] < 1.1
print('the loss tangent of the board in the impedance of the lines: PASS')
