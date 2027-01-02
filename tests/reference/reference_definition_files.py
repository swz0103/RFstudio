"""What the files say that stand for the standards, on the measured 40 GHz coaxial kit (Hatab et al., `srm_coax.py`).

- Points of a definition left out, evenly and with equal steps per decade: where the phase of the full file turns by half a turn or more
  between two points that are left, the program may not fill in a value; where it turns less, it has to, and come close to the full file.
  The truth is the phase of the full file, unwrapped by NumPy. A step of 1 to 1.5 turns in an even list looks like a short one, for
  anybody: those cases are counted and shown, not hidden.
- The load taken as ideal: the change of the result against |1 - G²| times the reflection of the load (U. Stumper, Adv. Radio Sci. 1,
  2003, 10.5194/ars-1-1-2003, eqs. 18 and 20), and whether the range of errors with that reflection as its tolerance holds the error."""
import json
import os
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from srm_coax import RAW, archive, definitions

ROOT = Path(__file__).resolve().parents[2]
JS = r"""
const { runCalibration } = require('./build/packages/calibration/workflow'), { errorRange } = require('./build/packages/calibration/error-range');
const jobs = JSON.parse(require('node:fs').readFileSync(0, 'utf8')); let id = 0;
const one = ([f, v]) => ({ ports: [0], network: { ports: 1, waveDef: 'power', sourceId: 'n' + id++, z0: [{ re: 50, im: 0 }], freqHz: Float64Array.from(f), data: Float64Array.from(v), mask: new Uint8Array(f.length).fill(1) } });
(async () => {
  const out = [];
  for (const q of jobs) {
    const job = { method: 'sol', dut: one(q.dut), measured: Object.fromEntries(Object.entries(q.read).map(([k, v]) => [k, one(v)])),
      definitions: { thru: { kind: 'ideal' }, ...Object.fromEntries(['short', 'open', 'load'].map(k => [k, q.known[k] ? { kind: 'file', picks: [one(q.known[k])] } : { kind: 'ideal' }])) } };
    const o = await runCalibration(job); out.push({ hz: o.rows.map(r => r.hz), s: o.rows.map(r => r.s ? [r.s[0][0].re, r.s[0][0].im] : null), why: o.rows.map(r => r.reason ?? null), between: o.between ?? 0, bridged: o.bridged,
      radius: q.reflection && (await errorRange(job, o, 1e-4, { reflection: q.reflection })).radius(1e-4).map(m => m[0][0]) });
  }
  process.stdout.write(JSON.stringify(out));
})();
"""
run = lambda jobs: json.loads(subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps(jobs), capture_output=True, text=True, check=True).stdout)
net = lambda f, v: [f.tolist(), np.stack([v.real, v.imag], -1).ravel().tolist()]
value = lambda s: np.array([complex(*v) if v else np.nan for v in s])
defined = {k: (n.f[n.f > 0], n.s[n.f > 0, 0, 0]) for k, n in definitions().items() if k in ('short', 'open', 'match', 'mismatch', 'offsetshort')}

# 1. The device is read as what it is, and the first standard as the full file says: a right definition gives the device back.
cases, jobs = [], []
for name in ('short', 'open', 'offsetshort'):
    f, s = defined[name]
    turns = np.unwrap(np.angle(s)) / 2 / np.pi
    lists = [('every %d' % m, np.arange(0, len(f), m)) for m in (2, 4, 8, 16, 24, 32, 40, 48, 64)]
    lists += [('%d per decade' % m, np.unique([abs(f - x).argmin() for x in np.geomspace(f[0], f[-1], int(m * np.log10(f[-1] / f[0])) + 1)])) for m in (3, 5, 10, 20)]
    for what, k in lists:
        at = (f >= f[k[0]]) & (f <= f[k[-1]])
        rest, truth = f[at], s[at]
        cases.append((name, what, f[k], abs(np.diff(turns[k])), truth))
        device = net(rest, np.full(len(rest), .5 + 0j))
        # The third standard is the opposite of the first and known at every point, so the three are never close to each other.
        jobs.append(dict(dut=device, read=dict(short=net(rest, truth), open=net(rest, -truth), load=net(rest, np.zeros(len(rest)) + 0j)), known=dict(short=net(f[k], s[k]), open=net(rest, -truth))))
seen = dict(wrong_refused=0, wrong_filled=0, right_refused=0, right_filled=0)
worst = 0
for (name, what, own, steps, truth), r in zip(cases, run(jobs)):
    hz, got = np.array(r['hz']), value(r['s'])
    inside = ~np.isin(hz, own)
    step = steps[np.clip(np.searchsorted(own, hz) - 1, 0, len(steps) - 1)]
    lost, wide = np.isnan(got), step >= .5
    assert not lost[~inside].any(), (name, what, 'a point of the file itself was lost')
    assert {w for w, q in zip(r['why'], lost) if q} <= {'已知值的檔案點太疏，相位轉了幾圈分不出來'}, set(r['why'])
    assert r['between'] == np.sum(inside & ~lost)
    even = what.startswith('every')
    hidden = wide & ~lost & inside
    if hidden.any():
        assert even and (1 <= steps.max() < 1.5 or 2 <= steps.max() < 2.5 or steps.min() > .97), (name, what, steps.min(), steps.max())
        print(f'  {name}, {what}: steps of {steps.min():.2f} to {steps.max():.2f} turns look like short ones; the page names {.25e12 / r["bridged"]:.0f} ps')
    fine = inside & ~wide
    if (fine & ~lost).any():
        worst = max(worst, np.nanmax(abs(got[fine] - .5)))
    for key, sel in dict(wrong_refused=wide & lost, wrong_filled=hidden, right_refused=fine & lost, right_filled=fine & ~lost).items():
        seen[key] += int(np.sum(sel))
print(f'{len(cases)} lists with points left out: {seen}; where filled in below half a turn the device is off by {worst:.4f} at most')
assert seen['right_refused'] == 0 and seen['wrong_refused'] > 500 and worst < .04

# 2. The load taken as ideal.
f = None
raw = {k: archive(k) for k in RAW if k != 'thru' and k.endswith('_p1')}
for n in [q for s, _ in raw.values() for q in s]:
    f = n.f if f is None else np.intersect1d(f, n.f)
for v in defined.values():
    f = np.intersect1d(f, v[0])
f = f[(f >= 1e8) & (f <= 40e9)]
known = {k: v[1][np.searchsorted(v[0], f)] for k, v in defined.items()}
read = {k[:-3]: np.mean([n.s[np.searchsorted(n.f, f), 0, 0] for n in s], axis=0) for k, (s, _) in raw.items()}
load = known['match']
tolerance = float(abs(load).max())
make = lambda dut, ideal: dict(dut=net(f, read[dut]), read=dict(short=net(f, read['short']), open=net(f, read['open']), load=net(f, read['match'])),
                               known=dict(short=net(f, known['short']), open=net(f, known['open']), **({} if ideal else dict(load=net(f, load)))), **(dict(reflection=tolerance) if ideal else {}))
out = run([make(d, i) for d in ('mismatch', 'offsetshort') for i in (True, False)])
print(f'load of the kit: reflects up to {tolerance:.4f} ({20 * np.log10(tolerance):.1f} dB), {len(f)} points')
for name, ideal, right in zip(('mismatch', 'offsetshort'), out[::2], out[1::2]):
    a, b, g = value(ideal['s']), value(right['s']), known[name]
    change, rule, error, radius = abs(a - b), abs((1 - b ** 2) * load), abs(a - g), np.array(ideal['radius'])
    held = np.mean(error <= radius)
    print(f'  {name}: error {error.max():.4f} with an ideal load, {abs(b - g).max():.4f} with its file; change {change.max():.4f}, the rule says {rule.max():.4f}; range ±{np.median(radius):.3f}, holds at {100 * held:.0f} %')
    assert held > .95 and (name == 'offsetshort' or abs(change - rule).max() < .003)
print('OK')
