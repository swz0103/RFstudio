"""Independent NumPy distributed-line truth, using nodal admittance and a
linear wave solve instead of the production ABCD formulas. Synthetic only."""
import json, subprocess
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
def wire(a): return [[dict(re=float(z.real),im=float(z.imag)) for z in row] for row in a]
def scattering(g,z,length,ref):
    p=g*length
    y=np.array([[1/np.tanh(p),-1/np.sinh(p)],[-1/np.sinh(p),1/np.tanh(p)]])/z
    eye=np.eye(2)
    return np.linalg.solve(eye+ref*y,eye-ref*y)
cases=[];truth=[]
for ref in (50.,75.):
    for r,l,g,c in ((12.,250e-9,.001,100e-12),(4.,400e-9,.0002,75e-12),(30.,180e-9,.002,150e-12)):
        for f in np.linspace(1e8,6e9,201):
            w=2*np.pi*f
            series=r+1j*w*l;shunt=g+1j*w*c
            gamma=np.sqrt(series*shunt);zc=np.sqrt(series/shunt)
            for short in (None,.011):
                item=dict(scattering=wire(scattering(gamma,zc,.037,ref)),referenceOhms=ref,lengthM=.037,frequencyHz=float(f),expectedBeta=float(gamma.imag),referencePlane='calibrated-line-ends')
                if short is not None:item['shorter']=dict(scattering=wire(scattering(gamma,zc,short,ref)),lengthM=short)
                cases.append(item);truth.append([zc.real,zc.imag,gamma.real,gamma.imag,r,l,g,c])
bridge="""const fs=require('node:fs'),{characterizeLinePoint}=require('./build/packages/analysis/line-characterization');const cases=JSON.parse(fs.readFileSync(0,'utf8'));process.stdout.write(JSON.stringify(cases.map(c=>{const q=characterizeLinePoint(c);return [q.characteristicOhms.re,q.characteristicOhms.im,q.gammaPerM.re,q.gammaPerM.im,q.resistanceOhmsPerM,q.inductanceHPerM,q.conductanceSPerM,q.capacitanceFPerM]})));"""
actual=np.array(json.loads(subprocess.run(['node','-e',bridge],cwd=ROOT,input=json.dumps(cases),text=True,check=True,capture_output=True).stdout))
expected=np.array(truth)
np.testing.assert_allclose(actual,expected,rtol=1e-7,atol=1e-15)
report=dict(classification='synthetic distributed RLGC truth',reference='NumPy nodal admittance wave solve',cases=len(cases),max_absolute_error=np.max(np.abs(actual-expected),axis=0).tolist(),max_relative_error=np.max(np.abs((actual-expected)/expected),axis=0).tolist(),columns=['Re Zc','Im Zc','alpha','beta','R','L','G','C'])
out=ROOT/'release'/'performance';out.mkdir(parents=True,exist_ok=True)
(out/'line-reference.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report))
