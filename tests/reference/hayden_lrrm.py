"""LRM and LRRM written out from US 7,908,107 B2 (L. Hayden, 2011), columns 3 to 6, for comparison with the product.

Everything is in ABCD parameters and impedances, as there; the product works with reflections and error terms, so the
two share no step. The numbers in brackets are those of the equations. Port X is port 1, port Y is port 2, and the
plane is the middle of the thru. Readings must be free of switch terms."""
import numpy as np
import skrf as rf

Z0 = 50.0


def impedance(gamma):
    return Z0 * (1 + gamma) / (1 - gamma)


def ideal_readings(thru, first, second):
    """What an ideal open and an ideal short would read at port X, in no order: (15) to (26)."""
    chain = rf.network.s2a(thru, np.full((len(thru), 2), Z0))
    t1, t2, t3, t4 = chain[:, 0, 0], chain[:, 0, 1], chain[:, 1, 0], chain[:, 1, 1]

    def row(pair):
        x, y = impedance(pair[0]), impedance(pair[1])
        return t1 * y - t2 + t3 * x * y - t4 * x, 2 * t4 - 2 * t3 * y, 2 * t1 * x * y - 2 * t2 * x
    (a1, a2, v1), (b1, b2, v2) = row(first), row(second)
    d = a1 * b2 - a2 * b1
    total, product = (v1 * b2 - v2 * a2) / d, (v2 * a1 - v1 * b1) / d
    root = np.sqrt(total ** 2 - 4 * product)
    return chain, (total + root) / 2, (total - root) / 2


def scale(y_load, z_load, opened, shorted):
    return y_load * (shorted - z_load) / (z_load - opened)  # (27)


def admittance(c, z, opened, shorted):
    return c * (z - opened) / (shorted - z)  # (29)


def solve(w, thru, short, second, load, lossless, ohms):
    """`short` and `second` are read on both ports; `second` is the load in LRM and the open in LRRM. `load` and
    `lossless`, the board whose admittance has to come out without a real part, are read on port X.
    Gives the chain matrices of both error boxes and the inductance of the load."""
    chain, opened, shorted = ideal_readings(thru, short, second)
    opened, shorted, before = opened.copy(), shorted.copy(), -1
    z_load, z_short, z_lossless = impedance(load), impedance(short[0]), impedance(lossless)
    for k in range(len(w)):  # Which of the two is the short: the one that lets the reflection of the short go on.
        for _ in range(2):
            y = Z0 * admittance(scale(1 / ohms, z_load[k], opened[k], shorted[k]), z_short[k], opened[k], shorted[k])
            gamma = (1 - y) / (1 + y)
            if (gamma * np.conj(before)).real > 0:
                break
            opened[k], shorted[k] = shorted[k], opened[k]
        before = gamma
    y = admittance(scale(1 / ohms, z_load, opened, shorted), z_lossless, opened, shorted)
    each = -ohms * y.real / (w * y.imag)  # (37)
    # One straight line through the origin for all frequencies, every value by the inverse of its variance.
    weight = (Z0 * y.imag) ** 4 / (abs(1 + Z0 * y) ** 4 * abs(Z0 * y) ** 2)
    henries = float(np.sum(weight * w ** 2 * each) / np.sum(weight * w ** 2))
    c = scale(1 / (ohms + 1j * w * henries), z_load, opened, shorted)
    x = np.stack([np.stack([opened * c, shorted], -1), np.stack([c, np.ones_like(c)], -1)], -2)  # (4), (5)
    return x, np.linalg.inv(x) @ chain, henries  # (8)


def correct(raw, x, y):
    z = np.full((len(raw), 2), Z0)
    return rf.network.a2s(np.linalg.inv(x) @ rf.network.s2a(raw, z) @ np.linalg.inv(y), z)


def reflection(reading, x):
    """Of a board behind port X; a chain matrix cannot hold one that lets nothing through."""
    c = x[:, 1, 0]
    y = Z0 * admittance(c, impedance(reading), x[:, 0, 0] / c, x[:, 0, 1])
    return (1 - y) / (1 + y)
