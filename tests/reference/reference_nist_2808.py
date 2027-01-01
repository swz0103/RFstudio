"""Lines of thin gold on a chip: the calibrations of NIST mds2-2808 (DOI 10.18434/mds2-2808), 100 MHz to 110 GHz.

Seven coplanar lines, a short and a series resistor of a gold reference chip, measured raw on several days, with the
switch terms. NIST used them to calibrate to the probe tips. The metal is thin, so the wave slows down towards low
frequencies: to less than half its speed at 100 MHz. That is what this comparison is for. The lengths are not published;
the product finds the delays from the files.

1. Every frequency of every calibration has to have an answer.
2. The resistor, corrected by the product, against the program of the authors of the method (pinned, see
   reference_published_tug.py), which follows the propagation from point to point by itself.
3. Single-line TRL with the first line as the thru and each of the others: every frequency where the two lines are told
   apart (20 to 160 degrees) has to have an answer, with the propagation of all lines together up to a quarter turn.
The resistor takes no part in any solution. No physical value of it is claimed."""
import hashlib,io,json,subprocess,tempfile,zipfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import unterminate
from reference_published_tug import published_tug
ROOT=Path(__file__).resolve().parents[2]
URL='https://data.nist.gov/od/ds/mds2-2808/Raw%20S%20parameters%20of%20Parylene%20C%20devices.zip'
PIN='83ba111a1701647e40272d2c9ae7300746dca3c95c16e5cf6a4253d855b1ac5a'
CHIP='/Au reference chip/'
LIMIT=1e-9
LINES=[f'L{i}' for i in range(1,8)]
LIGHT=299792458.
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
JS="""
const fs=require('node:fs'),B='./build/packages/calibration/',{runCalibration,delaysOf,timedLines}=require(B+'workflow'),{switchCheck}=require(B+'switch-check');
const {name,hz,nets,gammas}=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),f=Float64Array.from(hz),fifty={re:50,im:0};
const net=(id,ports,data)=>({sourceId:id,ports,waveDef:'power',z0:Array(ports).fill(fifty),freqHz:f,data:Float64Array.from(data),mask:new Uint8Array(ports*ports*hz.length).fill(1)});
const two=k=>({network:net(k,2,nets[k]),ports:[0,1]}),short=two('S1').network,reflect=[[{network:short,ports:[0]},{network:short,ports:[1]}]],switches=gammas.map((g,k)=>({network:net('g'+k,1,g),ports:[0]}));
const held=Object.fromEntries(Object.keys(nets).map(k=>[k,two(k)]));
(async()=>{
 const all=['L1','L2','L3','L4','L5','L6','L7'],solve=async ids=>{const picks=ids.map(k=>held[k]),delays=delaysOf(picks,switches);if(typeof delays==='string')throw Error(delays);
  const {lengths,...timed}=timedLines(delays),o=await runCalibration({method:ids.length>2?'mtrl':'trl',dut:held.Rs,lines:picks.map((p,k)=>({lengthM:lengths[k],picks:[p]})),...timed,reflect,reflectKind:'short',plane:'thru-midpoint',switches});return {delays,rows:o.rows.map(r=>({hz:r.hz,s:r.s,gamma:r.gamma,reason:r.reason,weak:r.weak}))}};
 const check=order=>switchCheck([{lines:all.map(k=>held[k].network),gammas:order.map(k=>switches[k].network)}]),turned=[check([0,1]),check([1,0])];
 const many=await solve(all),single={};for(const k of all.slice(1))single[k]=await solve(['L1',k]);
 process.stdout.write(JSON.stringify({many,single,turned}));
})().catch(e=>{console.error(e);process.exit(1)});
"""
flat=lambda s:np.stack([s.real,s.imag],-1).ravel().tolist()
number=lambda v:complex(v['re'],v['im'])
def check(name,f,raw,switch):
    terms=tuple(rf.Network(f=f,f_unit='hz',s=g[:,None,None],z0=50) for g in switch)
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'job.json';path.write_text(json.dumps(dict(name=name,hz=f.tolist(),nets={k:flat(v) for k,v in raw.items()},gammas=[flat(terms[1].s),flat(terms[0].s)])))
        done=subprocess.run(['node','-e',JS,str(path)],cwd=ROOT,text=True,capture_output=True)
    assert done.returncode==0,done.stderr[-2000:]
    got=json.loads(done.stdout);assert [t['verdict'] for t in got['turned']]==['fine','swapped'],got['turned'];rows=got['many']['rows'];lost=[r['hz'] for r in rows if not r.get('s')]
    assert len(rows)==len(f) and not lost,(name,len(lost),'points without an answer')
    s=np.array([[[number(v) for v in row] for row in r['s']] for r in rows]);gamma=np.array([number(r['gamma']) for r in rows])
    # The same delays as lengths for the program of the authors. Of the short only the two reflections, as the product takes
    # them: nothing passes it, so there is nothing for the switch terms to change.
    net=lambda m:unterminate(rf.Network(f=f,f_unit='hz',s=m,z0=50),*terms);short=rf.Network(f=f,f_unit='hz',s=raw['S1']*np.eye(2),z0=50)
    lengths=[t*LIGHT for t in got['many']['delays']];theirs,their_gamma,meta=published_tug([net(raw[k]) for k in LINES],short,net(raw['Rs']),lengths,0,None,1+0j)
    gap=np.abs(s-theirs).max((1,2));assert gap.max()<LIMIT,(name,float(gap.max()),float(f[gap.argmax()]))
    # Slowing down: the speed at each frequency against the one at 50 GHz.
    speed=f/gamma.imag;slow=speed/np.interp(50e9,f,speed);beta=gamma.imag;clear=none=wrong=0
    for k,one in got['single'].items():
        d=lengths[LINES.index(k)];apart=np.abs(np.sin(beta*d))>np.sin(np.pi/9)
        for ok,b,r in zip(apart,beta,one['rows'],strict=True):
            if not ok:continue
            clear+=1
            if not r.get('gamma'):none+=1
            elif abs(r['gamma']['im']-b)*d>np.pi/2:wrong+=1
    assert clear>500 and not none and not wrong,(name,clear,none,wrong)
    return dict(calibration=name,points=len(f),no_answer=0,delays_ps=[round(t*1e12,3) for t in got['many']['delays']],spread_of_the_two_directions=[round(t['spread'],5) for t in got['turned']],max_difference_from_authors_program=float(gap.max()),
                max_gamma_difference=float(np.abs(gamma-their_gamma).max()),slowest_part_of_speed_at_50_GHz=round(float(slow.min()),3),below_88_percent_of_that_speed=int((slow<.88).sum()),
                single_line_clear_points=clear,single_line_without_answer=none,single_line_wrong=wrong),meta
report=[];meta=None
for given in calibrations():
    row,meta=check(*given);report.append(row);print(json.dumps(row),flush=True)
assert len(report)==10,len(report)
out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
(out/'nist-2808-lines.json').write_text(json.dumps(dict(source=URL,sha256=PIN,published_program=meta,calibrations=report),indent=2,allow_nan=False))
print(json.dumps(dict(dataset='NIST mds2-2808 lines of thin gold',calibrations=len(report),points=sum(r['points'] for r in report),no_answer=0,
    max_difference_from_authors_program=max(r['max_difference_from_authors_program'] for r in report),single_line_clear_points=sum(r['single_line_clear_points'] for r in report))))
