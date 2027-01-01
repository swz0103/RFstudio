"""What setting the transmission of a multiline calibration by all lines is worth, on lines that took no part in it.

Every line of every public set is left out once. The others calibrate; the one left out, corrected, has to be a line: no
reflection, and a transmission that falls and turns with the propagation found from the others. Two ways are compared:

1. the program of the authors of the method as published (reference_published_tug.py), whose transmission comes from the
   first line alone, with the lengths of the publication or the delays;
2. the product: the transmission set by all lines (Williams, Wang and Arz 2003, 10.1109/TMTT.2003.819211, eq. 2), with the
   lengths that the lines themselves show (Reynoso-Hernandez 2002, 10.1109/LMWC.2002.804572).

Nobody knows the true length of the line left out to the micrometre, so it is one free number per sweep, found in the same way
for both. Only frequencies where two of the lines used are told apart (20 to 160 degrees) count. The data: two sets of TU Graz on
an ISS to 150 GHz and the ten calibrations of NIST mds2-2808 to 110 GHz, at 130 frequencies each, evenly spread. The result
is asserted for each set as the geometric mean of the ratio over its lines; the lines at the ends of the range of
lengths, where the calibration has to extrapolate, are also given by themselves."""
import json,subprocess
from pathlib import Path
import numpy as np
import skrf as rf
from line_sets import GRAZ_LENGTHS,gold,graz
from reference_published_tug import published_tug
ROOT=Path(__file__).resolve().parents[2]
POINTS=130
JS="""const fs=require('node:fs'),B='./build/packages/calibration/',{calibrateMultilineDutSweep}=require(B+'trl-multiline-sweep'),{lineDelay}=require(B+'line-delay');
const q=JSON.parse(fs.readFileSync(0,'utf8')),f=Float64Array.from(q.hz),net=(id,ports,data)=>({sourceId:id,ports,waveDef:'power',z0:Array(ports).fill({re:50,im:0}),freqHz:f,data:Float64Array.from(data),mask:new Uint8Array(ports*ports*f.length).fill(1)});
const at=(d,k)=>[[0,1],[2,3]].map(r=>r.map(c=>({re:d[8*k+2*c],im:d[8*k+2*c+1]}))),delay=q.lines.map((d,i)=>i?lineDelay(f,k=>at(q.lines[0],k),k=>at(d,k)):0);
const jobs=q.lines.map((dut,out)=>{const use=q.lines.map((_,i)=>i).filter(i=>i!==out),typed=q.lengths??delay.map(t=>t*299792458+1e-3),base=typed[use[0]];
 const rows=[...calibrateMultilineDutSweep({lines:use.map(i=>({lengthM:typed[i],network:net('l'+i,2,q.lines[i])})),phaseVelocity:299792458/Math.sqrt(q.er),isolation:'explicit-zero-assumption',switchTerms:{kind:'resolved'},reflect1:net('m',1,q.m),reflect2:net('n',1,q.n),dut:net('dut',2,dut),reflectOffsetM:base/2,expectedReflectPhaseRad:Math.PI,outputPlane:'thru-ends'})];
 return {typed,rows:rows.map(r=>r.status==='ok'?{s:r.calibrated.flat().flatMap(z=>[z.re,z.im]),g:[r.diagnostics.gammaPerM.re,r.diagnostics.gammaPerM.im]}:null)}});
process.stdout.write(JSON.stringify(jobs));"""
flat=lambda s:np.stack([s.real,s.imag],-1).ravel().tolist()
def error(s,gamma,lengths,length,clear):
    """Of a corrected line from a line of its kind, at best length: largest of the four parameters, rms over frequency."""
    s,g=s[clear],gamma[clear];t=(s[:,1,0]+s[:,0,1])/2;want=g.imag*length;turned=-np.angle(t);turned+=2*np.pi*np.round((want-turned)/2/np.pi)
    ideal=np.exp(-g*(g.imag@turned)/(g.imag@g.imag));return float(np.sqrt(np.mean(np.max([abs(s[:,0,0]),abs(s[:,1,1]),abs(s[:,1,0]-ideal),abs(s[:,0,1]-ideal)],0)**2)))
def check(name,f,lines,reflect,lengths=None,er=1.):
    """Lines and reflect free of the switch terms; the reflect is in the middle of the first line. Without lengths, the delays."""
    k=np.unique(np.linspace(0,len(f)-1,POINTS).astype(int));net=lambda s:rf.Network(f=f[k],f_unit='hz',s=s,z0=50)
    q=dict(hz=f[k].tolist(),lines=[flat(s[k]) for s in lines],m=flat(reflect[k,0,0]),n=flat(reflect[k,1,1]),lengths=lengths,er=er)
    jobs=json.loads(subprocess.run(['node','-e',JS],cwd=ROOT,input=json.dumps(q),text=True,capture_output=True,check=True).stdout);rows=[]
    for out,job in enumerate(jobs):
        use=[i for i in range(len(lines)) if i!=out];typed=[job['typed'][i] for i in use];assert all(job['rows']),(name,out)
        mine=np.array([np.array(r['s'])[::2]+1j*np.array(r['s'])[1::2] for r in job['rows']]).reshape(-1,2,2);g=np.array([complex(*r['g']) for r in job['rows']])
        clear=np.max([abs(np.sin(g.imag*(a-b))) for a in typed for b in typed],0)>np.sin(np.pi/9)
        theirs,_,gamma,_=published_tug([net(lines[i][k]) for i in use],net(reflect[k]*np.eye(2)),net(lines[out][k]),typed,typed[0]/2,None,er)
        rows.append(dict(line=out+1,end=out in(0,len(lines)-1),points=int(clear.sum()),first_line=error(theirs,gamma,typed,job['typed'][out],clear),all_lines=error(mine,g,typed,job['typed'][out],clear)))
    return dict(set=name,lines=rows)
if __name__=='__main__':
    mean=lambda rows:float(np.exp(np.mean([np.log(r['all_lines']/r['first_line']) for r in rows])))
    sets=[(*q,GRAZ_LENGTHS,5.) for q in graz()]+list(gold())
    report=[check(*q) for q in sets]
    for r in report:
        rows=r['lines'];r.update(ratio=mean(rows),better=sum(q['all_lines']<q['first_line'] for q in rows));print(json.dumps(dict(r,lines=len(rows))),flush=True)
    every=[q for r in report for q in r['lines']];inner,ends=[q for q in every if not q['end']],[q for q in every if q['end']]
    total=dict(dataset='lines left out of a multiline calibration',sets=len(report),lines=len(every),ratio=mean(every),better=sum(q['all_lines']<q['first_line'] for q in every),ratio_within=mean(inner),ratio_at_the_ends=mean(ends))
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'multiline-holdout.json').write_text(json.dumps(dict(total=total,sets=report),indent=2,allow_nan=False));print(json.dumps(total))
    assert len(report)==12 and len(every)==82 and all(r['ratio']<1 for r in report) and total['ratio']<.85,total
