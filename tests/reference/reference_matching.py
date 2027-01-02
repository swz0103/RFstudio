"""Two matching sections set for a whole band, against chain matrices in NumPy and the direct search of SciPy.

The loads are made up: a resistance with a coil or a capacitor, in series or beside it, and a resonant one. So this shows that the
arithmetic and the search are right, and says nothing about real parts.

- The largest |S11| the product gives is worked out again with chain matrices.
- SciPy's Nelder-Mead starts from the same circuit with the same steps and the same range of values.
- Fano's limit is compared with the integral it stands for, done numerically for a circuit that reaches it: the load on a source of
  its own resistance, where |S11| = wL / sqrt((2R)^2 + (wL)^2)."""
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.integrate import quad
from scipy.optimize import minimize

ROOT = Path(__file__).resolve().parents[2]
F0, Z0, LOADS, WIDTHS = 1e9, 50.0, 30, (.1, .3, .6)
JS = r"""
const L = require('./build/packages/rf-core/l-match'), x = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const flat = q => [q.first, q.second].flatMap(s => { const a = ['series', s.series], b = ['shunt', s.shunt]; return (s.order === 'series-shunt' ? [a, b] : [b, a]).map(([at, e]) => [at, e.kind, e.value]); });
process.stdout.write(JSON.stringify({ limits: x.limits.map(a => L.losslessLimit(...a)), jobs: x.jobs.map(j => {
  const s = x.f[j.band].map((hz, k) => ({ hz, z: { re: j.re[k], im: j.im[k] } })), r = j.centre, a = Math.min(50, r.re), b = Math.max(50, r.re), lo = s[0].hz, hi = s.at(-1).hz;
  const p = L.scanTwoSectionMatch(50, r, 1e9, s, lo, hi, -10, a, Math.max(b, a * 1.01)).candidate, q = L.refineTwoSection(p, s, 50, lo, hi), worst = q => Math.max(...s.map(t => L.twoSectionReflection(q, t.z, t.hz, 50)));
  return { start: flat(p), end: flat(q), before: worst(p), after: worst(q) };
}) }));
"""


def worst(parts, w, load):
    """Largest |S11| in the band, from chain matrices of the parts in the order the signal meets them."""
    total = np.tile(np.eye(2, dtype=complex), (len(w), 1, 1))
    for at, kind, value in parts:
        if kind == 'none':
            continue
        z = 1j * w * value if kind == 'L' else 1 / (1j * w * value)
        m = np.tile(np.eye(2, dtype=complex), (len(w), 1, 1))
        m[:, 0 if at == 'series' else 1, 1 if at == 'series' else 0] = z if at == 'series' else 1 / z
        total = total @ m
    seen = (total[:, 0, 0] * load + total[:, 0, 1]) / (total[:, 1, 0] * load + total[:, 1, 1])
    return np.abs((seen - Z0) / (seen + Z0)).max()


def search(parts, w, load):
    """The same search by SciPy."""
    used = [i for i, p in enumerate(parts) if p[1] != 'none']

    def value(x):
        if np.any(np.abs(x) > np.log(5)):
            return np.inf
        v = [list(p) for p in parts]
        for i, t in zip(used, x):
            v[i][2] *= np.exp(t)
        return worst(v, w, load)
    best = np.zeros(len(used))
    for step in (.15, .05):
        first = np.vstack([best, best + step * np.eye(len(used))])
        best = minimize(value, best, method='Nelder-Mead', options=dict(initial_simplex=first, maxfev=500, xatol=1e-9, fatol=1e-12)).x
    return min(value(best), value(0 * best))


def loads(rng):
    for k in range(LOADS):
        r, q = 10 ** rng.uniform(.6, 2.7), 10 ** rng.uniform(-.7, .6)
        yield [lambda t: r + 1j * q * r * t, lambda t: r - 1j * q * r / t, lambda t: 1 / (1 / r + 1j * q / r * t),
               lambda t: 1 / (1 / r - 1j * q / r / t), lambda t: r + 2j * q * r * (t - 1 / t)][k % 5]


def main():
    bands = [np.linspace(1 - b / 2, 1 + b / 2, 41) for b in WIDTHS]
    jobs, loaded = [], []
    for z in loads(np.random.default_rng(3)):
        for band, t in enumerate(bands):
            v, c = np.asarray(z(t), complex), complex(z(1.0))
            loaded.append((t, v))
            jobs.append(dict(band=band, re=v.real.tolist(), im=v.imag.tolist(), centre=dict(re=c.real, im=c.imag)))
    coils = [(r, x, F0, F0 * lo, F0 * hi) for r, x, lo, hi in ((10, 80, .85, 1.15), (75, 20, .5, 1.5), (10, -80, .85, 1.15), (75, -20, .5, 1.5))]
    sent = json.dumps(dict(f=[(t * F0).tolist() for t in bands], jobs=jobs, limits=coils))
    got = json.loads(subprocess.run(['node', '-e', JS], input=sent, capture_output=True, text=True, check=True, cwd=ROOT).stdout)

    for (r, x, f0, lo, hi), mine in zip(coils, got['limits']):
        # u is the reactance. Over the angular frequency for a coil, over its inverse for a capacitor: the same integral.
        area = quad(lambda u: .5 * np.log1p(4 * r ** 2 / u ** 2), 0, np.inf, limit=400)[0]
        area = area / (x / (2 * np.pi * f0)) if x > 0 else area / (2 * np.pi * f0 * abs(x))
        width = 2 * np.pi * (hi - lo) if x > 0 else (1 / lo - 1 / hi) / (2 * np.pi)
        assert abs(np.exp(-area / width) / mine - 1) < 1e-6, ('limit', r, x, np.exp(-area / width), mine)

    rows, arithmetic = [], 0.0
    for (t, v), j in zip(loaded, got['jobs']):
        w = 2 * np.pi * F0 * t
        again = [worst(j[k], w, v) for k in ('start', 'end')]
        arithmetic = max(arithmetic, abs(again[0] - j['before']), abs(again[1] - j['after']))
        assert j['after'] <= j['before'], 'the search made a circuit worse'
        rows.append((again[0], again[1], search(j['start'], w, v)))
    assert arithmetic < 1e-9, arithmetic
    table = 20 * np.log10(np.array(rows)).reshape(LOADS, len(WIDTHS), 3)
    for k, width in enumerate(WIDTHS):
        start, mine, scipy = np.median(table[:, k], axis=0)
        print(f'band {width:.0%}: largest S11, median of {LOADS} loads: one frequency {start:.1f} dB, whole band {mine:.1f} dB, SciPy {scipy:.1f} dB')
        assert mine < start - 3 and mine < scipy + .5
    far = table[:, :, 1] - table[:, :, 2]
    print(f'against SciPy, case by case: within 1 dB {np.mean(np.abs(far) < 1):.0%}, better {np.mean(far < -1):.0%}, worse {np.mean(far > 1):.0%}')
    assert np.mean(far > 1) <= .1
    print(f'largest difference from the chain matrices {arithmetic:.1e}')


if __name__ == '__main__':
    main()
