"""A measured band continued beyond its ends, written from the textbook form of Burg's recursion (Andersen 1974, 10.1190/1.1440413):
the independent counterpart of packages/rf-core/band-extension.ts for the comparisons, and scikit-rf fed with such a band."""
import numpy as np
import skrf as rf
from scipy.interpolate import interp1d
from skrf.calibration.deembedding import IEEEP370_SE_NZC_2xThru


def burg(x, order):
    f, b, a, start = x[1:], x[:-1], np.ones(1, complex), None
    for _ in range(min(order, len(x) - 1)):
        power = np.sum(abs(f) ** 2 + abs(b) ** 2)
        start = start or power
        if power <= 1e-24 * start:
            break
        k = -2 * np.vdot(b, f) / power
        a = np.r_[a, 0] + k * np.r_[a, 0][::-1].conj()
        f, b = (f + k * b)[1:], (b + np.conj(k) * f)[:-1]
    return a


def onwards(x, count, order):
    """The series with `count` further points, each predicted from the ones before."""
    a, y = burg(x, order), np.r_[x, np.zeros(count, complex)]
    for i in range(len(x), len(y)):
        y[i] = -np.dot(a[1:], y[i - 1:i - len(a):-1] if i >= len(a) else y[i - 1::-1])
    return y


def backwards(x, count, order):
    """The same below the first point: read backwards and conjugated, the series has the same predictor."""
    return onwards(x[::-1].conj(), count, order)[::-1].conj()


def order(points, part):
    return max(1, min(1000, points // part))


def longer(f, s):
    """The same board measured twice as far up, as far as its own points tell. The points are whole steps from 0 Hz."""
    return rf.Network(f=f[0] * np.arange(1, 2 * len(f) + 1), s=np.stack([[onwards(s[:, i, k], len(f), order(len(f), 8)) for k in range(2)] for i in range(2)]).transpose(2, 0, 1), z0=50, f_unit='hz')


def moved(a, b, s):
    return interp1d(a, s, axis=0, kind='cubic', fill_value='extrapolate', assume_sorted=True)(b)


def halves(n):
    """Both halves by scikit-rf from the longer band, on the points of the file."""
    count = round(n.f[-1] / n.f[0])
    even = n.f[-1] / count * np.arange(1, count + 1)
    same = count == len(n.f) and np.allclose(even, n.f, rtol=1e-9)
    d = IEEEP370_SE_NZC_2xThru(longer(even, n.s if same else moved(n.f, even, n.s)), z0=50)
    out = []
    for q in (d.s_side1, d.s_side2.flipped()):
        q = q[:count]
        if not same:
            # Brought back at the impedance in the middle of the board, where scikit-rf does it too.
            q.renormalize(d.z_x)
            q = rf.Network(f=n.f, s=moved(even, n.f, q.s), z0=d.z_x, f_unit='hz')
            q.renormalize(50)
        out.append(q.s)
    return out
