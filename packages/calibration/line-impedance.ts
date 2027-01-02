import {leastSquares,spreadEvenly} from '../analysis/fit';
import {add,div,mul,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
/* The result of TRL is relative to the impedance of its lines, and the lines alone do not tell what that is. Their
 * propagation constant does, together with their capacitance per length, which losses leave as it is:
 *   Zc = γ / (G + jωC), and γ / (jωC) without G   R. B. Marks and D. F. Williams, IEEE Microw. Guided Wave Lett. 1(6), 1991, 10.1109/75.91092.
 * G is ωC times the loss tangent of the board, where someone gives it (the same authors, J. Res. NIST 97(5), 1992, 10.6028/jres.097.024).
 * The capacitance follows from a small resistor of known value R at 0 Hz, corrected with the lines as the unit: D. F.
 * Williams and R. B. Marks, 1(9), 1991, 10.1109/75.84601. They read it at the low end, C = Re[γ / (jωR) · (1+Γ) / (1-Γ)].
 * Here the same relation is used at every frequency, with a resistor that is described the way the same laboratory does:
 * a fixed R with an inductance in line and a capacitance across both (D. K. Walker, D. F. Williams, J. M. Morgan, 40th
 * ARFTG Conference Digest, 1992, pp. 1-9, 10.1109/ARFTG.1992.326993; used in D. F. Williams, R. B. Marks, IEEE Microw.
 * Guided Wave Lett. 4(1), 1994, 10.1109/75.294283), or the same behind a short line, as the load of a calibration kit has (Keysight, AN 1287-11).
 * Which of the two: the lower BIC (G. Schwarz, Ann. Statist. 6(2), 1978, 10.1214/aos/1176344136). Everything except R is
 * found by least squares from the reflections of both ports, with one C for both.
 * Every frequency counts by how well the lines are told apart there, as in the multiline method (Marks, 39(7), 1991,
 * 10.1109/22.85388). The limits of the search stay a limit by way of a sine (F. James, M. Roos, Comput. Phys. Commun. 10,
 * 1975, 10.1016/0010-4655(75)90039-9). */
/** Largest impedance of a line that is taken, typed in or found. A short in place of the load gives far more, and an open far less
 * than what lies as far on the other side of the load. */
export const MOST_OHMS=1000;
/** Largest loss tangent: from one on, the board conducts more than it insulates. */
export const MOST_TANGENT=1;
/** What a load looks like beside its resistance. */
export interface LoadParts{readonly henries:number;readonly farads:number;/** Of the short line in front of it. */readonly line?:{readonly ohms:number;readonly seconds:number}|undefined}
/** Admittance of such a load, relative to a reference of `z0` ohms. */
export function partsAdmittance({henries,farads,line}:LoadParts,ohms:number,hz:number,z0:number):Complex{
 const w=2*Math.PI*hz,end=add(div({re:z0,im:0},{re:ohms,im:w*henries}),{re:0,im:w*farads*z0});if(!line)return end;
 const own=z0/line.ohms,c=Math.cos(w*line.seconds),s=Math.sin(w*line.seconds),j=(v:Complex,by:number):Complex=>({re:-v.im*by,im:v.re*by});
 return mul({re:own,im:0},div(add({re:end.re*c,im:end.im*c},{re:0,im:own*s}),add({re:own*c,im:0},j(end,s))));
}
export interface LineValue{/** Capacitance for the unit in which the lengths are given. */readonly farads:number;/** Loss tangent that goes with it. */readonly tangent:number;
 /** Real part of the impedance over the frequencies used, by the same weights, */readonly ohms:number;/** and with the capacitance that either port gives by itself. */readonly ports:readonly [number,number];
 readonly from:number;readonly to:number;readonly points:number;/** Resistance of the loads at 0 Hz. */readonly load:{readonly ohms:number;readonly assumed:boolean};
 /** What the loads were found to be, */readonly parts:readonly [LoadParts,LoadParts];/** and how far that is from their reflections on average. */readonly misfit:number}
export interface LineReading{readonly hz:number;readonly weight:number;readonly gamma:Complex;/** Both loads, relative to the impedance of the lines. */readonly s:ComplexMatrix}
export const lineImpedance=(gamma:Complex,hz:number,farads:number,tangent=0):Complex=>div(gamma,{re:2*Math.PI*hz*farads*tangent,im:2*Math.PI*hz*farads});
/** Capacitance that gives lines of this impedance on average: `ohms` is the real part, by the weights that a load would get. */
export function lineLevel(read:readonly {readonly hz:number;readonly weight:number;readonly gamma:Complex}[],ohms:number,tangent:number):number{
 const use=read.filter(q=>q.hz>0&&q.weight>0),total=use.reduce((s,q)=>s+q.weight,0);if(!(total>0))throw Error('線的頻率點不夠，算不出線的阻抗');
 return use.reduce((s,q)=>s+q.weight*lineImpedance(q.gamma,q.hz,1,tangent).re,0)/total/ohms;
}
/** Ends of the search, in units of the resistance and the highest frequency: ωL/R, ωCR, ln of the impedance of the short line over R, ωt. */
const ENDS=[[-3,12],[0,8],[-1.5,1.5],[0,Math.PI]] as const,inside=(q:number,k:number)=>ENDS[k][0]+(ENDS[k][1]-ENDS[k][0])*(Math.sin(q)+1)/2,at=(v:number,k:number)=>Math.asin(2*(v-ENDS[k][0])/(ENDS[k][1]-ENDS[k][0])-1),/** The same just inside the ends, where the sine still moves. */bounded=(v:number,k:number)=>at(Math.max(ENDS[k][0]+1e-6,Math.min(ENDS[k][1]-1e-6,v)),k);
/** Starts of the search for every number that is not known, how many of them are followed, and the points that it uses until the best is known.
 * Our own choices, as are the rounds below (40, then 200): more of any of them finds no better fit on public lines, docs/DERIVATIONS.md. */
const STARTS=40,FOLLOWED=6,ROUGH=60,/** Steps when the search goes on from an answer: ten already give the same 95 % range to three digits as two hundred (docs/DERIVATIONS.md). */AGAIN=20;
interface Found{readonly p:readonly number[];readonly sse:number;readonly size:2|4}
/** Reflections of the loads less those of the model, one port after the other. p: ln of the capacitance over `first`, then the parts of every port. */
function differences(points:readonly LineReading[],ports:readonly number[],ohms:number,top:number,first:number,size:2|4){
 const n=points.length,x=new Float64Array(points.flatMap(q=>{const w=2*Math.PI*q.hz;return [w/top,q.gamma.re/w,q.gamma.im/w,Math.sqrt(q.weight),...ports.flatMap(k=>[q.s[k][k].re,q.s[k][k].im])]})),step=x.length/n;
 const port=(p:readonly number[],j:number,out:Float64Array,a:number)=>{
   const scale=1/(first*Math.exp(p[0])*ohms);
  const l=inside(p[1+j*size],0),c=inside(p[2+j*size],1),z=size===4?Math.exp(inside(p[3+j*size],2)):1,t=size===4?inside(p[4+j*size],3):0;
   for(let i=0;i<x.length;i+=step){
    // Everything relative to the resistance: the impedance of the line, γ/(jωC), and the load.
    const u=x[i],zr=x[i+2]*scale,zi=-x[i+1]*scale,d=1+u*u*l*l,g=1/d,b=u*c-u*l/d,e=g*g+b*b;let re=g/e,im=-b/e;
    if(size===4){const s=Math.sin(u*t),k=Math.cos(u*t),nr=z*re*k,ni=z*(im*k+z*s),dr=z*k-im*s,di=re*s,m=dr*dr+di*di;re=(nr*dr+ni*di)/m;im=(ni*dr-nr*di)/m}
    const ar=re-zr,ai=im-zi,br=re+zr,bi=im+zi,m=br*br+bi*bi,f=x[i+3];out[a++]=f*(x[i+4+2*j]-(ar*br+ai*bi)/m);out[a++]=f*(x[i+5+2*j]-(ai*br-ar*bi)/m);
   }
 };
 return {at:(p:readonly number[]):Float64Array=>{const out=new Float64Array(2*n*ports.length);ports.forEach((_,j)=>port(p,j,out,2*n*j));return out},
  // The parts of a port move the reflections of that port only.
  slopes:(p:readonly number[]):Float64Array[]=>p.map((v,k)=>{
   const h=Math.cbrt(Number.EPSILON)*(Math.abs(v)||1),a=[...p],b=[...p],u=new Float64Array(2*n*ports.length),w=new Float64Array(u.length);a[k]+=h;b[k]-=h;
   ports.forEach((_,j)=>{if(!k||Math.floor((k-1)/size)===j){port(a,j,u,2*n*j);port(b,j,w,2*n*j)}});return u.map((q,i)=>(q-w[i])/(b[k]-a[k]));
  })};
}
/** `near`: what came out of almost the same readings, with the kind of load that it found. The search then goes on from there and nowhere else. */
export function lineFromLoad(read:readonly LineReading[],load:LineValue['load'],near?:LineValue,tangent=0):LineValue{
 // With the losses of the board taken out of the propagation, all that follows is γ / (jωC).
 const points=read.map(p=>tangent?{...p,gamma:div(p.gamma,{re:1,im:-tangent})}:p).filter(p=>p.weight>0&&[p.gamma,p.s[0][0],p.s[1][1]].every(v=>Number.isFinite(v.re)&&Number.isFinite(v.im)));
 if(points.length<3)throw Error('線和匹配共同的頻率點不夠');
 const from=points[0].hz,to=points[points.length-1].hz,top=2*Math.PI*to,total=points.reduce((s,p)=>s+p.weight,0),few=points.length>ROUGH?Array.from({length:ROUGH},(_,i)=>points[Math.round(i*(points.length-1)/(ROUGH-1))]):points;
 // To begin with, the lines have the impedance of the load.
 const first=points.reduce((s,p)=>s+p.weight*Math.abs(p.gamma.im)/(2*Math.PI*p.hz),0)/total/load.ohms,all=[0,1],make=(use:readonly LineReading[],ports:readonly number[],size:2|4)=>differences(use,ports,load.ohms,top,first,size);
 const search=(size:2|4,more:readonly (readonly number[])[]):Found|undefined=>{
  const starts=[...more,...Array.from({length:STARTS*(1+2*size)},(_,n)=>[0,...Array.from({length:2*size},(_,k)=>Math.asin(2*spreadEvenly(n+1,k)-1))])],some=make(few,all,size),every=make(points,all,size),rough=leastSquares(some.at,starts,{slopes:some.slopes,rough:40,most:40,follow:FOLLOWED}),q=rough&&leastSquares(every.at,[rough.p],{slopes:every.slopes,rough:0,most:200});return q&&{...q,size};
 };
 // The short line of no length is where the longer model begins, so that it is never the worse one.
 const resumed=(v:LineValue):Found|undefined=>{const size=v.parts.some(p=>p.line)?4:2,every=make(points,all,size),start=[Math.log(v.farads/first),...v.parts.flatMap(({henries,farads,line})=>[henries*top/load.ohms,farads*top*load.ohms,...(size===4?[Math.log((line?.ohms??load.ohms)/load.ohms),(line?.seconds??0)*top]:[])].map(bounded))],q=leastSquares(every.at,[start],{slopes:every.slopes,rough:0,most:AGAIN});return q&&{...q,size}};
 // The short line of no length is where the longer model begins, so that it is never the worse one: .01 is half a degree at the highest
 // frequency. And 1e-24 only keeps the logarithm of a perfect fit finite. Ten times more or less of either changes nothing.
 const again=near&&resumed(near),plain=again?undefined:search(2,[]),longer=plain&&search(4,[[plain.p[0],...all.flatMap(k=>[plain.p[1+2*k],plain.p[2+2*k],at(0,2),at(.01,3)])]]),count=4*points.length,bic=(q:Found)=>count*Math.log(Math.max(q.sse/count,1e-24))+(1+2*q.size)*Math.log(count),best=again??(longer&&bic(longer)<bic(plain)?longer:plain);
 if(!best)throw Error('由匹配算不出線的電容');
 const farads=first*Math.exp(best.p[0]),mean=points.reduce((s,p)=>s+p.weight*lineImpedance(p.gamma,p.hz,1).re,0)/total,ohms=mean/farads;
 if(!(ohms<=MOST_OHMS))throw Error(`由匹配算出來的線阻抗超過 ${MOST_OHMS} Ω，匹配可能放錯檔案`);
 if(!(ohms>=load.ohms**2/MOST_OHMS))throw Error(`由匹配算出來的線阻抗只有 ${ohms.toPrecision(2)} Ω，匹配可能放錯檔案`);
 const own=(k:number)=>[best.p[0],...best.p.slice(1+k*best.size,1+(k+1)*best.size)],alone=()=>all.map(k=>{const one=make(points,[k],best.size),q=leastSquares(one.at,[own(k)],{slopes:one.slopes,rough:0,most:200});return mean/(first*Math.exp((q?.p??best.p)[0]))});
 const parts=all.map((k):LoadParts=>{const q=own(k).slice(1).map(inside);return {henries:q[0]*load.ohms/top,farads:q[1]/(top*load.ohms),...(best.size===4?{line:{ohms:load.ohms*Math.exp(q[2]),seconds:q[3]/top}}:{})}});
 // Each port by itself costs two more searches, which repeated runs never ask for.
 let ports:readonly [number,number]|undefined;return {farads,tangent,ohms,get ports(){if(!ports){const [a,b]=alone();ports=[a,b]}return ports},from,to,points:points.length,load,parts:[parts[0],parts[1]],misfit:Math.sqrt(best.sse/total/2)};
}
