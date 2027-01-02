"""The twelve terms of an analyzer, written out in NumPy, and what the parts of the NIST chip mds2-2808 are according to a
multiline TRL of the same day by scikit-rf. Kept apart from the program that is tested with it."""
import warnings

import numpy as np
import skrf as rf
from line_sets import LINES
from skrf.calibration import NISTMultilineTRL

LIGHT, INDEX = 299792458., 2.5 ** .5
flat = lambda a: np.stack([np.real(a), np.imag(a)], -1).ravel().tolist()
complex_of = lambda v: np.array(v)[::2] + 1j * np.array(v)[1::2]
two = lambda a, b, c, d: np.stack([np.stack([a, b], -1), np.stack([c, d], -1)], 1)


def unswitch(m, forward, reverse):
    a, b, c, d = m[:, 0, 0], m[:, 0, 1], m[:, 1, 0], m[:, 1, 1]
    return two(a - b * c * forward, b - a * b * reverse, c - d * c * forward, d - b * c * reverse) / (1 - b * c * forward * reverse)[:, None, None]


def embed(s, e):
    """What the analyzer shows for s."""
    D, S, R, LF, TF, _, D2, S2, R2, LR, TR, _ = e.T
    inner = s[:, 0, 0] * s[:, 1, 1] - s[:, 0, 1] * s[:, 1, 0]
    f, r = 1 - S * s[:, 0, 0] - LF * s[:, 1, 1] + S * LF * inner, 1 - S2 * s[:, 1, 1] - LR * s[:, 0, 0] + S2 * LR * inner
    return two(D + R * (s[:, 0, 0] - LF * inner) / f, TR * s[:, 0, 1] / r, TF * s[:, 1, 0] / f, D2 + R2 * (s[:, 1, 1] - LR * inner) / r)


def correct(m, e):
    D, S, R, LF, TF, _, D2, S2, R2, LR, TR, _ = e.T
    a, b, c, d = (m[:, 0, 0] - D) / R, m[:, 1, 0] / TF, m[:, 0, 1] / TR, (m[:, 1, 1] - D2) / R2
    n = (1 + a * S) * (1 + d * S2) - b * c * LF * LR
    return two((a * (1 + d * S2) - LF * b * c) / n, c * (1 + a * (S - LR)) / n, b * (1 + d * (S2 - LF)) / n, (d * (1 + a * S) - LR * b * c) / n)


def taken_for_flush(e, m):
    """Load match and transmission tracking as an analyzer finds them that takes the reading m for a flush thru."""
    D, S, R, _, _, _, D2, S2, R2, _, _, _ = e.T
    x, y, out = (m[:, 0, 0] - D) / R, (m[:, 1, 1] - D2) / R2, e.copy()
    out[:, 3], out[:, 9] = x / (1 + S * x), y / (1 + S2 * y)
    out[:, 4], out[:, 10] = m[:, 1, 0] * (1 - S * out[:, 3]), m[:, 0, 1] * (1 - S2 * out[:, 9])
    return out


def delays(f, raw, gf, gr):
    """How much longer each line is than the first one, in seconds: the delay whose phase fits best above 5 GHz."""
    high = f > 5e9
    free = [unswitch(raw[k], gf, gr)[high, 1, 0] for k in LINES]
    tries = np.arange(0, 80e-12, .05e-12)
    turn = np.exp(2j * np.pi * np.outer(tries, f[high]))
    return np.array([0] + [tries[(turn @ (v / free[0] / abs(v / free[0]))).real.argmax()] for v in free[1:]])


def truth(f, raw, gf, gr, lengths):
    frequency = rf.Frequency.from_f(f, unit='hz')
    net = lambda s: rf.Network(frequency=frequency, s=s, z0=50)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        trl = NISTMultilineTRL(measured=[net(unswitch(raw['L1'], gf, gr)), net(raw['S1'])] + [net(unswitch(raw[k], gf, gr)) for k in LINES[1:]],
                               Grefls=[-1], l=lengths, er_est=INDEX ** 2, switch_terms=None)
        trl.run()
    none = np.zeros(len(f), complex)
    shown = [trl.embed(net(two(none + v, none, none, none + v))).s for v in (-1, 1, 0)]
    e = np.zeros((len(f), 12), complex)
    for p, o in ((0, 0), (1, 6)):
        short, opened, load = (s[:, p, p] for s in shown)
        u, w = opened - load, short - load
        e[:, o], e[:, o + 1] = load, (u + w) / (u - w)
        e[:, o + 2] = u * (1 - e[:, o + 1])
    return e, {k: trl.apply_cal(net(unswitch(raw[k], gf, gr))).s for k in (*LINES, 'Rs')}


def lengths_of(held):
    """Length of every line beyond the first one, from all calibrations together."""
    return np.median([delays(f, raw, *switch) for _, f, raw, switch in held], 0) * LIGHT / INDEX
