"""Independent two-port oracle: physical ABCD voltage/current equations and
direct connected-wave linear solves. Expected results do not use product code.
Parts that let (almost) nothing through are compared entry by entry, with S12 and S21 on their own scale."""
import json, subprocess
from pathlib import Path
import numpy as np
root=Path(__file__).resolve().parents[2]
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
def connect_many(l,r):
    # The same for any even number of ports, the first half on the left.
    h=len(l)//2;I=np.eye(h);O=np.zeros((h,h))
    x=np.linalg.solve(np.block([[I,-r[:h,:h]],[-l[h:,h:],I]]),np.block([[O,r[:h,h:]],[l[h:,:h],O]]))
    return np.block([[l[:h,:h],O],[O,r[h:,h:]]])+np.block([[l[:h,h:],O],[O,r[h:,:h]]])@x
# Two and four ports, transmission of the part from 0 dB to -300 dB and none at all, in one or both directions.
blocked=[]
for ports in (2,4):
    for k in range(60):
        h=ports//2;path=np.kron(np.array([[0,1],[1,0]]),np.eye(h))
        make=lambda t: (rng.normal(size=(ports,ports))+1j*rng.normal(size=(ports,ports)))*.07+path*t
        l,r,d=make(.7),make(.75),make(0)
        level=0 if k%10==9 else 10.**(-k/4)
        d[:h,h:]*=level if k%3 else 10*level
        d[h:,:h]*=level if k%2 else 1
        blocked.append((l,d,r,connect_many(connect_many(l,d),r)))
bridge=r"""
const fs=require('node:fs'),t=require('./build/packages/rf-core/two-port'),{removeFixtures}=require('./build/packages/rf-core/network-matrix');
const {cases,blocked}=JSON.parse(fs.readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify({blocked:blocked.map(([l,m,r])=>removeFixtures(m,l,r).value),cases:cases.map(c=>({
 abcd:t.scatteringToAbcd(c.d,c.z0),s:t.abcdToScattering(c.abcd,c.z0),
 cascade:t.cascadeScattering(c.l,c.d),
 measured:t.cascadeScattering(t.cascadeScattering(c.l,c.d),c.r),
 dut:removeFixtures(c.m,c.l,c.r)
}))}));
"""
result=json.loads(subprocess.run(["node","-e",bridge],cwd=root,input=json.dumps(dict(cases=cases,blocked=[[wire(l),wire(m),wire(r)] for l,_,r,m in blocked])),text=True,check=True,capture_output=True).stdout)
answers,result=result['blocked'],result['cases']
assert len(result)==len(expected) and len(answers)==len(blocked)
weak=0.
for received,(l,d,r,m) in zip(answers,blocked,strict=True):
    u=unwire(received);h=len(d)//2
    for rows,cols in ((slice(0,h),slice(0,h)),(slice(0,h),slice(h,None)),(slice(h,None),slice(0,h)),(slice(h,None),slice(h,None))):
        size=abs(d[rows,cols]).max();e=abs(u[rows,cols]-d[rows,cols]).max()
        weak=max(weak,e/size if size else e)
assert weak<1e-11,weak
maxerr=0.
for actual,(a,d,c,m) in zip(result,expected,strict=True):
    for received,target in ((actual["abcd"],a),(actual["s"],d),(actual["cascade"],c),(actual["measured"],m),(actual["dut"]["value"],d)):
        u=unwire(received)
        np.testing.assert_allclose(u,target,rtol=1e-9,atol=1e-11)
        maxerr=max(maxerr,float(np.max(np.abs(u-target)))/max(1.,float(np.max(np.abs(target)))))
    assert actual["dut"]["reembedResidual"]<=1e-9
print(json.dumps({"reference":"NumPy independent port equations","two_port_cases":len(cases),"max_scaled_error":maxerr,"parts_down_to_no_transmission":len(blocked),"largest_error_of_a_block_on_its_own_scale":weak}))
