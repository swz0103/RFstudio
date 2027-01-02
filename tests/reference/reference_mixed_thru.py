"""Four ports joined by thrus of which some are known and some only reciprocal, without files of the switch terms.

NO PUBLIC RAW CALIBRATION OF A FOUR-PORT ANALYSER EXISTS. What is real here: the error boxes and switch terms of two ports (raw 40 GHz
coaxial readings of Hatab et al.) and a measured four-port device (TE backplane, 27 inch). What is made up: that one analyser has four such
ports (3 and 4 are 1 and 2 behind 11 and 17 ps more of cable), how the four-port device reads on it, and the errors of connection.
A second device is a simulated board (the 3 x wide coupled line in the examples of scikit-rf).

- Exact readings: does every way to join four ports give the device back? The readings come from a wave model in NumPy.
- Readings with errors of 0.003: the same answer as scikit-rf's SOLT and UnknownThru for each pair, joined here in NumPy?
- What is it worth: the error of the device with three known thrus, with two known and one unknown, and with three unknown ones
  with and without the files of the switch terms.
- What is said about it: which thru does not fit, and how far the two directions are apart when nothing tells the switch terms."""
import hashlib
import itertools
import json
import os
import subprocess
import sys
import tempfile
import warnings
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.calibration import SOLT, UnknownThru
from srm_coax import REV, archive, definitions

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from public_data import urlopen

ROOT = Path(__file__).resolve().parents[2]
EXACT, SAME, DRAWS, NOISE = 1e-9, 1e-9, 12, 0.003
DEVICES = {
    'backplane': ('https://raw.githubusercontent.com/savob/statopt-python/1cf410350d1c57b4a785bbcade99bc0e51e074a6/channels/TEC_Whisper27in_THRU_G14G15_07202016.s4p', 'ee8327b857fae150a91c11d6045de20b6c8d7348'),
    'board': ('https://raw.githubusercontent.com/scikit-rf/scikit-rf/bae3832d6b31a3da8bb7320656670517dcc2edc6/doc/source/examples/networktheory/ieeep370deembedding/diff_dut.s4p', '1704a03508f8e391ccf87c60bf0d8b9ded83205a')}
JS = r"""
const { runCalibration, spareByThru } = require('./build/packages/calibration/workflow');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }, made = new Map();
const net = (ports, v) => ({ sourceId: 'n' + made.size, ports, waveDef: 'power', z0: Array(ports).fill(fifty), freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(ports * ports * x.f.length).fill(1) });
const pick = (ports, name) => { if (!made.has(name)) made.set(name, net(ports, x.nets[name])); return { ports: Array.from({ length: ports }, (_, p) => p), network: made.get(name) }; };
(async () => {
  const out = [];
  for (const q of x.jobs) {
    const file = (ports, n) => ({ kind: 'file', picks: [pick(ports, n)] }), flat = z => [z.re, z.im];
    const job = { method: 'solt', dut: pick(4, q.dut), thru: q.thru.map(n => pick(2, n)), joins: q.joins, ...(q.switches ? { switches: q.switches.map(n => pick(1, n)) } : {}),
      measured: Object.fromEntries(Object.entries(q.measured).map(([k, v]) => [k, v.map(n => pick(1, n))])), definitions: { short: file(1, 'short'), open: file(1, 'open'), load: file(1, 'load'), thru: q.known ? file(2, q.known) : { kind: 'unknown' } } };
    const o = await runCalibration(job);
    out.push({ s: o.rows.map(r => { if (!r.s) throw Error(r.reason); return r.s.flat().flatMap(flat); }), untold: o.untold ?? [], most: o.thruSwitch ?? null, loads: o.loads ?? [], switching: o.switching ?? null, thrus: spareByThru(o), seconds: (o.thruSigns ?? []).map(t => t.seconds) });
  }
  process.stdout.write(JSON.stringify(out));
})();
"""
raw, defined = {n: archive(n) for n in ('thru', *(k + p for k in ('short', 'open', 'match') for p in ('_p1', '_p2')))}, definitions()
f = raw['thru'][0][0].f
for nets in [s for s, _ in raw.values()] + [[defined[k] for k in ('thru', 'short', 'open', 'match')]]:
    for n in nets:
        f = np.intersect1d(f, n.f)
f = f[(f >= 1e8) & (f <= 40e9)][::4]
mean = lambda nets: np.mean([n.s[np.searchsorted(n.f, f)] for n in nets], axis=0)
count, w = len(f), 2 * np.pi * f
assert count >= 90, count
KNOWN = {'short': 'short', 'open': 'open', 'load': 'match'}
given = {k: mean([defined[n]])[:, 0, 0] for k, n in KNOWN.items()}
flush = mean([defined['thru']])
turn = lambda ps: np.exp(-1j * w * ps * 1e-12)


def one_port(read, refl):
    """Directivity, source match and tracking from three readings."""
    m, g = np.stack(read, -1), np.stack(refl, -1)
    x = np.linalg.solve(np.stack([np.ones_like(m), g, m * g], -1), m[..., None])[..., 0]
    return x[:, 0], x[:, 2], x[:, 1] + x[:, 0] * x[:, 2]


# The two real ports. Their switch terms were measured with the thru: a2/b2 while port 1 sends, then a1/b1.
BOX = [one_port([mean(raw[n + p][0])[:, k, k] for n in KNOWN.values()], list(given.values())) for k, p in enumerate(('_p1', '_p2'))]
sw = mean(raw['thru'][1])
ENDS = [sw[:, 0, 1], sw[:, 1, 0]]
# More cable in front of a port turns its source match and tracking. The tracking is split evenly between the two ways.
ANALYSER = []
for port, ps in ((0, 0), (1, 0), (0, 11), (1, 17)):
    d, s, t = BOX[port]
    c = turn(2 * ps)
    ANALYSER.append((d, s * c, t * c, np.sqrt(abs(t)) * np.exp(.5j * np.unwrap(np.angle(t * c))), ENDS[port]))


def readings(S, ports):
    """What the analyser shows for a device between these ports: waves b = S a at the device, and every port that does not send reflects."""
    n = len(ports)
    d, s, t, x, g = (np.stack([ANALYSER[p][k] for p in ports], -1) for k in range(5))
    inner = np.linalg.solve(np.eye(n) - S * s[:, None, :], S)
    m = d[:, :, None] * np.eye(n) + x[:, :, None] * inner * (t / x)[:, None, :]
    out = np.zeros_like(m)
    for j in range(n):
        idle = g.copy()
        idle[:, j] = 0
        out[:, :, j] = np.linalg.solve(np.eye(n) - m * idle[:, None, :], m[:, :, j][..., None])[..., 0]
    return out


rng = np.random.default_rng(20)
error = lambda size: size * (rng.normal(size=count) + 1j * rng.normal(size=count)) / np.sqrt(2)


def connect(T, size):
    """A thru that was connected with an error: its ends reflect a little, and both directions change alike."""
    T, h = T.copy(), error(size)
    T[:, 0, 0] += error(size)
    T[:, 1, 1] += error(size)
    T[:, 0, 1] *= 1 + h
    T[:, 1, 0] *= 1 + h
    return T


flat = lambda a: np.stack([np.real(a), np.imag(a)], -1).ravel().tolist()
nets, jobs, wanted = {**{k: flat(v) for k, v in given.items()}, 'flush': flat(flush)}, [], []
truth = {}
with tempfile.TemporaryDirectory() as tmp:
    for name, (url, blob) in DEVICES.items():
        with urlopen(url, timeout=120) as response:
            data = response.read(64 * 1024 * 1024)
        assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
        (Path(tmp) / (name + '.s4p')).write_bytes(data)
        n = rf.Network(str(Path(tmp) / (name + '.s4p')))
        # Where a file ends lower, its band is stretched over the one of the boxes: only the numbers matter here.
        truth[name] = n.s[np.array([np.argmin(abs(n.f / n.f[-1] - v / f[-1])) for v in f])]
        nets[name] = flat(readings(truth[name], [0, 1, 2, 3]))
# An unknown thru that is no good one: it reflects differently at its two ends and has losses.
BENT = np.zeros((count, 2, 2), complex)
BENT[:, 0, 0], BENT[:, 1, 1], BENT[:, 0, 1] = .08 * turn(9), .06 * turn(4), .93 * turn(31)
BENT[:, 1, 0] = BENT[:, 0, 1]
PAIRS = list(itertools.combinations(range(4), 2))


def spans(pairs):
    group = list(range(4))
    for a, b in pairs:
        group = [group[a] if g == group[b] else g for g in group]
    return len(set(group)) == 1


TREES = [t for t in itertools.combinations(PAIRS, 3) if spans(t)]
assert len(TREES) == 16  # Cayley: 4^2


def standards(size):
    """One set of connections, as files: three reflections at each port, and a thru of either kind between every two."""
    tag = len(nets)
    got = dict(measured={k: [] for k in given}, flush={}, bent={}, switches=[], raw={})
    def put(key, value):
        name = f'{key}{tag}'
        nets[name] = flat(value)
        got['raw'][name] = value
        return name
    for p in range(4):
        d, s, t, _, g = ANALYSER[p]
        for k, v in given.items():
            z = v + error(size)
            got['measured'][k].append(put(f'{k}-{p}-', d + t * z / (1 - s * z)))
        got['switches'].append(put(f'switch-{p}-', g + error(size)))
    for a, b in PAIRS:
        got['flush'][a, b] = put(f'flush-{a}{b}-', readings(connect(flush, size), [a, b]))
        got['bent'][a, b] = put(f'bent-{a}{b}-', readings(connect(BENT, size), [a, b]))
    return got


def ask(what, dut, got, tree, loose, files=False, known='flush', swap=None):
    """`loose`: pairs whose thru is the unknown one."""
    jobs.append(dict(dut=dut, measured=got['measured'], known=None if len(loose) == 3 else known, joins=[dict(ports=p, **({'unknown': True} if p in loose else {})) for p in tree],
                     thru=[(swap or {}).get(p) or got['bent' if p in loose else 'flush'][p] for p in tree], **({'switches': got['switches']} if files else {})))
    wanted.append(what)


exact = standards(0)
for dut in DEVICES:
    for tree in TREES:
        for size in range(4):
            for loose in itertools.combinations(tree, size):
                covered = {p for q in tree if q not in loose for p in q}
                if len(covered) == 4:
                    ask(('exact', dut, tree, loose), dut, exact, tree, loose)
                else:
                    ask(('exact with files', dut, tree, loose), dut, exact, tree, loose, files=True)
STAR, HALVES = ((0, 1), (0, 2), (0, 3)), ((0, 1), (2, 3), (0, 2))
sets = [standards(NOISE) for _ in range(DRAWS)]
WAYS = {'three known': (STAR, (), False), 'three unknown, files of the switch terms': (STAR, STAR, True), 'three unknown, no files': (STAR, STAR, False),
        'two known, one unknown, no files': (HALVES, HALVES[2:], False), 'one known, two unknown, no files': (STAR, STAR[1:], False), 'one known, two unknown, files': (STAR, STAR[1:], True)}
for (k, got), (way, (tree, loose, files)), dut in itertools.product(enumerate(sets), WAYS.items(), DEVICES):
    ask((way, dut, k), dut, got, tree, loose, files)
# One thru that is not what it is said to be: 0.2 ps longer, and a file that was turned round.
late = flush.copy()
late[:, 0, 1] *= turn(.2)
late[:, 1, 0] *= turn(.2)
# The definition of this thru is nearly the same both ways; to see a turned file the thru has to have two different ends.
uneven = connect(flush, 0)
uneven[:, 0, 0] += .03 * turn(5)
nets['uneven'] = flat(uneven)
for k, got in enumerate(sets):
    nets[f'late{k}'] = flat(readings(connect(late, NOISE / 10), [0, 2]))
    for p in STAR:
        nets[f'uneven{k}{p[1]}'] = flat(readings(connect(uneven, NOISE / 10), list(p)))
    nets[f'turned{k}'] = flat(readings(connect(uneven[:, ::-1, ::-1], NOISE / 10), [0, 2]))
    same = {p: f'uneven{k}{p[1]}' for p in STAR}
    ask(('0.2 ps longer', 'board', k), 'board', got, STAR, (), swap={(0, 2): f'late{k}'})
    ask(('even', 'board', k), 'board', got, STAR, (), known='uneven', swap=same)
    ask(('turned', 'board', k), 'board', got, STAR, (), known='uneven', swap={**same, (0, 2): f'turned{k}'})
answer = json.loads(subprocess.run(['node', '-e', JS], input=json.dumps(dict(f=f.tolist(), nets=nets, jobs=jobs)), capture_output=True, cwd=ROOT, text=True, check=True).stdout)
S = [(lambda a: (a[..., 0] + 1j * a[..., 1]))(np.array(q['s']).reshape(count, 4, 4, 2)) for q in answer]
report = dict(revision=REV, points=count, evidence='real error boxes of two ports, simulated four-port analyser')
off = {}
for what, job, q, s in zip(wanted, jobs, answer, S):
    if what[0].startswith('exact'):
        off[what[0]] = max(off.get(what[0], 0), float(abs(s - truth[job['dut']]).max()))
        assert abs(s - truth[job['dut']]).max() < EXACT, (what, abs(s - truth[job['dut']]).max())
        assert not q['untold'] and (not what[3] or q['switching']['spread'] < 1e-9), (what, q['switching'])
report['exact'] = dict(trees=len(TREES), jobs=sum(w[0].startswith('exact') for w in wanted), largest_error=off)


def network(s):
    return rf.Network(f=f, s=s, z0=50, f_unit='hz')


def other_program(got, dut):
    """Known thrus 1-2 and 3-4, unknown 1-3: SOLT and UnknownThru of scikit-rf for the pairs, joined by the relation u_i u_k = T_ik T_ki in NumPy."""
    def both(k, a, b):
        m = np.zeros((count, 2, 2), complex)
        m[:, 0, 0], m[:, 1, 1] = (got['raw'][got['measured'][k][p]] for p in (a, b))
        return network(m)
    ideal = lambda v: network(np.stack([np.stack([v, 0 * v], -1), np.stack([0 * v, v], -1)], -2))
    ideals, port, T, load = [ideal(v) for v in given.values()], {}, {}, {}
    def take(cal, a, b):
        cal.run()
        e = cal.coefs_12term
        for p, way, q in ((a, 'forward', b), (b, 'reverse', a)):
            port.setdefault(p, [e[f'{way} {k}'] for k in ('directivity', 'source match', 'reflection tracking')])
            load.setdefault(q, []).append(e[f'{way} load match'])
            T[q, p] = e[f'{way} transmission tracking']
        return cal
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        # 1-2 and 3-4. Their switch terms come out of the twelve terms.
        cal = {p: take(SOLT(measured=[both(k, *p) for k in given] + [network(got['raw'][got['flush'][p]])], ideals=ideals + [network(flush)]), *p) for p in HALVES[:2]}
        end = {q: network(np.reshape(cal[p].coefs_8term[f'{way} switch term'], (-1, 1, 1))) for p in HALVES[:2] for q, way in ((p[0], 'reverse'), (p[1], 'forward'))}
        m13 = network(got['raw'][got['bent'][0, 2]])
        take(UnknownThru(measured=[both(k, 0, 2) for k in given] + [m13], ideals=ideals + [network(BENT)], switch_terms=(end[2], end[0])), 0, 2)
    u = {p: port[p][2] + port[p][0] * (load[p][0] - port[p][1]) for p in range(4)}
    steps = {(0, 3): (0, 2, 3), (1, 2): (1, 0, 2), (1, 3): (1, 0, 2, 3)}
    for (a, b), way in steps.items():
        ahead = np.prod([T[q, p] for p, q in zip(way, way[1:])], axis=0)
        back = np.prod([T[p, q] for p, q in zip(way, way[1:])], axis=0)
        root = np.sqrt(u[a] * u[b] * ahead / back)
        near = ahead / np.prod([u[p] for p in way[1:-1]], axis=0)
        root = np.where(abs(root - near) < abs(root + near), root, -root)
        T[b, a], T[a, b] = root, u[a] * u[b] / root
    M = readings(truth[dut], [0, 1, 2, 3])
    A, B = np.zeros_like(M), np.zeros_like(M)
    for i, j in itertools.product(range(4), repeat=2):
        v = (M[:, i, i] - port[i][0]) / port[i][2] if i == j else M[:, i, j] / T[i, j]
        B[:, i, j], A[:, i, j] = v, 1 + port[i][1] * v if i == j else np.mean(load[i], 0) * v
    return B @ np.linalg.inv(A)


apart = 0
for what, job, s in zip(wanted, jobs, S):
    if what[0] == 'two known, one unknown, no files':
        apart = max(apart, float(abs(s - other_program(sets[what[2]], job['dut'])).max()))
report['against_scikit_rf'] = dict(cases=DRAWS * len(DEVICES), largest_difference=apart)
assert apart < SAME, apart
worth = {}
for way, dut in itertools.product(WAYS, DEVICES):
    all_ = [(s, q) for wh, s, q in zip(wanted, S, answer) if wh[:2] == (way, dut)]
    e = np.array([abs(s - truth[dut]) for s, _ in all_])
    worth.setdefault(way, {})[dut] = dict(rms=float(np.sqrt(np.mean(e ** 2))), worst=float(e.max()), **({'directions': float(np.median([q['switching']['spread'] for _, q in all_])), 'verdicts': [q['switching'].get('verdict') for _, q in all_], 'untold': all_[0][1]['untold']} if all_[0][1]['switching'] else {}))
report['worth'] = worth
for dut in DEVICES:
    best, mixed = worth['three known'][dut]['rms'], worth['two known, one unknown, no files'][dut]['rms']
    assert mixed < 1.1 * best, (dut, mixed, best)
    assert worth['three unknown, no files'][dut]['rms'] > 4 * mixed, dut
    assert worth['three unknown, no files'][dut]['untold'] == [0, 1, 2, 3] and worth['one known, two unknown, no files'][dut]['untold'] == [2, 3]
    # Right terms leave the two directions of the device closer together than none; that is what the page tells the user to look at.
    assert worth['two known, one unknown, no files'][dut]['directions'] < worth['three unknown, no files'][dut]['directions'] / 4, dut
    assert set(worth['two known, one unknown, no files'][dut]['verdicts']) == {'fine'}, dut
    assert 'fine' not in worth['one known, two unknown, no files'][dut]['verdicts'] + worth['three unknown, no files'][dut]['verdicts'], dut
by = {w: q for w, q in zip(wanted, answer)}
found = dict(late=[], turned=[])
for k in range(DRAWS):
    q = by['0.2 ps longer', 'board', k]
    worst = int(np.argmax([t['worst'] for t in q['thrus']]))
    found['late'].append([worst, q['thrus'][1]['worst'], q['thrus'][1]['seconds'] * 1e12])
    assert worst == 1 and abs(q['thrus'][1]['seconds'] * 1e12 + .2) < .02, q['thrus']
    even, q = by['even', 'board', k], by['turned', 'board', k]
    found['turned'].append([q['loads'][0]['thru'], even['loads'][0]['most'], q['loads'][0]['most'], q['thrus'][1]['worst']])
    assert q['loads'][0]['thru'] == 1 and q['loads'][0]['most'] > 2 * even['loads'][0]['most'], q['loads']
report['bad_thru_1_3'] = dict(found)
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'mixed-thru.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report))
