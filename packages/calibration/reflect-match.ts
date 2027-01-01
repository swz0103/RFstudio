import {add,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {scatteringToAbcd} from '../rf-core/two-port';
import type {OnePortTerms} from './one-port';
import type {TwelveTerms} from './twelve-term';
/* LRM and LRRM: a thru, reflects that only have to be the same on both ports, and one load of known value.
 * H.-J. Eul and B. Schiek, IEEE Trans. Microw. Theory Techn. 39(4), 1991, 10.1109/22.76439 (LRM);
 * F. Purroy and L. Pradell, IEEE Trans. Instrum. Meas. 50(5), 2001, 10.1109/19.963202 (LRRM).
 * Seen through the thru, a reflect on port 2 is read on port 1 as if its admittance had the other sign. Zero and
 * infinity are the only admittances that do not change, so the two fixed points of that exchange are the readings an
 * ideal open and an ideal short would give; the load then sets the scale between them. Readings must be free of
 * switch terms, because one error box serves both directions. The reference plane is the middle of the thru. */
const one:Complex={re:1,im:0},zero:Complex={re:0,im:0};
const root=(z:Complex):Complex=>{const r=Math.sqrt(magnitude(z)),a=Math.atan2(z.im,z.re)/2;return {re:r*Math.cos(a),im:r*Math.sin(a)}};
/** A reading that may be infinite, as numerator and denominator. */
type Quotient=readonly [Complex,Complex];
export interface ReflectMatch{readonly terms:TwelveTerms;
 /** How different the two kinds of board look, from 0 (the same) to 1. */readonly apart:number;
 /** Reflection of the short at the plane. */readonly short:Complex}
/** One frequency. Reflects are read as [port 1, port 2]; `other` is the load (LRM) or the open (LRRM), `load` the
 * reading of the load on port 1 and `admittance` its value relative to the reference. Which of the two points is the
 * short follows from the reflection of the short one frequency earlier, `before`: the wrong choice turns its sign.
 * Without one the short is taken to be nearer to a short than to an open, true below an eighth of a wave of offset. */
export function reflectMatch(thru:ComplexMatrix,short:readonly [Complex,Complex],other:readonly [Complex,Complex],load:Complex,admittance:Complex,before:Complex={re:-1,im:0}):ReflectMatch{
 const [[t11,t12],[t21,t22]]=thru;if(magnitude(t21)<1e-9||magnitude(t12)<1e-9)throw Error('直通沒有訊號通過');
 // Chain matrix of the thru, times S21.
 const [a,b,c,d]=[sub(mul(t12,t21),mul(t11,t22)),t11,scale(t22,-1),one];
 // A p q + B (p + q) + C = 0 for a reading p on port 1 and the other one, q, carried over to port 1.
 const row=([p,r]:readonly [Complex,Complex])=>{const n=add(a,mul(b,r)),m=add(c,mul(d,r)),v=[mul(p,n),add(mul(p,m),n),m],s=1/Math.hypot(...v.map(magnitude));return v.map(z=>scale(z,s))};
 const e=row(short),f=row(other),cross=(i:number,j:number)=>sub(mul(e[i],f[j]),mul(e[j],f[i])),A=cross(1,2),B=cross(2,0),C=cross(0,1);
 // Roots of A x² + 2 B x + C, both without cancellation.
 const s=root(sub(mul(B,B),mul(A,C))),up=add(B,s),down=sub(B,s),t=scale(magnitude(up)>=magnitude(down)?up:down,-1);if(magnitude(t)<1e-9)throw Error('這幾塊標準件看起來一樣，分不出理想的短路和開路');
 let open:Quotient=[t,A],closed:Quotient=[C,t];const from=(w:Complex,[u,v]:Quotient)=>sub(mul(w,v),u);
 // Scale between the points, so that the admittance of a reading w is its distance to the open over k times that to the short.
 const measure=()=>{if(magnitude(from(load,closed))<1e-12||magnitude(from(load,open))<1e-12)throw Error('匹配的讀值和短路或開路一樣');return div(div(from(load,open),from(load,closed)),admittance)},reflection=(w:Complex,by:Complex)=>{const n=from(w,open),m=mul(from(w,closed),by);return div(sub(m,n),add(m,n))};
 let y=measure(),seen=reflection(short[0],y);if(seen.re*before.re+seen.im*before.im<0){[open,closed]=[closed,open];y=measure();seen=reflection(short[0],y)}
 // Left error box: reads x₊ for an open, x₋ for a short, and the load where it was read.
 const k=scale(y,-1),[p,q,g,h]=[sub(open[0],mul(k,closed[0])),add(open[0],mul(k,closed[0])),sub(open[1],mul(k,closed[1])),add(open[1],mul(k,closed[1]))];
 // The right one is what is left of the thru.
 const y00=sub(mul(h,a),mul(q,c)),y01=sub(mul(h,b),mul(q,d)),y10=sub(mul(p,c),mul(g,a)),y11=sub(mul(p,d),mul(g,b));
 const port=(gain:Complex,offset:Complex,back:Complex,base:Complex):OnePortTerms=>{const directivity=div(offset,base),sourceMatch=div(scale(back,-1),base);return {directivity,sourceMatch,reflectionTracking:add(div(gain,base),mul(directivity,sourceMatch))}};
 const left=port(p,q,g,h),right=port(y00,scale(y10,-1),scale(y01,-1),y11),loop=sub(one,mul(left.sourceMatch,right.sourceMatch));
 const square=(w:Complex)=>{const n=from(w,open),m=mul(from(w,closed),k),u=mul(n,n),v=mul(m,m),z=1/Math.hypot(magnitude(u),magnitude(v));return [scale(u,z),scale(v,z)] as const},[u1,v1]=square(short[0]),[u2,v2]=square(other[0]);
 return {apart:magnitude(sub(mul(u1,v2),mul(u2,v1))),short:seen,
  terms:{forward:{...left,loadMatch:right.sourceMatch,transmissionTracking:mul(t21,loop),isolation:zero},reverse:{...right,loadMatch:left.sourceMatch,transmissionTracking:mul(t12,loop),isolation:zero}}};
}
/** A load as a resistor with a capacitor across it, and the frequencies it was read from. `misfit` is how far the
 * readings are from that, relative to the conductance. */
export interface LoadValue{readonly ohms:number;readonly farads:number;readonly from:number;readonly to:number;readonly points:number;readonly misfit:number}
/** The value of the load from the files alone: half of the thru is taken off each reading, and at the low end, where
 * nothing else matters yet, conductance and capacitance are averaged over both ports. The band goes from the lowest
 * frequency to three times that, or over ten points when that is more. With `ports`, the load of one port by itself. */
export function loadFromThru(hz:ArrayLike<number>,thru:(i:number)=>ComplexMatrix,load:(i:number,port:0|1)=>Complex,z0:number,ports:readonly (0|1)[]=[0,1]):LoadValue{
 const at=Array.from({length:hz.length},(_,i)=>i).filter(i=>hz[i]>0),band=at.filter((i,k)=>k<10||hz[i]<=3*hz[at[0]]),read:{w:number;y:Complex}[]=[];
 for(const i of band)try{
  const [[a,b],[c,d]]=scatteringToAbcd(thru(i),z0),q=root(sub(mul(a,d),mul(b,c))),n=root(add(add(a,d),scale(q,2))),half=(z:Complex)=>div(z,n),[A,B,C,D]=[half(add(a,q)),half(b),half(c),half(add(d,q))];
  for(const p of ports){const g=load(i,p),v=add(one,g),j=scale(sub(one,g),1/z0),[near,far]=p?[D,A]:[A,D];read.push({w:2*Math.PI*hz[i],y:div(sub(mul(near,j),mul(C,v)),sub(mul(far,v),mul(B,j)))})}
 }catch{/* A point without a reading is left out. */}
 if(read.length<6)throw Error('低頻沒有足夠的匹配和直通讀值，算不出匹配的值');
 let g=0,s=0,ww=0,e=0;for(const {w,y} of read){g+=y.re/read.length;s+=y.im*w;ww+=w*w}const farads=s/ww,ohms=1/g;for(const {w,y} of read)e+=(y.re-g)**2+(y.im-w*farads)**2;
 if(!(ohms>z0/5&&ohms<z0*5))throw Error(`「匹配」的檔案在低頻算出來是 ${Number.isFinite(ohms)?ohms.toPrecision(3):'?'} Ω，不像匹配`);
 return {ohms,farads,from:hz[band[0]],to:hz[band[band.length-1]],points:band.length,misfit:Math.sqrt(e/read.length)*Math.abs(ohms)};
}
export const loadAdmittance=(l:LoadValue,hz:number,z0:number):Complex=>({re:z0/l.ohms,im:2*Math.PI*hz*l.farads*z0});
