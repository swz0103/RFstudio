"""One four-port matrix from six two-port files, with the idle ports on known terminations (`joinPairs`).

The devices are a measured TE backplane and a simulated board, the terminations are the pieces of a real 40 GHz kit as their maker
defines them (load, 2:1 mismatch, open, short), each behind a little line. The six readings are made from them in NumPy, so the answer is known exactly.

- Exact readings: does the matrix come back, also with opens and shorts?
- Readings with errors of 0.003, loads and mismatches: the same as the published way? Tippet and Speciale (1982) bring every file to the
  impedance of the terminations, put the matrix together and go back. Here scikit-rf does that, with pseudo waves.
- What it is worth: the error if the terminations are taken for matched, and how far the files are apart that hold the same reflection."""
import hashlib
import itertools
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.network import renormalize_s
from srm_coax import REV, definitions

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from public_data import urlopen

ROOT = Path(__file__).resolve().parents[2]
NOISE, EXACT, SAME = 0.003, 1e-10, 1e-9
DEVICES = {
    'backplane': ('https://raw.githubusercontent.com/savob/statopt-python/1cf410350d1c57b4a785bbcade99bc0e51e074a6/channels/TEC_Whisper27in_THRU_G14G15_07202016.s4p', 'ee8327b857fae150a91c11d6045de20b6c8d7348'),
    'board': ('https://raw.githubusercontent.com/scikit-rf/scikit-rf/bae3832d6b31a3da8bb7320656670517dcc2edc6/doc/source/examples/networktheory/ieeep370deembedding/diff_dut.s4p', '1704a03508f8e391ccf87c60bf0d8b9ded83205a')}
JS = r"""
const { joinPairs } = require('./build/packages/calibration/pair-join'), x = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const c = ([re, im]) => ({ re, im }), flat = z => [z.re, z.im];
process.stdout.write(JSON.stringify(x.map(job => job.points.map(p => { const q = joinPairs(4, job.pairs.map((ports, k) => ({ ports, s: p.files[k].map(r => r.map(c)) })), p.ends.map(c)); return { s: q.s.map(r => r.map(flat)), spread: q.spread }; }))));
"""
defined = definitions()
f = defined['match'].f
f = f[(f >= 1e8) & (f <= 40e9)][::5]
w, count = 2 * np.pi * f, len(f)
take = lambda n: n.s[np.searchsorted(n.f, f), 0, 0]
behind = lambda ps: np.exp(-2j * w * ps * 1e-12)
ENDS = {name: np.stack([take(defined[piece]) * behind(ps) for ps in (0, 3, 5, 9)], -1) for name, piece in (('load', 'match'), ('mismatch', 'mismatch'), ('open', 'open'), ('short', 'short'))}
PAIRS = list(itertools.combinations(range(4), 2))
rng = np.random.default_rng(3)
truth = {}
with tempfile.TemporaryDirectory() as tmp:
    for name, (url, blob) in DEVICES.items():
        with urlopen(url, timeout=120) as response:
            data = response.read(64 * 1024 * 1024)
        assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
        (Path(tmp) / (name + '.s4p')).write_bytes(data)
        n = rf.Network(str(Path(tmp) / (name + '.s4p')))
        truth[name] = n.s[np.array([np.argmin(abs(n.f / n.f[-1] - v / f[-1])) for v in f])]


def read(S, G, size):
    """Six files: the two idle ports are closed by solving a = G b there."""
    out = {}
    for i, j in PAIRS:
        k = [p for p in range(4) if p not in (i, j)]
        part = lambda a, b: S[:, np.array(a)[:, None], np.array(b)]
        g = G[:, None, k]
        m = part([i, j], [i, j]) + (part([i, j], k) * g) @ np.linalg.solve(np.eye(2) - part(k, k) * g, part(k, [i, j]))
        out[i, j] = m + size * (rng.normal(size=m.shape) + 1j * rng.normal(size=m.shape)) / np.sqrt(2)
    return out


def published(files, G):
    """Every file at the impedance of the terminations, one matrix of them, and back to 50 ohms."""
    z = 50 * (1 + G) / (1 - G)
    whole, seen = np.zeros((count, 4, 4), complex), [[] for _ in range(4)]
    for (i, j), m in files.items():
        q = renormalize_s(m, 50, z[:, [i, j]], s_def='pseudo')
        whole[:, i, j], whole[:, j, i] = q[:, 0, 1], q[:, 1, 0]
        seen[i].append(q[:, 0, 0])
        seen[j].append(q[:, 1, 1])
    for p in range(4):
        whole[:, p, p] = np.mean(seen[p], 0)
    return renormalize_s(whole, z, 50, s_def='pseudo')


pairs = lambda a: np.stack([np.real(a), np.imag(a)], -1).tolist()
jobs, asked = [], []
for dut, (name, G) in itertools.product(DEVICES, ENDS.items()):
    exact, noisy = read(truth[dut], G, 0), read(truth[dut], G, NOISE)
    for way, files, ends in (('exact', exact, G), ('noisy', noisy, G), ('taken for matched', exact, 0 * G)):
        p = [pairs(files[q]) for q in PAIRS]
        e = pairs(ends)
        jobs.append(dict(pairs=PAIRS, points=[dict(files=[v[k] for v in p], ends=e[k]) for k in range(count)]))
        asked.append((way, dut, name, files, G))
answer = json.loads(subprocess.run(['node', '-e', JS], input=json.dumps(jobs), capture_output=True, cwd=ROOT, text=True, check=True).stdout)
report = dict(revision=REV, points=count, evidence='real terminations and devices, readings made from them', cases={})
for (way, dut, name, files, G), q in zip(asked, answer):
    s = np.array([p['s'] for p in q])
    s, spread = s[..., 0] + 1j * s[..., 1], np.array([p['spread'] for p in q])
    e = abs(s - truth[dut])
    row = dict(rms=float(np.sqrt(np.mean(e ** 2))), worst=float(e.max()), spread=float(spread.max()))
    if way == 'exact':
        assert e.max() < EXACT and spread.max() < EXACT, (dut, name, row)
    elif way == 'noisy' and name in ('load', 'mismatch'):
        row['from_published_way'] = float(abs(s - published(files, G)).max())
        assert row['from_published_way'] < SAME, (dut, name, row)
    report['cases'].setdefault(dut, {}).setdefault(name, {})[way] = row
for dut, c in report['cases'].items():
    for name, v in c.items():
        if name in ('load', 'mismatch'):
            # Weak terminations pass the noise on as it is, and wrong ones show in the spread once they matter more than it.
            assert v['noisy']['rms'] < 1.1 * NOISE, (dut, name, v)
            assert v['taken for matched']['spread'] > 3 * v['noisy']['spread'] or v['taken for matched']['rms'] < 3 * NOISE, (dut, name, v)
# Opens and shorts are exact too, but on the board they multiply the noise so much that the spread no longer tells it from a wrong termination.
assert report['cases']['board']['short']['noisy']['rms'] > 10 * NOISE
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'pair-join.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report))
