"""Complex references, measured terminations and fixtures split in time, computed by scikit-rf. Run once; the result is committed."""
import json
import sys
import warnings
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration.deembedding import IEEEP370_MM_NZC_2xThru
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'reference'))
from band import halves, longer
warnings.filterwarnings('ignore')
rng=np.random.default_rng(7);f=rf.Frequency(1,5,5,'ghz');j=lambda s:[[[[float(c.real),float(c.imag)] for c in r] for r in m] for m in s]
out={'skrf':rf.__version__,'hz':f.f.tolist(),'cases':[]}
for p in(1,2,4):
    a=(rng.standard_normal((5,p,p))+1j*rng.standard_normal((5,p,p)))*.6/p
    for z in(25+40j,75-20j,50+1j,30+0j):
        n=rf.Network(frequency=f,s=a.copy(),z0=50);m=n.copy();m.renormalize(z,s_def='power');out['cases'].append(dict(ports=p,z=[z.real,z.imag],s=j(a),want=j(m.s)))
g=[];s=np.array(out['cases'][4]['s'])[...,0]+1j*np.array(out['cases'][4]['s'])[...,1];s[:,1,0]*=5
ld=rf.Network(frequency=f,s=(rng.uniform(.1,.7,5)*np.exp(2j*np.pi*rng.random(5)))[:,None,None],z0=75);sr=rf.Network(frequency=f,s=(rng.uniform(.1,.7,5)*np.exp(2j*np.pi*rng.random(5)))[:,None,None],z0=50)
amp=rf.Network(frequency=f,s=s,z0=50);l50=ld.copy();l50.renormalize(50);gin=(amp**l50).s[:,0,0]
gs,gl=sr.s[:,0,0],l50.s[:,0,0];gt=(1-abs(gs)**2)*abs(s[:,1,0])**2*(1-abs(gl)**2)/abs((1-gs*gin)*(1-s[:,1,1]*gl))**2
out['load']=dict(amp=j(s),source=j(sr.s),load75=j(ld.s),gammaIn=[[c.real,c.imag] for c in gin],gain=gt.tolist())


def fixture(f, zs, lens):
    fr = rf.Frequency.from_f(f, unit='hz')
    m = rf.media.DefinedGammaZ0(fr, z0=50, gamma=.16 * np.sqrt(f / 1e9) + 2j * np.pi * f * np.sqrt(3.5) / 299792458)
    n = m.thru()
    for z, l in zip(zs, lens):
        n = n ** m.line(l, 'm', z0=z)
    return n


short = lambda s: [[[[round(float(c.real), 13), round(float(c.imag), 13)] for c in r] for r in m] for m in s]


def written(s):
    """The numbers as the file holds them: the predictor of noise-free data feels the last digits."""
    return np.round(s.real, 13) + 1j * np.round(s.imag, 13)


out['split'] = {}
# From 100 MHz in even steps, and a sweep whose start is not one step.
for name, hz in (('even', np.arange(1, 121) * 1.5e8), ('uneven', np.linspace(1e8, 18e9, 120))):
    thru = fixture(hz, (50, 43, 50), (.02, .004, .02)) ** fixture(hz, (50, 56, 48), (.012, .006, .025))
    thru.s = written(thru.s)
    left, right = halves(thru)
    out['split'][name] = dict(hz=hz.tolist(), thru=short(thru.s), left=short(left), right=short(right))
hz = np.arange(1, 81) * 2e8
odd = fixture(hz, (47, 44, 48), (.02, .004, .02)) ** fixture(hz, (48, 52, 46), (.021, .003, .015))
even = fixture(hz, (53, 48, 56), (.02, .005, .021)) ** fixture(hz, (55, 58, 50), (.021, .004, .015))
def joined(odd, even):
    return np.array([[(even[:, i // 2, k // 2] + (1 if i % 2 == k % 2 else -1) * odd[:, i // 2, k // 2]) / 2 for k in range(4)] for i in range(4)]).transpose(2, 0, 1)


s = written(joined(odd.s, even.s))
mode = lambda sign: np.array([[(s[:, i, k] + s[:, i + 1, k + 1] + sign * (s[:, i, k + 1] + s[:, i + 1, k])) / 2 for k in (0, 2)] for i in (0, 2)]).transpose(2, 0, 1)
far = longer(hz, mode(-1))
d = IEEEP370_MM_NZC_2xThru(rf.Network(f=far.f, s=joined(far.s, longer(hz, mode(1)).s), z0=50, f_unit='hz'), z0=50, port_order='second')
out['split']['pair'] = dict(hz=hz.tolist(), thru=short(s), left=short(d.se_side1.s[:len(hz)]), right=short(d.se_side2.flipped().s[:len(hz)]))
Path(__file__).with_name('references.json').write_text(json.dumps(out, separators=(',', ':')))
