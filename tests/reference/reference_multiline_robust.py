"""One line with a bad contact among the good ones of a multiline calibration.

The product weights every line by how far it is, once corrected, from a line of its length (P. J. Huber, Ann. Math. Statist. 35(1),
1964, 10.1214/aoms/1177703732; P. W. Holland and R. E. Welsch, Commun. Stat. Theory Methods 6(9), 1977, 10.1080/03610927708827533;
the limit after N. A. Campbell, Appl. Statist. 29(3), 1980, 10.2307/2346896). Checked here, on public lines:

1. the weights are those of these papers for what is left of each line, computed from the corrected lines with SciPy's distribution;
2. the calibration with these weights is the one that numpy finds by a way of its own, and a weight of two is the same as the line
   given twice to the program of the authors of the method (reference_published_tug.py);
3. what it is worth. Every line of every set is left out once and corrected with the others; it has to be a line. The others are
   as measured, or one of them, a neighbour of the line left out, has a contact that lets 10 % less through, or something across it
   of 0.1, 0.3, 1 or 3 times the reference admittance. The product against itself with equal weights, which is the method as
   published, as the geometric mean of the ratio of both errors over the lines. Sets of good lines must not get worse;
4. the line that the product names is the spoiled one, and it names none where all are good.

The data: two sets of TU Graz on an ISS to 150 GHz and the ten calibrations of NIST mds2-2808 to 110 GHz, at 60 frequencies each."""
import json,subprocess
from pathlib import Path
import numpy as np
import skrf as rf
from scipy.stats import chi2
from skrf.network import s2t,t2s
from line_sets import GRAZ_LENGTHS,gold,graz
from reference_multiline_holdout import error,flat
from reference_published_tug import level,published_tug
ROOT=Path(__file__).resolve().parents[2]
POINTS=60
LIMIT=(np.sqrt(8)+2/np.sqrt(2))/np.sqrt(chi2.ppf(.5,8))
JS="""const fs=require('node:fs'),B='./build/packages/',{prepareMultilineTrl,lightLines}=require(B+'calibration/trl-multiline'),{shownLengths}=require(B+'calibration/line-lengths'),{lineDelay}=require(B+'calibration/line-delay'),{expectation}=require(B+'rf-core/propagation');
const at=(d,k)=>[[0,1],[2,3]].map(r=>r.map(c=>({re:d[8*k+2*c],im:d[8*k+2*c+1]}))),z=(d,k)=>({re:d[2*k],im:d[2*k+1]}),out=m=>m.flat().flatMap(v=>[v.re,v.im]);
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(q=>{
 const typed=q.lengths??q.lines.map((d,i)=>(i?lineDelay(q.hz,k=>at(q.lines[0],k),k=>at(d,k)):0)*299792458+1e-3);
 const solve=(k,lengths,expectedPerM)=>prepareMultilineTrl({lines:lengths.map((lengthM,i)=>({lengthM,measured:at(q.lines[i],k)})),expectedPerM,...(q.weights?{weights:q.weights}:{}),measurementState:'common-error-boxes-switch-terms-resolved',isolation:'explicit-zero-assumption',measuredPort1Reflect:z(q.m,k),measuredPort2Reflect:z(q.n,k),reflectOffsetM:typed[0]/2,expectedReflectPhaseRad:Math.PI,outputPlane:'thru-ends'});
 const {lengths,speed}=shownLengths({hz:q.hz,lengths:typed,speed:299792458/Math.sqrt(q.er),line:(i,k)=>at(q.lines[i],k),solve:(k,l,e)=>solve(k,l,e).diagnostics}),e=expectation(speed);
 const rows=q.hz.map((f,k)=>{let p;try{p=solve(k,lengths,e.at(f))}catch{return null}const d=p.diagnostics;e.learn(f,d.gammaPerM,lengths);return {s:out(p.apply(at(q.dut,k))),g:[d.gammaPerM.re,d.gammaPerM.im],w:d.perLine.map(l=>l.weight),own:q.lines.map(l=>out(p.apply(at(l,k))))}});
 return {typed,lengths,rows,light:lightLines(rows.map(r=>r?.w))};
})));"""
def product(jobs):
    done=subprocess.run(['node','--max-old-space-size=4000','-e',JS],cwd=ROOT,input=json.dumps(jobs),text=True,capture_output=True);assert not done.returncode,done.stderr[-1500:];return json.loads(done.stdout)
pairs=lambda a:np.array(a)[...,::2]+1j*np.array(a)[...,1::2]
def spoil(s,kind):
    """The same line behind a contact that is not right, in front of its first port."""
    if kind=='none':return s
    t=s2t(s);y=0 if kind=='less' else kind;a=.9 if kind=='less' else 1
    front=s2t(np.array([[[-y/(2+y),2*a/(2+y)],[2*a/(2+y),-y/(2+y)]]]));return t2s(front@t)
def size(own,gamma,lengths):
    """How far the corrected lines are from lines of their lengths, over all four parameters."""
    ideal=np.exp(-gamma[:,None]*np.array(lengths));return np.sqrt(abs(own[...,0,0])**2+abs(own[...,1,1])**2+abs(own[...,1,0]-ideal)**2+abs(own[...,0,1]-ideal)**2)
def weighted(lines,m,n,dut,lengths,w,guess,reflect=-1):
    """Multiline TRL with given weights by numpy alone: singular vectors, the roots of a determinant and null spaces, where the product
    has a power method and closed forms. The corrected device and the propagation, frequency by frequency."""
    wave=lambda s:np.array([[s[0,1]*s[1,0]-s[0,0]*s[1,1],s[0,0]],[-s[1,1],1]])/s[1,0];P=np.fliplr(np.diag([1,-1,-1,1]));x=np.array(lengths)-lengths[0];out=[];speed=[]
    def rank_one(basis):
        a,b=(basis[:,i].reshape(2,2) for i in (0,1));da,db=np.linalg.det(a),np.linalg.det(b);return [a*r+b for r in np.roots([da,np.linalg.det(a+b)-da-db,db])]
    for k,near in enumerate(guess):
        T=np.array([wave(l[k]) for l in lines]);M=(T.reshape(-1,4)*np.sqrt(w[k])[:,None]).T;D=M/np.linalg.det(T)
        u=np.linalg.svd(D.T@P@M)[0][:,:2].conj();same=rank_one(M@u);mixed=rank_one(np.linalg.svd((D@u).T@P)[2][2:].conj().T)
        # Column one of the left box times row one of the right is what falls with length, so its form with the lines grows.
        part=lambda X,sign:abs(np.sum(np.sqrt(w[k])*np.exp(sign*near*x).conj()*(M.T@P@X.ravel())))
        if part(same[0],1)*part(same[1],-1)<part(same[0],-1)*part(same[1],1):same=same[::-1]
        ratio=same[0][1,0]/same[0][0,0]
        if np.linalg.norm(ratio*mixed[0][0]-mixed[0][1])/np.linalg.norm(mixed[0])>np.linalg.norm(ratio*mixed[1][0]-mixed[1][1])/np.linalg.norm(mixed[1]):mixed=mixed[::-1]
        part2=lambda a,i,j,b,p,q:(a[i]/a[j]+b[p]/b[q])/2
        a21,b12=part2(same[0],(1,0),(0,0),mixed[0],(1,1),(0,1)),part2(same[0],(0,1),(0,0),mixed[1],(1,1),(1,0))
        a12,b21=part2(same[1],(0,1),(1,1),mixed[1],(0,0),(1,0)),part2(same[1],(1,0),(1,1),mixed[0],(0,0),(0,1))
        A,C=np.linalg.inv([[1,a12],[a21,1]]),np.linalg.inv([[1,b12],[b21,1]])
        def free(t):t=A@t@C;return np.array([[t[0,1],np.linalg.det(t)],[1,-t[1,0]]])/t[1,1]
        plain=np.array([free(t) for t in T]);both=plain[:,[1,0],[0,1]]
        # What the two directions of all lines have in common, then a straight line through its logarithm over length.
        common=both@np.linalg.svd(np.sqrt(w[k])[:,None]*both)[2][0].conj();far=np.argmin([max(abs(x-v)) for v in x]);y=np.log(common/common[far]);y.imag-=2*np.pi*np.round((y.imag+near.imag*(x-x[far]))/2/np.pi)
        g=-np.polyfit(x,y.real,1,w=np.sqrt(w[k]))[0]-1j*np.polyfit(x,y.imag,1,w=np.sqrt(w[k]))[0];ideal=np.exp(-g*x);there,here=np.sum((w[k]*ideal.conj())[:,None]*both,0)/np.sum(w[k]*abs(ideal)**2)
        left,right=(m[k]-a12)/(1-a21*m[k]),(b21+n[k])/(1+b12*n[k]);p=np.sqrt(left/right*there*here);p=p if (left/p).real*reflect>0 else -p
        s=free(wave(dut[k]));end=np.exp(-g*lengths[0]);out.append(end*np.array([[s[0,0]/p,s[0,1]/here],[s[1,0]/there,s[1,1]*p/there/here]]));speed.append(g)
    return np.array(out),np.array(speed)
def check(name,f,lines,reflect,lengths=None,er=1.):
    k=np.unique(np.linspace(0,len(f)-1,POINTS).astype(int));hz=f[k];lines=[l[k] for l in lines];m,n=reflect[k,0,0],reflect[k,1,1];N=len(lines)
    job=lambda ls,dut,typed,w=None:dict(hz=hz.tolist(),lines=[flat(l) for l in ls],m=flat(m),n=flat(n),dut=flat(dut),lengths=typed,er=er,weights=w)
    typed=lengths or product([job(lines,lines[0],None)])[0]['typed'];rows=[];jobs=[];plan=[]
    for out in range(N):
        use=[i for i in range(N) if i!=out];bad=out+1 if out+1<N-1 else out-1
        for kind in KINDS:
            ls=[spoil(lines[i],kind) if i==bad else lines[i] for i in use];t=[typed[i] for i in use]
            plan.append((out,kind,use,bad,ls));jobs+=[job(ls,lines[out],t),job(ls,lines[out],t,[1]*len(use))]
    got=product(jobs);weight_gaps=[];solve_gap=0.;none=dict(s=[0]*8,g=[0]*2,w=[1]*(N-1),own=[[0]*8]*(N-1))
    # Equal shares find no answer at some points where a line is far off. Those points count for neither, and are counted.
    there=[np.array([v is not None for v in r['rows']]) for r in got];got=[dict(r,rows=[v or none for v in r['rows']]) for r in got]
    for q,(out,kind,use,bad,ls) in enumerate(plan):
        both=[]
        for r in got[2*q:2*q+2]:
            s=pairs([v['s'] for v in r['rows']]).reshape(-1,2,2);g=np.array([complex(*v['g']) for v in r['rows']]);t=[typed[i] for i in use]
            clear=np.max([abs(np.sin(g.imag*(a-b))) for a in t for b in t],0)>np.sin(np.pi/9);both.append((s,g,clear))
        robust,plain=got[2*q:2*q+2];ok,ok0=there[2*q:2*q+2];(s,g,_),(s0,g0,clear)=both;clear=clear&ok&ok0;w=np.array([v['w'] for v in robust['rows']])
        own=pairs([v['own'] for v in robust['rows']]).reshape(len(hz),-1,2,2)*np.exp(g*robust['lengths'][0])[:,None,None,None];x=np.array(robust['lengths'])-robust['lengths'][0];far=size(own,g,x)
        # A line that stays out does not count for the median either.
        stays=w.min(1)<1e-5;middle=np.array([np.median(a[b>1e-5]) for a,b in zip(far,w)]);gap=np.max(np.where(w<1e-5,0,abs(w-np.minimum(1,LIMIT*middle[:,None]/np.maximum(far,1e-300)))),1)[ok];weight_gaps.append(gap)
        if out==0 or kind=='none':
            mine,_=weighted([l[ok] for l in ls],m[ok],n[ok],lines[out][ok],robust['lengths'],w[ok],g[ok]);solve_gap=max(solve_gap,float(np.max(abs(mine-s[ok]))))
        light=robust['light'];rows.append(dict(line=out+1,kind=str(kind),equal=error(s0,g0,typed,typed[out],clear),robust=error(s,g,typed,typed[out],clear),spoiled=use.index(bad),named=[l['line'] for l in light],weight_of_spoiled=float(np.median(w[:,use.index(bad)])),stays_out=int(np.sum(stays)),another_stays_out=int(np.sum(stays&((w.argmin(1)!=use.index(bad))|(kind=='none')))),points=len(hz),no_answer=int(np.sum(~ok)),no_answer_with_equal=int(np.sum(~ok0))))
    gaps=np.concatenate(weight_gaps);return dict(set=name,lines=rows,weight_gap=float(np.quantile(gaps,.99)),weights_not_settled=int(np.sum(gaps>.0011)),points=len(gaps),solve_gap=solve_gap)
KINDS=('none','less',.1,.3,1,3)
def twice():
    """A weight of two and the program of the authors with the line given twice."""
    name,f,lines,reflect=graz().__next__();k=np.unique(np.linspace(0,len(f)-1,POINTS).astype(int));net=lambda s:rf.Network(f=f[k],f_unit='hz',s=s,z0=50);use=[0,1,2,3,5];w=[1,2,1,1,1];again=[0,1,1,2,3,5]
    r=product([dict(hz=f[k].tolist(),lines=[flat(lines[i][k]) for i in use],m=flat(reflect[k,0,0]),n=flat(reflect[k,1,1]),dut=flat(lines[4][k]),lengths=[GRAZ_LENGTHS[i] for i in use],er=5.,weights=w)])[0]
    s=pairs([v['s'] for v in r['rows']]).reshape(-1,2,2);found=dict(zip(use,r['lengths']));l=[found[i] for i in again]
    theirs,solved,gamma,_=published_tug([net(lines[i][k]) for i in again],net(reflect[k]*np.eye(2)),net(lines[4][k]),l,l[0]/2,None,5.);return float(np.max(abs(level(theirs,solved,l,gamma)-s)))
if __name__=='__main__':
    double=twice();print(json.dumps(dict(weight_of_two_against_the_authors_program=double)),flush=True);assert double<1e-9,double
    mean=lambda rows:float(np.exp(np.mean([np.log(r['robust']/r['equal']) for r in rows])));rms=lambda rows,k:float(np.sqrt(np.mean([r[k]**2 for r in rows])));report=[]
    for q in [(*q,GRAZ_LENGTHS,5.) for q in graz()]+list(gold()):
        r=check(*q);report.append(r);print(json.dumps(dict(set=r['set'],weight_gap=r['weight_gap'],weights_not_settled=f"{r['weights_not_settled']} of {r['points']}",solve_gap=r['solve_gap'],ratio={str(k):round(mean([l for l in r['lines'] if l['kind']==str(k)]),3) for k in KINDS})),flush=True)
    every=[l for r in report for l in r['lines']];total={}
    for k in map(str,KINDS):
        rows=[l for l in every if l['kind']==k];total[k]=dict(lines=len(rows),ratio=mean(rows),better=sum(l['robust']<l['equal'] for l in rows),worst=max(l['robust']/l['equal'] for l in rows),rms_equal=rms(rows,'equal'),rms_robust=rms(rows,'robust'),names_the_spoiled=sum(l['spoiled'] in l['named'] for l in rows) if k!='none' else 0,stays_out=sum(l['stays_out'] for l in rows),another_stays_out=sum(l['another_stays_out'] for l in rows),points=sum(l['points'] for l in rows),no_answer=sum(l['no_answer'] for l in rows),no_answer_with_equal=sum(l['no_answer_with_equal'] for l in rows),names_another=sum(any(k=='none' or n!=l['spoiled'] for n in l['named']) for l in rows));print(json.dumps({k:total[k]}))
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'multiline-robust.json').write_text(json.dumps(dict(total=total,weight_of_two=double,sets=report),indent=2,allow_nan=False))
    assert len(report)==12 and len(every)==82*len(KINDS)
    assert max(r['solve_gap'] for r in report)<1e-9 and max(r['weight_gap'] for r in report)<.02 and sum(r['weights_not_settled'] for r in report)<.05*sum(r['points'] for r in report)
    # Good lines are not worse for it, and hardly ever is one of them named. With a spoiled one the error is at most this part of before.
    # A little more loss at the longest line, which says most about the loss of all, looks like loss: that one is not always named.
    assert total['none']['ratio']<1.005 and total['none']['rms_robust']<=total['none']['rms_equal']*1.005 and total['none']['worst']<1.15 and total['none']['names_another']<=3
    for k,(most,named) in {'less':(.6,66),'0.1':(.42,80),'0.3':(.22,80),'1':(.09,80),'3':(.05,80)}.items():
        q=total[k];assert q['ratio']<most and q['rms_robust']<q['rms_equal'] and q['worst']<1.05 and q['names_the_spoiled']>=named and not q['another_stays_out'] and not q['no_answer'],(k,q)
