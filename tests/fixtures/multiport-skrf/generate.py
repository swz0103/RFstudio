"""Four-port readings made and corrected by scikit-rf, an independent implementation.

Every port gets its own error box and receiver termination. Run once; the result is committed.
"""
import json
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import MultiportCal, SOLT, terminate, terminate_nport

rng = np.random.default_rng(20261224)
f = rf.Frequency(1, 9, 9, 'ghz')
line = rf.media.DefinedGammaZ0(f, z0=50, gamma=1j * 2 * np.pi * f.f / 1.55e8 + 0.3)
cplx = lambda size, a: a * (rng.standard_normal(size) + 1j * rng.standard_normal(size)) / 2 ** .5


def box():
    s = np.empty((len(f), 2, 2), complex)
    s[:, 0, 0], s[:, 1, 1] = .1 + cplx(1, .04), .12 + cplx(1, .04)
    s[:, 1, 0] = .9 * np.exp(-1j * 2 * np.pi * f.f * 90e-12)
    s[:, 0, 1] = .8 * np.exp(-1j * 2 * np.pi * f.f * 95e-12)
    return rf.Network(frequency=f, s=s, z0=50)


boxes = [box() for _ in range(4)]
gamma = [rf.Network(frequency=f, s=np.full((len(f), 1, 1), cplx(1, .1)), z0=50) for _ in range(4)]


def read(device, ports, terms=None):
    out = device
    for i, p in enumerate(ports):
        out = rf.connect(out, i, boxes[p], 1) if len(ports) == 1 else out
    if len(ports) == 1:
        return out
    # S = D + C (I - S A)^-1 S B with diagonal error boxes, then the receiver terminations.
    d, a, b, c = (np.stack([boxes[p].s[:, i, j] for p in ports], 1) for i, j in ((0, 0), (1, 1), (1, 0), (0, 1)))
    n, s = len(ports), device.s
    eye = np.eye(n)[None]
    m = d[:, :, None] * eye + c[:, :, None] * np.linalg.solve(eye - s * a[:, None, :], s * b[:, None, :])
    out = rf.Network(frequency=f, s=m, z0=50)
    if n == 2:
        return terminate(out, gamma[ports[1]], gamma[ports[0]])
    return terminate_nport(out, [gamma[p] for p in ports])


data = lambda n: np.stack([n.s.real, n.s.imag], -1).reshape(len(f), -1).round(15).tolist()
one = {'short': line.short(), 'open': line.open(), 'load': line.match()}
two = {k: rf.two_port_reflect(v, v) for k, v in one.items()}
raw = np.empty((len(f), 4, 4), complex)
raw[:] = cplx((len(f), 4, 4), .3)
dut = rf.Network(frequency=f, s=raw, z0=50)
result = {'hz': f.f.tolist(), 'dut': data(dut), 'measured': data(read(dut, range(4))), 'switch': [data(g) for g in gamma],
          'reflect': {k: [data(read(v, [p])) for p in range(4)] for k, v in one.items()},
          'line': {str(mm): [data(read(line.line(mm * 1e-3, 'm'), [0, p])) for p in (1, 2, 3)] for mm in (0, 4, 11)},
          'reflectPair': [data(read(two['short'], [0, p])) for p in (1, 2, 3)]}
cals = {}
for p in (1, 2, 3):
    cals[(0, p)] = {'method': SOLT, 'measured': [read(two[k], [0, p]) for k in ('short', 'open', 'load')] + [read(line.thru(), [0, p])],
                    'ideals': [two[k] for k in ('short', 'open', 'load')] + [line.thru()], 'n_thrus': 1}
cal = MultiportCal(cals)
cal.run()
fixed = cal.apply_cal(read(dut, range(4)))
result['corrected'] = data(fixed)
print('scikit-rf', rf.__version__, 'against the true device', np.abs(fixed.s - dut.s).max())
Path(__file__).with_name('four-port.json').write_text(json.dumps(result, separators=(',', ':')))
