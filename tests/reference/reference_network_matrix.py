"""Independent NumPy/LAPACK reference. No RF Studio code generates expected values.
Run after npm test/build with Python and NumPy installed; Node is a JSON bridge."""
import json
import subprocess
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
rng = np.random.default_rng(20261212)

def wire(a):
    return [[{"re": float(v.real), "im": float(v.imag)} for v in row] for row in a]

def unwire(a):
    return np.array([[complex(v["re"], v["im"]) for v in row] for row in a])

cases = []
expected = []
for n in (1, 2, 4, 8, 16):
    for ref in (50., 75.):
        # General non-reciprocal complex scattering matrices, deliberately
        # comfortably nonsingular. Both passive-ish and active matrices.
        for gain in (.25, 1.4):
            s = (rng.normal(size=(n,n)) + 1j*rng.normal(size=(n,n))) * gain / np.sqrt(n)
            eye = np.eye(n, dtype=complex)
            for kind, a, b, factor in (
                ("z", eye-s, eye+s, ref),
                ("y", eye+s, eye-s, 1/ref),
            ):
                target = factor*np.linalg.solve(a,b)
                rc = 1/float(np.real(np.linalg.cond(a,np.inf)))
                cases.append({"s": wire(s), "matrix": wire(target), "kind":kind, "z0":ref})
                expected.append((s,target,rc))
bridge = r"""
const fs=require('node:fs');
const {sampleNetworkMatrix,matrixToScattering}=require('./build/packages/rf-core/network-matrix');
const cases=JSON.parse(fs.readFileSync(0,'utf8'));
const results=cases.map(c=>{
 const p=c.s.length, data=new Float64Array(c.s.flatMap(row=>row.flatMap(z=>[z.re,z.im])));
 const n={ports:p,freqHz:Float64Array.of(1e9),data,mask:new Uint8Array(p*p).fill(1),z0:Array.from({length:p},()=>({re:c.z0,im:0})),waveDef:'power',sourceId:'reference'};
 const forward=sampleNetworkMatrix(n,0,c.kind),reverse=matrixToScattering(c.matrix,c.kind,c.z0);
 return {forward,reverse};
});
process.stdout.write(JSON.stringify(results));
"""
raw = subprocess.run(["node","-e",bridge],cwd=ROOT,input=json.dumps(cases),text=True,check=True,capture_output=True)
results=json.loads(raw.stdout)
assert len(results)==len(expected)
max_forward=0.
max_reverse=0.
for (s,target,rc), result in zip(expected,results,strict=True):
    f,r=result["forward"],result["reverse"]
    a,b=unwire(f["value"]),unwire(r["value"])
    np.testing.assert_allclose(a,target,rtol=1e-9,atol=1e-11)
    np.testing.assert_allclose(b,s,rtol=1e-9,atol=1e-11)
    np.testing.assert_allclose(f["reciprocalCondition"],rc,rtol=1e-8,atol=1e-12)
    assert 0<=f["relativeResidual"]<=1e-10
    assert 0<=r["relativeResidual"]<=1e-10
    max_forward=max(max_forward,float(np.max(np.abs(a-target)))/max(1.,float(np.max(np.abs(target)))))
    max_reverse=max(max_reverse,float(np.max(np.abs(b-s))))
print(json.dumps({"reference":"NumPy "+np.__version__,"cases":len(cases),"forward_scaled_max_error":max_forward,"reverse_max_abs_error":max_reverse}))
