"""Lines of thin gold on a chip: the calibrations of NIST mds2-2808 (DOI 10.18434/mds2-2808), 100 MHz to 110 GHz.

Seven coplanar lines, a short and a series resistor of a gold reference chip, measured raw on several days, with the
switch terms. NIST used them to calibrate to the probe tips. The metal is thin, so the wave slows down towards low
frequencies: to less than half its speed at 100 MHz. That is what this comparison is for. The lengths are not published;
the product finds the delays from the files.

1. Every frequency of every calibration has to have an answer.
2. The resistor, corrected by the product, against the program of the authors of the method (pinned, see
   reference_published_tug.py), which follows the propagation from point to point by itself. That program takes the
   transmission from the first line; here it is set by all lines, as in the product, by a calculation of its own. All lines count
   the same in it, and in the product a line that does not fit counts less. So both are held against one solver in numpy
   (reference_multiline_robust.py), once with equal weights and once with those of the product.
3. Single-line TRL with the first line as the thru and each of the others: every frequency where the two lines are told
   apart (20 to 160 degrees) has to have an answer, with the propagation of all lines together up to a quarter turn.
4. The thru with one other reciprocal part, as in an LRM, LRRM or SOLR job: are the switch terms right, swapped, or already used.
   The same for every choice of two or more of the seven lines. Where the noise hides it the product may say nothing, but never
   anything that is wrong.
The resistor takes no part in any solution. No physical value of it is claimed."""
import json,subprocess,tempfile
from pathlib import Path
import numpy as np
import skrf as rf
from skrf.calibration import unterminate
from line_sets import LINES,PIN,URL,calibrations
from reference_multiline_robust import weighted
from reference_published_tug import level,published_tug,shown_lengths
ROOT=Path(__file__).resolve().parents[2]
# The product takes one round from the delays to the lengths. Another round, which is what the check does, may still move them
# a little: 5 µm is the way of light in 17 fs.
LIMIT,LENGTH_LIMIT=1e-9,5e-6
LIGHT=299792458.
JS="""
const fs=require('node:fs'),B='./build/packages/calibration/',{runCalibration,delaysOf,timedLines}=require(B+'workflow'),{switchCheck}=require(B+'switch-check'),{unterminateMultiport}=require(B+'multiport'),{sampleScattering}=require('./build/packages/rf-core/network-matrix');
const {name,hz,nets,gammas}=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),f=Float64Array.from(hz),fifty={re:50,im:0};
const net=(id,ports,data)=>({sourceId:id,ports,waveDef:'power',z0:Array(ports).fill(fifty),freqHz:f,data:Float64Array.from(data),mask:new Uint8Array(ports*ports*hz.length).fill(1)});
const two=k=>({network:net(k,2,nets[k]),ports:[0,1]}),short=two('S1').network,reflect=[[{network:short,ports:[0]},{network:short,ports:[1]}]],switches=gammas.map((g,k)=>({network:net('g'+k,1,g),ports:[0]}));
const held=Object.fromEntries(Object.keys(nets).map(k=>[k,two(k)]));
(async()=>{
 const all=['L1','L2','L3','L4','L5','L6','L7'],solve=async ids=>{const picks=ids.map(k=>held[k]),delays=delaysOf(picks,switches);if(typeof delays==='string')throw Error(delays);
  const {lengths,...timed}=timedLines(delays),o=await runCalibration({method:ids.length>2?'mtrl':'trl',dut:held.Rs,lines:picks.map((p,k)=>({lengthM:lengths[k],picks:[p]})),...timed,reflect,reflectKind:'short',plane:'thru-midpoint',switches});return {delays,lengths:o.lengths,rows:o.rows.map(r=>({hz:r.hz,s:r.s,gamma:r.gamma,weights:r.weights,reason:r.reason,weak:r.weak}))}};
 const check=order=>switchCheck([{lines:all.map(k=>held[k].network),gammas:order.map(k=>switches[k].network)}]),turned=[check([0,1]),check([1,0])];
 const clean=n=>{const data=new Float64Array(n.data.length);for(let i=0;i<hz.length;i++)unterminateMultiport(sampleScattering(n,i).value,switches.map(s=>sampleScattering(s.network,i).value[0][0])).flat().forEach((v,k)=>{data[i*8+2*k]=v.re;data[i*8+2*k+1]=v.im});return {...n,data}};
 const L1=held.L1.network,one=Object.keys(held).filter(k=>k!=='L1'&&k!=='S1').map(k=>{const n=held[k].network,say=(lines,order)=>switchCheck([{lines,gammas:order.map(q=>switches[q].network)}],true).verdict??'silent';return [k,say([L1,n],[0,1]),say([L1,n],[1,0]),say([clean(L1),clean(n)],[0,1])]});
 const some=[];for(let pick=1;pick<128;pick++){const lines=all.filter((_,i)=>pick>>i&1).map(k=>held[k].network);if(lines.length>1)some.push([[0,1],[1,0]].map(order=>switchCheck([{lines,gammas:order.map(q=>switches[q].network)}]).verdict??'silent'))}
 const many=await solve(all),single={};for(const k of all.slice(1))single[k]=await solve(['L1',k]);
 process.stdout.write(JSON.stringify({many,single,turned,one,some}));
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
    with_one_part=[sum(q[k]==want for q in got['one']) for k,want in ((1,'fine'),(2,'swapped'),(3,'worse'))]
    assert all(q[k] in (want,'silent') for q in got['one'] for k,want in ((1,'fine'),(2,'swapped'),(3,'worse'))),(name,got['one'])
    some=[sum(q[k]==want for q in got['some']) for k,want in ((0,'fine'),(1,'swapped'))];assert len(got['some'])==120 and all(q[k] in (want,'silent') for q in got['some'] for k,want in ((0,'fine'),(1,'swapped'))),name
    lengths=got['many']['lengths'];theirs,solved,their_gamma,meta=published_tug([net(raw[k]) for k in LINES],short,net(raw['Rs']),lengths,0,None,1+0j)
    # The lengths that the product found have to be those that come out of the lines as the authors' program corrects them.
    again=shown_lengths(f,solved,lengths,their_gamma);length_gap=float(max(abs(again-lengths)));assert length_gap<LENGTH_LIMIT,(name,length_gap)
    theirs=level(theirs,solved,lengths,their_gamma)
    bare=[net(raw[k]).s for k in LINES];solver=lambda w,guess:weighted(bare,raw['S1'][:,0,0],raw['S1'][:,1,1],net(raw['Rs']).s,lengths,w,guess)[0]*np.exp(guess*lengths[0])[:,None,None]
    worst=lambda a,b:(lambda gap:(float(gap.max()),float(f[gap.argmax()])))(np.abs(a-b).max((1,2)));alike,own=worst(solver(np.ones((len(f),len(LINES))),their_gamma),theirs),worst(solver(np.array([r['weights'] for r in rows]),gamma),s)
    assert max(alike[0],own[0])<LIMIT,(name,alike,own);gap=np.abs(s-theirs).max((1,2))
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
    return dict(calibration=name,parts_with_the_thru=[len(got['one']),*with_one_part],choices_of_lines=[len(got['some']),*some],points=len(f),no_answer=0,delays_ps=[round(t*1e12,3) for t in got['many']['delays']],spread_of_the_two_directions=[round(t['spread'],5) for t in got['turned']],max_difference_from_numpy=own[0],numpy_from_authors_program_with_equal_weights=alike[0],max_difference_from_authors_program_with_equal_weights=float(gap.max()),
                max_gamma_difference=float(np.abs(gamma-their_gamma).max()),slowest_part_of_speed_at_50_GHz=round(float(slow.min()),3),below_88_percent_of_that_speed=int((slow<.88).sum()),
                single_line_clear_points=clear,single_line_without_answer=none,single_line_wrong=wrong),meta
report=[];meta=None
for given in calibrations():
    row,meta=check(*given);report.append(row);print(json.dumps(row),flush=True)
assert len(report)==10,len(report)
out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True)
(out/'nist-2808-lines.json').write_text(json.dumps(dict(source=URL,sha256=PIN,published_program=meta,calibrations=report),indent=2,allow_nan=False))
print(json.dumps(dict(dataset='NIST mds2-2808 lines of thin gold',calibrations=len(report),points=sum(r['points'] for r in report),no_answer=0,
    switch_terms_with_one_part_right_swapped_used=[sum(r['parts_with_the_thru'][k] for r in report) for k in range(4)],switch_terms_with_lines_right_swapped=[sum(r['choices_of_lines'][k] for r in report) for k in range(3)],
    max_difference_from_numpy=max(r['max_difference_from_numpy'] for r in report),numpy_from_authors_program_with_equal_weights=max(r['numpy_from_authors_program_with_equal_weights'] for r in report),single_line_clear_points=sum(r['single_line_clear_points'] for r in report))))
