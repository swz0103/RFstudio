"""Independent NumPy distributed-line truth, using nodal admittance and a
linear wave solve instead of the production ABCD formulas. Synthetic only.
With connectors in front and behind, the same on both lines, the propagation
must still be exact; the impedance of every frequency must not be believed."""
import json, subprocess
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
def wire(a): return [[dict(re=float(z.real),im=float(z.imag)) for z in row] for row in a]
def scattering(g,z,length,ref,ends=None):
    p=g*length
    y=np.array([[1/np.tanh(p),-1/np.sinh(p)],[-1/np.sinh(p),1/np.tanh(p)]])/z
    if ends:  # A capacitor to ground at each end and a coil in front of it, by nodal analysis of four nodes.
        w,coil,pad=ends;n=np.zeros((4,4),complex);n[1:3,1:3]=y
        for outer,inner in ((0,1),(3,2)):
            b=1/(1j*w*coil);n[outer,outer]+=b;n[inner,inner]+=b+1j*w*pad;n[outer,inner]-=b;n[inner,outer]-=b
        a,b=[0,3],[1,2];y=n[np.ix_(a,a)]-n[np.ix_(a,b)]@np.linalg.solve(n[np.ix_(b,b)],n[np.ix_(b,a)])
    eye=np.eye(2)
    return np.linalg.solve(eye+ref*y,eye-ref*y)
cases=[];truth=[];behind=[]
for ref in (50.,75.):
    for r,l,g,c in ((12.,250e-9,.001,100e-12),(4.,400e-9,.0002,75e-12),(30.,180e-9,.002,150e-12)):
        for f in np.linspace(1e8,6e9,201):
            w=2*np.pi*f
            series=r+1j*w*l;shunt=g+1j*w*c
            gamma=np.sqrt(series*shunt);zc=np.sqrt(series/shunt)
            for short,ends in ((None,None),(.011,None),(.011,(w,.8e-9,150e-15))):
                item=dict(scattering=wire(scattering(gamma,zc,.037,ref,ends)),referenceOhms=ref,lengthM=.037,frequencyHz=float(f),expected=dict(re=0,im=float(gamma.imag)*1.1))
                if short is not None:item['shorter']=dict(scattering=wire(scattering(gamma,zc,short,ref,ends)),lengthM=short)
                cases.append(item);truth.append([gamma.real,gamma.imag,zc.real,zc.imag]);behind.append(ends is not None)
bridge="""const fs=require('node:fs'),{characterizeLinePoint}=require('./build/packages/analysis/line-characterization');const cases=JSON.parse(fs.readFileSync(0,'utf8'));process.stdout.write(JSON.stringify(cases.map(c=>{const q=characterizeLinePoint(c);return [q.gammaPerM.re,q.gammaPerM.im,q.characteristicOhms.re,q.characteristicOhms.im]})));"""
actual=np.array(json.loads(subprocess.run(['node','-e',bridge],cwd=ROOT,input=json.dumps(cases),text=True,check=True,capture_output=True).stdout))
expected=np.array(truth);behind=np.array(behind)
np.testing.assert_allclose(actual[:,:2],expected[:,:2],rtol=1e-7,atol=1e-15)
np.testing.assert_allclose(actual[~behind],expected[~behind],rtol=1e-7,atol=1e-15)
seen=np.abs(actual[behind][:,2]-expected[behind][:,2])/expected[behind][:,2]
assert np.median(seen)>.01,'The impedance behind connectors should be wrong, and is not: check the test'
report=dict(classification='synthetic distributed RLGC truth',reference='NumPy nodal admittance wave solve',cases=len(cases),max_absolute_error=np.max(np.abs(actual-expected)[~behind],axis=0).tolist(),max_relative_error_behind_connectors=np.max(np.abs((actual-expected)/expected)[behind][:,:2],axis=0).tolist(),impedance_error_behind_connectors=dict(median=float(np.median(seen)),worst=float(seen.max())),columns=['alpha','beta','Re Zc','Im Zc'])
out=ROOT/'release'/'performance';out.mkdir(parents=True,exist_ok=True)
(out/'line-reference.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report))
