"""Q of one resonance from all complex points, against what NPL published, against scikit-rf and against exact circuits.

1. NPL report MAT 58 (10.47120/NPL.MAT58; A. P. Gregory, P. T. Woolliams, S. M. Hanham, IEEE Access 12, 2024,
   10.1109/ACCESS.2024.3514707): four measured files that come with the tests of scikit-rf, and the Q printed for them.
2. scikit-rf 2.0.0 `Qfactor`, written after NPL's own program: the same terms (NLQFIT6, 7, 8) on the same points.
3. Exact circuits worked out by scikit-rf, where both Q are known in closed form: a peak between unlike sides behind lines,
   a dip between mismatched lines, a one-port behind a line.
4. Noise: how often the 95 % range holds the true value when the product chooses the terms itself."""
import hashlib,json,os,subprocess,sys
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.network import a2s
from skrf.qfactor import Qfactor
from public_data import urlopen
ROOT=Path(__file__).resolve().parents[2]
REV='bae3832d6b31a3da8bb7320656670517dcc2edc6'
SHA={'Figure6b.txt':'308f5f411a88f2e50457dff93bef05c2d64c0bd9918c8c3ec6754fdf8c183ce2','Figure23.txt':'d288033289446e13b5c58d3f0e37f261cdaf21a963cbc898e2454b2fccfd5d78',
     'Figure27.txt':'68a0945232cc55da99bbf5d56b221839f55bb365c237853b4024400b54b51039','Table6c27.txt':'830f2621591d6df9280f603d9c2b64cc8f8cdac8fda81f4091dccbb051f923ef'}
def npl(name):
 with urlopen(f'https://raw.githubusercontent.com/scikit-rf/scikit-rf/{REV}/skrf/tests/qfactor_data/{name}',timeout=60) as r:data=r.read(1<<20)
 assert hashlib.sha256(data).hexdigest()==SHA[name],name+' changed'
 rows=np.array([[float(x) for x in line.split()[:3]] for line in data.decode().splitlines() if line.strip() and line[0]!='%'])
 return rows[:,0]*1e9,rows[:,1]+1j*rows[:,2]
num=lambda v:repr(float(v))
def one(f,s):return '# Hz S RI R 50\n'+'\n'.join(' '.join([num(x),num(v.real),num(v.imag)]) for x,v in zip(f,s))
def two(f,s21,s11=None,s22=None):
 zero=np.zeros(len(f),complex);a=zero if s11 is None else s11;d=zero if s22 is None else s22
 return '# Hz S RI R 50\n'+'\n'.join(' '.join([num(x),*(num(p) for v in (q,t,t,e) for p in (v.real,v.imag))]) for x,q,t,e in zip(f,a,s21,d))
def product(rows):
 out=subprocess.run(['node',str(ROOT/'tests/reference/resonance_cli.cjs')],input=json.dumps(rows),capture_output=True,text=True,check=True).stdout
 return json.loads(out)
report={};jobs=[];checks=[]
def ask(name,text,terms=None,whole=None):
 jobs.append({'name':name,'text':text,'terms':terms,'range':whole});return len(jobs)-1
# 1 and 2. NPL's files with the terms NPL used, and scikit-rf on the same points with one round of weights as in the paper.
C=299792458.0
cases=[('Figure6b.txt','transmission','NLQFIT6','circle',7454,None),('Figure27.txt','absorption','NLQFIT6','circle',56020,None),('Table6c27.txt','reflection','NLQFIT7','line',708,862),('Figure23.txt','transmission','NLQFIT8','neighbour',4760,None)]
published=[]
for name,kind,method,terms,ql,q0 in cases:
 f,s=npl(name)
 if name=='Figure23.txt':s=s*np.exp(-2j*np.pi*f*1.2/C)  # NPL takes 1.2 m of cable off first; scikit-rf's test does the same.
 q=Qfactor(rf.Network(f=f,f_unit='Hz',s=s.reshape(-1,1,1),z0=50),res_type=kind);r=q.fit(method=method,loop_plan='fwc')
 text=one(f,s) if kind=='reflection' else two(f,s)
 published.append((name,terms,ql,q0,float(r.Q_L),float(r.f_L),ask(name.replace('.txt','.s1p' if kind=='reflection' else '.s2p'),text,terms,[float(f[0]),float(f[-1])]),ask(name.replace('.txt','.s1p' if kind=='reflection' else '.s2p'),text)))
# Unloaded Q of the peak: NPL divides by what comes through a thru, 0.874, and gets 7546.
f,s=npl('Figure6b.txt');scaled=ask('scaled.s2p',two(f,s/.874),'circle',[float(f[0]),float(f[-1])])
# 3. Exact circuits.
def line(f,seconds,z=50.0):
 a=2*np.pi*f*seconds;return np.array([[np.cos(a),1j*z*np.sin(a)],[1j*np.sin(a)/z,np.cos(a)]]).transpose(2,0,1)
def shunt(y):
 m=np.zeros((len(y),2,2),complex);m[:,0,0]=m[:,1,1]=1;m[:,1,0]=y;return m
exact=[]
F0=5e9;w0=2*np.pi*F0
# A parallel resonator between sides that couple unlike (reference impedances 1/g1 and 1/g2 stand for ideal transformers to 50 ohm), behind 50 ohm lines.
for qo,g1,g2,before,behind in ((2000,.004,.001,0,0),(2000,.004,.001,3e-10,7e-10),(500,.02,.02,0,0),(500,.03,.005,2e-10,2e-10)):
 G=.01;Cp=qo*G/w0;Lp=1/(w0*w0*Cp);ql=w0*Cp/(G+g1+g2);f=F0*(1+np.linspace(-1,1,201)*3/ql);w=2*np.pi*f
 s=a2s(shunt(G+1j*w*Cp+1/(1j*w*Lp)),np.array([1/g1,1/g2])*np.ones((len(f),2)))
 n=rf.Network(f=f,f_unit='Hz',s=s,z0=50);n=rf.Network(f=f,f_unit='Hz',s=a2s(line(f,before)),z0=50)**n**rf.Network(f=f,f_unit='Hz',s=a2s(line(f,behind)),z0=50)
 exact.append(('peak, both reflections',ql,qo,ask('peak.s2p',two(f,n.s[:,1,0],n.s[:,0,0],n.s[:,1,1]))))
 if g1==g2:exact.append(('peak, sides taken for equal',ql,qo,ask('equal.s2p',two(f,n.s[:,1,0]))))
# A series resonator to ground between 50 ohm ports: a dip. Then between lines of 70 and 35 ohm, which tilts the circle.
for qo,R,mismatch in ((20000,.5,False),(20000,.5,True),(3000,5.,True)):
 Ls=qo*R/w0;Cs=1/(w0*w0*Ls);ql0=qo*2*R/(2*R+50);f=F0*(1+np.linspace(-1,1,401)*4/ql0);w=2*np.pi*f
 m=shunt(1/(R+1j*w*Ls+1/(1j*w*Cs)))
 if mismatch:m=line(f,4e-11,70.)@m@line(f,6e-11,35.)
 exact.append(('dip between mismatched lines' if mismatch else 'dip',None if mismatch else ql0,qo,ask('dip.s2p',two(f,a2s(m)[:,1,0]))))
# A one-port parallel resonator at the end of a line.
for qo,G,seconds in ((800,.004,0),(800,.004,1.5e-9),(150,.05,4e-10)):
 Cp=qo*G/w0;Lp=1/(w0*w0*Cp);ql=w0*Cp/(G+.02);f=F0*(1+np.linspace(-1,1,201)*2/ql);w=2*np.pi*f;y=G+1j*w*Cp+1/(1j*w*Lp)
 exact.append(('one-port',ql,qo,ask('end.s1p',one(f,(.02-y)/(.02+y)*np.exp(-2j*w*seconds)))))
# 4. Noise.
rng=np.random.default_rng(20270102);noisy=[]
for kind in ('peak','dip','one-port'):
 for trial in range(120):
  ql=300.;fl=F0*(1+(rng.random()-.5)*.3/ql);n=(41,201)[trial%2];span=(2,8)[trial//2%2];f=F0*(1+np.linspace(-.5,.5,n)*span/ql);t=f/fl-fl/f;y=1/(1+1j*ql*t)
  d={'peak':.5,'dip':.7,'one-port':1.2}[kind];far=0 if kind=='peak' else 1;turn=(0,.1,.6)[trial//4%3];tail=(0,.05)[trial//12%2]
  s=(far+(d if kind=='peak' else -d)*y+tail*ql*t*(d if kind=='peak' else 1)*(.6+.8j))*np.exp(1j*(2*np.pi*rng.random()-2*np.pi*turn*(f-F0)/(F0*min(span,2)/ql)))
  s=s+(.002,.02)[trial//24%2]*d*(rng.standard_normal(n)+1j*rng.standard_normal(n))
  noisy.append((kind,ql,ql/(1-d/2) if kind=='one-port' else ql/(1-d),ask('n.s1p' if kind=='one-port' else 'n.s2p',one(f,s) if kind=='one-port' else two(f,s))))
got=product(jobs)
# With noise a resonance may be refused: nothing is claimed unless its frequency with its range lies in the band.
refused={i for i,g in enumerate(got) if 'error' in g};assert refused<={k for *_,k in noisy},[got[i] for i in refused]
# 1, 2
worst_npl=worst_skrf=worst_f=0
for name,terms,ql,q0,sk_q,sk_f,fixed,auto in published:
 g=got[fixed];a=got[auto]
 worst_npl=max(worst_npl,abs(g['loaded']['value']/ql-1));worst_skrf=max(worst_skrf,abs(g['loaded']['value']/sk_q-1));worst_f=max(worst_f,abs(g['hz']['value']/sk_f-1)*sk_q)
 report[name]={'published':ql,'product with the same terms':round(g['loaded']['value'],1),'scikit-rf':round(sk_q,1),'product choosing the terms':[round(a['loaded']['value'],1),round(a['loaded']['range'],1),'line' if a['line'] else '','neighbour' if a['neighbour'] else '']}
 if q0:report[name]['unloaded']=[q0,round(g['unloaded']['value'],1)];assert abs(g['unloaded']['value']/q0-1)<.003,(name,g['unloaded'])
assert worst_npl<.0025,worst_npl   # NPL prints four figures; 4760 is 4763 with the weights used once.
assert worst_skrf<1e-3,worst_skrf  # scikit-rf takes 2(f/fL − 1) for f/fL − fL/f.
assert worst_f<1e-3,worst_f         # In widths of the resonance.
g=got[scaled];report['Figure6b.txt']['unloaded']=[7546,round(g['unloaded']['value'],1)];assert abs(g['unloaded']['value']/7546-1)<5e-4,g['unloaded']
report['largest difference']={'to NPL':worst_npl,'to scikit-rf, Q':worst_skrf,'to scikit-rf, f in widths':worst_f}
# 3
rows=[]
for what,ql,qo,k in exact:
 g=got[k];dq=abs(g['loaded']['value']/ql-1) if ql else None;d0=abs(g['unloaded']['value']/qo-1);rows.append([what,dq,d0,g.get('sides','')])
 if ql:assert dq<2e-6,(what,g)
 assert d0<(.01 if 'mismatched' in what else 2e-6),(what,g)
 if 'both' in what:assert g['sides']=='measured',g
 if 'equal' in what:assert g['sides']=='equal',g
report['exact circuits: error of QL, of Q0']=rows
# 4
inside={}
for kind,ql,qo,k in noisy:
 c=inside.setdefault(kind,[0,0,0,[],[]]);c[0]+=1
 if k in refused:continue
 g=got[k];u=g.get('unloaded');c[1]+=abs(g['loaded']['value']-ql)<=g['loaded']['range'];c[2]+=u is not None and abs(u['value']-qo)<=u['range'];c[3].append(g['loaded']['value']/ql-1);c[4].append(u['value']/qo-1 if u else np.nan)
for kind,(n,a,b,e,e0) in inside.items():
 report['noise, '+kind]={'cases':n,'range holds QL':round(a/n,3),'range holds Q0':round(b/n,3),'QL median and mean error, scatter':[float(np.median(e)),float(np.mean(e)),float(np.std(e))],'Q0 median error':float(np.nanmedian(e0))}
 # Of 120 cases with a range that holds in 95 of 100, fewer than 108 hold once in 200 runs.
 assert a/n>=.9 and b/n>=.9,(kind,a/n,b/n);assert abs(np.median(e))<.003,(kind,np.median(e))
report['noise, refused']=len(refused);assert len(refused)<=3,len(refused)
print(json.dumps(report,indent=1,ensure_ascii=False))
