"""Public measurements of many lines each, with the hashes of their files: two sets of TU Graz on an impedance standard
substrate (Z. Hatab, BSD-3-Clause) and the gold chip of NIST mds2-2808 (DOI 10.18434/mds2-2808), measured on ten occasions."""
import hashlib,io,tempfile,zipfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import unterminate
GRAZ_REV='fb73c1c563bec2c82749ad005df73cfd7c5ff29e'
GRAZ_LENGTHS=[200e-6,450e-6,900e-6,1800e-6,3500e-6,5250e-6]
GRAZ={
    # Corrected once already, so without switch terms.
    'Cascade':dict(folder='s2p_example_1',reflect='Cascade_short.s2p',switch=None,
         files={'Cascade_line_0200u.s2p':'292ff074996e650e7742042d5890590f189e935c',
                'Cascade_line_0450u.s2p':'170e45433300761e9616368b41313cde5d0ca980',
                'Cascade_line_0900u.s2p':'091ec508363c18504e7189fccec3cbd4ec800d73',
                'Cascade_line_1800u.s2p':'bf3571ba8eca7e7a34a63940f9018e064224e9cb',
                'Cascade_line_3500u.s2p':'d508d32a5a920bd757e9ce05b69de18520202717',
                'Cascade_line_5250u.s2p':'c9eab79710a021e2e8a1b8a427910852d78cafe6',
                'Cascade_short.s2p':'3bd7a6a4b6e227b45583033ba55a63006f7df87d'}),
    'MPI':dict(folder='s2p_example_2',reflect='MPI_short.s2p',switch='VNA_switch_term.s2p',
         files={'MPI_line_0200u.s2p':'a5e423560269e1fcdfb8f399164330d6ae18077a',
                'MPI_line_0450u.s2p':'0a7741b89c23f055f0309765b90a70abde7084d3',
                'MPI_line_0900u.s2p':'d88a44140772b97dfb0566d09dbdb7f138e7475b',
                'MPI_line_1800u.s2p':'22a9cb246aaa854b910a2511c8d3d3fa7368113e',
                'MPI_line_3500u.s2p':'7d2998a6a4a8aadd64329eb7d20d0d267eed82e6',
                'MPI_line_5250u.s2p':'567fdacdf91762be13270e9d73d545eb4021934a',
                'MPI_short.s2p':'2ae603204d1e92cd24cb3c7f9c893e20ddaee029',
                'VNA_switch_term.s2p':'bb3a8bf0f56610c1bb41f2cf3f82b3c42987a979'}),
}
URL='https://data.nist.gov/od/ds/mds2-2808/Raw%20S%20parameters%20of%20Parylene%20C%20devices.zip'
PIN='83ba111a1701647e40272d2c9ae7300746dca3c95c16e5cf6a4253d855b1ac5a'
CHIP='/Au reference chip/'
LINES=[f'L{i}' for i in range(1,8)]
def table(data):
    """Columns as the files have them: frequency in GHz, then S11, S21, S12, S22."""
    x=np.array([[float(v) for v in line.split()] for line in data.decode('latin1').splitlines() if line.strip() and line.strip()[0] not in '#!'])
    return x[:,0]*1e9,(x[:,1::2]+1j*x[:,2::2])[:,[0,2,1,3]].reshape(-1,2,2)
def calibrations():
    """The distinct calibrations: one of the folders repeats another one."""
    with urlopen(URL,timeout=120) as response:data=response.read(16*1024*1024+1)
    assert hashlib.sha256(data).hexdigest()==PIN,hashlib.sha256(data).hexdigest()
    with zipfile.ZipFile(io.BytesIO(data)) as held:
        seen=set()
        for first in sorted(n for n in held.namelist() if CHIP in n and n.endswith('_L1_g5_HF.s2p') and '/SW_' not in n):
            day=first[:first.index(CHIP)];chip=first[len(day+CHIP):].split('_')[0];read=lambda part:held.read(f'{day}{CHIP}{part}')
            files={k:read(f'{chip}_{k}_g5_HF.s2p') for k in (*LINES,'S1','Rs')};mark=hashlib.sha256(files['L3']).hexdigest()
            if mark in seen:continue
            seen.add(mark);f,_=table(files['L1']);switch=table(read(f'SW_{chip}_L1_g5_HF_corrected.s2p'))[1]
            # Which of the two columns belongs to which port is not documented. This order is the one of NIST's mds2-2970;
            # the check of the product for swapped files has to agree with it, for every calibration by itself.
            yield f'{day}, chip {chip}',f,{k:table(v)[1] for k,v in files.items()},(switch[:,1,0],switch[:,0,0])
def graz(raw=False):
    """Name, frequencies, lines and short of both sets of TU Graz, free of the switch terms, or as the files have them."""
    for name,d in GRAZ.items():
        nets={}
        with tempfile.TemporaryDirectory() as tmp:
            for file,blob in d['files'].items():
                with urlopen(f"https://raw.githubusercontent.com/ZiadHatab/multiline-trl-calibration/{GRAZ_REV}/{d['folder']}/{file}",timeout=60) as response:data=response.read(2*1024*1024+1)
                assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob,file
                path=Path(tmp)/file;path.write_bytes(data);nets[file]=rf.Network(str(path))
        gamma=None if raw else nets.get(d['switch']);clean=lambda n:unterminate(n,gamma.s21,gamma.s12).s if gamma else n.s
        yield 'TU Graz '+name,nets[d['reflect']].f,[clean(n) for file,n in nets.items() if 'line' in file],clean(nets[d['reflect']])
def gold():
    """The same of the ten calibrations of NIST. Of the short only the reflections are used, which have no switch terms in them."""
    for name,f,raw,switch in calibrations():
        terms=tuple(rf.Network(f=f,f_unit='hz',s=g[:,None,None],z0=50) for g in switch)
        yield 'NIST '+name,f,[unterminate(rf.Network(f=f,f_unit='hz',s=raw[k],z0=50),*terms).s for k in LINES],raw['S1']
