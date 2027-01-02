"""Numbers that decide something, without a published value for them (docs/DERIVATIONS.md, sections 6 and 7).

1. How coarse a sweep may be before the two halves of a thru board run into each other. The far side echoes at twice the delay of the board, and values
   at a step h repeat in time after 1/h, half of it before time zero: step times delay has to stay below 1/4. Held against that
   - a made-up board whose halves are known exactly, and
   - seven measured boards of scikit-rf. The halves from all points come from scikit-rf, those from every n-th point from the program.
2. The misfit of the standards of a TRL calibration, which the program shows, against the corrected thru and line
   themselves. Then the limits that the program used to judge by (0.05 and 0.3) on untouched sets of lines and on sets with one line spoilt: they are no measure of right or wrong.
3. The largest singular value, which the passivity of IEEE 370 rests on, against NumPy for one to four ports."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import urllib.parse
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np
import skrf as rf
from band import halves
from line_sets import gold, graz
from public_data import urlopen

ROOT = Path(__file__).resolve().parents[2]
REV = 'bae3832d6b31a3da8bb7320656670517dcc2edc6'
DOC = 'doc/source/examples/networktheory/'
BOARDS = {DOC + 'CPWG100.s2p': '7643f7cf9c3d7ee8e1da867be657d9e0a0733ebd', DOC + 'CPWG200.s2p': 'e3f0ec6366509fdf07ff64f7f7230515f72f8f4d',
          DOC + 'MSL100.s2p': 'e0c3d5405a5cc1dc02dcae4b0c150932b7a65328', DOC + 'MSL200.s2p': '5f88d560a85fa50f84c135b2789fc7e14601cfb1',
          DOC + 'tdr_measurement_vs_simulation/measurement/P1-MSL_Thru_100-P2.s2p': '63bea38e84e1d11fe6f6318e5a7a60c490b0c299',
          DOC + 'tdr_measurement_vs_simulation/measurement/P1-MSL_Thru_200-P2.s2p': '52f45af15728624b3d66819dc51a983f7fa83f9a',
          'skrf/calibration/tests/deembed/s2xthru.s2p': '0bade20fa080acc070a60c780e05e6ccc519978e'}
LIMIT, BOUND = .2, .25
JS = r"""
const B = './build/packages/', x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), pair = v => ({ re: v[0], im: v[1] }), mat = m => m.map(r => r.map(pair));
const { splitFixture } = require(B + 'calibration/fixture-split'), { largestPower } = require(B + 'rf-core/passivity'), { runCalibration, delaysOf, timedLines } = require(B + 'calibration/workflow');
const fifty = { re: 50, im: 0 }; let id = 0;
const two = (f, s) => ({ ports: [0, 1], network: { sourceId: 'n' + ++id, ports: 2, waveDef: 'power', z0: [fifty, fifty], freqHz: Float64Array.from(f), data: Float64Array.from(s.flat(3)), mask: new Uint8Array(4 * f.length).fill(1) } });
(async () => {
  const split = x.split.map(({ f, s }) => { try { const q = splitFixture(f, s.map(mat), 50); return { left: q.left.map(m => m.map(r => r.map(v => [v.re, v.im]))), right: q.right.map(m => m.map(r => r.map(v => [v.re, v.im]))), crowding: q.crowding, passive: q.quality.passive }; } catch (e) { return { error: e.message }; } });
  const lines = [];
  for (const { f, short, sets } of x.lines) for (const list of sets) {
    const picks = list.map(s => two(f, s)), d = delaysOf(picks), r = two(f, short).network; if (typeof d === 'string') { lines.push({ error: d }); continue; }
    const { lengths, ...timed } = timedLines(d), job = { method: picks.length > 2 ? 'mtrl' : 'trl', dut: two(f, list[1]), lines: picks.map((p, k) => ({ lengthM: lengths[k], picks: [p] })), ...timed, reflect: [[{ network: r, ports: [0] }, { network: r, ports: [1] }]], reflectKind: 'short', plane: 'thru-midpoint' }, o = await runCalibration(job);
    const out = m => m.map(r => r.map(v => [v.re, v.im])), of = o => o.rows.map(q => out(q.s)), again = async k => of(await runCalibration({ ...job, dut: two(f, list[k]) }));
    lines.push({ rows: o.rows.map(q => q.s && !q.weak ? q.residual : null), ...(picks.length === 2 && o.rows.every(q => q.s) ? { gamma: o.rows.map(q => [q.gamma.re, q.gamma.im]), seconds: d[1] - d[0], thru: await again(0), line: await again(1) } : {}) });
  }
  process.stdout.write(JSON.stringify({ split, lines, power: x.power.map(m => largestPower(mat(m))) }));
})();
"""
out2 = lambda s: np.stack([s.real, s.imag], -1).tolist()
back = lambda v: (lambda a: a[..., 0] + 1j * a[..., 1])(np.array(v))


def program(**job):
    done = subprocess.run(['node', '-e', JS], cwd=ROOT, text=True, capture_output=True, input=json.dumps({'split': [], 'lines': [], 'power': [], **job}))
    assert done.returncode == 0, done.stderr[-2000:]
    return json.loads(done.stdout)


def loaded():
    for path, blob in BOARDS.items():
        with urlopen(f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/' + urllib.parse.quote(path), timeout=60) as response:
            data = response.read(8 * 1024 * 1024 + 1)
        assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, path
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / 'board.s2p'
            file.write_bytes(data)
            yield Path(path).stem, rf.Network(str(file))


def made(step, delay=1e-9, top=20e9):
    """A line of 1 ns without losses between two unlike connectors, which are small capacitors, up to 20 GHz."""
    f = step * np.arange(1, round(top / step) + 1)
    w = 1j * 2 * np.pi * f * 50

    def half(farads, part):
        y = w * farads
        cap = rf.Network(f=f, f_unit='hz', z0=50, s=np.stack([np.stack([-y, 0 * y + 2], -1), np.stack([0 * y + 2, -y], -1)], 1) / (2 + y)[:, None, None])
        t = np.exp(-1j * 2 * np.pi * f * part)
        return cap ** rf.Network(f=f, f_unit='hz', z0=50, s=np.stack([np.stack([0 * t, t], -1), np.stack([t, 0 * t], -1)], 1))

    left, right = half(40e-15, .5 * delay), half(80e-15, .5 * delay)
    return f, left.s, right.flipped().s, (left ** right.flipped()).s


report = {}
# 1. Every n-th point of a sweep.
WANTED = np.r_[.02, .05, np.arange(.1, .46, .01)]
cases, truth = [], []
for share in WANTED:
    f, left, right, thru = made(share / 1e-9)
    cases.append(dict(f=f.tolist(), s=out2(thru)))
    truth.append(('made-up', share, left, right))
for name, n in loaded():
    n = n[n.f > 0]
    step = n.f[0] if len(n) > 10 and np.allclose(n.f, n.f[0] * np.arange(1, len(n) + 1)) else None
    assert step, name
    base = max(1, round(len(n) / 2500))
    fine = n[base - 1::base]
    left, right = halves(fine)
    delay = -np.polyfit(2 * np.pi * fine.f, np.unwrap(np.angle(fine.s[:, 1, 0])), 1)[0]
    for every in sorted({round(s / delay / fine.f[0]) for s in WANTED} - {0}):
        part = slice(every - 1, None, every)
        if len(fine.f[part]) >= 40:
            cases.append(dict(f=fine.f[part].tolist(), s=out2(fine.s[part])))
            truth.append((name, fine.f[0] * every * delay, left[part], right[part]))
rows = []
for (name, share, left, right), got in zip(truth, program(split=cases)['split'], strict=True):
    if 'error' in got:
        rows.append((name, share, None, None, None))
        continue
    gap = np.maximum(abs(back(got['left']) - left), abs(back(got['right']) - right)).max((1, 2))
    # The program reads the delay off the top of the impulse, where the board is a little slower or faster than in the middle.
    assert abs(got['crowding'] / share - 1) < (.06 if name == 'made-up' else .12), (name, share, got['crowding'])
    rows.append((name, got['crowding'], float(np.median(gap)), float(gap.max()), got['passive']))
table = {}
for low, high in ((0, .1), (.1, .15), (.15, LIMIT), (LIMIT, .22), (.22, BOUND), (BOUND, .3), (.3, .45)):
    here = [r for r in rows if low < r[1] <= high]
    told = [r for r in here if r[2] is not None]
    table[f'{low} to {high}'] = dict(sweeps=len(here), refused=len(here) - len(told), usual_error=round(float(np.median([r[2] for r in told])), 4), worst_usual_error=round(max(r[2] for r in told), 3),
                                     largest_error=round(max(r[3] for r in told), 3), without_a_word_from_passivity=sum(r[2] > .05 and r[4] > 99.9 for r in told))
report['step_times_delay'] = table
wrong = lambda r: r[2] is None or r[2] > .05
report['limits'] = {str(limit): dict(wrong_and_not_told=sum(wrong(r) for r in rows if r[1] <= limit), right_and_told=sum(not wrong(r) for r in rows if r[1] > limit)) for limit in (.1, .15, .2, .22, .25, .3)}
exact = {round(r[1], 2): r[2] for r in rows if r[0] == 'made-up'}
report['made_up_board'] = exact
print(json.dumps(report, indent=1), flush=True)
assert report['limits'][str(LIMIT)]['wrong_and_not_told'] == 0
assert sum(wrong(r) for r in rows if r[1] > BOUND) > .8 * sum(r[1] > BOUND for r in rows)

# 2. The misfit of the standards.
chosen = [*graz(), *list(gold())[:3]]
faults = {'untouched': lambda s: s, '10 % less through one line': lambda s: s * np.array([[1, .9], [.9, 1]]), '0.05 more reflection of one line': lambda s: s + .05 * np.eye(2)}
jobs, kinds = [], []
for name, f, lines, short in chosen:
    middle, job = len(lines) // 2, dict(f=np.asarray(f).tolist(), short=out2(short), sets=[])
    for fault, change in faults.items():
        spoilt = [change(s) if k == middle else s for k, s in enumerate(lines)]
        for method, use in (('trl', [0, middle]), ('mtrl', range(len(lines)))):
            job['sets'].append([out2(spoilt[k]) for k in use])
            kinds.append((name, fault, method))
    jobs.append(job)
answers = dict(zip(kinds, program(lines=jobs)['lines'], strict=True))
flagged, gaps = {}, []
for (name, fault, method), a in answers.items():
    misfit = np.array([np.nan if r is None else r for r in a['rows']])
    told = flagged.setdefault(f'{fault}, {method}', [0, 0])
    told[0] += int(np.nansum(misfit > {'trl': .05, 'mtrl': .3}[method]))
    told[1] += int(np.isfinite(misfit).sum())
    if method == 'trl' and fault == 'untouched':
        # What the corrected thru and line miss of a flush thru and of a matched line with the propagation that came out.
        g, d = back(a['gamma']), a['seconds'] * 299792458
        flush, line = np.array([[0, 1], [1, 0]]), np.exp(-g * d)[:, None, None] * np.array([[0, 1], [1, 0]])
        seen = np.maximum(abs(back(a['thru']) - flush).max((1, 2)), abs(back(a['line']) - line).max((1, 2)))
        assert np.nanmax(seen - misfit) < 1e-9, 'the misfit that is shown is never smaller than that of the thru and the line'
        gaps.append(dict(name=name, usual=float(np.nanmedian(misfit)), largest=float(np.nanmax(misfit)), points=int(np.isfinite(misfit).sum()), set_by_thru_or_line=int(np.nansum(abs(seen - misfit) < 1e-9))))
report['misfit_against_corrected_standards'] = gaps
report['points_over_the_old_limits'] = {k: f'{a} of {n}' for k, (a, n) in flagged.items()}
print(json.dumps({k: report[k] for k in ('misfit_against_corrected_standards', 'points_over_the_old_limits')}, indent=1), flush=True)

# 3. Largest singular values.
rng = np.random.default_rng(370)
matrices = [rng.normal(size=(n, n)) * 10 ** rng.uniform(-3, 1) + 1j * rng.normal(size=(n, n)) for n in (1, 2, 3, 4) for _ in range(500)]
matrices += [np.eye(4) + 0j, np.zeros((4, 4)) + 0j, np.ones((3, 3)) + 0j, np.diag([1, 1j, -1, .5])]
want = np.array([np.linalg.norm(m, 2) ** 2 for m in matrices])
got = np.array(program(power=[out2(m) for m in matrices])['power'])
report['largest_singular_value'] = dict(matrices=len(matrices), largest_relative_difference=float(np.max(abs(got - want) / np.maximum(want, 1e-300) * (want > 0))))
print(json.dumps(report['largest_singular_value']))
assert np.allclose(got, want, rtol=1e-12, atol=1e-300)
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'chosen-values.json').write_text(json.dumps(dict(revision=REV, **report), indent=2, allow_nan=False))
