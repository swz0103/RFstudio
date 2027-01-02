"""Do the lines still hold switch terms that nobody gave? Asked of lines that do and of lines that do not.

The product leaves every line out once and predicts its S12/S21 from the others, with switch terms and without (equation 11 of Z. Hatab,
M. E. Gadringer and W. Boesch, 10.1109/LMWT.2023.3311032; leaving one out: M. Stone, 10.1111/j.2517-6161.1974.tb00994.x; the drift of the
oscillator that it takes out first: A. Arsenovic, 10.1109/ARFTG47584.2020.9071755). Checked here:

1. both sums of squares against numpy, which solves every point by a pseudo-inverse over its own list of equations, where the product has
   running sums and a closed form;
2. the verdict on public lines: the ten calibrations of NIST mds2-2808 and two sets of TU Graz, with the terms in them and taken out,
   all lines and every choice of six. What was chosen by hand, six lines and three points on each side, was chosen on the NIST sets, so
   they say how well it describes these files. The MPI set of TU Graz had no part in that choice;
3. with five lines or fewer it says nothing."""
import itertools,json,subprocess
from pathlib import Path
import numpy as np
from line_sets import LINES,calibrations,gold,graz
ROOT=Path(__file__).resolve().parents[2]
JS="""const fs=require('node:fs'),{switchCheck,lacking}=require('./build/packages/calibration/switch-check');
const q=JSON.parse(fs.readFileSync(0,'utf8')),f=Float64Array.from(q.hz),nets=q.lines.map((d,i)=>({sourceId:'l'+i,ports:2,waveDef:'power',z0:[{re:50,im:0},{re:50,im:0}],freqHz:f,data:Float64Array.from(d),mask:new Uint8Array(4*f.length).fill(1)}));
const at=(d,k)=>[[0,1],[2,3]].map(r=>r.map(c=>({re:d[8*k+2*c],im:d[8*k+2*c+1]})));
process.stdout.write(JSON.stringify(q.uses.map(use=>({verdict:switchCheck([{lines:use.map(i=>nets[i])}]).verdict??null,...(use.length>5?{sums:lacking([...f],q.hz.map((_,k)=>use.map(i=>at(q.lines[i],k))))}:{})}))));"""
flat=lambda s:np.stack([s.real,s.imag],-1).ravel().tolist()
def left_out(f,L,beside=3):
    """Sums of squares of what a line has over its prediction, with the terms and without, one point and one line at a time."""
    F,N=L.shape[:2];ratio=L[...,0,1]/L[...,1,0];y=np.log(ratio/ratio[:,:1]);line=np.polynomial.polynomial.polyvander(f/f[-1],1)
    y=y-1j*line@np.linalg.lstsq(line,y.imag,rcond=None)[0];x=np.stack([L[...,0,0],-L[...,1,1]],-1);helped=alone=0.
    for h in range(N):
        use=np.delete(np.arange(N),h);X=x[:,use]-x[:,use].mean(1,keepdims=True);Y=y[:,use]-y[:,use].mean(1,keepdims=True);e=y[:,h]-y[:,use].mean(1);a=x[:,h]-x[:,use].mean(1);alone+=np.sum(abs(e)**2)
        for k in range(F):
            s=slice(max(0,k-beside),k+beside+1);terms=np.linalg.pinv(X[s].reshape(-1,2))@Y[s].ravel();helped+=abs(e[k]-a[k]@terms)**2
    return helped,alone
if __name__=='__main__':
    total={};gap=0.;report=[]
    nist=[('NIST '+name,'in',f,np.stack([raw[k] for k in LINES],1)) for name,f,raw,_ in calibrations()]+[(name,'out',f,np.stack(lines,1)) for name,f,lines,_ in gold()]
    tu=[(name,'out',f,np.stack(lines,1)) for name,f,lines,_ in graz()]+[(name,'in',f,np.stack(lines,1)) for name,f,lines,_ in graz(raw=True) if 'MPI' in name]
    for name,state,f,L in nist+tu:
        N=L.shape[1];uses=[list(u) for n in sorted({N,6,5,4,3},reverse=True) for u in itertools.combinations(range(N),n)]
        got=json.loads(subprocess.run(['node','-e',JS],cwd=ROOT,input=json.dumps(dict(hz=f.tolist(),lines=[flat(L[:,i]) for i in range(N)],uses=uses)),text=True,capture_output=True,check=True).stdout);row=dict(set=name,terms=state)
        for use,g in zip(uses,got):
            key=f"{'NIST' if 'NIST' in name else name}, {len(use)} lines, terms {state}"
            if len(use)<6:assert g['verdict'] is None,(name,use);continue
            n=total.setdefault(key,[0,0]);n[0]+=g['verdict']=='missing';n[1]+=1;assert (g['verdict']=='missing')==(g['sums'][0]<g['sums'][1])
            if len(use)==N:
                mine=left_out(f,L);gap=max(gap,*(abs(a/b-1) for a,b in zip(mine,g['sums'])));row.update(with_terms_over_without=g['sums'][0]/g['sums'][1],verdict=g['verdict'])
        report.append(row);print(json.dumps(row),flush=True)
    print(json.dumps(dict(called_missing={k:f'{a} of {b}' for k,(a,b) in total.items()},largest_difference_from_numpy=gap),indent=1))
    out=ROOT/'release'/'public-solt';out.mkdir(parents=True,exist_ok=True);(out/'switch-missing.json').write_text(json.dumps(dict(total=total,gap=gap,sets=report),indent=2,allow_nan=False))
    assert gap<1e-6,gap
    for k,(a,b) in total.items():assert a==b if k.endswith('in') else a<=.1*b,(k,a,b)
    assert len(report)==23,len(report)
