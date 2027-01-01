import type {ComplexMatrix} from '../rf-core/matrix';
/* A line that took no part in a calibration tests it: once corrected it has to look like a uniform line, whatever its
 * impedance, delay and loss are. What cannot be put down to such a line is the error. An impedance that is wrong by the
 * same share everywhere does not show in this, so the assumptions of a method count as well. */
const TAU=2*Math.PI;
export interface UniformLine{readonly ohms:number;readonly seconds:number;/** Nepers at 1 GHz, growing with the root of the frequency. */readonly loss:number}
/** Reflection and transmission of a uniform line between ports of z0. */
export function uniformLine({ohms,seconds,loss}:UniformLine,hz:number,z0:number):[number,number,number,number]{
 const t=loss*Math.sqrt(hz/1e9),p=TAU*hz*seconds,c=Math.cos(p),s=Math.sin(p),ch=Math.cosh(t),sh=Math.sinh(t),r=ohms/z0,sum=r+1/r,gap=r-1/r,a=sh*c,b=ch*s,dr=2*ch*c+sum*a,di=2*sh*s+sum*b,m=dr*dr+di*di;
 return [gap*(a*dr+b*di)/m,gap*(b*dr-a*di)/m,2*dr/m,-2*di/m];
}
/** Values of all four parameters less those of the line: real and imaginary parts. */
const miss=(l:UniformLine,s:ComplexMatrix,hz:number,z0:number)=>{const [a,b,c,d]=uniformLine(l,hz,z0);return [s[0][0].re-a,s[0][0].im-b,s[1][1].re-a,s[1][1].im-b,s[1][0].re-c,s[1][0].im-d,s[0][1].re-c,s[0][1].im-d]};
type Points=readonly {readonly hz:number;readonly s:ComplexMatrix}[];
/** Least squares over all four parameters, started from the impedance of the ports and the slope of the phase. */
export function fitUniformLine(points:Points,z0:number):UniformLine{
 if(points.length<4)throw Error('頻率點太少');let was=0,sum=0,ww=0,turn=0;
 points.forEach((p,i)=>{const a=Math.atan2(p.s[1][0].im,p.s[1][0].re);turn=i?turn+a-was-TAU*Math.round((a-was)/TAU):a;was=a;sum-=turn*p.hz;ww+=p.hz*p.hz});
 let x=[1,sum/ww/TAU*1e12,.001],step=1e-3;const of=(v:readonly number[]):UniformLine=>({ohms:v[0]*z0,seconds:v[1]*1e-12,loss:v[2]}),all=(v:readonly number[])=>points.flatMap(p=>miss(of(v),p.s,p.hz,z0)),size=(v:readonly number[])=>v.reduce((q,e)=>q+e*e,0);let e=all(x),cost=size(e);
 for(let round=0;round<60;round++){
  const J=x.map((v,i)=>{const h=[1e-6,1e-5,1e-7][i],up=[...x];up[i]=v+h;return all(up).map((q,k)=>(q-e[k])/h)}),g=J.map(c=>c.reduce((q,v,k)=>q+v*e[k],0)),H=J.map(a=>J.map(b=>a.reduce((q,v,k)=>q+v*b[k],0)));
  let better=false;for(let k=0;k<12&&!better;k++){
   const m=H.map((r,i)=>r.map((v,j)=>i===j?v*(1+step)+1e-300:v)),det=m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1])-m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0])+m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0]);
   const by=[0,1,2].map(c=>{const n=m.map((r,i)=>r.map((v,j)=>j===c?g[i]:v));return (n[0][0]*(n[1][1]*n[2][2]-n[1][2]*n[2][1])-n[0][1]*(n[1][0]*n[2][2]-n[1][2]*n[2][0])+n[0][2]*(n[1][0]*n[2][1]-n[1][1]*n[2][0]))/det}),to=x.map((v,i)=>v-by[i]);
   if(to[0]>0&&to.every(Number.isFinite)){const f=all(to),c=size(f);if(c<=cost){better=true;const small=by.every((v,i)=>Math.abs(v)<1e-10*Math.max(1,Math.abs(x[i])));x=to;e=f;const done=small||cost-c<=1e-14*cost;cost=c;step=Math.max(step/10,1e-9);if(done)return of(x)}else step*=10}else step*=10;
  }
  if(!better)break;
 }
 return of(x);
}
/** Largest error of a corrected line that counts as passed, and the width over which it is smoothed. */
export const PASS=.05,SMOOTH=2e8;
export interface LineCheck{readonly hz:readonly number[];/** What the lines came out as. */readonly lines:readonly UniformLine[];/** The same from the lowest fifth of the band alone, where little is left uncorrected: the values to tell people. Further up an error that grows with the frequency goes into the impedance. */readonly low:readonly UniformLine[];/** Error at each frequency, over all lines and parameters, as measured and smoothed. */readonly each:readonly number[];readonly smoothed:readonly number[];/** Highest frequency up to which it stays within `PASS`, or 0. */readonly limit:number;/** It never went above. */readonly whole:boolean}
/** Error of the lines against the uniform lines that fit them up to `top`. */
function errors(lines:readonly Points[],z0:number,top:number):{fits:UniformLine[];each:number[]}{
 const fits=lines.map(l=>fitUniformLine(l.filter(p=>p.hz<=top),z0));
 return {fits,each:lines[0].map((_,k)=>Math.sqrt(lines.reduce((q,l,i)=>q+miss(fits[i],l[k].s,l[k].hz,z0).reduce((v,e)=>v+e*e,0)/4,0)/lines.length))};
}
/** Mean power of the error over the neighbours within half a width. */
function smooth(hz:readonly number[],each:readonly number[]):number[]{let a=0,b=0,sum=0;return hz.map(f=>{while(b<hz.length&&hz[b]<=f+SMOOTH/2)sum+=each[b++]**2;while(hz[a]<f-SMOOTH/2)sum-=each[a++]**2;return Math.sqrt(Math.max(0,sum/(b-a)))})}
/** How far up the unused lines pass. The uniform line is fitted to the lowest fifth of the band, then again to all
 * that passed, until the limit stays where it is. All lines have the same frequencies. */
export function checkLines(lines:readonly Points[],z0:number):LineCheck{
 if(!lines.length||lines[0].length<8)throw Error('沒有線可以驗證');const hz=lines[0].map(p=>p.hz),last=hz.length-1,seen=new Set<number>();let at=Math.max(7,hz.findIndex(f=>f>=hz[0]+(hz[last]-hz[0])/5)),low:UniformLine[]|undefined;
 for(;;){
  const {fits,each}=errors(lines,z0,hz[at]),smoothed=smooth(hz,each),over=smoothed.findIndex(e=>!(e<=PASS)),to=over<0?last:over-1;
  low??=fits;if(to===at||to<7||seen.has(to))return {hz,lines:fits,low,each,smoothed,limit:to<0?0:hz[to],whole:over<0};seen.add(to);at=to;
 }
}
/** Error of the lines over one band, fitted in that band: the number to compare methods by. */
export function lineError(lines:readonly Points[],z0:number,top:number):number{
 return lines.reduce((q,l)=>{const p=l.filter(v=>v.hz<=top),f=fitUniformLine(p,z0);return q+Math.sqrt(p.reduce((s,v)=>s+miss(f,v.s,v.hz,z0).reduce((a,e)=>a+e*e,0),0)/(4*p.length))},0)/lines.length;
}
