"""Independent two-port oracle: physical ABCD voltage/current equations and
direct connected-wave linear solves. Expected results do not use product code."""
import json, subprocess
from pathlib import Path
import numpy as np
root=Path(__file__).resolve().parents[1]
rng=np.random.default_rng(20261212)
def wire(a): return [[{"re":float(v.real),"im":float(v.imag)} for v in row] for row in a]
def unwire(a): return np.array([[complex(v["re"],v["im"]) for v in row] for row in a])
def connect(l,r):
    # Unknown incident waves at internal ports [aL2,aR1].
    internal=np.linalg.solve([[1,-r[0,0]],[-l[1,1],1]],[[0,r[0,1]],[l[1,0],0]])
    return np.vstack(([l[0,0],0]+l[0,1]*internal[0], [0,r[1,1]]+r[1,0]*internal[1]))
def abcd(s,z0):
    # For independent incident excitations a=e1,e2: V=a+b, I=(a-b)/Z0.
    # Common sqrt(Z0) cancels from both sides.
    v=np.eye(2)+s
    i=(np.eye(2)-s)/z0
    lhs=np.stack([v[0],i[0]])
    rhs=np.stack([v[1],-i[1]])
    return np.linalg.solve(rhs.T,lhs.T).T
def fixture():
    # Moderately transmitting, mismatched and lossy fixtures.
    s=(rng.normal(size=(2,2))+1j*rng.normal(size=(2,2)))*.07
    s[0,1]+=.65;s[1,0]+=.75
    return s
cases=[];expected=[]
for z0 in (50.,75.):
    for k in range(24):
        l,r=fixture(),fixture()
        d=fixture();d[1,0]*=1 if k%2 else 4
        m=connect(connect(l,d),r)
        cases.append(dict(l=wire(l),d=wire(d),r=wire(r),m=wire(m),abcd=wire(abcd(d,z0)),z0=z0))
        expected.append((abcd(d,z0),d,connect(l,d),m))
bridge=r"""
const fs=require('node:fs'),t=require('./build/packages/rf-core/two-port');
const cases=JSON.parse(fs.readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(cases.map(c=>({
 abcd:t.scatteringToAbcd(c.d,c.z0),s:t.abcdToScattering(c.abcd,c.z0),
 cascade:t.cascadeScattering(c.l,c.d),
 measured:t.cascadeScattering(t.cascadeScattering(c.l,c.d),c.r),
 dut:t.deembedScattering(c.m,c.l,c.r)
}))));
"""
result=json.loads(subprocess.run(["node","-e",bridge],cwd=root,input=json.dumps(cases),text=True,check=True,capture_output=True).stdout)
assert len(result)==len(expected)
maxerr=0.
for actual,(a,d,c,m) in zip(result,expected,strict=True):
    for received,target in ((actual["abcd"],a),(actual["s"],d),(actual["cascade"],c),(actual["measured"],m),(actual["dut"]["value"],d)):
        u=unwire(received)
        np.testing.assert_allclose(u,target,rtol=1e-9,atol=1e-11)
        maxerr=max(maxerr,float(np.max(np.abs(u-target)))/max(1.,float(np.max(np.abs(target)))))
    assert actual["dut"]["reembedResidual"]<=1e-9
print(json.dumps({"reference":"NumPy independent port equations","two_port_cases":len(cases),"max_scaled_error":maxerr}))
