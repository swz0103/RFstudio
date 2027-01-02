"""Averaging one-port standards that were taken off and put on again (Khavkin and Holdengreber, 59 raw readings up to 20 GHz).

A short, an open and a load were read 19, 20 and 20 times on an analyzer without a calibration. Every trial draws a few readings
of each piece at random, gives their means to the product, and corrects devices whose reflections are known. What the other
readings of the same pieces say, all together, is the calibration to judge by. Questions:
- Does the product's mean and its scatter agree with NumPy, and the corrected device with a solution of the three equations?
- How much nearer does the result come with more readings?
- Does the 95 % circle hold what it should, when every piece has the scatter of its own few files? One stated repeatability for
  all pieces is put beside it.
The pieces count as ideal. What their real reflections are makes no difference here, as both calibrations assume the same."""
import hashlib
import io
import json
import os
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from public_data import urlopen

ROOT = Path(__file__).resolve().parents[2]
URL = 'https://zenodo.org/api/records/24820493/files/VNA_MST_scans_and_code.zip/content'
SHA256 = '273c7bf14538337967f4d2d319dabcef5aa73771c2b8533bb40da0fa7ba01980'
KINDS, IDEAL = ('SHORT', 'OPEN', 'LOAD'), np.array([-1, 1, 0.])
TRIALS, EVERY = 60, 8
SAME = 1e-10
JS = r"""
const { averaged, repeatsOf } = require('./build/packages/calibration/repeats'), { runCalibration } = require('./build/packages/calibration/workflow'), { errorRange } = require('./build/packages/calibration/error-range');
const x = JSON.parse(require('fs').readFileSync(0)), f = Float64Array.from(x.f), net = (v, id = 'device') => ({ ports: 1, z0: [{ re: 50, im: 0 }], waveDef: 'power', sourceId: id, freqHz: f, data: Float64Array.from(v), mask: new Uint8Array(f.length).fill(1) }), pick = n => ({ network: n, ports: [0] });
const ideal = { kind: 'ideal' }, files = Object.fromEntries(Object.entries(x.files).map(([k, v]) => [k, v.map((s, i) => net(s, k + i))]));
(async () => {
  const out = [];
  for (const t of x.trials) {
    const mean = Object.fromEntries(['SHORT', 'OPEN', 'LOAD'].map(k => [k, averaged(t.take[k].map(i => files[k][i]))])), plain = Object.fromEntries(Object.entries(mean).map(([k, n]) => [k, { ...n }]));
    const job = (m, d) => ({ method: 'sol', dut: pick(net(d)), measured: { short: pick(m.SHORT), open: pick(m.OPEN), load: pick(m.LOAD) }, definitions: { short: ideal, open: ideal, load: ideal, thru: ideal } }), devices = [];
    for (const d of t.devices) {
      const j = job(mean, d), o = await runCalibration(j), s = o.rows.map(r => [r.s[0][0].re, r.s[0][0].im]), own = t.ranges && (await errorRange(j, o, 1e-9)).radius(1e-9).map(r => r[0][0]), one = t.ranges && (await errorRange(job(plain, d), o, 1e-2 / Math.sqrt(t.take.SHORT.length))).radius(1e-2 / Math.sqrt(t.take.SHORT.length)).map(r => r[0][0]);
      devices.push({ s, own, one });
    }
    out.push({ devices, mean: out.length ? undefined : Object.fromEntries(Object.entries(mean).map(([k, n]) => [k, { data: [...n.data], spread: [...(repeatsOf(n)?.spread ?? [])] }])) });
  }
  process.stdout.write(JSON.stringify(out));
})();
"""

with urlopen(URL, timeout=120) as response:
    data = response.read()
assert hashlib.sha256(data).hexdigest() == SHA256, 'the archive has changed'
f, raw = None, {}
with zipfile.ZipFile(io.BytesIO(data)) as z:
    names = {n.replace('\\', '/').rsplit('/', 1)[-1]: n for n in z.namelist()}
    for kind in KINDS:
        scans = []
        for k in range(1, 21):
            name = names.get(f'{kind}_VIT{k}.S1P')
            if name is None:  # SHORT_VIT1 is not in the archive.
                continue
            a = np.array([[float(v) for v in line.split()] for line in z.read(name).decode('latin1').splitlines() if line.strip() and line.strip()[0] not in '!#'])[::EVERY]
            f = a[:, 0] if f is None else f
            assert np.array_equal(f, a[:, 0])
            scans.append(a[:, 1] + 1j * a[:, 2])
        raw[kind] = np.array(scans)
assert [len(raw[k]) for k in KINDS] == [19, 20, 20]


def solve(means):
    """Directivity e0, source match e1 and e2 = tracking - e0 e1 of m = e0 + e1 m g + e2 g."""
    m = np.stack(means, -1)
    a = np.stack([np.ones_like(m), m * IDEAL, np.broadcast_to(IDEAL, m.shape)], -1)
    return np.linalg.solve(a, m[..., None])[..., 0]


correct = lambda e, m: (m - e[:, 0]) / (e[:, 1] * m + e[:, 2])
seen = lambda e, g: (e[:, 0] + e[:, 2] * g) / (1 - e[:, 1] * g)
flat = lambda v: np.stack([v.real, v.imag], -1).ravel().tolist()
turn = np.exp(1j * np.arange(4) * np.pi / 2 + .4j)
GAMMAS = np.concatenate([[0], .33 * turn, .9 * turn])
rng = np.random.default_rng(1)
report = dict(points=len(f), to_hz=float(f[-1]), trials=TRIALS, readings={k: len(v) for k, v in raw.items()}, scatter_db={k: float(20 * np.log10(np.sqrt(np.mean(np.var(v, 0, ddof=1))))) for k, v in raw.items()}, by_readings={})
for count in (1, 2, 4, 8):
    trials, truth = [], []
    for _ in range(TRIALS):
        take = {k: rng.choice(len(raw[k]), count, False) for k in KINDS}
        rest = solve([np.delete(raw[k], take[k], 0).mean(0) for k in KINDS])
        # The ranges take longer, so every trial has one device and the devices take turns.
        g = GAMMAS[len(trials) % len(GAMMAS)]
        trials.append(dict(take={k: v.tolist() for k, v in take.items()}, devices=[flat(seen(rest, g))], ranges=count > 1))
        truth.append(g)
    done = subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps(dict(f=f.tolist(), files={k: [flat(s) for s in v] for k, v in raw.items()}, trials=trials)), text=True, capture_output=True)
    assert done.returncode == 0, done.stderr[-2000:]
    answer = json.loads(done.stdout)
    own = {k: raw[k][trials[0]['take'][k]] for k in KINDS}
    z = lambda v: np.array(v).reshape(-1, 2) @ [1, 1j]
    first = answer[0]['mean']
    arithmetic = max(float(abs(z(first[k]['data']) - own[k].mean(0)).max()) for k in KINDS)
    if count > 1:
        arithmetic = max(arithmetic, *(float(abs(np.array(first[k]['spread']) - np.var(own[k], 0, ddof=1)).max()) for k in KINDS))
    got = [z(a['devices'][0]['s']) for a in answer]
    here = [correct(solve([raw[k][t['take'][k]].mean(0) for k in KINDS]), z(t['devices'][0])) for t in trials]
    error = np.array([abs(s - g) for s, g in zip(got, truth)])
    row = report['by_readings'][count] = dict(rms_error=float(np.sqrt(np.mean(error ** 2))), median_over_frequency=float(np.median(np.sqrt(np.mean(error ** 2, 0)))), difference_from_numpy=max(arithmetic, max(float(abs(a - b).max()) for a, b in zip(got, here))))
    if count > 1:
        # The calibration to judge by rests on finitely many readings as well, which adds its own part.
        wider = np.sqrt(1 + count / (19 + 1 / 3 * 2 - count))
        for name, key in (('own_scatter', 'own'), ('one_stated_value_of_-40_dB', 'one')):
            row[f'inside_95_%_with_{name}'] = float(np.mean([e <= wider * np.array(a['devices'][0][key]) for e, a in zip(error, answer)]))
            row[f'median_radius_with_{name}'] = float(np.median([a['devices'][0][key] for a in answer]))
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'reconnections.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
by = report['by_readings']
assert max(r['difference_from_numpy'] for r in by.values()) < SAME, 'not the mean, its scatter or the correction that NumPy finds'
assert by[4]['rms_error'] < .5 * by[1]['rms_error'] and by[2]['rms_error'] < .75 * by[1]['rms_error'], 'averaging does not help as it did'
for n in (2, 4, 8):
    assert by[n]['inside_95_%_with_own_scatter'] > .9, f'the circle of {n} readings holds too little'
