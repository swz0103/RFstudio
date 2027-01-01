"""LRM and LRRM on raw 40 GHz coaxial measurements with traceable standards (Hatab et al., the files of SRM).

Three questions are kept apart:
- Is the arithmetic right? The same readings go through scikit-rf's LRM. Its LRRM leaves the loads out of the relation between
  the ports, so there the question is which result is nearer to the definitions.
- Is the load right that the product finds by itself? Only its resistance at 0 Hz is told. The equations of Hayden's
  patent, written out in hayden_lrrm.py, have to find the same inductance and the same devices.
- Is the result right? A mismatch, an offset short and (for LRM) an open take no part in the calibration. What comes
  out is compared with the definition of their manufacturer.

The analyzer was not calibrated when these readings were taken, so its switch terms, measured with the thru, are given
to both programs. The thru is 77 ps long. Where it is an odd number of half waves its middle is not defined, so points
within 20 degrees of that are left out. Where the first and the third question need the value of the load, it is the
definition of its manufacturer."""
import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import urllib.parse
import warnings
import zipfile
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np
import hayden_lrrm
import skrf as rf
from public_data import urlopen
from skrf.calibration import LRM, LRRM, OnePort, unterminate
from skrf.io import read_zipped_touchstones

ROOT = Path(__file__).resolve().parents[2]
REV = '0141813e80e4376f3129e9cd9efb169f536cc944'
BASE = f'https://raw.githubusercontent.com/ZiadHatab/srm-calibration/{REV}/Coaxial_40ghz_measurements/'
RAW = {
    'thru': 'b7691347f1df68fd1fc3f5237aadba4b9c2e1e78',
    'short_p1': '981755b9d8fe1541c2645bb0658e4d4aef9f6b90', 'short_p2': '11ccc1a2c14177d87531a70713a2b064658d1a1d',
    'open_p1': 'dfc5aea9e9052a22549d46c41cd3d92c38826e2f', 'open_p2': '1d5a2a8b27306bcc80af300ef08f8c37f7892645',
    'match_p1': 'e618063eb83745025613df23e21b1eddb0ec2b2d', 'match_p2': 'ae05b1d7a93664b841f178bcde009b37ee94b074',
    'mismatch_p1': '3dee703f38966960385e354c9a9b8a61d6641d3a', 'mismatch_p2': 'd2775c4dc44c083ba61322df15bc6f011738aaa3',
    'offsetshort_p1': '5344a0166585ecd93e5983b0200c825384284b06',
    'offsetshort_p2': '46fd1d25e5de8d0ca99e5486aa9e6d42de4fb6c1',
}
DEFINED = {
    'thru': ('Thru(ff)_101504.s2p', '643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6'),
    'short': ('short(f)_101180.s1p', 'a94ed915f2fe98e5546f951f63b71252b28ee3de'),
    'open': ('open(f)_101165.s1p', 'df0b62dd407c24cf167f39791b75c488bcdc56dd'),
    'match': ('match(f)_101170.s1p', '27dd4b4bec611629c2fcf46490fef436565ec41b'),
    'mismatch': ('MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p', '52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0'),
    'offsetshort': ('OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p', '0620702ec0781114fd76e33ac77473a90b9b5970'),
}
# Largest distance from the definition that is let through. An open belongs to the standards of LRRM.
ALLOWED = {
    'lrm': {'mismatch': 0.01, 'offsetshort': 0.05, 'open': 0.05},
    'lrrm': {'mismatch': 0.01, 'offsetshort': 0.05},
}
# With the load that the product finds: the mismatch, at worst and in the middle. Without the inductance of the load
# it is 0.051 and 0.019 (LRM) and 0.052 and 0.020 (LRRM).
ALONE = {'lrm': (0.045, 0.012), 'lrrm': (0.047, 0.013)}
SAME = 1e-9  # between two programs
JS = r"""
const { runCalibration } = require('./build/packages/calibration/workflow');
const x = JSON.parse(require('node:fs').readFileSync(0, 'utf8')), fifty = { re: 50, im: 0 }; let id = 0;
const pick = (ports, v) => ({ ports: ports === 2 ? [0, 1] : [0], network: { sourceId: 'n' + ++id, ports, waveDef: 'power',
  z0: Array(ports).fill(fifty), freqHz: Float64Array.from(x.f), data: Float64Array.from(v), mask: new Uint8Array(ports * ports * x.f.length).fill(1) } });
const at = x.y && new Map(x.f.map((f, i) => [f, { re: x.y[2 * i], im: x.y[2 * i + 1] }])), both = v => v.map(r => pick(1, r));
(async () => {
  const out = [];
  for (const dut of x.duts) {
    const o = await runCalibration({ method: x.method, dut: pick(2, dut), thru: pick(2, x.thru), switches: both(x.switches),
      measured: { short: both(x.short), open: both(x.open), load: both(x.load) }, loadOhms: x.ohms, ...(at ? { admittance: f => at.get(f) } : {}) });
    out.push({ load: o.load, rows: o.rows.map(r => r.s ? { s: r.s.flat().flatMap(z => [z.re, z.im]), fine: !r.weak && !r.suspect } : null) });
  }
  process.stdout.write(JSON.stringify(out));
})();
"""


def fetch(name, blob):
    with urlopen(BASE + urllib.parse.quote(name), timeout=60) as response:
        data = response.read(8 * 1024 * 1024 + 1)
    assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
    return data


def archive(name):
    """The repeated sweeps of one piece, and the switch terms taken with them."""
    with zipfile.ZipFile(io.BytesIO(fetch(name + '.zip', RAW[name]))) as z:
        assert sum(i.file_size for i in z.infolist()) <= 64 * 1024 * 1024
        found = sorted(read_zipped_touchstones(z).items())
    return [n for k, n in found if name + '_S_param' in k], [n for k, n in found if name + '_switch' in k]


raw = {name: archive(name) for name in RAW}
with tempfile.TemporaryDirectory() as tmp:
    defined = {}
    for key, (name, blob) in DEFINED.items():
        path = Path(tmp) / (key + name[-4:])
        path.write_bytes(fetch(name, blob))
        defined[key] = rf.Network(str(path))

# Only frequencies that every file has: nothing is interpolated.
f = raw['thru'][0][0].f
for nets in [s for s, _ in raw.values()] + [raw['thru'][1], list(defined.values())]:
    for n in nets:
        f = np.intersect1d(f, n.f)
        assert np.all(n.z0 == 50)
f = f[(f >= 1e8) & (f <= 40e9)]


def take(n):
    k = np.searchsorted(n.f, f)
    assert np.array_equal(n.f[k], f)
    return n.s[k]


known_thru = take(defined['thru'])
clear = 180 - abs(np.degrees(np.angle(known_thru[:, 1, 0]))) > 20
f, known_thru = f[clear], known_thru[clear]
w, count = 2 * np.pi * f, len(f)
assert count >= 70, count

frequency = rf.Frequency.from_f(f, unit='hz')
net = lambda s: rf.Network(frequency=frequency, s=s, z0=50)


def ends(one, two):
    """Two pieces that do not touch, one on each port."""
    s = np.zeros((count, 2, 2), complex)
    s[:, 0, 0], s[:, 1, 1] = one, two
    return s


mean = lambda nets: np.mean([take(n) for n in nets], axis=0)
pair = lambda name: (mean(raw[name + '_p1'][0])[:, 0, 0], mean(raw[name + '_p2'][0])[:, 1, 1])
# The last sweep of the thru takes no part in the calibration.
thru, held = mean(raw['thru'][0][:-1]), take(raw['thru'][0][-1])
switch = mean(raw['thru'][1][:-1])
forward, reverse = switch[:, 1, 0], switch[:, 0, 1]
read = {k: pair(k) for k in ('short', 'open', 'match', 'mismatch', 'offsetshort')}
devices = {'mismatch': ends(*read['mismatch']), 'offsetshort': ends(*read['offsetshort']), 'open': ends(*read['open']), 'thru': held}


def product(method, admittance=None, ohms=None):
    flat = lambda a: np.stack([np.real(a), np.imag(a)], -1).ravel().tolist()
    job = dict(method=method, ohms=ohms, f=f.tolist(), y=None if admittance is None else flat(admittance), thru=flat(thru),
               switches=[flat(reverse), flat(forward)], duts=[flat(d) for d in devices.values()],
               short=[flat(v) for v in read['short']], open=[flat(v) for v in read['open']], load=[flat(v) for v in read['match']])
    done = subprocess.run(['node', '-e', JS], cwd=ROOT, input=json.dumps(job), text=True, capture_output=True)
    assert done.returncode == 0, done.stderr[-2000:]
    answer = json.loads(done.stdout)
    assert all(r for a in answer for r in a['rows']), 'a point was not solved'
    s = {k: np.array([r['s'] for r in a['rows']]).reshape(-1, 4, 2) for k, a in zip(devices, answer)}
    return {k: (v[..., 0] + 1j * v[..., 1]).reshape(-1, 2, 2) for k, v in s.items()}, np.array([r['fine'] for r in answer[0]['rows']]), answer[0]['load']


# Both methods refer to the middle of the thru. Half of the defined thru leads from there to the connector.
chain = rf.network.s2a(known_thru, np.full((count, 2), 50))
root = np.sqrt(np.linalg.det(chain) + 0j)
half = (chain + root[:, None, None] * np.eye(2)) / np.sqrt(np.trace(chain, axis1=1, axis2=2) + 2 * root)[:, None, None]


def through(matrix, gamma):
    y = (1 - gamma) / (1 + gamma) / 50
    y = 50 * (matrix[:, 1, 0] + matrix[:, 1, 1] * y) / (matrix[:, 0, 0] + matrix[:, 0, 1] * y)
    return (1 - y) / (1 + y)


to_connector = lambda gamma: through(half, gamma)
to_middle = lambda gamma: through(np.linalg.inv(half), gamma)
truth = {k: take(defined[k])[:, 0, 0] for k in ('short', 'open', 'match', 'mismatch', 'offsetshort')}
middle = {k: to_middle(v) for k, v in truth.items()}
admittance = lambda gamma: (1 - gamma) / (1 + gamma)

report = dict(revision=REV, points=count, from_hz=f[0], to_hz=f[-1], switch_terms=float(abs(switch[:, [0, 1], [1, 0]]).max()), methods={})
results = {m: product(m, admittance(middle['match'])) for m in ALLOWED}

# 1. The arithmetic.
switches = tuple(rf.Network(frequency=frequency, s=g, z0=50) for g in (forward, reverse))
same = lambda g: net(ends(g, g))
measured = {'thru': net(thru), **{k: net(ends(*read[k])) for k in ('short', 'open', 'match')}}


def line(s21):
    s = np.zeros((count, 2, 2), complex)
    s[:, 0, 1] = s[:, 1, 0] = s21
    return net(s)


def distance(ours, theirs, shift, fine):
    return max(float(abs(ours[k] - theirs.apply_cal(net(devices[k])).s / shift[:, None, None]).max((1, 2))[fine].max()) for k in devices)


with warnings.catch_warnings():
    warnings.simplefilter('ignore')
    lrm = LRM(measured=[measured['thru'], measured['short'], measured['match']],
              ideals=[line(np.ones(count) + 0j), same(middle['short']), same(middle['match'])], switch_terms=switches)
    lrm.run()
    # scikit-rf works out the inductance of the load itself, and divides by zero when the thru has no length. So its
    # planes are set 2.5 ps outside the middle, and the load that it found goes into the product.
    shift = np.exp(-1j * w * 5e-12)
    lrrm = LRRM(measured=[measured['thru'], measured['short'], measured['open'], measured['match']],
                ideals=[line(shift), *(same(middle[k] * shift) for k in ('short', 'open')), same(np.zeros(count) + 0j)],
                switch_terms=switches, match_fit='l')
    lrrm.run()
ours, fine, _ = results['lrm']
differences = {'lrm': distance(ours, lrm, np.ones(count), fine)}
# scikit-rf settles LRRM by the short and the open alone and takes the load of port 1. The product uses the loads of both
# ports as well, so the two differ, and what counts is which one is nearer to the definitions. Both use the same load here.
load = admittance(lrrm.solved_m.s[:, 0, 0] / shift)
ours, fine, _ = product('lrrm', load)
away_from = lambda s, k: np.stack([abs(to_connector(s[:, p, p]) - truth[k]) for p in (0, 1)])
against = {k: dict(product=away_from(ours[k], k), scikit_rf=away_from(lrrm.apply_cal(net(devices[k])).s / shift[:, None, None], k)) for k in ('mismatch', 'offsetshort')}
report['lrrm_with_the_load_of_scikit_rf'] = {k: {who: dict(max=float(v.max()), median=float(np.median(v))) for who, v in q.items()} for k, q in against.items()}

# 2. The load that the product finds by itself. Its resistance at 0 Hz is what the definition says at the lowest frequency.
ohms = float((50 * (1 + truth['match'][0]) / (1 - truth['match'][0])).real)
clean = lambda s: unterminate(net(s), *switches).s
x_thru, alone = clean(thru), {}
for method in ('lrm', 'lrrm'):
    ours, fine, load = product(method, ohms=ohms)
    x, y, henries = hayden_lrrm.solve(w, x_thru, read['short'], read['match'], ohms, read['open'] if method == 'lrrm' else None)
    found = lambda s: max(abs(np.stack([to_connector(s[:, p, p]) for p in (0, 1)]) - truth['mismatch']), key=lambda v: v.max())
    bare, _, _ = product(method, np.full(count, 50 / ohms + 0j))
    alone[method] = dict(ohms=ohms, henries=load['henries'], henries_from_hayden=henries, points=load['points'],
                         difference_from_hayden=max(float(abs(ours['thru'] - hayden_lrrm.correct(clean(held), x, y)).max((1, 2))[fine].max()),
                                                    *(float(abs(ours[k][:, 0, 0] - hayden_lrrm.reflection(read[k][0], x))[fine].max()) for k in ('mismatch', 'offsetshort', 'open'))),
                         mismatch={k: dict(max=float(v[fine].max()), median=float(np.median(v[fine]))) for k, v in (('with', found(ours['mismatch'])), ('without', found(bare['mismatch'])))})

# 3. The result. The same pieces through a SOL calibration with all three definitions show what the readings allow.
one_port = lambda g: rf.Network(frequency=frequency, s=g[:, None, None], z0=50)
sol = {k: 0.0 for k in ('mismatch', 'offsetshort')}
for port in (0, 1):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        cal = OnePort(ideals=[one_port(truth[k]) for k in ('short', 'open', 'match')], measured=[one_port(read[k][port]) for k in ('short', 'open', 'match')])
        cal.run()
    for k in sol:
        sol[k] = max(sol[k], float(abs(cal.apply_cal(one_port(read[k][port])).s[:, 0, 0] - truth[k]).max()))
report['sol_distance_from_definition'] = sol
for method, allowed in ALLOWED.items():
    ours, fine, _ = results[method]
    away = {k: np.stack([abs(to_connector(ours[k][:, p, p]) - truth[k])[fine] for p in (0, 1)]) for k in allowed}
    report['methods'][method] = dict(
        fine_points=int(fine.sum()), **({'difference_from_scikit_rf': differences[method]} if method in differences else {}),
        distance_from_definition={k: dict(max=float(v.max()), median=float(np.median(v)), allowed=allowed[k]) for k, v in away.items()},
        held_out_thru=float(abs(ours['thru'] - [[0, 1], [1, 0]]).max((1, 2))[fine].max()),
        load_found_by_the_product=alone[method])
out = ROOT / 'release/public-solt'
out.mkdir(parents=True, exist_ok=True)
(out / 'lrm-lrrm.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=1))
for method, found in report['methods'].items():
    assert found['fine_points'] >= 65, (method, found['fine_points'])
    assert found.get('difference_from_scikit_rf', 0) < SAME, (method, found)
    for k, v in found['distance_from_definition'].items():
        assert v['max'] < v['allowed'], (method, k, v)
    own = found['load_found_by_the_product']
    assert abs(own['henries'] / own['henries_from_hayden'] - 1) < SAME, (method, own)
    assert own['difference_from_hayden'] < SAME, (method, own)
    with_it, without = own['mismatch']['with'], own['mismatch']['without']
    assert with_it['max'] < ALONE[method][0] and with_it['median'] < ALONE[method][1], (method, own)
    assert with_it['max'] < without['max'] and with_it['median'] < without['median'], (method, own)
for k, q in report['lrrm_with_the_load_of_scikit_rf'].items():
    assert q['product']['max'] < q['scikit_rf']['max'], (k, q)
