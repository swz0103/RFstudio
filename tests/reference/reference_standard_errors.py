"""What becomes of a result when the standards of TRL, LRM and LRRM are not ideal, and what weak transmission costs.

1. The equations of U. Stumper, Adv. Radio Sci. 3, 2005, pp. 51-58, 10.5194/ars-3-51-2005, eqs. 45-49 (thru of no length, reciprocal standards),
   written out in NumPy, against the range of the product, which moves the standards in its own solver. Real error boxes, 20 to 160 degrees.
2. Made-up instruments, standards and devices, all known exactly: how often the true value lies in the 95 % range. Every connection is a small
   two-port of its own. The reading side is NumPy alone. Also without telling the product of the standards, as it was before. For LRM and LRRM what a
   connection does turns slowly over the sweep, as a real one does: the load is found from the whole sweep, where errors without any order average out.
3. Measured lines (TU Graz, two substrates to 150 GHz): TRL with every two of six lines against the calibration with all six. The tolerance is what the six
   lines tell. The calibration with all lines is not free of errors either, but has far smaller ones.
4. Raw readings of a coaxial kit to 40 GHz (Hatab et al., the files of SRM): two pieces that do not touch let nothing through, so the truth is zero.
   One sweep of each standard tells the noise.

What was measured is asserted with room for other random numbers; SEED changes them."""
import itertools, json, os, subprocess, sys
from functools import reduce
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[2]
REACH = np.sqrt(np.log(20))
rng = np.random.default_rng(int(os.environ.get('SEED', '5')))
flat = lambda s: np.stack([np.real(s), np.imag(s)], -1).ravel().tolist()
cplx = lambda v: (lambda a: (a[..., 0::2] + 1j * a[..., 1::2]).reshape(len(v), 2, 2))(np.array(v, float))


def run(jobs):
    done = subprocess.run(['node', 'tests/reference/standard_errors_bridge.cjs'], cwd=ROOT, input=json.dumps(dict(jobs=jobs)), text=True, capture_output=True)
    assert done.returncode == 0, done.stderr[-3000:]
    return json.loads(done.stdout)


def two(a, b, c, d):
    return np.stack([np.stack(np.broadcast_arrays(a, b), -1), np.stack(np.broadcast_arrays(c, d), -1)], -2)


def s2t(s):
    a, b, c, d = s[..., 0, 0], s[..., 0, 1], s[..., 1, 0], s[..., 1, 1]
    return two((b * c - a * d) / c, a / c, -d / c, 1 / c)


def t2s(t):
    a, b, c, d = t[..., 0, 0], t[..., 0, 1], t[..., 1, 0], t[..., 1, 1]
    return two(b / d, a - b * c / d, 1 / d, -c / d)


casc = lambda *s: t2s(reduce(lambda a, b: a @ b, [s2t(q) for q in s]))
behind = lambda q, g: q[:, 0, 0] + q[:, 0, 1] * q[:, 1, 0] * g / (1 - q[:, 1, 1] * g)
# 20 to 160 degrees between thru and line.
n, DL = 57, 1e-3
f, deg = np.linspace(2e9, 16e9, n), np.linspace(20, 160, n)
beta = np.radians(deg) / DL
gamma, er = 10 * np.sqrt(f / 16e9) + 1j * beta, (299792458 * beta[0] / 2 / np.pi / f[0]) ** 2
w = 2 * np.pi * f
ph = lambda t, p=0: np.exp(-1j * w * t + 1j * p)
X = two(.12 * ph(4e-11, .3), .9 * ph(1e-10), .9 * ph(1e-10), .2 * ph(3e-11, 1))
Y = two(.15 * ph(2e-11, -1), .85 * ph(9e-11), .85 * ph(9e-11), .1 * ph(5e-11, 2))
one, two_ = (lambda g: behind(X, g)), (lambda g: behind(Y[:, ::-1, ::-1], g))
circ = lambda *s: (rng.normal(size=s) + 1j * rng.normal(size=s)) / np.sqrt(2)
G = -.97 * ph(1e-12)
DUT = [two(.05 * ph(1e-11), .7 * ph(3e-11), .7 * ph(3e-11), .05 * ph(1e-11, 1)),
       two(.4 * ph(2e-11), .6 * ph(3e-11, .5), .6 * ph(3e-11, .5), .5 * ph(1e-11, 2)),
       two(.9 * ph(2e-11, 2), .1 * ph(3e-11), .1 * ph(3e-11), .85 * ph(3e-11, 1))]


def noisy(m, repeat):
    if m.ndim == 1:
        return m + repeat * circ(*m.shape)
    size, i = abs(m) * repeat, np.arange(2)
    size[:, i, i] = repeat
    return m + size * circ(*m.shape)


reading = lambda s, repeat: flat(noisy(casc(X, s, Y), repeat))


def line(l, r=0):
    """A line whose impedance is off by 2 r as a part."""
    e = np.exp(-gamma * l)
    d = 1 - r * r * e * e
    return two(r * (1 - e * e) / d, e * (1 - r * r) / d, e * (1 - r * r) / d, r * (1 - e * e) / d)


slow = lambda: circ(1) * ph(rng.uniform(-1, 1) * 1e-11)


def contact(size, draw=lambda: circ(n)):
    """A connection: two of them give a line reflections and transmissions that are `size` off, as rms."""
    a, t, b = (size / np.sqrt(2) * draw() for _ in range(3))
    return two(a, 1 + t, 1 + t, b)


def lines_job(lengths, repeat, tolerance, ohms=0, size=0):
    r, wrap = ohms * rng.uniform(-1, 1) / 2, (lambda s: casc(contact(size), s, contact(size))) if size else (lambda s: s)
    g = [behind(contact(size), G) if size else G for _ in range(2)]
    return dict(f=f.tolist(), er=er, kind='short', lines=[dict(length=l, s=reading(wrap(line(l, r)), repeat)) for l in lengths],
                reflect=[flat(noisy(one(g[0]), repeat)), flat(noisy(two_(g[1]), repeat))], duts=[reading(d, repeat) for d in DUT], repeat=repeat, tolerance=tolerance)


def boards_job(method, repeat, tolerance, ohms=0, size=0):
    ohm, norm = 50 * (1 + ohms * rng.uniform(-1, 1)), lambda z: (z - 1) / (z + 1)
    kinds = dict(short=norm(1j * w * 1e-11 / 50), load=norm((ohm + 1j * w * 3e-11) / 50), **({'open': -norm(1j * w * 8e-15 * 50)} if method == 'lrrm' else {}))
    # A load reflects as much more as stated; the other boards have their connection.
    off = lambda k, g: g + size * slow() if k == 'load' else behind(contact(size, slow), g)
    return dict(f=f.tolist(), method=method, thru=reading(casc(contact(size, slow), contact(size, slow)), repeat), loadOhms=50, repeat=repeat, tolerance=tolerance,
                measured={k: [flat(noisy(at(off(k, g)), repeat)) for at in (one, two_)] for k, g in kinds.items()}, duts=[reading(d, repeat) for d in DUT])


def stumper(s, l, g, rho, rows):
    """Mean squares of dS11, dS22 and dS21 for independent deviations of size rho, from the equations."""
    a, b, c, d = s[:, 0, 0], s[:, 0, 1], s[:, 1, 0], s[:, 1, 1]
    p, D = b * c, 1 - l * l
    thru, ln = (g * g + l * l) / (2 * D * g), (g * g + 1) / (2 * D * g)
    ref = lambda x: (x / 2 / g, rho * np.sqrt(1 + abs(g) ** 4 + 4 * abs(g) ** 2))
    own = lambda x: sum(abs(v) ** 2 for v in ((l * l - p) / D - x * thru, x * thru - x * x / D, x, -(1 - p) / D + x * ln, -x * ln + x * x / D)) * rho ** 2 + abs(ref(x)[0] * ref(x)[1]) ** 2
    through = abs(c) ** 2 * (2 * abs(a / D) ** 2 + 2 * abs(d / D) ** 2 + 1) * rho ** 2
    return own(a), own(d), through


def main():
    report = {}
    # 1. The equations.
    clean = lines_job([0, DL], 0, {})
    l, s = np.exp(-gamma * DL), DUT
    gap = 0
    for tolerance in (dict(reflection=.01), dict(ohms=.02)):
        for o, d in zip(run([dict(clean, repeat=1e-8, tolerance=tolerance)]), s):
            got = np.array(o['radius']).reshape(n, 2, 2)
            if 'ohms' in tolerance:
                r, p = .02 / 2 / np.sqrt(3), d[:, 0, 1] * d[:, 1, 0]
                want = [r * abs(1 - p - d[:, 0, 0] ** 2), r * abs(1 - p - d[:, 1, 1] ** 2), r * abs(d[:, 1, 0] * (d[:, 0, 0] + d[:, 1, 1]))]
            else:
                want = np.sqrt(stumper(d, l, G, .01, n))
            for v, (i, j) in zip(want, ((0, 0), (1, 1), (1, 0))):
                gap = max(gap, float(abs(got[:, i, j] / REACH / v - 1).max()))
    report['largest difference from the equations'] = gap
    assert gap < 1e-3, gap

    # 2. Known answers.
    def inside(out, truth):
        held = np.array([abs(cplx(o['s']) - t) <= np.array(o['radius']).reshape(n, 2, 2) for o, t in zip(out, truth)])
        return dict(all=float(held.mean()), **{f'{a} to {b} degrees': float(held[:, (deg >= a) & (deg <= b)].mean()) for a, b in ((20, 40), (40, 140), (140, 160))})
    TIMES, stated = int(os.environ.get('TIMES', '12')), dict(reflection=.005, ohms=.02)
    cases = {'TRL': lambda t: lines_job([0, DL], 1e-3, t, .02, .005), 'multiline TRL, 4 lines': lambda t: lines_job([0, DL, 2.7 * DL, 5 * DL], 1e-3, t, 0, .005),
             'LRM': lambda t: boards_job('lrm', 1e-3, t, .02, .005), 'LRRM': lambda t: boards_job('lrrm', 1e-3, t, .02, .005)}
    for name, make in cases.items():
        many, boards = 'lines' in name, 'LR' in name and 'TRL' not in name
        jobs = [make({} if many else stated) for _ in range(TIMES)]
        report[name] = inside(run(jobs), DUT * TIMES)
        if not many:
            report[name]['not told'] = inside(run([dict(j, tolerance={}) for j in jobs]), DUT * TIMES)['all']
            assert report[name]['not told'] < .6, report[name]
        # Errors that turn slowly leave one sweep of LRM with few independent points, so that its share scatters more.
        worst = min(v for k, v in report[name].items() if 'degrees' in k)
        assert report[name]['all'] > (.86 if boards else .92) and worst > (.8 if boards else .9), (name, report[name])

    # 3. Two measured lines against six.
    from line_sets import GRAZ_LENGTHS, graz
    for name, hz, lines, reflect in graz():
        k = np.unique(np.linspace(0, len(hz) - 1, 40).astype(int))
        base = dict(f=hz[k].tolist(), er=5., kind='short', reflect=[flat(reflect[k, 0, 0]), flat(reflect[k, 1, 1])], repeat=1e-3)
        read, every = [flat(s[k]) for s in lines], range(len(lines))
        job = lambda which, duts, **more: dict(base, lines=[dict(length=GRAZ_LENGTHS[i], s=read[i]) for i in which], duts=duts, **more)
        # A line may not be its own device, so the last digit is another one.
        whole = run([job(every, [flat(s[k] * (1 + 1e-15)) for s in lines])])
        truth, g, own, told = [cplx(o['s']) for o in whole], cplx([v + v + v + v for v in whole[0]['gamma']])[:, 0, 0], whole[0]['lengths'], whole[0]['told']['lines']
        tally = {'told': [], 'not told': []}
        for a, b in itertools.combinations(every, 2):
            clear, rest = abs(np.sin(g.imag * (own[b] - own[a]))) > np.sin(np.pi / 9), [i for i in every if i not in (a, b)]
            turn = np.exp(g * (own[a] - own[0]))[:, None, None]
            for what, tolerance in (('told', dict(reflection=told)), ('not told', {})):
                for i, o in zip(rest, run([job((a, b), [read[i] for i in rest], tolerance=tolerance)])):
                    radius = np.array([r or [np.inf] * 4 for r in o['radius']]).reshape(-1, 2, 2)
                    tally[what].append((abs(cplx(o['s']) - truth[i] * turn) <= radius)[clear].ravel())
        report[name] = dict(rms_reflection=told, **{k: float(np.concatenate(v).mean()) for k, v in tally.items()})
        assert report[name]['told'] > .85 and report[name]['not told'] < .4, report[name]

    # 4. Nothing let through.
    from srm_coax import RAW, archive, definitions
    raw, known = {k: archive(k)[0] for k in RAW}, definitions()
    hz = reduce(np.intersect1d, [v[0].f for v in raw.values()] + [v.f for v in known.values()])
    hz = hz[(hz >= 1e8) & (hz <= 40e9)]
    at = lambda q: q.s[np.searchsorted(q.f, hz)]
    kinds = dict(short='short', open='open', load='match')
    sweep = lambda name, port: dict(s=flat(at(raw[f'{name}_p{port + 1}'][0])), port=port)
    alone = lambda v: flat(np.array(v['s']).reshape(-1, 4, 2)[:, 3 * v['port']] @ np.array([1, 1j]))
    def solt(files, device):
        return dict(f=hz.tolist(), method='solt', thru=flat(at(raw['thru'][0])), measured={k: [(lambda v: v if files else alone(v))(sweep(m, p)) for p in (0, 1)] for k, m in kinds.items()},
                    known=dict(thru=flat(at(known['thru'])), **{k: flat(at(known[m])[:, 0, 0]) for k, m in kinds.items()}), duts=device, repeat=1e-3)
    pieces = [flat(at(q)) for k in ('mismatch_p1', 'mismatch_p2', 'offsetshort_p1', 'offsetshort_p2') for q in raw[k][:3]]
    hold = {}
    for what, files in (('two-port files', True), ('one-port files', False)):
        out = run([solt(files, pieces)])
        s, radius = np.array([cplx(o['s']) for o in out]), np.array([o['radius'] for o in out]).reshape(len(out), -1, 2, 2)
        weak = [(0, 1), (1, 0)]
        hold[what] = float(np.mean([abs(s[:, :, i, j]) <= radius[:, :, i, j] for i, j in weak]))
        hold['noise, ' + what] = out[0]['told'].get('noise')
        hold['usual radius, ' + what] = float(np.median([radius[:, :, i, j] for i, j in weak]))
    report['coax, nothing let through'] = hold
    assert hold['two-port files'] > .9 and hold['one-port files'] < .1, hold
    print(json.dumps(report, indent=1))


if __name__ == '__main__':
    main()
