"""LRM and LRRM written out from US 7,908,107 B2 (L. Hayden, 2011), columns 3 to 6, for comparison with the product.

Everything is in ABCD parameters and impedances, as there; the product works with reflections and error terms, so the
two share no step. The numbers in brackets are those of the equations. Port X is port 1, port Y is port 2, and the
plane is the middle of the thru. Readings must be free of switch terms."""
import numpy as np
import skrf as rf

Z0 = 50.0


def impedance(gamma):
    return Z0 * (1 + gamma) / (1 - gamma)


def carried(chain, reading):
    """A board on port Y as port X would read it, in ohm: through the thru, its admittance changes sign (15) to (20)."""
    y = impedance(reading)
    return -(chain[:, 0, 0] * y - chain[:, 0, 1]) / (chain[:, 1, 1] - chain[:, 1, 0] * y)


def ideal_readings(thru, boards):
    """What an ideal open and an ideal short would read at port X, in no order.

    Two boards give two equations for two unknowns, which is (21) to (26). Three give one too many; then the relation
    a p q + b (p + q) + c = 0 between the two readings of a board, as reflections, is the singular vector that leaves
    the smallest residual, with every equation scaled to the length one (Hatab, Gadringer, Boesch 2024, 10.1109/TIM.2024.3350124,
    eqs. 14 to 16)."""
    chain = rf.network.s2a(thru, np.full((len(thru), 2), Z0))
    rows = []
    for x, y in boards:
        z = carried(chain, y)
        over, under = z - Z0, z + Z0  # a reading may be infinite
        row = np.stack([x * over, x * under + over, under], -1)
        rows.append(row / np.linalg.norm(row, axis=1)[:, None])
    a, b, c = np.linalg.svd(np.stack(rows, 1))[2][:, 2].conj().T
    root = np.sqrt(b ** 2 - a * c)
    return chain, impedance((-b + root) / a), impedance((-b - root) / a)


def scale(y_load, z_load, opened, shorted):
    return y_load * (shorted - z_load) / (z_load - opened)  # (27)


def admittance(c, z, opened, shorted):
    return c * (z - opened) / (shorted - z)  # (29)


def solve(w, thru, short, load, ohms, opens=None):
    """Every board as it is read on both ports; LRRM has the open as well. The board without losses, whose admittance has to come
    out without a real part, is the short in LRM and the open in LRRM. Gives the chain matrices of both error boxes and
    the inductance of the load."""
    chain, opened, shorted = ideal_readings(thru, [short, load] if opens is None else [short, load, opens])
    opened, shorted, before = opened.copy(), shorted.copy(), -1
    z_load, z_short = impedance(load[0]), impedance(short[0])
    for k in range(len(w)):  # Which of the two is the short: the one that lets the reflection of the short go on.
        for _ in range(2):
            y = Z0 * admittance(scale(1 / ohms, z_load[k], opened[k], shorted[k]), z_short[k], opened[k], shorted[k])
            gamma = (1 - y) / (1 + y)
            if (gamma * np.conj(before)).real > 0:
                break
            opened[k], shorted[k] = shorted[k], opened[k]
        before = gamma
    # The load is read twice, and what both ports say about the scale counts alike. A board on port Y has the other sign.
    factor = lambda y: 2 * y / (1 / scale(1, z_load, opened, shorted) - 1 / scale(1, carried(chain, load[1]), opened, shorted))
    lossless, top, bottom = short if opens is None else opens, 0, 0
    for z, sign in ((impedance(lossless[0]), 1), (carried(chain, lossless[1]), -1)):
        y = sign * admittance(factor(1 / ohms), z, opened, shorted)
        each = -ohms * y.real / (w * y.imag)  # (37)
        # One straight line through the origin for all frequencies, every value by the inverse of its variance.
        weight = (Z0 * y.imag) ** 4 / (abs(1 + Z0 * y) ** 4 * abs(Z0 * y) ** 2)
        top, bottom = top + np.sum(weight * w ** 2 * each), bottom + np.sum(weight * w ** 2)
    henries = float(top / bottom)
    c = factor(1 / (ohms + 1j * w * henries))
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
