/** Which points of several frequency lists, all from low to high, are the same. Readings are paired, never interpolated.
 * Files write their frequencies with different numbers of digits (the switch terms of NIST data set 2808 with seven, its lines with
 * more), so two lists of one sweep can differ in every line. Two points are the same when they are no further apart than a thousandth
 * of the step to the closer neighbour: at the largest step that still follows the phase, half a turn, that moves a reading by at most
 * 0.3 % of itself. The thousandth is our own choice (docs/DERIVATIONS.md). */
const PART=1e-3,ROUNDING=1e-9;
/** How far apart two notations of the frequency at place k may be. */
export function sweepTolerance(f:ArrayLike<number>,k:number):number{
 const step=Math.min(k>0?f[k]-f[k-1]:Infinity,k<f.length-1?f[k+1]-f[k]:Infinity);return Math.max(ROUNDING*Math.max(1,Math.abs(f[k])),Number.isFinite(step)?PART*step:0);
}
/** For each point of a, its place in b or -1. */
function pairs(a:ArrayLike<number>,b:ArrayLike<number>):Int32Array{
 const out=new Int32Array(a.length).fill(-1);
 for(let k=0,at=0;k<a.length;k++){const reach=sweepTolerance(a,k);while(at<b.length&&b[at]<a[k]-reach)at++;
  if(at<b.length&&Math.abs(b[at]-a[k])<=Math.min(reach,sweepTolerance(b,at)))out[k]=at++}
 return out;
}
/** The places, in every list, of the points that all of them have. */
export function sharedPoints(lists:readonly ArrayLike<number>[]):number[][]{
 const [first,...rest]=lists;if(!first)return [];const at=rest.map(f=>pairs(first,f)),keep:number[]=[];
 for(let k=0;k<first.length;k++)if(at.every(p=>p[k]>=0))keep.push(k);
 return [keep,...at.map(p=>keep.map(k=>p[k]))];
}
