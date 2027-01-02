"""Impedance of a part from its two-port file, against what NIST published and against scikit-rf.

1. NIST mds2-3151 (10.18434/mds2-3151): capacitors to ground on two chips, 768 GHz to 1.08 THz, measured and simulated.
   The data set holds the S-parameters and, in another file, the capacitance its authors worked out of them.
2. scikit-rf 2.0.0: coils, capacitors and resistors of known value behind 50 ohm lines, with what a board adds to ground
   beside a part in line and in line beside a part to ground. The mounting, the line and the value are asked back."""
import hashlib,io,json,os,subprocess,sys
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.network import a2s
from public_data import urlopen
ROOT=Path(__file__).resolve().parents[2]
SHA={'fig9.txt':'38c704158b415e9cd9b30d17e15157de0e2533f5d9f79eecaa12d5f8f7752afe','fig10.txt':'d66f34cdca9f9f8e670e528254acabab98dd60bdb69074128bc25557a427c9f2','fig11.txt':'06f7d1ee9f44fe1264d199cc3944116684712d7fe37b1bf3a8ede3432a6cedf4'}
def sections(name):
 with urlopen('https://data.nist.gov/od/ds/mds2-3151/'+name,timeout=90) as r:data=r.read(1<<20)
 assert hashlib.sha256(data).hexdigest()==SHA[name],name+' changed'
 out=[];rows=[]
 for line in data.decode().splitlines():
  if line.startswith('%'):
   if rows:out.append(np.array(rows));rows=[]
  elif line.strip():rows.append([float(x) for x in line.split()])
 return [*out,np.array(rows)]
wave=lambda db,deg:10**(db/20)*np.exp(1j*np.deg2rad(deg))
def network(x):
 """S11 S12 S21 S22 as levels and then phases; the simulated ones have only S11 and S21."""
 s11,s12,s21,s22=[wave(x[:,1+i],x[:,5+i]) for i in range(4)] if x.shape[1]==9 else [wave(x[:,1+i],x[:,3+i]) for i in (0,1,1,0)]
 return rf.Network(f=x[:,0]*1e9,f_unit='Hz',s=np.array([[s11,s12],[s21,s22]]).transpose(2,0,1),z0=50)
def text(n):
 s=n.s.transpose(0,2,1).reshape(len(n.f),4)
 return '# Hz S RI R 50\n'+'\n'.join(' '.join([repr(float(f)),*(repr(float(v)) for c in r for v in (c.real,c.imag))]) for f,r in zip(n.f,s))
def product(rows):
 out=subprocess.run(['node',str(ROOT/'tests/reference/part_impedance_cli.cjs')],input=json.dumps(rows),capture_output=True,text=True,check=True).stdout
 return json.loads(out)
report={}
# 1. NIST
capacity=sections('fig11.txt');jobs=[];want=[]
for chip,name in enumerate(('fig9.txt','fig10.txt')):
 measured,simulated=sections(name)
 for x,c in ((measured,capacity[0][:,[0,1+chip]]),(simulated,capacity[1+chip])):
  jobs.append(dict(name=f'{len(jobs)}.s2p',text=text(network(x)),**{'as':'shunt'},line=False));want.append((x[:,0]*1e9,c))
for k,(got,(f,c)) in enumerate(zip(product(jobs),want)):
 z=np.array([complex(*v) for v in got['z']]);mine=(1/z).imag/(2*np.pi*f)*1e15
 theirs=np.interp(f,c[:,0]*1e9,c[:,1]);report[('measured','simulated')[k%2]+f' chip {k//2+1}']=dict(published=float(np.median(theirs)),product=float(np.median(mine)),largest=float(np.max(abs(mine-theirs))),median=float(np.median(abs(mine-theirs))))
assert all(report[k]['largest']<(1e-9 if k.startswith('measured') else .005) for k in report),report  # the simulated table has fewer digits
# 2. Known parts, built with scikit-rf
frequency=rf.Frequency(20,6000,300,'MHz');media=rf.media.DefinedGammaZ0(frequency,z0=50,gamma=1j*frequency.w/2e8);w=frequency.w
def coil(l,r,c):return 1/(1/(r+1j*w*l)+1j*w*c)
def chip(c,r,l):return r+1j*w*l+1/(1j*w*c)
parts=dict(coil_10nH=(coil(10e-9,1.2,6e-14),'inductor',10e-9),coil_2n2=(coil(2.2e-9,.3,4e-14),'inductor',2.2e-9),chip_10pF=(chip(10e-12,.15,4e-10),'capacitor',10e-12),chip_1pF=(chip(1e-12,.2,3e-10),'capacitor',1e-12),ohm_10=(np.full(len(w),10+0j),None,10.),ohm_470=(np.full(len(w),470+0j),None,470.))
def one(z,mount):
 """A network with only this impedance, from its chain matrix."""
 n=np.ones(len(w));a=np.array([[n,z if mount=='series' else 0*n],[0*n if mount=='series' else 1/z,n]]).transpose(2,0,1);return rf.Network(frequency=frequency,s=a2s(a,50),z0=50)
jobs=[];want=[]
for name,(z,kind,value) in parts.items():
 for mount in ('series','shunt'):
  # What the formulas must not care about: 60 fF to ground at either end of a part in line, .25 nH in line beside one to ground.
  beside=one(1/(1j*w*6e-14),'shunt') if mount=='series' else one(1j*w*2.5e-10,'series')
  for length in (0,2.3e-3) if mount=='shunt' else (0,):
   end=media.line(length,'m') if length else None;n=beside**one(z,mount)**beside;n=end**n**end if end else n
   jobs.append(dict(name='known.s2p',text=text(n),**{'as':mount},line=False));want.append((name,mount,length,z,kind,value,n))
free=[]  # without anything beside them the line is known exactly
for name,(z,kind,value) in parts.items():
 for mount in ('series','shunt'):
  end=media.line(2.3e-3,'m');n=end**one(z,mount)**end;jobs.append(dict(name='free.s2p',text=text(n),**{'as':mount},line=True));free.append((name,mount,2*2.3e-3/2e8,z,kind,value))
answers=product(jobs);exact=0.;wrong=[]
for (name,mount,length,z,kind,value,n),got in zip(want,answers):
 if got['found']['mount']!=mount:wrong.append((name,mount,length))
 if length:continue
 mine=np.array([complex(*v) for v in got['z']]);ours=-1/n.y[:,1,0] if mount=='series' else n.z[:,1,0];exact=max(exact,np.max(abs(mine/z-1)),np.max(abs(mine/ours-1)))
line=0.;impedance=0.;values=0.
for (name,mount,lead,z,kind,value),got in zip(free,answers[len(want):]):
 if got['found']['mount']!=mount:wrong.append((name,mount,'free'))
 line=max(line,abs(got['lead']-lead))
 if mount=='shunt':
  impedance=max(impedance,np.max(abs(np.array([complex(*v) for v in got['z']])/z-1)))
  if kind:assert got['model']['kind']==kind,(name,got['model']);values=max(values,abs(got['model']['value']/value-1))
report['known']=dict(files=len(jobs),mounting_wrong=wrong,with_something_beside=float(exact),line_s=float(line),impedance_without_line=float(impedance),value=float(values))
print(json.dumps(report,indent=1))
assert not wrong and exact<1e-9 and line<1e-15 and impedance<1e-3 and values<.01,report['known']
