"""What one line more than the fewest buys in a multiline calibration.

The line length design (packages/calibration/trl-line-design.ts) gives every line an equal share of the frequency range, on a
logarithmic scale; `more` lines share it out finer. It also says how much larger the errors of the contacts come out at the worst
frequency: the normalized standard deviation of R. B. Marks (IEEE Trans. MTT 39(7), 1991, 10.1109/22.85388, eqs. 78 and 79). Here:

1. that number against the covariance of a least squares problem that numpy inverts, at the worst of 20001 frequencies;
2. the whole calibration of the product with lines of these lengths: every connection of every line gets a small random error,
   0.01 in each parameter, and a device that is known is corrected. The error of its S11 at the worst of 40 frequencies, median
   over 150 kits, has to fall by what the design says, within a fifth."""
import json,subprocess
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
KITS,SIZE=150,.01
DESIGN="""const {chooseTrlLines,errorGrowth}=require('./build/packages/calibration/trl-line-design'),C=299792458;
process.stdout.write(JSON.stringify(JSON.parse(process.argv[1]).map(([r,more])=>{const l=chooseTrlLines(1,0,1e9,r*1e9,more);return {lengths:l,growth:errorGrowth(l.map(x=>x/C),1e9,r*1e9)}})));"""
SOLVE="""const {prepareMultilineTrl}=require('./build/packages/calibration/trl-multiline'),q=JSON.parse(require('node:fs').readFileSync(0,'utf8')),at=(d,i)=>[[0,1],[2,3]].map(r=>r.map(c=>({re:d[i+2*c],im:d[i+2*c+1]}))),n=q.lengths.length;
process.stdout.write(JSON.stringify(q.beta.map((b,k)=>{try{const m=prepareMultilineTrl({lines:q.lengths.map((lengthM,i)=>({lengthM,measured:at(q.lines,8*(k*n+i))})),expectedPerM:{re:0,im:b},measurementState:'common-error-boxes-switch-terms-resolved',isolation:'explicit-zero-assumption',measuredPort1Reflect:q.m,measuredPort2Reflect:q.n,reflectOffsetM:0,expectedReflectPhaseRad:Math.PI,outputPlane:'thru-midpoint'}).apply(at(q.dut,0));return m.flat().flatMap(z=>[z.re,z.im])}catch{return null}})));"""
node=lambda code,*a,data=None:json.loads(subprocess.run(['node','-e',code,*a],cwd=ROOT,input=data,text=True,capture_output=True,check=True).stdout)
def waves(s):return np.stack([np.stack([s[...,0,1]*s[...,1,0]-s[...,0,0]*s[...,1,1],s[...,0,0]],-1),np.stack([-s[...,1,1],np.ones_like(s[...,0,0])],-1)],-2)/s[...,1,0][...,None,None]
def back(t):return np.stack([np.stack([t[...,0,1],np.linalg.det(t)],-1),np.stack([np.ones_like(t[...,0,0]),-t[...,1,0]],-1)],-2)/t[...,1,1][...,None,None]
def growth(lengths,ratio):
    """Spread of both unknown numbers of an element a exp(jx) + b exp(-jx) over the lines, over that of a pair a quarter wave apart."""
    f=np.linspace(1e9,ratio*1e9,20001);x=2*np.pi*f[:,None]*np.r_[0,lengths]/299792458;A=np.stack([np.exp(1j*x),np.exp(-1j*x)],-1);cov=np.linalg.inv(A.conj().transpose(0,2,1)@A).real
    return float(np.sqrt(2*cov[:,[0,1],[0,1]].max(1)).max())
def error(lengths,ratio,rng):
    """Largest over frequency of the median error of S11 of a known device."""
    l=np.r_[0,np.array(lengths)[::-1]];f=np.repeat(np.geomspace(1e9,ratio*1e9,40),KITS);beta=2*np.pi*f/299792458;x=np.exp(-1j*beta[:,None]*l)
    T=np.zeros((len(f),len(l),2,2),complex);T[...,0,0]=x;T[...,1,1]=1/x;noise=lambda:SIZE*(rng.normal(size=T.shape)+1j*rng.normal(size=T.shape))/np.sqrt(2)+np.eye(2)
    X,Y=np.array([[.6+.5j,.1-.05j],[-.12+.06j,1]]),np.array([[.7-.4j,-.08+.1j],[.1+.04j,1]]);device=np.array([[.2+.1j,.6-.2j],[.6-.2j,-.15j]]);G=-.95
    lines=back(X@noise()@T@noise()@Y);flat=lambda a:np.stack([a.real,a.imag],-1).ravel().tolist();z=lambda v:dict(re=float(v.real),im=float(v.imag))
    m=(X[0,0]*G+X[0,1])/(X[1,0]*G+X[1,1]);n=(Y[0,0]*G-Y[1,0])/(Y[1,1]-Y[0,1]*G)
    got=node(SOLVE,data=json.dumps(dict(lengths=l.tolist(),beta=beta.tolist(),lines=flat(lines),m=z(m),n=z(n),dut=flat(back(X@waves(device)@Y)))))
    off=np.array([abs(complex(*q[:2])-device[0,0]) if q else np.inf for q in got]).reshape(40,KITS);middle=np.median(off,1);return float(middle.max()),float(np.sqrt(np.mean(middle**2)))
if __name__=='__main__':
    bands=(8,20,64,200);plans=[(r,more) for r in bands for more in (0,1)];found=dict(zip(plans,node(DESIGN,json.dumps(plans))));rows=[]
    for (r,more),q in found.items():
        here=growth(q['lengths'],r);assert abs(here/q['growth']-1)<2e-3,(r,more,here,q['growth'])
        # Two lines alone are not multiline: a thru and a line twice each are the same calibration with the noise smaller by the root of two.
        l=q['lengths'];worst,rms=error(l,r,np.random.default_rng(7)) if len(l)>1 else tuple(np.sqrt(2)*v for v in error([*l,l[0],0],r,np.random.default_rng(7)))
        rows.append(dict(range=r,more=more,lines=len(l),growth=q['growth'],worst=worst,rms=rms));print(json.dumps(rows[-1]),flush=True)
    for a,b in zip(rows[::2],rows[1::2]):
        gain,promised=b['worst']/a['worst'],b['growth']/a['growth'];print(json.dumps(dict(range=a['range'],worst_with_one_more=gain,promised=promised)));assert gain<.8 and abs(gain/promised-1)<.2
