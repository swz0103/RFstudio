"""The numbers beside the formulas of 「原理」, worked out a second time with NumPy from the formulas as they are printed.

The product shows at one frequency every step of a method (packages/calibration/worked.ts, apps/web/theory/values.ts). Here each
of these values is worked out from the files and the printed formula alone, with eigenvalues, singular vectors and linear systems
of NumPy where the product has closed forms. Two things are asked: does the value agree, and is the text that the reader
sees that value, to its last digit? A list of the names beside the chapters makes sure that none is left out; the few
that are not one formula are named in ELSEWHERE with the script that checks them.

Data, all measured: the microstrip board of Hatab et al. (see reference_comparison.py), 1 to 50 GHz, as it is and with switch
terms and leakage put on here, since its files have neither; for the thru cut in time a microstrip board of scikit-rf, 10 GHz.
Made up here: the state file of an analyzer, the pads with a part, of which no board has all, and for LRM and LRRM a second
load of 70 ohms, put behind the measured launch of port 2, so that what either port has is known. The last block checks the numbers
that the chapter on LRM gives for boards beside the middle of the thru."""
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np
import skrf as rf
import two_loads
from public_data import urlopen
from scipy.optimize import least_squares
from skrf.network import a2s, renormalize_s, s2a, s2y

ROOT, TAU, C0 = Path(__file__).resolve().parents[2], 2 * np.pi, 299792458
REV = '0141813e80e4376f3129e9cd9efb169f536cc944'
BASE = f'https://raw.githubusercontent.com/ZiadHatab/srm-calibration/{REV}/Microstrip_measurements/'
FILES = {
    'line0': ('trl_line_0_0mm.s2p', 'b17ca8c6541f96f4ef4c68d47de6adfb966f3fee'), 'line1': ('trl_line_0_5mm.s2p', '271a84acfb46fadcc42acd9b3716fe5c94b68167'),
    'line2': ('trl_line_4_0mm.s2p', 'e078fb3f9b5f4a5ab29bc6ca22107b4447ead6f0'), 'line3': ('trl_line_5_5mm.s2p', '3d265571b099e3895aeef6c4080c44a8cd6ca7c8'),
    'line4': ('trl_line_6_5mm.s2p', '0a8eb169e01316959b295f4faa8656513d1d5b0d'), 'line5': ('trl_line_8_5mm.s2p', '3cf8bbd8eabf7d9a47b6dfb8c261f3581ab59555'),
    'open': ('srm_open.s2p', '9bdc07d2183f3c1b2c9cbda38533b1bbb0e1b171'), 'short': ('srm_short.s2p', 'c1d8126db143e0b45360332e522abd8420b3f0e2'),
    'match': ('srm_match.s2p', 'cb588a5950a0f87ed3173c437e82558591769841'), 'dut': ('dut_stepline.s2p', '3e885099f206e20496ef6efc3d735a60126210a9'),
}
SKRF = 'https://raw.githubusercontent.com/scikit-rf/scikit-rf/bae3832d6b31a3da8bb7320656670517dcc2edc6/doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/'
BOARDS = {'line0': ('P1-MSL_Thru_100-P2.s2p', '63bea38e84e1d11fe6f6318e5a7a60c490b0c299'), 'dut': ('P1-MSL_Stepped_140-P2.s2p', '0ab5276d480020058d6bf563fe57177cb5ad5b36')}
LENGTHS, OHMS, Z0, AT = np.array([0, .5, 4, 5.5, 6.5, 8.5]) * 1e-3, 49.0, 50.0, (1e9, 7e9, 2e10, 4.1e10)
ELSEWHERE = {
    'compare': ({'benchmark', 'top', 'planes', 'most', 'near', 'error', 'lines', 'reflect', 'shown', 'moves'}, 'reference_comparison.py'),
    'adapter': ({'taken', 'kept', 'ends'}, 'reference_adapter.py'),
    'pads': ({'cKind', 'lKind'}, 'reference_pads.py'),
}
JS = r"""
const at = p => require('./build/' + p), W = at('packages/calibration/worked'), V = at('apps/web/theory/values'), { CHAPTERS } = at('apps/web/theory/index'), { lineOf, loadOf } = at('packages/calibration/workflow');
const { AdapterCheck, termsAt } = at('packages/calibration/adapter'), { parseSource } = at('packages/parsers/dispatch'), { padsFromBridge, padShunt, removePads } = at('packages/calibration/series-part'), { analyzer, ends, adapter, forgot, forgotWhole, stateFile } = require('./tests/support/state-file.cjs');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const grid = Object.fromEntries(Object.entries(x.grids)), net = (v, f = x.f) => ({ sourceId: 'n' + ++id, ports: v.length === 2 * f.length ? 1 : 2, waveDef: 'power', z0: Array(v.length === 2 * f.length ? 1 : 2).fill(fifty), freqHz: Float64Array.from(f), data: Float64Array.from(v), mask: new Uint8Array(v.length / 2).fill(1) });
const sets = Object.fromEntries(Object.entries(x.sets).map(([s, all]) => [s, Object.fromEntries(Object.entries(all).map(([k, v]) => [k, net(v, grid[s])]))]));
const out = { sides: Object.fromEntries(CHAPTERS.map(ch => [ch.id, [...new Set(ch.sections.flatMap(s => s.side ?? []).filter(s => s !== 'files' && !s.plain).flatMap(s => s.rows.map(r => r[1])))]])), shown: [] };
const values = { sol: 'workedOnePort', solt: 'workedTwoPort', lrm: 'workedReflects', lrrm: 'workedReflects', trl: 'workedLine', mtrl: 'workedLines', deembed: 'workedFixture', split: 'workedFixture' };
for (const j of x.jobs) {
  const n = sets[j.set], two = k => ({ network: n[k], ports: [0, 1] }), both = k => [0, 1].map(p => ({ network: n[k], ports: [p] })), sw = n.back ? { switches: [{ network: n.back, ports: [0] }, { network: n.ahead, ports: [0] }] } : {}, measured = { short: both('short'), open: both('open'), load: both('match') }, load = { load: both('match'), loadOhms: x.ohms };
  const job = j.method === 'sol' ? { method: 'sol', dut: both('dut')[0], measured: Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, v[0]])), definitions: j.definitions }
    : j.method === 'solt' ? { method: 'solt', dut: two('dut'), measured, thru: [two(j.thru)], definitions: j.definitions, ...(n.leak ? { isolation: two('leak') } : {}), ...(j.definitions.thru.kind === 'unknown' ? sw : {}) }
    : j.method === 'lrm' || j.method === 'lrrm' ? { method: j.method, dut: two('dut'), thru: two('line0'), measured, loadOhms: x.ohms, ...sw, ...(j.line ? { line: two('line' + j.line) } : {}), ...(j.value ? { value: both('known') } : {}) }
    : j.method === 'deembed' ? { method: 'deembed', dut: two('dut'), left: two('line1'), right: two('line2') } : j.method === 'split' ? { method: 'split', dut: two('dut'), thru: two('line0'), symmetryTolerance: 1, ...(j.inTime ? { inTime: true } : {}) }
    : { method: j.method, dut: two('dut'), lines: j.lines.map(i => ({ lengthM: x.lengths[i], picks: [two('line' + i)] })), reflect: [both(j.reflect)], reflectKind: j.reflect, plane: 'thru-midpoint', ...load, ...sw };
  const chapter = j.method === 'split' ? 'deembed' : j.method;
  for (const f of j.at) out.shown.push({ job: j, chapter, ...V.methodValues(chapter, job, f), worked: W[values[j.method]](job, f), ...('lines' in job ? { line: lineOf(job) } : j.line ? { line: loadOf(job).line } : {}), ...(chapter === 'deembed' ? {} : { model: V.methodValues('model', job, f).text }) });
}
for (const q of x.analyzers) {
  const terms = x.g.map(analyzer), t = adapter(q.ps, q.loss), thru = f => { const z = t(f); return [[{ re: q.reflects, im: 0 }, z], [z, { re: 0, im: -q.reflects }]]; }, file = stateFile(x.g, terms.map((e, k) => q.reflects ? forgotWhole(e, thru(x.g[k])) : forgot(e, t(x.g[k])))), state = parseSource('x.csa', file.buffer.slice(file.byteOffset, file.byteOffset + file.length)).instrument;
  const check = new AdapterCheck(state, q.reflects ? x.g.map(ends) : undefined), shown = V.adapterValues(state, { check, files: [] }, 5e9); out.shown.push({ job: q, chapter: 'adapter', ...shown, worked: W.workedAdapter(state, 5e9), terms: x.g.map((_, k) => termsAt(state, k)), ends: x.g.map(ends) });
}
{
  const [part, empty, bridged] = ['part', 'empty', 'bridged'].map(k => net(x.pads[k], x.g)), outcome = { ports: 2, z0: 50, hz: x.g, rows: x.g.map((hz, k) => ({ hz, s: [0, 1].map(i => [0, 1].map(j => ({ re: part.data[8 * k + 4 * i + 2 * j], im: part.data[8 * k + 4 * i + 2 * j + 1] }))) })) }, open = padShunt(empty), b = padsFromBridge(part, bridged, 1e-10), raw = part;
  for (const f of [1e9, 6e9]) out.shown.push({ job: { method: 'part' }, chapter: 'part', ...V.partValues(outcome, f), worked: W.workedPart(raw, f) },
    { job: { method: 'bridged' }, chapter: 'pads', ...V.partValues(outcome, f, { raw, both: b.network, farads: [b.farads, b.farads], cKind: '量測', to: b.to, henries: b.henries, lKind: '量測', bridged: b, bridgeHenries: 1e-10 }), worked: W.workedPart(raw, f) },
    { job: { method: 'empty' }, chapter: 'pads', ...V.partValues(outcome, f, { raw, open: removePads(raw, open.farads), both: removePads(raw, open.farads, 3e-10), farads: open.farads, cKind: '量測', to: open.to, henries: 3e-10, lKind: '估計' }), worked: W.workedPart(raw, f) });
}
process.stdout.write(JSON.stringify(out, (_, v) => ArrayBuffer.isView(v) ? [...v] : v));
"""


def fetch(url, blob):
    with urlopen(url, timeout=60) as response:
        data = response.read(8 * 1024 * 1024 + 1)
    assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, url
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / 'x.s2p').write_bytes(data)
        n = rf.Network(str(Path(tmp) / 'x.s2p'))
    return n.f, n.s


# ---- the printed formulas ----
mat = lambda a, b, c, d: np.stack([np.stack(np.broadcast_arrays(a, b), -1), np.stack(np.broadcast_arrays(c, d), -1)], -2)
inv, det = np.linalg.inv, np.linalg.det
far = lambda a, b: abs(np.asarray(a) - np.asarray(b))


def waves(s):  # model (4)
    return mat(s[..., 0, 1] * s[..., 1, 0] - s[..., 0, 0] * s[..., 1, 1], s[..., 0, 0], -s[..., 1, 1], 1) / s[..., 1, 0, None, None]


def scattering(t):  # and back
    return mat(t[..., 0, 1], det(t), 1, -t[..., 1, 0]) / t[..., 1, 1, None, None]


def without_switch(m, gf, gr):  # model (8)
    d = 1 - m[..., 0, 1] * m[..., 1, 0] * gf * gr
    return mat(m[..., 0, 0] - m[..., 0, 1] * m[..., 1, 0] * gf, m[..., 0, 1] - m[..., 0, 0] * m[..., 0, 1] * gr, m[..., 1, 0] - m[..., 1, 1] * m[..., 1, 0] * gf, m[..., 1, 1] - m[..., 0, 1] * m[..., 1, 0] * gr) / d[..., None, None]


def box(a):  # model (7)
    return dict(ed=a[0, 1] / a[1, 1], es=-a[1, 0] / a[1, 1], er=(a[0, 0] * a[1, 1] - a[0, 1] * a[1, 0]) / a[1, 1] ** 2)


def own_side(g, m):  # sol (3): the three errors from three known reflections
    x = np.linalg.solve(np.stack([np.ones(3), g, m * g], -1), m)
    return dict(ed=x[0], es=x[2], er=x[1] + x[0] * x[2])


def port_errors(d, definitions, i, p):
    return own_side(np.array([standard(x, definitions[x], f[i]) for x in ('short', 'open', 'load')], complex), np.array([d['raw'][x][i, p, p] for x in ('short', 'open', 'match')]))


behind = lambda m, b: (m - b['ed']) / (b['er'] + b['es'] * (m - b['ed']))  # sol (6)


def solt(l, r, m, f, v, leak):  # solt (4) to (6)
    n11, n21, n12, n22 = (m[0, 0] - l['ed']) / l['er'], (m[1, 0] - leak[1, 0]) / f['et'], (m[0, 1] - leak[0, 1]) / v['et'], (m[1, 1] - r['ed']) / r['er']
    d = (1 + n11 * l['es']) * (1 + n22 * r['es']) - n21 * n12 * f['el'] * v['el']
    return np.array([[n11 * (1 + n22 * r['es']) - f['el'] * n21 * n12, n12 * (1 + n11 * (l['es'] - v['el']))], [n21 * (1 + n22 * (r['es'] - f['el'])), n22 * (1 + n11 * l['es']) - v['el'] * n21 * n12]]) / d


def standard(kind, d, f):  # sol (5), with the line of AN 1287-11, which has an impedance of its own when it has losses
    if d['kind'] == 'ideal':
        return {'short': -1, 'open': 1, 'load': 0, 'thru': np.array([[0, 1], [1, 0]], complex)}[kind]
    w, o, p = TAU * f, d['offset'], d['parameters']
    lost, tau, zc = o['lossGohmPerS'] * 1e9 * o['delayPs'] * 1e-12 * np.sqrt(f / 1e9), o['delayPs'] * 1e-12, o['offsetZ0']
    zs, ysh = 1j * w * tau * zc + lost + 1j * lost, 1j * w * tau / zc
    g, z = np.sqrt(zs * ysh), np.sqrt(zs / ysh)
    line = a2s(np.array([[[np.cosh(g), z * np.sinh(g)], [np.sinh(g) / z, np.cosh(g)]]]), Z0)[0] if tau else np.array([[0, 1], [1, 0]], complex)
    if kind == 'thru':
        return line
    poly = sum(p.get(('C' if kind == 'open' else 'L') + str(i), 0) * f ** i for i in range(4))
    q = 1j * w * poly * Z0 if kind == 'open' else 1j * w * poly / Z0
    end = (1 - q) / (1 + q) if kind == 'open' else (q - 1) / (q + 1)
    return line[0, 0] + line[0, 1] * line[1, 0] * end / (1 - line[1, 1] * end)


moved = lambda t, m: t[..., 0, 0] + t[..., 0, 1] * t[..., 1, 0] / (m - t[..., 1, 1])  # lrm (2)
reflection = lambda y: (1 - y) / (1 + y)


def apart(ws, zs, wl, zl, y1, y2):
    """LRM (10) for loads that differ: the admittance t of the short, then the readings of an ideal open and short."""
    X = lambda m: (m - wl) / (m - zl)
    r = X(ws) / X(zs)
    t = np.array([np.roots(v) for v in np.stack([1 - r, -(1 + r) * (y1 + y2), (1 - r) * y1 * y2], -1)])
    t = np.take_along_axis(t, np.argmin(reflection(t).real, 1)[:, None], 1)[:, 0]  # a short is nearer to -1 than to 1
    k = X(ws) * (t + y2) / (t - y1)  # X = k (y - y1) / (y + y2), so an open has -k y1 / y2 and a short k
    back = lambda x: (wl - x * zl) / (1 - x)
    return back(-k * y1 / y2), back(k)


def reflects(f, d, method, loads=None):
    """LRM (2) to (10), LRRM (2) to (11), at all frequencies together because the inductance needs them. `loads`: the admittances
    on port 1 and port 2 when something else tells them."""
    w, t = TAU * f, d['clean']('line0')
    pair = {k: (d['raw'][k][:, 0, 0], d['raw'][k][:, 1, 1], moved(t, d['raw'][k][:, 1, 1])) for k in ('short', 'open', 'match')}
    use = ('short', 'match') if method == 'lrm' else ('short', 'open', 'match')
    (ws, _, zs), (wl, _, zl), third = pair['short'], pair['match'], pair[use[1]]

    def relation(zl):
        """The three numbers, what they leave, and the two points, with this reading of the load on port 2."""
        two = {**{k: (v[0], v[2]) for k, v in pair.items()}, 'match': (wl, zl)}
        rows = np.stack([np.stack([two[k][0] * two[k][1], two[k][0] + two[k][1], np.ones(len(f))], -1) for k in use], -2)
        size = np.linalg.norm(rows, axis=2, keepdims=True)
        if method == 'lrm':  # (4) is what both rows are at right angles to
            (ps, ss), (pl, sl) = rows[:, 0, :2].T, rows[:, 1, :2].T
            a, b, c = ss - sl, pl - ps, ps * sl - pl * ss
        else:  # (5): the smallest residual of rows of length one
            a, b, c = np.linalg.svd(rows / size)[2][:, 2].conj().T
        left = np.linalg.norm((rows / size) @ np.stack([a, b, c], -1)[..., None], axis=(1, 2))
        return a, b, c, left, np.array([np.roots(v) for v in np.stack([a, 2 * b, c], -1)])  # (5) of LRM, (6) of LRRM
    read = zl
    if loads:
        y1, y2 = loads
        up, down = apart(ws, zs, wl, zl, y1, y2)

        def carried():  # the load of port 1 as port 2 would read it: q of the reading, times y1 / y2
            g = (read - up) / (read - down) * y1 / y2
            return (up - g * down) / (1 - g)
        zl = carried()
        if method == 'lrrm':  # all three pairs, again and again until nothing moves
            for _ in range(200):
                x = relation(zl)[4]
                same_ = far(x[:, 0], up) + far(x[:, 1], down) <= far(x[:, 1], up) + far(x[:, 0], down)
                up, down = np.where(same_, x.T, x.T[::-1])
                before, zl = zl, carried()
                if far(before, zl).max() < 1e-14:
                    break
            assert far(before, zl).max() < 1e-13, 'the third row does not settle'
    a, b, c, left, x = relation(zl)

    def points(up, down, r):
        q = lambda m: (m - up) / (m - down)
        return q, r / ((q(wl) - q(zl)) / 2)  # lrrm (7) and (8)
    first = y1 if loads else Z0 / OHMS
    q, k = points(x[:, 0], x[:, 1], first)
    swap = reflection(q(ws) * k).real > 0  # A short is nearer to -1 than to 1, here at every frequency.
    up, down = np.where(swap, x[:, 1], x[:, 0]), np.where(swap, x[:, 0], x[:, 1])
    q, k = points(up, down, first)
    y = np.concatenate([q(pair[use[0] if method == 'lrm' else 'open'][0]) * k, -q(pair[use[0] if method == 'lrm' else 'open'][2]) * k])
    ww = np.concatenate([w, w])
    h = y.imag ** 4 / (abs(1 + y) ** 4 * abs(y) ** 2)  # lrm (7) and (8)
    henries = (h * ww * -OHMS * y.real / y.imag).sum() / (h * ww ** 2).sum()
    yl = y1 if loads else Z0 / (OHMS + 1j * w * henries)
    q, k = points(up, down, yl)
    # The left matrix reads an ideal open, an ideal short and the load where they were found.
    lefts, done = [], []
    for i in range(len(f)):
        g = np.array([1, -1, reflection(yl[i])])
        mid = np.roots([1 - yl[i] / k[i], yl[i] / k[i] * down[i] - up[i]])[0]  # where q is the mean of both ports
        m = np.array([up[i], down[i], mid])
        v = np.linalg.solve(np.stack([g, np.ones(3), -m * g], -1), m)
        A = np.array([[v[0], v[1]], [v[2], 1]])
        lefts.append(A)
        done.append(scattering(inv(A) @ waves(d['clean']('dut')[i]) @ inv(waves(t[i])) @ A))  # (10) and (11)
    return dict(pair=pair, carried=zl, abc=np.stack([a, b, c], -1), left=left, up=up, down=down, henries=henries, yl=yl, short=q(ws) * k, third=q(third[0]) * k, A=lefts, done=done, third_pair=third)


def delay(f, t0, t1):
    """Seconds that a line takes longer, from the eigenvalues, each point by sin² of its phase: trl (5)."""
    w, lam = TAU * f, np.linalg.eigvals(waves(t1) @ inv(waves(t0)))
    r = np.unwrap(np.angle(t1[:, 1, 0] / t0[:, 1, 0]))
    t = -np.polyfit(w, r, 1)[0]
    for _ in range(4):
        a = -np.angle(lam)
        a += TAU * np.round((w[:, None] * t - a) / TAU)
        a = a[np.arange(len(f)), np.argmin(abs(a - w[:, None] * t), 1)]
        h = np.sin(a) ** 2
        t = (h * w * a).sum() / (h * w * w).sum()
    return t


def single(f, d, j, k):
    """TRL (2) to (9) at point k. Without lengths the line is as long as light goes in the time that it takes longer."""
    i0, i1 = j['lines']
    t0, t1 = d['clean'](f'line{i0}'), d['clean'](f'line{i1}')
    tau, M = delay(f, t0, t1), waves(t0[k])
    length = tau * C0 if j.get('timed') else LENGTHS[i1] - LENGTHS[i0]
    Q = waves(t1[k]) @ inv(M)
    half = np.trace(Q) / 2
    lam = half + np.array([1, -1]) * np.sqrt(half ** 2 - det(Q))  # (3)
    turn = -np.log(lam) + 2j * np.pi * np.round((TAU * f[k] * tau + np.angle(lam)) / TAU)
    first = np.argmin(abs(turn - 1j * TAU * f[k] * tau))
    l1, l2, gamma = lam[first], lam[1 - first], turn[first] / length  # (4)
    u, v = np.array([Q[0, 1], l1 - Q[0, 0]]), np.array([Q[0, 1], l2 - Q[0, 0]])  # (6)
    m, n = d['raw'][j['reflect']][k, 0, 0], d['raw'][j['reflect']][k, 1, 1]
    pg = (v[0] - v[1] * m) / (u[1] * m - u[0])
    x = inv(np.stack([u, v], -1)) @ M @ np.array([1, n])
    gp = x[1] / x[0]  # (7)
    g = np.sqrt(pg * gp)
    g = g if g.real * (-1 if j['reflect'] == 'short' else 1) > 0 else -g  # (8)
    A = np.stack([pg / g * u, v], -1)
    return dict(l1=l1, l2=l2, gamma=gamma, turn=turn[first].imag, pg=pg, gp=gp, reflect=g, A=A, done=scattering(inv(A) @ waves(d['clean']('dut')[k]) @ inv(M) @ A), longer=length)


def told(f, d, j):
    """At all points the propagation, both loads and how clearly the one line tells them: what trl (11) to (13) start from. For the loads
    all readings of thru, line and reflect are put together once more by least squares, as the text after (9) says. It counts ten; here
    both reflects are one file with two ports, and what passes between them makes it twelve."""
    a = [single(f, d, j, i) for i in range(len(f))]
    gam, t, g = (np.array([r[x] for r in a]) for x in ('gamma', 'l1', 'reflect'))
    o = 0 * f
    all_ = np.concatenate([two_loads.through(d['clean'](k), s) for k, s in ((f"line{j['lines'][0]}", mat(o, o + 1, o + 1, o)), (f"line{j['lines'][1]}", mat(o, t, t, o)), (j['reflect'], mat(g, o, o, g)))], 1)
    free = [0, 1, 2, 3, 4, 5, 7]  # of the eight terms one is 1, E of port 1
    terms = np.insert(np.array([np.linalg.lstsq(m[:, free], -m[:, 6], rcond=None)[0] for m in all_]), 6, 1, 1)
    m = d['raw']['match']
    s = two_loads.correct(terms, mat(m[:, 0, 0], o, o, m[:, 1, 1]))
    return gam, np.stack([s[:, 0, 0], s[:, 1, 1]], 1), np.sin(gam.imag * a[0]['longer']) ** 2


def circuit(w, x):
    """Impedance of a load: its resistance at 0 Hz with an inductance in line, a capacitance across both and a short line ahead. In units of
    the resistance and the highest frequency."""
    zl = 1 / (1j * w * x[1] / OHMS / w[-1] + 1 / (OHMS + 1j * w * x[0] * OHMS / w[-1]))
    if len(x) < 4:
        return zl
    zq, th = OHMS * x[2], x[3] * w / w[-1]
    return zq * (zl + 1j * zq * np.tan(th)) / (zq + 1j * zl * np.tan(th))


def found(w, part):
    """What the product found a load to be, in the units of `circuit`."""
    return [part['henries'] * w[-1] / OHMS, part['farads'] * w[-1] * OHMS, *([part['line']['ohms'] / OHMS, part['line']['seconds'] * w[-1]] if part.get('line') else [])]


def search(f, seen, line):
    """trl (11) to (13) with all points of the sweep: does a search of SciPy that starts where the product ended stay there? Gives the sums
    of squares of the product's answer and of SciPy's, and SciPy's answers for both ports together and each alone."""
    w, (gam, refl, clear) = TAU * f, seen

    def misses(v, ports):
        zc, out, size = gam / (1j * w * line['farads'] * np.exp(v[0])), [], (len(v) - 1) // len(ports)
        for i, p in enumerate(ports):
            zl = circuit(w, v[1 + i * size:1 + (i + 1) * size])
            e = np.sqrt(clear) * ((zl - zc) / (zl + zc) - refl[:, p])  # (12)
            out += [e.real, e.imag]
        return np.concatenate(out)
    start = lambda ports: np.array([0, *[x for p in ports for x in found(w, line['parts'][p])]])
    fits = [least_squares(misses, start(p), args=(p,), xtol=1e-14, ftol=1e-14, gtol=1e-14, x_scale='jac') for p in ((0, 1), (0,), (1,))]
    return dict(line=line, begin=start((0, 1)), cost=(misses(start((0, 1)), (0, 1)) ** 2).sum() / 2, fits=fits, misfit=np.sqrt(2 * fits[0].cost / clear.sum() / 2), clear=clear, gam=gam)


def multiline(t, n_, m, lengths, expected, kind, mid):
    """The same with the share of every line, mtrl (8), worked out again until no share changes by .001. Three lines count the same."""
    h = np.ones(len(t))
    for _ in range(30):
        a = equal_or_not(t, n_, m, lengths, expected, kind, h)
        r = np.array([np.linalg.norm(x) for x in a['left']])
        following = np.minimum(1, (8 ** .5 + 2 ** .5) / 2.710 * np.median(r) / r)  # 1.566 to four digits
        if len(t) < 4 or max(abs(following - h)) < 1e-3:
            break
        h = following
    assert max(h * a['misses']) < .2, 'here one line in turn has to be left out'
    return a | dict(h=h)


def equal_or_not(t, n_, m, lengths, expected, kind, h):
    """Multiline TRL after Hatab 2022 at one frequency, with the 4x4 eigenvalue problem itself. `t`: the lines as S, `m`, `n_`: the reflect."""
    T, l = waves(t), lengths - lengths[0]
    V, D = T.transpose(0, 2, 1).reshape(-1, 4).T, det(T)  # columns: the lines, entries 11, 21, 12, 22
    PQ = np.array([[0, 0, 0, 1], [0, 0, -1, 0], [0, -1, 0, 0], [1, 0, 0, 0]])
    M = V * np.sqrt(h)
    K = M.T @ PQ @ M / D[:, None]  # mtrl (2)
    a, b = np.linalg.svd(K)[0][:, :2].T.conj()  # weights that span what the lines have in common
    flat = lambda x: x.reshape(2, 2).T  # a vector as a matrix

    def flat_ones(p, q):  # mtrl (4): the two sums without inverse
        P, R = flat(p), flat(q)
        x = np.roots([det(R), det(P + R) - det(P) - det(R), det(P)])
        return [p + s * q for s in x]
    same = flat_ones(M @ a, M @ b)
    e = np.exp(-np.outer([1, -1], l) * expected)
    # The first one is left where the lines fall with length.
    weight = lambda x, s: abs((np.sqrt(h) * e[s].conj() * (M.T @ PQ @ x)).sum())
    fall = [weight(x, 1) / weight(x, 0) for x in same]
    x1, x4 = (same[0], same[1]) if fall[0] > fall[1] else (same[1], same[0])
    null = np.linalg.svd(np.stack([(M / D) @ a, (M / D) @ b]) @ PQ)[2][2:].conj()
    other = flat_ones(*null)
    along = flat(x1)[1, 0] / flat(x1)[0, 0]
    miss = [abs(along * flat(x)[0] - flat(x)[1]).sum() / np.linalg.norm(x) for x in other]
    x2, x3 = other if miss[0] < miss[1] else other[::-1]  # a1 b2 and a2 b1
    X1, X2, X3, X4 = map(flat, (x1, x2, x3, x4))
    a21, b12 = (X1[1, 0] / X1[0, 0] + X2[1, 1] / X2[0, 1]) / 2, (X1[0, 1] / X1[0, 0] + X3[1, 1] / X3[1, 0]) / 2
    a12, b21 = (X4[0, 1] / X4[1, 1] + X3[0, 0] / X3[1, 0]) / 2, (X4[1, 0] / X4[1, 1] + X2[0, 0] / X2[0, 1]) / 2
    L, R = np.array([[1, a12], [a21, 1]]), np.array([[1, b12], [b21, 1]])
    plain = np.array([scattering(inv(L) @ x @ inv(R)) for x in T])
    both_ways = plain[:, [1, 0], [0, 1]]
    u = both_ways @ np.linalg.svd(np.sqrt(h)[:, None] * both_ways)[2][0].conj()  # what both directions of all lines have in common
    far_ = abs(l[:, None] - l).max(1)
    r = np.argmin(far_)
    y = np.log(u / u[r])
    y = y.real + 1j * (y.imag - TAU * np.round((y.imag + expected.imag * (l - l[r])) / TAU))
    gamma = -(lambda x: (h * x * y).sum() / (h * x * x).sum())(l - (h * l).sum() / h.sum())  # mtrl (5)
    gamma = gamma.real + 1j * abs(gamma.imag)
    turned = -np.angle(u / u[0])
    turned += TAU * np.round((gamma.imag * l - turned) / TAU)
    ideal = np.exp(-gamma * l)
    k21, k12 = ((h * abs(ideal) ** 2).sum() / (h * ideal.conj() * plain[:, i, q]).sum() for i, q in ((1, 0), (0, 1)))  # mtrl (7)
    s1, s2 = (m - a12) / (1 - a21 * m), (b21 + n_) / (1 + b12 * n_)
    pq = 1 / (k12 * k21)
    p = np.sqrt(s1 / s2 * pq)
    g = s1 / p
    if g.real * (-1 if kind == 'short' else 1) < 0:
        g, p = -g, -p
    fix = lambda s: (lambda z: np.array([[z[0, 0] / p, z[0, 1] * k12], [z[1, 0] * k21, z[1, 1] * p / pq]]))(scattering(inv(L) @ waves(s) @ inv(R)))
    left = [[z[0, 0], z[1, 1], z[0, 1] - i, z[1, 0] - i] for z, i in ((fix(s), i) for s, i in zip(t, ideal))]
    return dict(gamma=gamma, turned=turned, reflect=g, fix=fix, left=left, misses=np.array([max(map(abs, x)) for x in left]))


def many(f, d, j):
    """The lengths as the lines show them, mtrl (6), and the calibration at all points with them."""
    t = np.stack([d['clean'](f'line{i}') for i in j['lines']], 1)
    typed, r = LENGTHS[j['lines']] - LENGTHS[j['lines'][0]], d['raw'][j['reflect']]
    tau = np.array([0, *[delay(f, t[:, 0], t[:, i]) for i in range(1, t.shape[1])]])
    speed = tau @ typed / (tau @ tau)
    run = lambda lengths, v: [multiline(t[k], r[k, 1, 1], r[k, 0, 0], lengths, 1j * TAU * f[k] / v, j['reflect'], 0) for k in range(len(f))]
    first = run(tau * speed, speed)
    beta = np.array([q['gamma'].imag for q in first])
    told = np.max([abs(np.sin(beta * (a - b))) for a in tau * speed for b in tau * speed], 0) >= np.sin(np.pi / 9)
    seen = beta[told] @ np.array([q['turned'] for q in first])[told] / (beta[told] @ beta[told])
    scale = seen @ typed / (seen @ seen)
    return seen * scale, run(seen * scale, speed * scale), t


def halves(f, t, k):
    """deembed (2): the root of the matrix, by its eigenvalues. Of the four roots the one whose determinant is the root of the
    determinant next to 1, and whose phase is half that of the board counted from 0 Hz."""
    lam, v = np.linalg.eig(waves(t[k]))
    r = np.sqrt(lam)
    want = np.sqrt(det(waves(t[k])))
    r[1] = r[1] if abs(r[0] * r[1] - want) < abs(r[0] * r[1] + want) else -r[1]
    h = scattering(v @ np.diag(r) @ inv(v))
    turn = np.unwrap(np.angle(t[:, 1, 0]))[k] / 2
    return h if (h[1, 0] * np.exp(-1j * turn)).real > 0 else scattering(-v @ np.diag(r) @ inv(v))


def straight(x, y, g):
    return np.polyfit(x, y, 1, w=np.sqrt(g))[::-1]


def series(f, s):
    """part (1) to (4) and (6) of a capacitor in line."""
    w = TAU * f
    z = Z0 * ((1 + s[:, 0, 0]) * (1 + s[:, 1, 1]) - s[:, 0, 1] * s[:, 1, 0]) / (2 * s[:, 1, 0])
    turn = next((i for i in range(1, len(f)) if z[i].imag > 0 and z[min(i + 1, len(f) - 1)].imag > 0), None)
    srf = None if turn is None else f[turn - 1] + (f[turn] - f[turn - 1]) * z[turn - 1].imag / (z[turn - 1].imag - z[turn].imag)
    u = f <= (srf or np.inf)
    g = (2 * Z0 / abs(2 * Z0 + z[u]) ** 2) ** 2
    a, b = straight(w[u] ** 2, w[u] * z[u].imag, g / w[u] ** 2)
    c, l, r = -1 / a, b, np.median(z[u].real)
    model = r + 1j * (w[u] * l - 1 / (w[u] * c))
    return dict(c=c, l=l, r=r, srf=srf, to=f[u][-1], misfit=np.sqrt((g * abs(z[u] - model) ** 2).sum() / (g * abs(z[u]) ** 2).sum()), z=z)


# ---- the text that is shown ----
UNITS = {'G': 1e9, 'M': 1e6, 'k': 1e3, '': 1, 'm': 1e-3, 'µ': 1e-6, 'n': 1e-9, 'p': 1e-12, 'f': 1e-15}
SMALL = str.maketrans('⁰¹²³⁴⁵⁶⁷⁸⁹', '0123456789')
number = lambda s: (lambda m: float(m[1]) * 10 ** -int(m[2].translate(SMALL)) if m[2] else float(m[1]))(re.match(r'(-?[\d.]+)(?: × 10⁻([⁰-⁹¹²³]+))?$', s.replace('−', '-')))
last = lambda v, n: .5 * 10 ** (np.floor(np.log10(abs(v) or 1)) - n + 1) * 1.000001  # half a step of the n-th digit
ERRORS, COUNT = [], {}


def same(what, text, value, how, *more):
    """Does the text show the value, to half a step of its last digit?"""
    off = None
    if how == 'polar':
        size, turn = text.split(' ∠ ')
        a = number(size)
        off = abs(a - abs(value)) > last(value and abs(value), 4) or abs(value) > 0 and abs((float(turn[:-1].replace('−', '-')) - np.degrees(np.angle(value)) + 180) % 360 - 180) > .005001
    elif how == 'rect':
        digits, by, unit = more
        q = re.match(r'(−?[\d.]+) ([+−]) j([\d.]+)(?: (.*))?$', text)
        v = q and complex(number(q[1]), (-1 if q[2] == '−' else 1) * float(q[3]))
        off = not q or (q[4] or '') != unit or max(abs((v - value * by).real), abs((v - value * by).imag)) > .500001 * 10 ** -digits
    elif how == 'qty':
        digits, unit = more
        q = re.match(r'(−?[\d.]+) (.?)' + unit + r'(?:（偏電容）)?$', text)
        off = not q or abs(number(q[1]) * UNITS[q[2]] - value) > last(value, digits)
    elif how == 'fixed':
        digits, unit = more
        off = not text.endswith(unit) or abs(number(text[:len(text) - len(unit)]) - value) > .500001 * 10 ** -digits
    elif how == 'sig':
        digits, unit = more
        off = not text.endswith(unit) or abs(number(text[:len(text) - len(unit)]) - value) > last(value, digits)
    COUNT[how] = COUNT.get(how, 0) + 1
    if off:
        ERRORS.append(f'{what}: shown {text}, worked out {value}')


def looks(what, text, y, f):
    """A reflecting board as the one part that it looks like."""
    z = Z0 / y
    if abs(z) < Z0:
        same(what, text, z.imag / (TAU * f), 'qty', 3, 'H') if z.imag >= 0 else same(what, text[3:], z, 'rect', 2, 1, 'Ω')
    else:
        same(what, text, y.imag / Z0 / (TAU * f), 'qty', 3, 'F') if y.imag >= 0 else same(what, text[3:], y / Z0, 'rect', 2, 1e3, 'mS')


ohm_text = lambda what, text, v: same(what, text, v, 'fixed', 2 if abs(v) < 10 else 1, ' Ω')
percent = lambda what, text, v: same(what, text, v * 100, 'sig', 2, ' %')
mc = lambda v: complex(v['re'], v['im']) if isinstance(v, dict) else np.array([mc(x) for x in v]) if isinstance(v, list) else v
worst = {}


def parts_shown(what, text, x, w):
    """A load in words, with the parts `x` in the units of `circuit`."""
    words = re.match(r'49\.0 Ω 串聯 (.*?)、並聯 (.*?)(?:，前面有 (.*?) 的線 (.*))?$', text)
    # Less than 1 fH or 1 aF is what a fit leaves of nothing, and is shown as 0.
    some = lambda v, least: 0 if abs(v) < least else v
    same(f'{what} L', words[1], some(x[0] * OHMS / w[-1], 1e-15), 'qty', 3, 'H'), same(f'{what} C', words[2], some(x[1] / OHMS / w[-1], 1e-18), 'qty', 3, 'F')
    assert (words[3] is not None) == (len(x) == 4), text
    if len(x) == 4:
        ohm_text(f'{what} line', words[3], x[2] * OHMS), same(f'{what} t', words[4], x[3] / w[-1], 'qty', 2, 's')


def nothing_better(who, a):
    """SciPy finds no smaller sum of squares than the product has, and stays at the same parts. What they leave is the same too."""
    close(f'squares {who}', a['cost'] / a['fits'][0].cost, 1, 1e-8), close(f'parts {who}', a['fits'][0].x[1:], a['begin'][1:], 1e-5), close(f'misfit {who}', a['line']['misfit'] / a['misfit'], 1, 1e-7)


def close(what, got, want, allowed=1e-9):
    d = float(np.max(far(mc(got), want) / np.maximum(1, abs(np.asarray(want)))))
    name = what.split(' ')[0]
    worst[name] = max(worst.get(name, 0), d)
    if not d <= allowed:
        ERRORS.append(f'{what}: {d:.1e} apart')


# ---- the files ----
loaded = {k: fetch(BASE + name, blob) for k, (name, blob) in FILES.items()}
f = loaded['dut'][0]
assert len(f) == 197 and all(np.array_equal(v[0], f) for v in loaded.values())
plain = {k: v[1] for k, v in loaded.items()}
gf, gr = .11 * np.exp(-1j * f / 9e9), .08 * np.exp(1j * f / 2.1e10)  # what either port of an analyzer may send back


def with_switch(s):
    """Readings when the far port sends something back: a2 = ΓF b2 forward, a1 = ΓR b1 reverse, model (3)."""
    b2, b1 = s[:, 1, 0] / (1 - s[:, 1, 1] * gf), s[:, 0, 1] / (1 - s[:, 0, 0] * gr)
    return mat(s[:, 0, 0] + s[:, 0, 1] * gf * b2, b1, b2, s[:, 1, 1] + s[:, 1, 0] * gr * b1)


leak = mat(0 * f, 2e-3 * np.exp(1j * f / 5e9), -1e-3 + 2e-3j + 0 * f, 0 * f)
TWO = ('line0', 'line1', 'line2', 'line3', 'line4', 'line5', 'dut')
sets = {'plain': plain, 'switched': {**{k: with_switch(v) if k in TWO else v for k, v in plain.items()}, 'ahead': gf, 'back': gr},
        'leaky': {**{k: with_switch(v) + leak if k in TWO else v for k, v in plain.items()}, 'leak': leak}}
data = {name: dict(raw=s, clean=(lambda s: lambda k: without_switch(s[k], gf, gr) if 'ahead' in s else s[k])(s)) for name, s in sets.items()}
# What a second load reads behind the launch of port 2, which LRM with equal loads finds. Both loads are then known, and so is the device.
even = reflects(f, data['plain'], 'lrm')
second = Z0 / (70 + 1j * TAU * f * 1.5e-11)
behind_2 = np.stack([inv(inv(A) @ waves(t)) @ np.array([1, reflection(y)]) for A, t, y in zip(even['A'], plain['line0'], second)])
other = mat(plain['match'][:, 0, 0], 0 * f, 0 * f, behind_2[:, 1] / behind_2[:, 0])
sets['uneven'] = {**sets['switched'], 'match': other, 'known': mat(reflection(even['yl']), 0 * f, 0 * f, reflection(second))}
data['uneven'] = dict(raw=sets['uneven'], clean=data['switched']['clean'])
both = {k: fetch(SKRF + name, blob) for k, (name, blob) in BOARDS.items()}
g_ = both['line0'][0]
assert np.array_equal(g_, both['dut'][0]) and g_[0] > 0
sets['cut'] = {k: v[1] for k, v in both.items()}

offset = dict(delayPs=12.5, lossGohmPerS=2.3, offsetZ0=50)
IDEAL = {k: dict(kind='ideal') for k in ('short', 'open', 'load', 'thru')}
KIT = dict(short=dict(kind='model', offset=offset, parameters=dict(L0=5e-12, L1=-1e-22, L2=2e-33, L3=-1e-44)), open=dict(kind='model', offset=offset, parameters=dict(C0=8e-15, C1=-3e-25, C2=2e-35, C3=1e-46)), load=dict(kind='ideal'), thru=dict(kind='model', offset=dict(delayPs=2.9, lossGohmPerS=2.3, offsetZ0=51), parameters={}))
jobs = [dict(method='sol', set='plain', definitions=IDEAL), dict(method='sol', set='plain', definitions=KIT), dict(method='solt', set='plain', thru='line0', definitions=IDEAL), dict(method='solt', set='leaky', thru='line1', definitions=KIT),
        dict(method='solt', set='switched', thru='line1', definitions={**KIT, 'thru': dict(kind='unknown')}), *[dict(method=m, set=s) for m in ('lrm', 'lrrm') for s in ('plain', 'switched')],
        *[dict(method=m, set='uneven', value=True) for m in ('lrm', 'lrrm')], dict(method='lrm', set='switched', line=3), dict(method='lrrm', set='plain', line=4),
        *[dict(method='trl', set=s, lines=l, reflect=r) for s, l, r in (('plain', [0, 3], 'open'), ('switched', [1, 4], 'short'))], *[dict(method='mtrl', set=s, lines=l, reflect=r) for s, l, r in (('plain', [0, 1, 2, 3, 4, 5], 'open'), ('switched', [0, 2, 5], 'short'))],
        dict(method='deembed', set='plain'), dict(method='split', set='plain')]
for j in jobs:
    j['at'] = AT
jobs.append(dict(method='split', set='cut', inTime=True, at=(5e8, 4e9, 9e9)))
assert np.allclose(np.diff(f), .25e9)

# Pads to ground and in line around a capacitor, with the scatter of a good reading.
g = np.linspace(5e7, 1e10, 200)
wg, rng = TAU * g, np.random.default_rng(20)
chain = lambda *m: __import__('functools').reduce(np.matmul, m)
to_ground, in_line = lambda y: mat(1 + 0 * y, 0 * y, y, 1 + 0 * y), lambda z: mat(1 + 0 * z, z, 0 * z, 1 + 0 * z)
padl, padr = (chain(to_ground(1j * wg * c), in_line(1j * wg * 1.4e-10)) for c in (1.5e-13, 1.3e-13))
padr = chain(in_line(1j * wg * 1.4e-10), to_ground(1j * wg * 1.3e-13))
noisy = lambda t: (lambda s: s + 2e-4 * (rng.normal(size=s.shape) + 1j * rng.normal(size=s.shape)))(a2s(t, Z0))
pads = dict(part=noisy(chain(padl, in_line(.15 + 1j * wg * 4.2e-10 + 1 / (1j * wg * 4.7e-12)), padr)), empty=noisy(chain(padl, in_line(1 / (1j * wg * 1.1e-14)), padr)), bridged=noisy(chain(padl, in_line(1j * wg * 1e-10), padr)))

flat_ = lambda a: np.stack([a.real, a.imag], -1).ravel().tolist()
done = subprocess.run(['node', '--max-old-space-size=3000', '-e', JS], cwd=ROOT, text=True, capture_output=True, input=json.dumps(dict(f=f.tolist(), g=g.tolist(), ohms=OHMS, lengths=LENGTHS.tolist(), jobs=jobs,
    sets={n: {k: flat_(v) for k, v in s.items()} for n, s in sets.items()}, grids=dict(cut=g_.tolist()), pads={k: flat_(v) for k, v in pads.items()}, analyzers=[dict(ps=53.7, loss=.01, reflects=0), dict(ps=41.0, loss=.004, reflects=.06)])))
assert done.returncode == 0, done.stderr[-3000:]
got = json.loads(done.stdout)
seen = {}
kept = {}
once = lambda key, make: kept.setdefault(key, None) or kept.__setitem__(key, make()) or kept[key]

for q in got['shown']:
    j, t, n, hz, ch = q['job'], dict(q['text']), q['worked'], q['hz'], q['chapter']
    k = int(np.argmin(abs((g if ch in ('adapter', 'pads', 'part') else f) - hz)))
    who = f"{j.get('method', 'adapter')} {j.get('set', '')} {hz / 1e9:g} GHz"
    used = set()
    seen.setdefault(ch, []).append((who, used, set(t)))

    def show(key, value, how='polar', *more):
        used.add(key)
        same(f'{who} {key}', t[key], value, how, *more) if key in t else ERRORS.append(f'{who} {key}: not shown')

    def corrected(raw, made, allowed=1e-9):
        close(who, n['raw'], raw), close(who, n['corrected'], made, allowed)
        for key, s in (('raw', raw), ('done', made)):
            show(key + '21', s[1, 0]), show(key + '11', s[0, 0])

    def model(raw, b):
        m = q['model']
        mine = dict(m11=raw[0, 0], **(dict(m21=raw[1, 0], m12=raw[0, 1], m22=raw[1, 1]) if raw.size > 1 else {}), **b, **(dict(gf=gf[k], gr=gr[k]) if 'gf' in m else {}))
        assert set(m) == set(mine), (who, set(m) ^ set(mine))
        seen.setdefault('model', []).append((who, set(mine), set(m)))
        for key, v in mine.items():
            same(f'{who} model {key}', m[key], v, 'polar')

    if j.get('set') == 'cut':
        k = int(np.argmin(abs(g_ - hz)))
        raw, board = sets['cut']['dut'][k], sets['cut']['line0']
    elif ch not in ('adapter', 'pads', 'part'):
        d = data[j['set']]
        raw = d['clean']('dut')[k]
    if ch == 'sol':
        kinds = ('short', 'open', 'load')
        known, read = np.array([standard(x, j['definitions'][x], hz) for x in kinds], complex), np.array([d['raw'][x][k, 0, 0] for x in ('short', 'open', 'match')])
        b, m = own_side(known, read), d['raw']['dut'][k, 0, 0]
        ms, mo, ml = read
        if j['definitions'] == IDEAL:  # (4)
            close(who, [b['ed'], b['es'], b['er']], [ml, (mo + ms - 2 * ml) / (mo - ms), 2 * (mo - ml) * (ml - ms) / (mo - ms)])
        gm = behind(m, b)
        close(who, n['corrected'], gm), close(who, [n['box'][x] for x in ('directivity', 'match', 'tracking')], list(b.values()))
        for key, v in dict(ms=ms, mo=mo, ml=ml, gs=known[0], go=known[1], gl=known[2], **b, raw=m, done=gm).items():
            show(key, v)
        show('z', Z0 * (1 + gm) / (1 - gm), 'rect', 2, 1, 'Ω'), model(np.array([[m]]), b)
    elif ch == 'solt':
        de = j['definitions']
        l, r = (port_errors(d, de, k, p) for p in (0, 1))
        M, lk = d['clean'](j['thru'])[k], leak[k] if j['set'] == 'leaky' else np.zeros((2, 2))
        if de['thru']['kind'] == 'unknown':
            def unknown(i, sign=1):  # (7)
                l, r, M = port_errors(d, de, i, 0), port_errors(d, de, i, 1), d['clean'](j['thru'])[i]
                ef = sign * np.sqrt(l['er'] * r['er'] * M[1, 0] / M[0, 1])
                fw, rv = dict(el=r['es'], et=ef), dict(el=l['es'], et=l['er'] * r['er'] / ef)
                return fw, rv, solt(l, r, M, fw, rv, lk)
            # Twice the phase of the thru goes on from point to point, and at the lowest frequency a short one is near 0.
            phase = np.unwrap(2 * np.angle([unknown(i)[2][1, 0] for i in range(len(f))])) / 2
            phase -= np.pi * np.round(phase[0] / np.pi)
            fw, rv, made = unknown(k)
            if (made[1, 0] * np.exp(-1j * phase[k])).real < 0:
                fw, rv, made = unknown(k, -1)
            show('t21', made[1, 0]), show('t12', made[0, 1]), show('t11', made[0, 0]), close(who, n['thru'], made)
        else:
            s, way = standard('thru', de['thru'], hz), []
            for p, own in ((0, l), (1, r)):  # (1) to (3), and the reverse with both ports exchanged
                o = 1 - p
                rho = behind(M[p, p], own)
                el = (rho - s[p, p]) / (s[0, 1] * s[1, 0] + s[o, o] * (rho - s[p, p]))
                way.append(dict(el=el, et=(M[o, p] - lk[o, p]) * ((1 - own['es'] * s[p, p]) * (1 - el * s[o, o]) - own['es'] * el * s[0, 1] * s[1, 0]) / s[o, p]))
            fw, rv = way
        for key, v in dict(**l, **{x + '2': v for x, v in r.items()}, elf=fw['el'], elr=rv['el'], etf=fw['et'], etr=rv['et']).items():
            show(key, v)
        corrected(raw, solt(l, r, raw, fw, rv, lk)), model(raw, l)
    elif ch in ('lrm', 'lrrm'):
        w, line, loads = TAU * f, q.get('line'), None
        if j.get('value'):  # the files of both loads say what they are
            loads = [reflection(d['raw']['known'][:, p, p]) for p in (0, 1)]
            for p in (0, 1):
                show(f'load{p + 1}', d['raw']['known'][k, p, p])
        elif line:  # thru, line and the reflect are a TRL calibration, which tells both loads
            fit = once(('line', ch, j['set']), lambda: search(f, told(f, d, dict(lines=[0, j['line']], reflect='short' if ch == 'lrm' else 'open', timed=True)), line))
            x = [found(w, p) for p in line['parts']]
            loads = [Z0 / circuit(w, v) for v in x]
            nothing_better(who, fit), percent(f'{who} lineMisfit', t['lineMisfit'], fit['misfit'])
            for p in (0, 1):
                half = len(fit['begin']) // 2
                close(f'load {who}', Z0 / circuit(w, fit['fits'][0].x[1 + p * half:1 + (p + 1) * half]), loads[p], 1e-5)
                parts_shown(f'{who} load{p + 1}', t[f'load{p + 1}'], x[p], w)
            assert t['lineBand'] == '1–50 GHz', t['lineBand']
            used.update(('load1', 'load2', 'lineBand', 'lineMisfit'))
        a = once((ch, j['set'], j.get('line')), lambda: reflects(f, d, ch, loads))
        if loads:
            show('zlc', a['carried'][k]), show('yl2', loads[1][k], 'rect', 3, 1, '')
            close(who, n['loads'], [y[k] for y in loads]), close(who, n['match']['moved'], a['carried'][k])
            if ch == 'lrm':  # the same device from the eight error terms as unknowns
                terms, _ = once(('two', j['set'], j.get('line')), lambda: two_loads.solve(d['clean']('line0'), *[[d['raw'][x][:, p, p] for p in (0, 1)] for x in ('short', 'match')], [reflection(y) for y in loads]))
                close(f'two_loads {who}', mc(n['corrected']), two_loads.correct(terms, d['clean']('dut'))[k], 1e-9)
            if ch == 'lrm' and j.get('value'):  # made so that the device is the one of equal loads
                close(f'known {who}', mc(n['corrected']), even['done'][k], 1e-9)
        # The three numbers have a common factor that means nothing: the product's first one sets it.
        abc = a['abc'][k] * (mc(n['alpha']) / a['abc'][k, 0])
        pairs = {'s': a['pair']['short'], 'o': a['third_pair'], 'l': a['pair']['match']}
        for x, v in pairs.items():
            for key, p in zip(('w' + x, 'm2' + x, 'z' + x), v):
                show(key, p[k])
        for key, v in dict(alpha=abc[0], beta=abc[1], gamma=abc[2], closed=a['down'][k], open=a['up'][k], ml=a['pair']['match'][0][k]).items():
            show(key, v)
        close(who, [n['alpha'], n['beta'], n['gamma']], abc), close(who, [n['closed'], n['open']], [a['down'][k], a['up'][k]], 1e-8)
        if ch == 'lrrm':
            percent(f'{who} misfit', t['misfit'], a['left'][k]), used.add('misfit')
        show('yl', a['yl'][k], 'rect', 3, 1, '')
        if not j.get('value'):
            ohm_text(f'{who} ohms', t['ohms'], OHMS), used.add('ohms')
        if not loads:
            show('henries', a['henries'], 'qty', 3, 'H'), used.add('band')
            assert t['band'] == '1–50 GHz', t['band']
        looks(f'{who} shortIs', t['shortIs'], a['short'][k], hz), looks(f'{who} openIs', t['openIs'], a['third'][k], hz)
        used.update(('shortIs', 'openIs'))
        corrected(raw, a['done'][k], 1e-8), model(raw, box(a['A'][k]))
        s = a['done'][k]
        show('series', Z0 * ((1 + s[0, 0]) * (1 + s[1, 1]) - s[0, 1] * s[1, 0]) / (2 * s[1, 0]), 'rect', 2, 1, 'Ω')
    elif ch in ('trl', 'mtrl'):
        if ch == 'trl':
            a = single(f, d, j, k)
            gamma, s, longer = a['gamma'], a['done'], a['longer']
            for key, v in dict(l1=a['l1'], l2=a['l2'], product=a['l1'] * a['l2'], pg=a['pg'], gp=a['gp']).items():
                show(key, v)
            show('degrees', np.degrees(a['turn']), 'fixed', 1, '°'), close(who, [n['transmission'], n['other']], [a['l1'], a['l2']]), model(raw, box(a['A']))
        else:
            lengths, all_, lines = once((ch, j['set']), lambda: many(f, d, j))
            a, longer = all_[k], lengths[-1] - lengths[0]
            gamma, s = a['gamma'], a['fix'](raw)
            close(who, n['lengths'], lengths)
            for i, (length, miss, share) in enumerate(zip(lengths, a['misses'], a['h'])):
                name = f'線 {i}' if i else '直通'
                assert q['rows']['lengths'][i][0] == q['rows']['misses'][i][0] == q['rows']['shares'][i][0] == name
                same(f'{who} length {i}', q['rows']['lengths'][i][1], round(length * 1e3, 9), 'sig', 5, ' mm'), same(f'{who} miss {i}', q['rows']['misses'][i][1], miss, 'sig', 2, ''), same(f'{who} share {i}', q['rows']['shares'][i][1], share, 'fixed', 2, '')
            used.update(('lengths', 'misses', 'shares'))
            show('trace', np.trace(inv(waves(lines[k, -1])) @ waves(lines[k, 0])), 'rect', 3, 1, ''), show('expected', 2 * np.cosh(gamma * longer), 'rect', 3, 1, '')
        close(who, n['gamma'], gamma, 1e-7), close(who, n['reflect'], a['reflect'], 1e-7), corrected(raw, s, 1e-7)
        show('longer', longer * 1e3, 'sig', 5, ' mm'), show('alpha', gamma.real * 20 / np.log(10), 'sig', 3, ' dB/m'), show('beta', gamma.imag, 'sig', 4, ' rad/m'), show('eps', (C0 * gamma.imag / TAU / hz) ** 2, 'fixed', 2, '')
        show('reflect', a['reflect']), looks(f'{who} reflectIs', t['reflectIs'], reflection(a['reflect']), hz), used.add('reflectIs')

        def impedance():
            if ch == 'trl':
                return told(f, d, j)
            loads = np.array([(lambda s: (s[0, 0], s[1, 1]))(r['fix'](mat(d['raw']['match'][i, 0, 0], 1e-9, 1e-9, d['raw']['match'][i, 1, 1]))) for i, r in enumerate(all_)])
            gam = np.array([r['gamma'] for r in all_])
            return gam, loads, np.max([np.sin(gam.imag * (x - y)) ** 2 for x in LENGTHS[j['lines']] for y in LENGTHS[j['lines']]], 0)
        line, w = q['line'], TAU * f
        a = once(('zc', ch, j['set']), lambda: search(f, impedance(), line))
        mean = (a['clear'] * (a['gam'] / (1j * w)).real).sum() / a['clear'].sum() / line['farads']
        used.update(('zl', 'zl1', 'zl2', 'zcMisfit', 'zc1', 'zc2', 'zc', 'zcBand'))
        for key, x in zip(('zc', 'zc1', 'zc2'), a['fits']):
            ohm_text(f'{who} {key}', t[key], mean / np.exp(x.x[0]))
        ohm_text(f'{who} zl', t['zl'], OHMS), percent(f'{who} zcMisfit', t['zcMisfit'], a['misfit']), nothing_better(who, a)
        for i in (0, 1):
            parts_shown(f'{who} zl{i + 1}', t[f'zl{i + 1}'], found(w, line['parts'][i]), w)
        assert t['zcBand'] == '1–50 GHz'
    elif ch == 'deembed':
        if j.get('inTime'):  # (3) is checked by reference_ieee370.py; here what follows from it, seen from the impedance of the cut
            left, right = mc(n['left']), mc(n['right'])
            ohms, whole = n['cut']['ohms'], board[k]
            view = lambda s: renormalize_s(s[None], Z0, ohms)[0]
            S, L, R = view(whole), view(left), view(right)
            r11, l22 = (S[0, 0] - L[0, 0]) / S[1, 0], (S[1, 1] - R[1, 1]) / S[0, 1]  # (4)
            close(who, [R[0, 0], L[1, 1]], [r11, l22]), close(who, [L[1, 0] ** 2, R[1, 0] ** 2], [S[1, 0] * (1 - l22 * r11), S[0, 1] * (1 - l22 * r11)])
            # Where the impulse arrives, and the impedance that the step sees there, from the measured band alone.
            wide, half = np.concatenate([[1], board[:, 1, 0]]), np.concatenate([[board[0, 0, 0].real], board[:, 0, 0]])
            arrives = np.argmax(np.fft.irfft(wide, 16 * len(g_))) / (16 * g_[-1])
            show('cutDelay', n['cut']['seconds'] * 1e12, 'fixed', 1, ' ps'), ohm_text(f'{who} cutOhms', t['cutOhms'], ohms), used.add('cutOhms')
            echo = np.fft.irfft(half * np.exp(-.5 * (2.2 * np.arange(len(half)) / len(half)) ** 2), 2 * len(g_))
            step = np.concatenate([echo[-len(g_) // 8:], echo[:int(round(arrives * 2 * g_[-1])) + 1]]).sum()
            cut = dict(seconds=n['cut']['seconds'], seconds_here=arrives, ohms=ohms, ohms_here=Z0 * (1 + step) / (1 - step))
            assert abs(n['cut']['seconds'] - arrives) < 1 / (4 * g_[-1]) and abs(cut['ohms_here'] / ohms - 1) < .01, cut
        elif j['method'] == 'deembed':
            left, right = d['raw']['line1'][k], d['raw']['line2'][k]
        else:
            left = right = halves(f, d['raw']['line0'], k)
        close(who, [n['left'], n['right']], [left, right])
        show('l21', left[1, 0]), show('l11', left[0, 0]), show('r21', right[1, 0]), show('r22', right[1, 1])
        corrected(raw, scattering(inv(waves(left)) @ waves(raw) @ inv(waves(right))))  # (1)
    elif ch == 'adapter':
        e = {x: [{y: mc(v[x][y]) for y in v[x]} for v in q['terms']] for x in ('forward', 'reverse')}
        get = lambda way, name: np.array([v[name] for v in e[way]])
        edf, esf, erf, elf, etf, xf = (get('forward', x) for x in ('directivity', 'sourceMatch', 'reflectionTracking', 'loadMatch', 'transmissionTracking', 'isolation'))
        edr, esr, err, elr, etr, xr = (get('reverse', x) for x in ('directivity', 'sourceMatch', 'reflectionTracking', 'loadMatch', 'transmissionTracking', 'isolation'))
        tracks, paths = etf * etr, (err + edr * (elf - esr)) * (erf + edf * (elr - esf))  # (2)
        A, B, C, D = err - edr * esr, edr * elf, erf - edf * esf, edf * elr  # (4)
        roots = np.array([np.roots(v) for v in np.stack([A * C, A * D + B * C - tracks, B * D], -1)])  # (3)
        roots = np.take_along_axis(roots, np.argsort(-abs(roots), 1), 1)
        show('tracks', tracks[k]), show('paths', paths[k]), show('square', roots[k, 0]), show('other', max(abs(elf[k]), abs(elr[k])) / abs(roots[k, 1]), 'sig', 2, '')  # (5)
        square = roots[:, 0]
        if j['reflects']:  # (9) and (10): the thru as the analyzer read it, free of the switch terms
            ef, er = (np.array([mc(v[x]) for v in q['ends']]) for x in ('forward', 'reverse'))
            m = mat(edf + erf * elf / (1 - esf * elf), etr / (1 - esr * elr) + xr, etf / (1 - esf * elf) + xf, edr + err * elr / (1 - esr * elr))
            m = without_switch(m - mat(0 * xf, xr, xf, 0 * xf), ef, er)
            root = np.sqrt(erf * err)
            N = mat((m[:, 0, 0] - edf) / erf, m[:, 0, 1] / root, m[:, 1, 0] / root, (m[:, 1, 1] - edr) / err)
            a = inv(np.eye(2) + N @ mat(esf, 0 * esf, 0 * esf, esr)) @ N
            square = a[:, 0, 1] * a[:, 1, 0]
            percent(f'{who} r1', t['r1'], abs(a[:, 0, 0]).max()), percent(f'{who} r2', t['r2'], abs(a[:, 1, 1]).max())
        else:
            assert t['r1'] == t['r2'] == '不知道'
        used.update(('r1', 'r2'))
        tt = np.sqrt(abs(square)) * np.exp(.5j * np.unwrap(np.angle(square)))  # the adapter is short at the first frequency, so t starts near 1
        phase, near = np.unwrap(np.angle(tt)), []
        for turn in (0, 1, -1):
            p = phase + np.pi * turn
            tau = -(p * g).sum() / TAU / (g ** 2).sum()  # (6)
            near.append((abs(p + TAU * g * tau).max(), tau))
        bend, tau = near[0]
        show('t', np.sqrt(abs(roots[k, 0])) * np.exp(1j * np.angle(tt[k])) if not j['reflects'] else (lambda r: r if (r * np.conj(tt[k])).real > 0 else -r)(np.sqrt(roots[k, 0])))
        show('delay', tau * 1e12, 'fixed', 1, ' ps'), show('loss', -20 * np.log10(abs(tt[-1])), 'fixed', 2, ' dB'), show('flip', np.degrees(min(near[1:])[0]), 'fixed', 0, '°')
        used.add('bend')
        if t['bend'] == '小於 0.01°':
            assert np.degrees(bend) < .01, bend
        else:
            same(f'{who} bend', t['bend'], np.degrees(bend), 'sig', 2, '°')
    else:
        s = pads['part']
        p = series(g, s)
        z = Z0 * ((1 + s[k, 0, 0]) * (1 + s[k, 1, 1]) - s[k, 0, 1] * s[k, 1, 0]) * (1 / s[k, 1, 0] + 1 / s[k, 0, 1]) / 4  # part (1), the mean of both directions
        y = s2y(s[k:k + 1], Z0)[0]
        if ch == 'part':
            show('s21', s[k, 1, 0]), show('s11', s[k, 0, 0]), show('z', z, 'rect', 2, 1, 'Ω'), show('ceff', -1 / TAU / hz / z.imag, 'qty', 4, 'F')  # (3)
            show('c', p['c'], 'qty', 4, 'F'), show('l', p['l'], 'qty', 4, 'H'), ohm_text(f'{who} r', t['r'], p['r']), percent(f'{who} misfit', t['misfit'], p['misfit'])
            same(f'{who} to', t['to'][2:], p['to'] / 1e9, 'sig', 3, ' GHz'), show('srf', p['srf'] / 1e9, 'sig', 3, ' GHz'), show('srfLC', 1 / TAU / np.sqrt(p['l'] * p['c']) / 1e9, 'sig', 3, ' GHz')  # (6)
            used.update(('r', 'misfit', 'to'))
            continue
        show('z', -(1 / y[1, 0] + 1 / y[0, 1]) / 2, 'rect', 2, 1, 'Ω')
        show('y1', y[0, 0] + y[0, 1], 'rect', 2, 1e3, 'mS'), show('y2', y[1, 1] + y[1, 0], 'rect', 2, 1e3, 'mS')  # pads (1)

        def words(key, s):
            q_, used_ = series(g, s), t[key].split('，')
            used.add(key), same(f'{who} {key} C', used_[0], q_['c'], 'qty', 4, 'F'), same(f'{who} {key} L', used_[1], q_['l'], 'qty', 4, 'H'), ohm_text(f'{who} {key} R', used_[2], q_['r'])
        words('before', s)
        T, back = s2a(s, Z0), lambda t_: a2s(t_, Z0)
        if j['method'] == 'bridged':
            b = pads['bridged']
            tb = s2a(b, Z0)
            A, B, C = (tb[:, 0, 0] + tb[:, 1, 1]) / 2, tb[:, 0, 1], tb[:, 1, 0]
            m = (b[:, 1, 0] + b[:, 0, 1]) / 2
            yp, zp = C / (1 + A), B / 2  # pads (3)
            halves_ = [(mat(1 + 0 * yp, zp, yp, 1 + yp * zp), mat(1 + yp * zp, zp, yp, 1 + 0 * yp)), (lambda y_, z_: (mat(1 + y_ * z_, z_, y_, 1 + 0 * y_), mat(1 + 0 * y_, z_, y_, 1 + y_ * z_)))(C / 2, B / (1 + A))]
            bare = [back(inv(l) @ T @ inv(r)) for l, r in halves_]  # pads (4)
            add = in_line(1j * wg * .5e-10)
            bare = [back(add @ s2a(x, Z0) @ add) for x in bare]
            c, l = (straight(wg ** 2, v / wg, wg ** 2)[0] for v in (yp.imag, B.imag))
            show('half', c, 'qty', 3, 'F'), show('both', l, 'qty', 3, 'H'), show('bridge', 1e-10, 'qty', 3, 'H'), show('uneven', far(b[:, 0, 0], b[:, 1, 1]).max(), 'fixed', 3, '')
            words('bare', bare[0]), used.update(('below', 'apart'))
            assert t['below'] == '到 10 GHz'
            for piece, top in zip(t['apart'].split('，'), (2.5e9, 5e9, 1e10)):
                same(f'{who} apart', piece.split(' 以下 ')[1], far(bare[0], bare[1])[g <= top].max(), 'fixed', 3, '')
        else:
            ys, zs = s2y(pads['empty'], Z0), series(g, pads['empty'])['z']
            h = wg ** 2 * abs(zs) ** 2 / abs(2 * Z0 + zs) ** 2
            c1, c2 = (straight(wg ** 2, v.imag / wg, h)[0] for v in (ys[:, 0, 0] + ys[:, 0, 1], ys[:, 1, 1] + ys[:, 1, 0]))  # pads (6)
            show('c1', c1, 'qty', 3, 'F'), show('c2', c2, 'qty', 3, 'F'), show('l', 3e-10, 'qty', 3, 'H')
            assert t['cTo'] == '到 10 GHz'
            used.add('cTo')
            bare = inv(to_ground(1j * wg * c1)) @ T @ inv(to_ground(1j * wg * c2))
            words('opened', back(bare)), words('bare', back(inv(in_line(1j * wg * 1.5e-10)) @ bare @ inv(in_line(1j * wg * 1.5e-10))))

# Is a name beside a chapter without a check, or a text that one of the jobs shows?
for ch, keys in got['sides'].items():
    all_, but = seen.get(ch, []), ELSEWHERE.get(ch, (set(),))[0]
    left = set(keys) - set().union(*[u for _, u, _ in all_]) - but - {'by'}
    assert not left, f'{ch}: nobody checks {sorted(left)}'
    for who, used, shown in all_:
        left = (shown & set(keys)) - used - but
        assert not left, f'{who}: nobody checks {sorted(left)}'
for names, script in ELSEWHERE.values():
    assert (Path(__file__).parent / script).is_file()
assert not ERRORS, '\n'.join([f'{len(ERRORS)} differ', *ERRORS[:40]])


# ---- boards at the ends of a thru that has a length, as the chapter on LRM tells it ----
def beside(ps, henries, short, top):
    """What a load and a short of these inductances are found as, in pH, when they stand at the ends of a thru of `ps`."""
    w = TAU * np.array(top)
    o = np.ones(len(w))
    e = np.exp(-1j * w * 3e-11)
    left, right = waves(mat(.1 * o, .9 * e, .9 * e, .08j * o)), mat(.07j * o, .88 * e, .88 * e, -.1 * o)
    thru = scattering(left @ mat(np.exp(-1j * w * ps * 1e-12), 0 * o, 0 * o, np.exp(1j * w * ps * 1e-12)) @ waves(right))
    through = lambda a, g: (a[:, 0, 0] * g + a[:, 0, 1]) / (a[:, 1, 0] * g + a[:, 1, 1])
    pairs = [(through(left, g), right[:, 1, 1] + right[:, 0, 1] * right[:, 1, 0] * g / (1 - right[:, 0, 0] * g)) for g in (reflection(Z0 / (1j * w * short)), reflection(Z0 / (Z0 + 1j * w * henries)))]
    (ws, zs), (wl, zl) = ((a, moved(thru, b)) for a, b in pairs)
    a, b, c = (ws + zs) - (wl + zl), wl * zl - ws * zs, ws * zs * (wl + zl) - wl * zl * (ws + zs)
    x = np.array([np.roots(v) for v in np.stack([a, 2 * b, c], -1)])
    x = np.where((abs(x[:, 0] - through(left, o)) > abs(x[:, 1] - through(left, o)))[:, None], x[:, ::-1], x)
    q = lambda m: (m - x[:, 0]) / (m - x[:, 1])
    y = q(ws) / q(wl)
    found = -Z0 * y.real / y.imag
    return found / w * 1e12, (Z0 / (y * Z0 / (Z0 + 1j * found))).imag / w * 1e12


one, two = beside(1, 1e-11, 1e-11, (4e10, 1.1e11)), beside(2, 1e-11, 1e-11, (4e10,))
exact = beside(1e-9, 1e-11, 1e-11, (4e10, 1.1e11))
assert np.allclose(exact, 10, atol=1e-3)
asked = {'9.75 pH': one[0][0], '8.15 pH': one[0][1], '8.9 pH': two[0][0], '−15 pH': one[1][0], '少 25 pH': exact[1][0] - one[1][0]}
text = (ROOT / 'apps/web/theory/chapters/reflects.ts').read_text(encoding='utf8')
for words, value in asked.items():
    shown = re.search(r'−?[\d.]+', words)[0]
    places = len(shown.partition('.')[2])
    assert words in text and abs(abs(number(shown)) - abs(value)) <= (.51 if not places else .51 * 10 ** -places), (words, value)
report = dict(texts=sum(COUNT.values()), of_each_kind=COUNT, largest_difference={k: v for k, v in worst.items()}, cut=cut, thru_with_a_length_ph={k: float(v) for k, v in asked.items()})
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'worked.json').write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding='utf8')
print(json.dumps(report, indent=1, ensure_ascii=False))
print('every number beside the chapters follows from the formulas as they are printed: PASS')
