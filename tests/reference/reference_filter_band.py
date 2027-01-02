"""The band of a filter: ripple over a given band, and a band that ripple of more than 3 dB breaks in pieces.

1. Between the samples the product follows the monotone cubic of Fritsch and Carlson (SIAM J. Numer. Anal. 17(2), 1980,
   10.1137/0717021) with the slopes of Fritsch and Butland (10.1137/0905021); SciPy's PchipInterpolator is the same curve.
2. Ripple over a given band (IEC 60862-2:2002, 3.2.11) of Butterworth and Chebyshev responses in closed form, on coarse sweeps:
   what the samples inside the band alone read, what a straight line to the ends reads, what the product reads. None of the
   three is best everywhere, which is why the product gives two of them; the numbers are printed and bounded here.
3. Chebyshev with 3.5 dB of ripple: the band found from the peak outward, and the outermost one."""
import json,os,subprocess,sys
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
ROOT=Path(__file__).resolve().parents[2]
F0,HALF=2e9,2e7
def cheb(n,x):return np.where(np.abs(x)<=1,np.cos(n*np.arccos(np.clip(x,-1,1))),np.sign(x)**n*np.cosh(n*np.arccosh(np.maximum(np.abs(x),1))))
def db_of(kind,n,ripple,f):
 x=(f-F0)/HALF;return -10*np.log10(1+x**(2*n)) if kind=='butter' else -10*np.log10(1+(10**(ripple/10)-1)*cheb(n,x)**2)
def grid(points,shift=0.,widths=4):return F0+(np.arange(points)/(points-1)-.5)*widths*2*HALF+shift
def text(f,db):
 g=10**(db/20);r=np.sqrt(np.maximum(0,1-g*g));return '# Hz S RI R 50\n'+'\n'.join(f'{a!r} {b!r} 0 {c!r} 0 {c!r} 0 {b!r} 0' for a,b,c in zip(f.tolist(),r.tolist(),g.tolist()))
def product(rows):return json.loads(subprocess.run(['node',str(ROOT/'tests/reference/filter_band_cli.cjs')],input=json.dumps(rows),capture_output=True,text=True,check=True).stdout)
KINDS=(('butter',3,0),('butter',5,0),('cheb',3,.6),('cheb',5,.5),('cheb',5,1.),('cheb',7,.1))
GIVEN=[F0-HALF,F0+HALF];jobs=[];meta=[]
for kind,n,ripple in KINDS:
 for points in (51,101,201,401):
  for s in range(20):
   f=grid(points,(s/20-.5)*8*HALF/(points-1));db=db_of(kind,n,ripple,f);between=[float(v) for v in np.random.default_rng(points+s).uniform(f[2],f[-3],6)]
   jobs.append({'text':text(f,db),'flat':GIVEN,'at':between});meta.append((kind,n,ripple,points,f,db,between))
deep=grid(2001);jobs.append({'text':text(deep,db_of('cheb',5,3.5,deep))});jobs.append({'text':text(deep,db_of('cheb',5,3.5,deep)),'outer':True})
# Steps of unlike size: the slope at a point leans to the nearer neighbour.
uneven=[]
for s in range(20):
 f=np.sort(np.random.default_rng(900+s).uniform(F0-4*HALF,F0+4*HALF,61)).round();db=db_of('cheb',5,.5,f);between=[float(v) for v in np.random.default_rng(s).uniform(f[2],f[-3],40)];jobs.append({'text':text(f,db),'at':between});uneven.append((f,db,between))
got=product(jobs);report={}
for g in got:assert 'error' not in g,g
# 1. Between the samples.
worst=0
for (kind,n,ripple,points,f,db,between),g in zip(meta,got):
 # The product reads the size from the file, which holds 17 digits of it.
 seen=20*np.log10(10**(db/20));worst=max(worst,float(np.max(np.abs(PchipInterpolator(f,seen)(between)-np.array(g['between'])))))
for (f,db,between),g in zip(uneven,got[-len(uneven):]):worst=max(worst,float(np.max(np.abs(PchipInterpolator(f,20*np.log10(10**(db/20)))(between)-np.array(g['between'])))))
report['largest difference to SciPy between the samples, dB']=worst;assert worst<1e-9,worst
# 2. Ripple over the given band.
table={}
for (kind,n,ripple,points,f,db,_),g in zip(meta,got):
 fine=np.linspace(GIVEN[0],GIVEN[1],40001);v=db_of(kind,n,ripple,fine);true=v.max()-v.min()
 inside=db[(f>=GIVEN[0])&(f<=GIVEN[1])];ends=np.interp(GIVEN,f,db);line=np.concatenate([db[(f>GIVEN[0])&(f<GIVEN[1])],ends])
 assert abs(g['rippleSeenDb']-(inside.max()-inside.min()))<1e-9,g
 # Never less than the samples show, never more than a straight line to the first samples outside.
 assert g['rippleDb']>=g['rippleSeenDb']-1e-12 and g['rippleDb']<=line.max()-line.min()+1e-9,(kind,n,points,g['rippleDb'],g['rippleSeenDb'],line.max()-line.min())
 table.setdefault((kind,n,ripple,points),[]).append((inside.max()-inside.min()-true,line.max()-line.min()-true,g['rippleDb']-true))
rms=lambda v:float(np.sqrt(np.mean(np.square(v))))
rows={f'{k[0]} {k[1]}'+(f' {k[2]} dB' if k[2] else '')+f', {k[3]} points':[round(rms([e[i] for e in v]),4) for i in range(3)] for k,v in table.items()}
report['rms error of the ripple in dB: samples alone, straight line, product']=rows
for (kind,n,ripple,points),v in table.items():
 alone,line,bent=(rms([e[i] for e in v]) for i in range(3))
 assert bent<=line+1e-9,(kind,n,points,bent,line)                       # Never worse than the straight line.
 if kind=='butter':assert bent<alone/5,(kind,n,points,bent,alone)        # The end of the band is its lowest point: the samples miss it.
 if points>=201:assert bent<.04,(kind,n,points,bent)
# 3. A band broken by ripple.
near,far=got[len(meta)],got[len(meta)+1];e2=10**.35-1
# Where a fifth-order Chebyshev of 3.5 dB crosses −3 dB for the last time: ε²T5² = 10^0.3 − 1 with |x| < 1 next to the corner.
x=np.linspace(.9,1,200001);edge=x[np.argmin(np.abs(e2*cheb(5,x)**2-(10**.3-1)))];width=2*edge*HALF
report['ripple of 3.5 dB']={'true width, Hz':width,'from the peak outward':near['widthHz'],'outermost':far['widthHz'],'stretches below −3 dB':near['outer']['holes'],'shape factor':[near['shapeFactor'],far['shapeFactor']]}
assert abs(far['widthHz']/width-1)<1e-4,(far['widthHz'],width);assert near['widthHz']<.5*width;assert near['outer']['holes']==4,near['outer']
assert abs(near['outer']['from']-far['from'])<1 and abs(near['outer']['to']-far['to'])<1
x20=np.linspace(1,3,400001);e20=x20[np.argmin(np.abs(e2*cheb(5,x20)**2-99))];assert abs(far['shapeFactor']/(e20/edge)-1)<1e-3,(far['shapeFactor'],e20/edge)
print(json.dumps(report,indent=1,ensure_ascii=False))
