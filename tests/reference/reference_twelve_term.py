"""Synthetic 12-term cross-check; not measured calibration data."""
import json,subprocess
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import TwelveTerm
from calibration_wave_reference import wave_embed,wave_correct,wave_fit_thru
from calibration_libvna_reference import solve_two
ROOT=Path(__file__).resolve().parents[2]
rng=np.random.default_rng(20261213)
count=64
frequency=rf.Frequency(1,3,count,'ghz')
keys={'directivity':'directivity','sourceMatch':'source match','reflectionTracking':'reflection tracking','loadMatch':'load match','transmissionTracking':'transmission tracking','isolation':'isolation'}
def complex_array(scale):
    return scale*(rng.normal(size=count)+1j*rng.normal(size=count))
coefs={}
for direction in ('forward','reverse'):
    for key in keys.values():
        coefs[direction+' '+key]=complex_array(.02 if key=='isolation' else .05)
        if 'tracking' in key:coefs[direction+' '+key]+=.8
cal=TwelveTerm.from_coefs(frequency,coefs)
s=.15*(rng.normal(size=(count,2,2))+1j*rng.normal(size=(count,2,2)))
s[:,1,0]+=1.2
s[0,0,1]=0
dut=rf.Network(frequency=frequency,s=s,z0=75)
thru=rf.Network(frequency=frequency,s=np.tile([[0,1],[1,0]],(count,1,1)),z0=75)
m=cal.embed(dut);mt=cal.embed(thru);ref=cal.apply_cal(m)
def c(x):return {'re':float(x.real),'im':float(x.imag)}
def mat(x):return [[c(v) for v in row] for row in x]
def arr(x):return np.array([[complex(v['re'],v['im']) for v in row] for row in x])
terms=[{d:{k:c(coefs[d+' '+v][i]) for k,v in keys.items()} for d in ('forward','reverse')} for i in range(count)]
physical=[{d:{k:coefs[d+' '+v][i] for k,v in keys.items()} for d in ('forward','reverse')} for i in range(count)]
wave_m=np.array([wave_embed(x,e) for x,e in zip(s,physical)])
wave_corrected=np.array([wave_correct(x,e) for x,e in zip(wave_m,physical)])
np.testing.assert_allclose(wave_m,m.s,rtol=1e-10,atol=1e-12)
np.testing.assert_allclose(wave_corrected,s,rtol=1e-10,atol=1e-12)
# Fully characterized nonideal standards with independently generated waves.
known_thrus=.035*(rng.normal(size=(count,2,2))+1j*rng.normal(size=(count,2,2)))
known_thrus[:,1,0]+=.68*np.exp(-1j*np.linspace(.2,1.8,count))
known_thrus[:,0,1]+=.58*np.exp(-1j*np.linspace(.1,2.1,count))
known_network=rf.Network(frequency=frequency,s=known_thrus,z0=75)
known_m=np.array([wave_embed(x,e) for x,e in zip(known_thrus,physical)])
np.testing.assert_allclose(cal.embed(known_network).s,known_m,rtol=1e-10,atol=1e-12)
wave_fitted=[wave_fit_thru(x,y,{d:{k:e[d][k] for k in ('directivity','sourceMatch','reflectionTracking')} for d in e},{d:e[d]['isolation'] for d in e}) for x,y,e in zip(known_thrus,known_m,physical)]
data={'terms':terms,'duts':[mat(x) for x in s],'thrus':[mat(x) for x in mt.s],'measured':[mat(x) for x in wave_m],'knownThrus':[mat(x) for x in known_thrus],'measuredKnownThrus':[mat(x) for x in known_m]}
rows=json.loads(subprocess.check_output(['node',str(ROOT/'tests/reference/reference_twelve_term_cli.cjs')],input=json.dumps(data).encode(),cwd=ROOT))
embed=np.array([arr(x['embedded']) for x in rows]);corrected=np.array([arr(x['corrected']['value']) for x in rows])
np.testing.assert_allclose(embed,m.s,rtol=1e-10,atol=1e-12)
np.testing.assert_allclose(corrected,ref.s,rtol=1e-10,atol=1e-12)
np.testing.assert_allclose(corrected,s,rtol=1e-10,atol=1e-12)
np.testing.assert_allclose(corrected,wave_corrected,rtol=1e-10,atol=1e-12)
known_corrected=np.array([arr(x['knownCorrected']['value']) for x in rows])
np.testing.assert_allclose(known_corrected,s,rtol=1e-10,atol=1e-12)
np.testing.assert_allclose(known_corrected,ref.s,rtol=1e-10,atol=1e-12)
term_error=0.;known_error=0.
for i,row in enumerate(rows):
    for d in ('forward','reverse'):
        for k,v in keys.items():
            a=row['fitted'][d][k];term_error=max(term_error,abs(complex(a['re'],a['im'])-coefs[d+' '+v][i]))
            a=row['knownFit'][d][k];known_error=max(known_error,abs(complex(a['re'],a['im'])-wave_fitted[i][d][k]),abs(complex(a['re'],a['im'])-coefs[d+' '+v][i]))
assert term_error<1e-10 and known_error<1e-10
# Independent E12 / UE14 library solves the full standard measurements,
# including off-diagonal leakage in the disconnected reflect measurements.
standard_pairs=[(-1,1),(0,-1),(1,0)]
standard_measured=[np.array([wave_embed(np.diag(pair).astype(complex),e) for e in physical]) for pair in standard_pairs]
lib_ideal=solve_two(frequency.f,standard_pairs,standard_measured,thru.s,mt.s,wave_m,75)
lib_known=solve_two(frequency.f,standard_pairs,standard_measured,known_thrus,known_m,wave_m,75)
np.testing.assert_allclose(lib_ideal,corrected,rtol=1e-10,atol=1e-12)
np.testing.assert_allclose(lib_known,known_corrected,rtol=1e-10,atol=1e-12)
print(json.dumps({'synthetic_twelve_term_points':count,'z0_ohm':75,'max_embed_error':float(np.max(np.abs(embed-m.s))),'max_corrected_error':float(np.max(np.abs(corrected-s))),'max_term_error':term_error,'reference':rf.__version__,'independent_wave_embed_error':float(np.max(np.abs(embed-wave_m))),'independent_wave_correct_error':float(np.max(np.abs(corrected-wave_corrected))),'libvna_version':'0.2.5','libvna_ideal_thru_error':float(np.max(np.abs(lib_ideal-corrected))),'libvna_known_thru_error':float(np.max(np.abs(lib_known-known_corrected))),'known_thru_term_error':known_error,'known_thru_corrected_error':float(np.max(np.abs(known_corrected-s)))}))
