"""An adapter that a calibration forgot, on the calibrations of one chip that NIST repeated over three months
(mds2-2808, DOI 10.18434/mds2-2808, 1 to 110 GHz). Nothing of these files was used to choose a number of the product.

What is right comes from a multiline TRL of the same day by scikit-rf: the error terms, and every part of the chip as it
really is. Each of three lines and a series resistor in turn takes the place of the thru, and the twelve terms are
made as an analyzer makes them that takes this thru for flush. The product gets those terms, and files of other parts.

1. Which files need the adapter taken off? Each part is given twice: as the wrong calibration shows it, and as it is.
   The product may say that it cannot tell, but it may not be wrong. The first line is left out of the count, because
   the TRL makes it exactly equal in both directions.
2. The resistor reflects a third. Without the switch terms the product cannot know that. With them, from the files of
   another day, its reflections and the other parts have to come out.
3. The same parts as amplifiers: S21 times a gain and S12 divided by it. A file with a gain tells nothing."""
import json
import subprocess
import warnings
from collections import Counter
from pathlib import Path

import numpy as np
import skrf as rf
from line_sets import LINES, PIN, URL, calibrations
from skrf.calibration import NISTMultilineTRL

ROOT = Path(__file__).resolve().parents[2]
LIGHT, INDEX = 299792458., 2.5 ** .5
SHAPES = ('L3', 'L6', 'Rs')
JS = r"""
const { AdapterCheck } = require('./build/packages/calibration/adapter');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }, freqHz = Float64Array.from(x.f);
const net = (d, i) => ({ sourceId: 'd' + i, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz, data: Float64Array.from(d), mask: new Uint8Array(4 * freqHz.length).fill(1) });
const at = k => ({ re: x.switches[2 * k], im: x.switches[2 * k + 1] }), switches = x.f.map((_, k) => ({ forward: at(2 * k), reverse: at(2 * k + 1) }));
process.stdout.write(JSON.stringify(x.cases.map(q => [undefined, switches].map(s => {
  const check = new AdapterCheck({ freqHz, terms: Float64Array.from(q.terms) }, s), a = check.adapter;
  return { t: Array.from(a.t), none: a.none, odd: a.odd ?? null, reflects: a.whole?.reflects ?? null,
    // Every file by itself: what the others say does not count here.
    fates: q.files.map((d, i) => check.judge([net(d, i)])[0].fate), devices: q.devices.map((d, i) => Array.from(check.judge([net(d, 'e' + i)], true)[0].network.data)) };
}))));
"""
flat = lambda a: np.stack([np.real(a), np.imag(a)], -1).ravel().tolist()
complex_of = lambda v: np.array(v)[::2] + 1j * np.array(v)[1::2]
two = lambda a, b, c, d: np.stack([np.stack([a, b], -1), np.stack([c, d], -1)], 1)


def unswitch(m, forward, reverse):
    a, b, c, d = m[:, 0, 0], m[:, 0, 1], m[:, 1, 0], m[:, 1, 1]
    return two(a - b * c * forward, b - a * b * reverse, c - d * c * forward, d - b * c * reverse) / (1 - b * c * forward * reverse)[:, None, None]


def embed(s, e):
    """What the analyzer shows for s."""
    D, S, R, LF, TF, _, D2, S2, R2, LR, TR, _ = e.T
    inner = s[:, 0, 0] * s[:, 1, 1] - s[:, 0, 1] * s[:, 1, 0]
    f, r = 1 - S * s[:, 0, 0] - LF * s[:, 1, 1] + S * LF * inner, 1 - S2 * s[:, 1, 1] - LR * s[:, 0, 0] + S2 * LR * inner
    return two(D + R * (s[:, 0, 0] - LF * inner) / f, TR * s[:, 0, 1] / r, TF * s[:, 1, 0] / f, D2 + R2 * (s[:, 1, 1] - LR * inner) / r)


def correct(m, e):
    D, S, R, LF, TF, _, D2, S2, R2, LR, TR, _ = e.T
    a, b, c, d = (m[:, 0, 0] - D) / R, m[:, 1, 0] / TF, m[:, 0, 1] / TR, (m[:, 1, 1] - D2) / R2
    n = (1 + a * S) * (1 + d * S2) - b * c * LF * LR
    return two((a * (1 + d * S2) - LF * b * c) / n, c * (1 + a * (S - LR)) / n, b * (1 + d * (S2 - LF)) / n, (d * (1 + a * S) - LR * b * c) / n)


def taken_for_flush(e, m):
    """Load match and transmission tracking as an analyzer finds them that takes the reading m for a flush thru."""
    D, S, R, _, _, _, D2, S2, R2, _, _, _ = e.T
    x, y, out = (m[:, 0, 0] - D) / R, (m[:, 1, 1] - D2) / R2, e.copy()
    out[:, 3], out[:, 9] = x / (1 + S * x), y / (1 + S2 * y)
    out[:, 4], out[:, 10] = m[:, 1, 0] * (1 - S * out[:, 3]), m[:, 0, 1] * (1 - S2 * out[:, 9])
    return out


def delays(f, raw, gf, gr):
    """How much longer each line is than the first one, in seconds: the delay whose phase fits best above 5 GHz."""
    high = f > 5e9
    free = [unswitch(raw[k], gf, gr)[high, 1, 0] for k in LINES]
    tries = np.arange(0, 80e-12, .05e-12)
    turn = np.exp(2j * np.pi * np.outer(tries, f[high]))
    return np.array([0] + [tries[(turn @ (v / free[0] / abs(v / free[0]))).real.argmax()] for v in free[1:]])


def truth(f, raw, gf, gr, lengths):
    frequency = rf.Frequency.from_f(f, unit='hz')
    net = lambda s: rf.Network(frequency=frequency, s=s, z0=50)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        trl = NISTMultilineTRL(measured=[net(unswitch(raw['L1'], gf, gr)), net(raw['S1'])] + [net(unswitch(raw[k], gf, gr)) for k in LINES[1:]],
                               Grefls=[-1], l=lengths, er_est=INDEX ** 2, switch_terms=None)
        trl.run()
    none = np.zeros(len(f), complex)
    shown = [trl.embed(net(two(none + v, none, none, none + v))).s for v in (-1, 1, 0)]
    e = np.zeros((len(f), 12), complex)
    for p, o in ((0, 0), (1, 6)):
        short, opened, load = (s[:, p, p] for s in shown)
        u, w = opened - load, short - load
        e[:, o], e[:, o + 1] = load, (u + w) / (u - w)
        e[:, o + 2] = u * (1 - e[:, o + 1])
    return e, {k: trl.apply_cal(net(unswitch(raw[k], gf, gr))).s for k in (*LINES, 'Rs')}


rms = lambda a: float(np.sqrt(np.mean(abs(np.array(a)) ** 2)))
held = list(calibrations())
assert len(held) == 10
lengths = np.median([delays(f, raw, *switch) for _, f, raw, switch in held], 0) * LIGHT / INDEX
verdicts, refused, errors = Counter(), Counter(), {}
for i, (name, f, raw, (gf, gr)) in enumerate(held):
    other, k = held[(i + 5) % len(held)], f >= 1e9
    assert np.array_equal(other[1], f) and other[0] != name
    e, parts = truth(f, raw, gf, gr, lengths)
    same = two(0 * gf, 1 + 0 * gf, 1 + 0 * gf, 0 * gf)
    cases, asked = [], []
    for part in ('L2', 'L4', 'L7', 'Rs'):
        wrong, labels, files = taken_for_flush(e, raw[part]), [], []
        # The raw reading of a part with this TRL as its calibration. Only the load match and the tracking are still missing in e.
        right = taken_for_flush(e, raw['L1'])
        for gain in (1, 2, 10, 100):
            for shape in SHAPES:
                s = parts[shape] * np.array([[1, 1 / gain], [gain, 1]])
                files += [correct(embed(s, right), wrong), s]
                labels += [(gain, 'taken'), (gain, 'right')]
        devices = [p for p in SHAPES if p != part]
        cases.append(dict(terms=flat(wrong[k]), files=[flat(s[k]) for s in files], devices=[flat(correct(raw[p], wrong)[k]) for p in devices]))
        asked.append((part, labels, devices))
    done = subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps(dict(f=f[k].tolist(), switches=flat(np.stack(other[3], 1)[k]), cases=cases)), text=True, capture_output=True)
    assert done.returncode == 0, done.stderr[-2000:]
    for (part, labels, devices), ways in zip(asked, json.loads(done.stdout), strict=True):
        for switched, a in zip((False, True), ways, strict=True):
            way = 'with switch terms' if switched else 'without'
            # Without switch terms the product may refuse the resistor: then it changes no file.
            if a['odd'] is None and not (part == 'Rs' and not switched):
                for (gain, want), fate in zip(labels, a['fates'], strict=True):
                    verdicts[way, 'amplifier' if gain > 1 else 'part', 'right' if fate == want else 'cannot tell' if fate == 'unclear' else 'WRONG'] += 1
            if switched:
                assert a['odd'] is None and not a['none'], (name, part)
            t = complex_of(a['t'])
            refused[part, way] += a['odd'] is not None
            if a['odd'] is None:
                errors.setdefault((part, way, 't'), []).append(float(np.median(abs(t - parts[part][k][:, 1, 0]))))
                errors.setdefault((part, way, 'parts'), []).append(rms([complex_of(d).reshape(-1, 2, 2) - parts[p][k] for p, d in zip(devices, a['devices'], strict=True)]))
            if switched:
                errors.setdefault((part, way, 'reflection'), []).append(abs(a['reflects'][0] - abs(parts[part][k][:, 0, 0]).max()))
    print(name, 'done', flush=True)
middle = {' / '.join(k): dict(median=float(np.median(v)), worst=float(max(v))) for k, v in errors.items()}
report = dict(source=URL, sha256=PIN, calibrations=len(held), verdicts={' / '.join(k): n for k, n in sorted(verdicts.items())}, refused={' / '.join(k): n for k, n in refused.items() if n}, errors=middle)
print(json.dumps(report, indent=1))
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'forgotten-adapter-nist.json').write_text(json.dumps(report, indent=2))

assert not [k for k in verdicts if k[2] == 'WRONG' or k[1] == 'amplifier' and k[2] != 'cannot tell'], verdicts
assert verdicts['without', 'part', 'right'] >= 85 and verdicts['with switch terms', 'part', 'right'] >= 125, verdicts
assert refused == {**dict.fromkeys(refused, 0), ('Rs', 'without'): len(held)}, refused
for part in ('L2', 'L4', 'L7', 'Rs'):
    own = {k: max(errors[part, 'with switch terms', k]) for k in ('t', 'reflection', 'parts')}
    assert own['t'] < .002 and own['reflection'] < .001 and own['parts'] < .02, (part, own)
    if part != 'Rs':
        assert np.median(errors[part, 'with switch terms', 'parts']) < np.median(errors[part, 'without', 'parts']), part
