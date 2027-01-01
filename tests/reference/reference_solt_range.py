"""The 95 % range of a SOLT calibration and its spare equation, on raw 40 GHz coaxial measurements (Hatab et al., the files of SRM).

- Is the arithmetic right? The spare equation is worked out again from the twelve terms of scikit-rf's SOLT.
- Does the range hold what it should? In every SOLT one true value is known: the spare equation has to give one. Two pieces that
  took no part in the calibration, a mismatch and an offset short, are compared with the definition of their manufacturer.
- Does the spare equation find mistakes? Three are made on purpose.
- Definition files on other frequencies: the frequencies of the readings are taken out of them, and the result has to stay.

The readings are sweeps without a new connection; -60 dB is what they repeat to. The lengths are taken as good to 0.02 mm, the
offset of the 2.4 mm kit in Jargon, Cho, Williams and Hale, 85th ARFTG (2015), 10.1109/ARFTG.2015.7162913, and the load and the ends of
the thru as known to -50 dB. Those two numbers are an assumption about this kit, not a statement of its manufacturer."""
import json
import subprocess
import warnings
from pathlib import Path

import numpy as np
import skrf as rf
from skrf.calibration import SOLT
from srm_coax import RAW, REV, archive, definitions

ROOT = Path(__file__).resolve().parents[2]
SAME = 1e-9  # between two programs
TOLERANCE = dict(lengthM=2e-5, reflection=10 ** (-50 / 20))
REPEAT = 1e-3
KEPT = {'mismatch': 0.01, 'offsetshort': 0.05}  # largest distance from the definition that is let through
FILLED = 2e-3  # largest change by definitions that were filled in between their points
JS = r"""
const { runCalibration, spareSummary } = require('./build/packages/calibration/workflow'), { errorRange } = require('./build/packages/calibration/error-range');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }, made = new Map();
const net = (ports, f, v) => ({ sourceId: 'n' + made.size, ports, waveDef: 'power', z0: Array(ports).fill(fifty), freqHz: Float64Array.from(f), data: Float64Array.from(v), mask: new Uint8Array(ports * ports * f.length).fill(1) });
const pick = (ports, name) => { if (!made.has(name)) made.set(name, net(ports, x.nets[name].f ?? x.f, x.nets[name].s)); return { ports: ports === 2 ? [0, 1] : [0], network: made.get(name) }; };
(async () => {
  const out = {};
  for (const [name, q] of Object.entries(x.jobs)) {
    const job = { method: 'solt', dut: pick(2, q.dut), thru: [pick(2, q.thru)], measured: Object.fromEntries(Object.entries(q.measured).map(([k, v]) => [k, v.map(n => pick(1, n))])),
      definitions: Object.fromEntries(Object.entries(q.definitions).map(([k, n]) => [k, n ? { kind: 'file', picks: [pick(k === 'thru' ? 2 : 1, n)] } : { kind: 'ideal' }])) };
    const o = await runCalibration(job), e = q.range && await errorRange(job, o, x.repeat, x.tolerance), flat = z => [z.re, z.im];
    out[name] = { hz: o.rows.map(r => r.hz), between: o.between, s: o.rows.map(r => r.s ? r.s.flat().flatMap(flat) : null), spare: o.spare[0].map(flat), summary: spareSummary(o), ...(e ? { radius: e.radius(x.repeat).map(m => m.flat()), room: e.spare(x.repeat).map(v => v[0]) } : {}) };
  }
  process.stdout.write(JSON.stringify(out));
})();
"""
raw, defined = {name: archive(name) for name in RAW}, definitions()
f = raw['thru'][0][0].f
for nets in [s for s, _ in raw.values()] + [list(defined.values())]:
    for n in nets:
        f = np.intersect1d(f, n.f)
        assert np.all(n.z0 == 50)
f = f[(f >= 1e8) & (f <= 40e9)]
take = lambda n: n.s[np.searchsorted(n.f, f)]
mean = lambda nets: np.mean([take(n) for n in nets], axis=0)
flat = lambda a: np.stack([np.real(a), np.imag(a)], -1).ravel().tolist()
count, w = len(f), 2 * np.pi * f
assert count >= 70, count
KINDS = {'short': 'short', 'open': 'open', 'load': 'match'}
nets, truth = {}, {k: take(defined[k])[:, 0, 0] for k in ('short', 'open', 'match', 'mismatch', 'offsetshort')}
reads = {k: (mean(raw[k + '_p1'][0])[:, 0, 0], mean(raw[k + '_p2'][0])[:, 1, 1]) for k in truth}
thru = mean(raw['thru'][0])


def ends(one, two):
    s = np.zeros((count, 2, 2), complex)
    s[:, 0, 0], s[:, 1, 1] = one, two
    return s


def entry(name, s, grid=None):
    nets[name] = dict(s=flat(s), **({'f': grid.tolist()} if grid is not None else {}))
    return name


for k, n in KINDS.items():
    for p in (0, 1):
        entry(f'{k}{p + 1}', reads[n][p])
    entry('known ' + k, truth[n])
    # The same file without any frequency of the readings. Its ends stay, so that every reading is between two points.
    gone = ~np.isin(defined[n].f, f[(f > defined[n].f[0]) & (f < defined[n].f[-1])])
    entry('sparse ' + k, defined[n].s[gone][:, 0, 0], defined[n].f[gone])
entry('thru', thru), entry('known thru', take(defined['thru']))
gone = ~np.isin(defined['thru'].f, f[(f > defined['thru'].f[0]) & (f < defined['thru'].f[-1])])
entry('sparse thru', defined['thru'].s[gone], defined['thru'].f[gone])
entry('long open', truth['open'] * np.exp(-2j * w * 5e-13))
for k in KEPT:
    entry(k, ends(*reads[k]))
measured = {k: [k + '1', k + '2'] for k in KINDS}
known = {**{k: 'known ' + k for k in KINDS}, 'thru': 'known thru'}
good = dict(measured=measured, thru='thru', definitions=known)
jobs = {k: dict(good, dut=k, range=True) for k in KEPT}
jobs['sparse'] = dict(good, dut='mismatch', definitions={k: v.replace('known', 'sparse') for k, v in known.items()})
jobs['thru taken as flush'] = dict(good, dut='mismatch', definitions={**known, 'thru': None}, range=True)
jobs['open 0.5 ps long'] = dict(good, dut='mismatch', definitions={**known, 'open': 'long open'}, range=True)
jobs['loads of the ports swapped'] = dict(good, dut='mismatch', measured={**measured, 'load': ['load2', 'load1']}, range=True)
done = subprocess.run(['node', '-e', JS], cwd=ROOT, text=True, capture_output=True,
                      input=json.dumps(dict(f=f.tolist(), nets=nets, jobs=jobs, tolerance=TOLERANCE, repeat=REPEAT)))
assert done.returncode == 0, done.stderr[-2000:]
out = json.loads(done.stdout)
cplx = lambda v: (lambda a: a[..., 0] + 1j * a[..., 1])(np.array(v, float).reshape(len(v), -1, 2))

# 1. The same equation from the terms of another program.
frequency = rf.Frequency.from_f(f, unit='hz')
net = lambda s: rf.Network(frequency=frequency, s=s, z0=50)
with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    solt = SOLT(measured=[net(ends(*reads[k])) for k in ('short', 'open', 'match')] + [net(thru)],
                ideals=[net(ends(truth[k], truth[k])) for k in ('short', 'open', 'match')] + [net(take(defined['thru']))])
    solt.run()
c = solt.coefs
side = lambda way, other: c[f'{way} reflection tracking'] + c[f'{way} directivity'] * (c[f'{other} load match'] - c[f'{way} source match'])
theirs = c['forward transmission tracking'] * c['reverse transmission tracking'] / (side('forward', 'reverse') * side('reverse', 'forward'))
ours = cplx(out['mismatch']['spare'])[:, 0]
same = float(abs(ours - theirs).max())
assert same < SAME, same

# 2. What the range holds.
report = dict(revision=REV, points=count, from_hz=f[0], to_hz=f[-1], spare_against_scikit_rf=same)
room = np.array(out['mismatch']['room'])
ratio = abs(ours - 1) / room
report['spare'] = dict(largest=float(abs(ours - 1).max()), inside=float((ratio <= 1).mean()), largest_over_range=float(ratio.max()),
                       plane_ps=out['mismatch']['summary']['seconds'] * 1e12)
assert report['spare']['inside'] >= .95 and ratio.max() < 1.5, report['spare']
for k, limit in KEPT.items():
    s, radius = cplx(out[k]['s']), np.array(out[k]['radius'])
    off = np.stack([abs(s[:, 0] - truth[k]), abs(s[:, 3] - truth[k])])
    inside = off <= np.stack([radius[:, 0], radius[:, 3]])
    report[k] = dict(largest=float(off.max()), usual=float(np.median(off)), usual_radius=float(np.median(radius[:, [0, 3]])), inside=float(inside.mean()))
    assert off.max() < limit, (k, off.max())
    assert inside.mean() >= .9, (k, inside.mean())

# 3. Mistakes.
report['mistakes'] = {}
for k in ('thru taken as flush', 'open 0.5 ps long', 'loads of the ports swapped'):
    q = cplx(out[k]['spare'])[:, 0]
    report['mistakes'][k] = float((abs(q - 1) / np.array(out[k]['room'])).max())
    assert report['mistakes'][k] > 1.5, (k, report['mistakes'][k])

# 4. Definitions between their points.
assert np.allclose(out['sparse']['hz'], f) and out['sparse']['between'] >= count - 2, out['sparse']['between']
report['filled'] = dict(points=out['sparse']['between'], largest_change=float(abs(cplx(out['sparse']['s']) - cplx(out['mismatch']['s'])).max()))
assert report['filled']['largest_change'] < FILLED, report['filled']
print(json.dumps(report, indent=1))
