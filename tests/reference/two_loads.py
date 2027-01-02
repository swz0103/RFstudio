"""LRM with a load of its own on each port, by another way than the product's.

The product carries every reading of port 2 over to port 1 and looks for two fixed points. Here the eight error terms are the
unknowns of linear equations, M (C S + E) = A S + B with diagonal A, B, C and E. The reflect is unknown but the same on both
ports, so it turns the equations into a 2 x 2 eigenvalue problem at every frequency."""
import numpy as np


def rows(reading, gamma, port):
    """One reflection on one port, for (A1, A2, B1, B2, C1, C2, E1, E2)."""
    row = np.zeros((len(reading), 8), complex)
    row[:, port], row[:, 2 + port], row[:, 4 + port], row[:, 6 + port] = -gamma, -1, reading * gamma, reading
    return row


def through(m, s):
    """A two-port that is known, here the thru."""
    out = np.zeros((len(m), 4, 8), complex)
    for i in (0, 1):
        for j in (0, 1):
            q = out[:, 2 * i + j]
            q[:, i] -= s[:, i, j]
            q[:, 2 + i] -= i == j
            for k in (0, 1):
                q[:, 4 + k] += m[:, i, k] * s[:, k, j]
            q[:, 6 + j] += m[:, i, j]
    return out


def solve(thru, reflect, load, known, start=-1):
    """Error terms and the reflect, which starts near `start` and is followed from there. All pairs are (port 1, port 2)."""
    flush = np.zeros_like(thru)
    flush[:, 0, 1] = flush[:, 1, 0] = 1
    fixed = np.concatenate([through(thru, flush), *(rows(load[p], known[p], p)[:, None] for p in (0, 1))], 1)
    # What is left free by the thru and the loads are two directions; the reflects settle the mixture.
    free = np.conj(np.swapaxes(np.linalg.svd(fixed)[2][:, -2:], 1, 2))
    none = np.stack([rows(reflect[p], np.zeros(len(thru)), p) for p in (0, 1)], 1) @ free
    slope = np.stack([rows(reflect[p], np.ones(len(thru)), p) for p in (0, 1)], 1) @ free - none
    values, vectors = np.linalg.eig(-np.linalg.solve(slope, none))
    terms, found, last = [], [], start
    for k in range(len(thru)):
        i = np.argmin(abs(values[k] - last))
        last = values[k, i]
        found.append(last)
        terms.append(free[k] @ vectors[k, :, i])
    return np.array(terms), np.array(found)


def correct(terms, m):
    a, b, c, e = (terms[:, k:k + 2][:, :, None] * np.eye(2) for k in (0, 2, 4, 6))
    return np.linalg.solve(a - m @ c, m @ e - b)
