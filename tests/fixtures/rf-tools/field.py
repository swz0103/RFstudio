"""Field solutions of printed lines, which the formulas of packages/rf-tools/line-size.ts are held against.

Method of moments for the charge on the copper, quasi-static. The dielectric and the ground plane come in through image
charges: for the board by the reflection of its surface, (-K - e)/(1 + K e) with e = exp(-2 k h) and K = (er - 1)/(er + 1),
written as a series; for the stripline by the closed form of two planes. Every number is the limit of two meshes.
Run once (under a minute); the result is committed:  python tests/fixtures/rf-tools/field.py"""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

C0, E0 = 299792458.0, 8.8541878128e-12


def both(a, b, n):
    """n pieces from a to b, finer towards both ends, where the charge crowds"""
    t = np.linspace(0, 1, n + 1)
    return a + (b - a) * np.where(t < .5, .5 * (2 * t) ** 3, 1 - .5 * (2 * (1 - t)) ** 3)


def towards(a, n):
    """n pieces from 0 to a, finer towards a"""
    return a * (1 - (1 - np.linspace(0, 1, n + 1)) ** 3)


def potential(px, py, x0, y0, x1, y1):
    """Mean of ln r from the points to the pieces, in closed form"""
    length = np.hypot(x1 - x0, y1 - y0)
    tx, ty = (x1 - x0) / length, (y1 - y0) / length
    dx, dy = px[:, None] - x0, py[:, None] - y0
    u, d = dx * tx + dy * ty, -dx * ty + dy * tx

    def whole(u):
        with np.errstate(divide='ignore', invalid='ignore'):
            v = .5 * u * np.log(u * u + d * d) - u + d * np.arctan2(u, np.abs(d)) * np.sign(d)
        return np.where(u * u + d * d == 0, 0., v)
    return (whole(u) - whole(u - length)) / length


class Copper:
    def __init__(self):
        self.pieces, self.volts = [], []

    def add(self, xs, ys, volts):
        xs, ys = np.broadcast_arrays(np.asarray(xs, float), np.asarray(ys, float))
        self.pieces += list(zip(xs[:-1], ys[:-1], xs[1:], ys[1:]))
        self.volts += [volts] * (len(xs) - 1)

    def read(self):
        x0, y0, x1, y1 = np.array(self.pieces).T
        return x0, y0, x1, y1, (x0 + x1) / 2, (y0 + y1) / 2, np.array(self.volts, float)


def coplanar_copper(w, gap, h, t, n):
    copper, a, b = Copper(), w / 2, w / 2 + gap
    far = b + max(10 * (w + 2 * gap), 10 * h)
    ground = b + (far - b) * np.linspace(0, 1, 2 * n + 1) ** 4
    k = max(12, n // 2)
    copper.add(towards(a, n), h, 1)
    copper.add(ground, h, 0)
    if t > 0:
        copper.add(a, both(h, h + t, k), 1)
        copper.add(towards(a, n), h + t, 1)
        copper.add(b, both(h, h + t, k), 0)
        copper.add(ground, h + t, 0)
    return copper


def on_board(copper, h, er):
    """Capacitance per metre of copper over a grounded board; the right half is meshed, the left one is its mirror"""
    x0, y0, x1, y1, px, py, volts = copper.read()
    k, total = (er - 1) / (er + 1), 0
    for side in (1, -1):
        a0, a1 = side * x0, side * x1
        part = -potential(px, py, a0, y0, a1, y1) + k * potential(px, py, a0, 2 * h - y0, a1, 2 * h - y1)
        size, n = 1 - k * k, 1
        while abs(size) > 1e-9:
            part += size * potential(px, py, a0, 2 * h - y0 - 2 * n * h, a1, 2 * h - y1 - 2 * n * h)
            size, n = -size * k, n + 1
        total = total + part
    charge = np.linalg.solve(total / (2 * np.pi * E0), volts)
    return 2 * charge[volts > 0].sum()


def limit(solve, n):
    """The error falls with the square of the number of pieces"""
    coarse, fine = solve(n), solve(2 * n)
    return fine + (fine - coarse) / 3


def coplanar(case):
    w, gap, h, t, er = case
    with_board = limit(lambda n: np.array([on_board(coplanar_copper(w, gap, h, t, n), h, er), on_board(coplanar_copper(w, gap, h, t, n), h, 1.)]), 16)
    return dict(w=w, gap=gap, h=h, t=t, er=er, z0=float(1 / (C0 * np.sqrt(with_board[0] * with_board[1]))), eeff=float(with_board[0] / with_board[1]))


def microstrip(case):
    w, h, t, er = case

    def copper(n):
        strip = Copper()
        strip.add(towards(w / 2, n), h, 1)
        if t > 0:
            strip.add(w / 2, both(h, h + t, max(12, n // 2)), 1)
            strip.add(towards(w / 2, n), h + t, 1)
        return strip
    board, air = limit(lambda n: np.array([on_board(copper(n), h, er), on_board(copper(n), h, 1.)]), 30)
    return dict(w=w, h=h, t=t, er=er, z0=float(1 / (C0 * np.sqrt(board * air))), eeff=float(board / air))


def between_planes(w, near, far, t, n):
    """Capacitance per metre of a strip between two planes, the dielectric left out"""
    b, low = near + far + t, near - (near + far + t) / 2
    copper, k = Copper(), max(12, n // 2)
    copper.add(towards(w / 2, n), low, 1)
    copper.add(w / 2, both(low, low + t, k), 1)
    copper.add(towards(w / 2, n), low + t, 1)
    x0, y0, x1, y1, px, py, volts = copper.read()
    total, (at, weight) = 0, np.polynomial.legendre.leggauss(6)
    for side in (1, -1):
        part = -potential(px, py, side * x0, y0, side * x1, y1)
        for u, share in zip(at, weight):  # What the planes add to ln r is smooth, so six points do.
            dx = px[:, None] - side * ((x0 + x1) / 2 + u * (x1 - x0) / 2)
            y = (y0 + y1) / 2 + u * (y1 - y0) / 2
            dm, dp = py[:, None] - y, py[:, None] + y + b
            r2, own = dx ** 2 + dm ** 2, 2 * (np.sinh(np.pi * dx / 2 / b) ** 2 + np.sin(np.pi * dm / 2 / b) ** 2)
            with np.errstate(divide='ignore', invalid='ignore'):
                rest = np.where(r2 > 0, .5 * np.log(r2 / own), .5 * np.log(2 * b * b / np.pi ** 2))
            part = part + share / 2 * (rest + .5 * np.log(np.cosh(np.pi * dx / b) - np.cos(np.pi * dp / b)))
        total = total + part
    return 2 * np.linalg.solve(total / (2 * np.pi * E0), volts).sum()


def offset(case):
    w, near, far, t, er = case
    return dict(w=w, near=near, far=far, t=t, er=er, z0=float(1 / (C0 * np.sqrt(er) * limit(lambda n: between_planes(w, near, far, t, n), 20))))


def check():
    """Against lines with an exact answer: a thin strip in the middle of two planes, and a thin coplanar line without a board"""
    def agm(a, b):
        while abs(a - b) > 1e-15 * a:
            a, b = (a + b) / 2, np.sqrt(a * b)
        return a

    def ratio(k):
        return agm(1, k) / agm(1, np.sqrt(1 - k * k))
    eta = C0 * 4e-7 * np.pi
    for w in (.3, 1., 3.):  # A very thin strip stands in for one without thickness.
        z = 1 / (C0 * limit(lambda n: between_planes(w, .5 - 5e-6, .5 - 5e-6, 1e-5, n), 40))
        assert abs(z / (eta / 4 * ratio(1 / np.cosh(np.pi * w / 2))) - 1) < 2e-3, z
    q = ratio(.5 / 1.5) + ratio(np.tanh(np.pi / 4 / 2) / np.tanh(np.pi * 3 / 4 / 2))
    z = coplanar((1., 1., 2., 0, 1.))['z0']
    assert abs(z / (eta / 2 / q) - 1) < .02, (z, eta / 2 / q)


COPLANAR = [(w, gap, h, t, er) for er in (3.66, 10.) for h in (.1, .254, 1.55) for gap in (.1, .2, .5) for t in (.018, .035, .07) for w in (.1, .4, 1.5)] \
    + [(.50378, .2, .254, .035, 3.66), (1.7, .5, 1.55, .05, 4.436), (.4, .05, .254, .07, 3.66), (1.5, .05, .254, .1, 3.66), (.4, .2, .254, 0, 3.66)]
OFFSET = [(w, .1, round(.1 * far, 3), t, 4.) for w in (.1, .2, .4) for far in (1, 1.5, 2, 3, 5) for t in (.018, .035)]

MICROSTRIP = [(w, .254, t, er) for er in (2.2, 4.4, 10.) for t in (0, .018, .07) for w in (.05, .2, .6, 2.)]

if __name__ == '__main__':
    check()
    with ProcessPoolExecutor(2) as pool:
        result = dict(microstrip=list(pool.map(microstrip, MICROSTRIP)), coplanar=list(pool.map(coplanar, COPLANAR)), offset=list(pool.map(offset, OFFSET)))
    Path(__file__).with_name('field.json').write_text(json.dumps({k: [{n: float(f'{x:.7g}') for n, x in row.items()} for row in rows] for k, rows in result.items()}))
