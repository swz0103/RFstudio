"""Stability, noise and budget on a measured transistor, worked out a second time in NumPy and scikit-rf.

BFU520 at 5 V, 10 mA, S-parameters and noise rows of its maker, from the examples of scikit-rf. Nothing of the product is
used on the independent side: terminations are searched one by one, the power ratio is a singular value, the safe mismatch the
root of a cubic, chains are connected by scikit-rf.
"""
import hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from public_data import urlopen
import numpy as np
import skrf as rf
ROOT = Path(__file__).resolve().parents[2]
REV, NAME, BLOB = 'bae3832d6b31a3da8bb7320656670517dcc2edc6', 'doc/source/examples/networktheory/BFU520_05V0_010mA_NF_SP.s2p', '6953a82e2bdeb7c20055fbbe97f7edac0beb8847'
JS = r"""const fs=require('node:fs'),at=p=>require('./build/packages/'+p),{parseTouchstone,readNoise}=at('parsers/touchstone'),{twoPortStability}=at('rf-core/stability'),{sampleScattering}=at('rf-core/network-matrix'),{scatteringAt}=at('analysis/termination'),C=at('rf-tools/circles'),{gainRange}=at('rf-tools/budget');
const path=process.argv[1],text=fs.readFileSync(path,'utf8'),n=parseTouchstone('a.s2p',text),{chains,loss}=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),db=x=>10*Math.log10(x);
const stability=Array.from(n.freqHz,(f,i)=>{const {verdict,radius,power}=twoPortStability(sampleScattering(n,i).value);return {verdict,radius,power}});
const noise=readNoise('a.s2p',text).filter(r=>r.freqHz<=n.freqHz.at(-1)).map(r=>{const s=scatteringAt(n,r.freqHz),top=C.topGain(s),g0=db(C.availableGain(s,r.gopt)),q=C.quietestAt(r,s,g0+1);return {...r,s,top,g0,wanted:q&&{g:q,f:C.noiseFactorAt(r,q),back:C.inputMismatch(s,g0+1)},possible:C.possibleNoise(r)}});
// Every sample once as if it had not been measured.
const without=k=>{const keep=Array.from(n.freqHz,(_,i)=>i).filter(i=>i!==k);return {...n,freqHz:Float64Array.from(keep,i=>n.freqHz[i]),data:Float64Array.from(keep.flatMap(i=>[...n.data.slice(8*i,8*i+8)])),mask:new Uint8Array(4*keep.length).fill(1)}};
const left=Array.from({length:n.freqHz.length-2},(_,k)=>({hz:n.freqHz[k+1],s:scatteringAt(without(k+1),n.freqHz[k+1])}));
process.stdout.write(JSON.stringify({stability,noise,left,ranges:chains.map(c=>gainRange(c.map((gainDb,i)=>({name:String(i),gainDb,nfDb:0})),loss))}));"""
cv = lambda v: complex(v['re'], v['im'])
mat = lambda s: np.array([[cv(x) for x in r] for r in s])
dB = lambda x: 10 * np.log10(x)


def available(s, g):
    out = s[1, 1] + s[0, 1] * s[1, 0] * g / (1 - s[0, 0] * g)
    return (1 - abs(g) ** 2) * abs(s[1, 0]) ** 2 / (abs(1 - s[0, 0] * g) ** 2 * (1 - abs(out) ** 2)), out


def chain(gains, x, angle):
    """Measured-like parts with any phases, put together by scikit-rf: how much the gain differs from the sum of the parts."""
    f, whole = rf.Frequency(1, 1, 1, 'GHz'), None
    for gain, (a, b, c) in zip(gains, angle):
        t, back = 10 ** (gain / 20), 0 if gain > 0 else 10 ** (gain / 20)
        part = rf.Network(frequency=f, s=[[[x * np.exp(1j * a), back * np.exp(1j * c)], [t, x * np.exp(1j * b)]]], z0=50)
        whole = part if whole is None else whole ** part
    return dB(abs(whole.s[0, 1, 0]) ** 2) - sum(gains)


rng = np.random.default_rng(5)
chains = [list(map(float, rng.choice([-10, -7, -3, -1, 12, 20], 4))) for _ in range(12)]
LOSS = 12.
with urlopen(f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/{NAME}', timeout=60) as r: data = r.read(2 ** 21)
assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == BLOB
with tempfile.TemporaryDirectory() as tmp:
    path, ask = Path(tmp) / 'a.s2p', Path(tmp) / 'ask.json'; path.write_bytes(data); ask.write_text(json.dumps(dict(chains=chains, loss=LOSS)))
    q = json.loads(subprocess.check_output(['node', '-e', JS, str(path), str(ask)], cwd=ROOT)); net = rf.Network(str(path))

ring = np.exp(1j * np.linspace(0, 2 * np.pi, 7201))
worst = dict(radius=0., power=0., verdict=0, conditionally=0)
for s, r in zip(net.s, q['stability']):
    a, d, loop, delta = s[0, 0], s[1, 1], s[0, 1] * s[1, 0], np.linalg.det(s)
    seen = abs(a + loop * ring / (1 - d * ring)).max() if abs(d) < 1 else np.inf; ok = seen < 1
    worst['verdict'] += r['verdict'] != ('criteria-met' if ok else 'criteria-not-met'); worst['conditionally'] += not ok
    worst['power'] = max(worst['power'], abs(r['power'] / np.linalg.svd(s, compute_uv=False)[0] ** 2 - 1))
    A, E = abs(a) ** 2 + abs(loop), delta * np.conj(a)
    x = np.roots([-abs(E) ** 2, A ** 2 + 2 * (d * np.conj(E)).real, -(2 * A + abs(d) ** 2), 1])
    x = min(v.real for v in x if abs(v.imag) < 1e-9 and v.real > 0 and 1 - v.real * A >= -1e-9)
    worst['radius'] = max(worst['radius'], abs(r['radius'] - min(1, x ** .5)))

noise, cost = dict(rows=len(q['noise']), gain=0., mismatch=0., better=0.), []
grid = (np.linspace(0, .999, 500)[:, None] * np.exp(1j * np.linspace(0, 2 * np.pi, 721))[None]).ravel()
for r in q['noise']:
    s, go, F0 = mat(r['s']), cv(r['gopt']), 10 ** (r['fminDb'] / 10); assert r['possible']
    F = lambda g: F0 + 4 * r['rn'] * abs(g - go) ** 2 / ((1 - abs(g) ** 2) * abs(1 + go) ** 2)
    noise['gain'] = max(noise['gain'], abs(r['g0'] - dB(available(s, go)[0])))
    if r.get('wanted') is None: continue
    g, want = cv(r['wanted']['g']), 10 ** ((r['g0'] + 1) / 10); got, out = available(s, g); assert abs(got / want - 1) < 1e-5
    load = np.conj(out); into = s[0, 0] + s[0, 1] * s[1, 0] * load / (1 - s[1, 1] * load)
    noise['mismatch'] = max(noise['mismatch'], abs(abs((into - np.conj(g)) / (1 - into * g)) - r['wanted']['back']))
    # No source on a grid of 360,500 has the wanted gain and less noise.
    gain, _ = available(s, grid); safe = gain >= want
    noise['better'] = max(noise['better'], dB(r['wanted']['f']) - dB(F(grid[safe]).min())); cost.append(dB(r['wanted']['f']) - r['fminDb'])

# A sample that was left out, by the product and by a straight line between the complex numbers.
step = {'size and phase': [], 'straight line': []}
for k, r in enumerate(q['left'], 1):
    t = (net.f[k] - net.f[k - 1]) / (net.f[k + 1] - net.f[k - 1]); line = net.s[k - 1] * (1 - t) + net.s[k + 1] * t
    for name, s in (('size and phase', mat(r['s'])), ('straight line', line)): step[name].append(abs(s - net.s[k]).max() / abs(net.s[k]).max())
step = {k: float(np.median(v)) for k, v in step.items()}

over, reach = -np.inf, []
for gains, r in zip(chains, q['ranges']):
    x = 10 ** (-LOSS / 20); c = [chain(gains, x, rng.uniform(0, 2 * np.pi, (4, 3))) for _ in range(300)]; over = max(over, max(c) - r['high'], r['low'] - min(c))
    reach.append(r['high'] - chain(gains, x, np.zeros((4, 3))))
report = dict(dataset='amplifier: stability, noise and budget', revision=REV, file=NAME, frequencies=len(net), stability=worst, noise=dict(noise, cost_of_1dB_gain=dict(median=float(np.median(cost)), largest=float(max(cost)))),
              left_out=step, budget=dict(chains=len(chains), return_loss_db=LOSS, outside_the_range=float(over), range_not_reached=float(max(map(abs, reach)))))
print(json.dumps(report), flush=True)
assert worst['verdict'] == 0 and 0 < worst['conditionally'] < len(net) and worst['power'] < 1e-10 and worst['radius'] < 1e-8
assert len(cost) > 5 and noise['gain'] < 1e-9 and noise['mismatch'] < 1e-8 and noise['better'] < 1e-9
assert step['size and phase'] < step['straight line']
assert over <= 1e-9 and report['budget']['range_not_reached'] < 1e-9
