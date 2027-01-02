"""Reference answers of the RF tools, computed by scikit-rf and SciPy (independent). Run once; the result is committed."""
import json
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.special import ellipk
from skrf.media import CPW, MLine

f = rf.Frequency(1, 1, 1, 'ghz')
micro = []
for er, h, t, w in [(3.66, .254, 0, .556), (3.66, .254, .018, .53), (4.4, 1.6, .035, 3), (9.8, .635, .005, .2), (2.2, .508, .035, 1.5), (4.4, .2, .035, .1)]:
    m = MLine(f, w=w * 1e-3, h=h * 1e-3, t=t * 1e-3 or None, ep_r=er, model='hammerstadjensen', disp='none', diel='frequencyinvariant', rho=1e-12, rough=0)
    micro.append(dict(er=er, h=h, t=t, w=w, z0=float(np.ravel(m.zl_eff)[0].real), eeff=float(np.ravel(m.ep_reff)[0].real)))
dispersion = []
for er, h, t, w, ghz in [(3.66, .254, .018, .53, 20), (4.4, 1.6, .035, 3, 5), (4.4, 1.6, .035, 3, 12), (9.8, .635, .005, .2, 30), (9.8, .635, .005, .6, 10)]:
    m = MLine(rf.Frequency(ghz, ghz, 1, 'ghz'), w=w * 1e-3, h=h * 1e-3, t=t * 1e-3, ep_r=er, model='hammerstadjensen', disp='kirschningjansen', diel='frequencyinvariant', rho=1e-12, rough=0, compatibility_mode='qucs')  # The width as drawn.
    dispersion.append(dict(er=er, h=h, t=t, w=w, f=ghz, eeff=float(np.ravel(m.ep_reff_f)[0].real)))
cpwg = []
for er, h, w, g in [(3.66, .254, .5, .2), (4.4, 1.6, 1.5, .3), (9.8, .635, .3, .15)]:
    # Exact elliptic integrals (Ghione and Naldi); scikit-rf adds dispersion to Z0, so it only confirms eeff.
    m = CPW(f, w=w * 1e-3, s=g * 1e-3, h=h * 1e-3, ep_r=er, t=None, rho=None, diel='frequencyinvariant', has_metal_backside=True)
    q1, q2 = (ellipk(k * k) / ellipk(1 - k * k) for k in (w / (w + 2 * g), np.tanh(np.pi * w / 4 / h) / np.tanh(np.pi * (w + 2 * g) / 4 / h)))
    e = (q1 + er * q2) / (q1 + q2)
    assert abs(e - np.ravel(m.ep_reff)[0].real) < 1e-5
    cpwg.append(dict(er=er, h=h, w=w, gap=g, z0=float(376.730313668 / 2 / e ** .5 / (q1 + q2)), eeff=float(e)))

pol = lambda m, a: m * np.exp(1j * np.radians(a))
amps = []
for s, fmin, gopt, rn in [([[pol(.6, -100), pol(.05, 50)], [pol(6, 110), pol(.4, -45)]], .9, pol(.3, 90), .2),
                          ([[pol(.3, 160), pol(.06, 40)], [pol(4, 60), pol(.3, -80)]], 1.2, pol(.1, -170), .11)]:
    s = np.array(s); n = rf.Network(frequency=f, s=s[None], z0=50)
    n.set_noise_a(f, nfmin_db=np.array([fmin]), gamma_opt=np.array([gopt]), rn=np.array([rn * 50]))
    probe = pol(.35, 20)
    d = s[0, 0] * s[1, 1] - s[0, 1] * s[1, 0]
    out = s[1, 1] + s[0, 1] * s[1, 0] * probe / (1 - s[0, 0] * probe)
    # Circles are checked by their definition: every point of ours must have the wanted value here.
    amps.append(dict(s=[[[x.real, x.imag] for x in r] for r in s], k=float(n.stability[0]), msg=float(10 * np.log10(n.max_stable_gain[0])), mag=float(10 * np.log10(n.max_gain[0])), delta=float(abs(d)),
                     fmin=fmin, gopt=[gopt.real, gopt.imag], rn=rn, probe=[probe.real, probe.imag], nf=float(n.nfdb_gs(probe)[0]),
                     ga=float(10 * np.log10((1 - abs(probe) ** 2) / abs(1 - s[0, 0] * probe) ** 2 * abs(s[1, 0]) ** 2 / (1 - abs(out) ** 2)))))

# Third-order 0.5 dB Chebyshev band-pass, 2 GHz, 10 %: a ladder of series and shunt resonators.
ff = rf.Frequency(1, 3, 2001, 'ghz'); m = rf.media.DefinedGammaZ0(ff, z0=50)
g1, g2, w0, bw = 1.5963, 1.0967, 2 * np.pi * 2e9, .1
ser = lambda g: m.inductor(g * 50 / (bw * w0)) ** m.capacitor(bw / (w0 * g * 50))
shu = lambda g: m.shunt_capacitor(g / (bw * w0 * 50)) ** m.shunt_inductor(bw * 50 / (w0 * g))
bp = ser(g1) ** shu(g2) ** ser(g1)
db = bp.s_db[:, 1, 0]; inside = ff.f[db >= -3]
filt = dict(rows=[[float(ff.f[i]), *(float(v) for i_, j in ((0, 0), (0, 1), (1, 0), (1, 1)) for v in (bp.s[i, i_, j].real, bp.s[i, i_, j].imag))] for i in range(0, 2001, 4)], low=float(inside[0]), high=float(inside[-1]))
Path(__file__).with_name('reference.json').write_text(json.dumps(dict(scikit_rf=rf.__version__, micro=micro, dispersion=dispersion, cpwg=cpwg, amps=amps, filter=filt)))
