import {commonGrid} from '../analysis/two-port-workspace';
import {usable,index,type Network,type NetworkView} from '../model/network';
import {add,assertComplex,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {removeFixtures} from '../rf-core/network-matrix';
import {abcdToScattering} from '../rf-core/two-port';
import {componentModel,mounting,straight,type Weighed} from '../rf-core/component-model';
/* A part soldered in line between two ports, and the pads it stands on. The board is read as a branch between the ports
 * with an admittance to ground on either side: the branch is −1/Y21, what is left of Y11 and Y22 goes to ground. */
const one:Complex={re:1,im:0},TAU=2*Math.PI;
export const pointOf=(n:NetworkView,k:number):ComplexMatrix=>[0,1].map(i=>[0,1].map(j=>{const a=index(n,k,i,j);return {re:n.data.at(a)!,im:n.data.at(a+1)!}}));
/** Impedance between the ports, and the admittance to ground at either one. */
export function branches([[a,b],[c,d]]:ComplexMatrix,z0:number):{series:Complex;shunt:readonly [Complex,Complex]}{
 const p=add(one,a),q=add(one,d),m=mul(b,c),size=sub(mul(p,q),m),y=scale(size,z0);
 return {series:scale(mul(size,add(div(one,b),div(one,c))),z0/4),shunt:[div(sub(add(mul(sub(one,a),q),m),scale(b,2)),y),div(sub(add(mul(p,sub(one,d)),m),scale(c,2)),y)]};
}
const good=(n:NetworkView,k:number)=>[0,1].every(i=>[0,1].every(j=>usable(n,k,i,j)));
export interface SeriesPart{readonly kind:'capacitor'|'inductor';/** Not for an inductor. */readonly farads?:number|undefined;readonly henries:number;readonly ohms:number;readonly resonanceHz?:number|undefined;/** Highest frequency of the fit. */readonly to:number;/** Distance of the fit from the readings, relative to them. */readonly misfit:number}
/** What a board measures of a part in line, up to its first resonance (`componentModel`). Nothing when the board does not
 * look like one part between its ports, or when the values are further off than MISFIT. */
export function seriesPart(n:NetworkView):SeriesPart|undefined{
 if(n.ports!==2)return undefined;
 try{
  if(mounting(n).mount!=='series')return undefined;const m=componentModel(n,'series',0,true),z0=n.z0[0].re,coil=m.kind==='inductor';
  let e=0,s=0;for(const r of m.rows){if(r.f>m.fitTo)break;const g=((2*z0+r.z.re)**2+r.z.im**2)**-2;e+=g*((r.z.re-r.model.re)**2+(r.z.im-r.model.im)**2);s+=g*(r.z.re**2+r.z.im**2)}const misfit=Math.sqrt(e/s);if(!(misfit<MISFIT))return undefined;
  return {kind:m.kind,...(coil?{}:{farads:m.value}),henries:coil?m.value:m.parasitic,ohms:m.ohms,resonanceHz:m.measured?m.resonanceHz:undefined,to:m.fitTo,misfit};
 }catch{return undefined}
}
const MISFIT=.3;
export interface PadShunt{readonly farads:readonly [number,number];/** Highest frequency that was used. */readonly to:number}
/** Capacitance to ground on either side: the susceptance over ω is a straight line in ω² as long as the pads are small, and
 * what it is at 0 Hz is the capacitance. An error of S moves the admittance by |2Z₀ + Z|/|Z| times as much, so points
 * where the part is nearly a short count little (JCGM 100:2008, 5.1.2). */
export function padShunt(n:NetworkView):PadShunt{
 const z0=n.z0[0].re,rows:[Weighed[],Weighed[]]=[[],[]],last=TAU*n.freqHz.at(n.freqHz.length-1)!;let to=0;
 for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!,w=TAU*f;if(!(f>0)||!good(n,k))continue;const {series:z,shunt}=branches(pointOf(n,k),z0),g=w*w*(z.re**2+z.im**2)/((2*z0+z.re)**2+z.im**2);if(!Number.isFinite(g))continue;shunt.forEach((y,i)=>rows[i].push({x:(w/last)**2,y:y.im/w,g}));to=f}
 if(rows[0].length<3)throw Error('頻率點太少，算不出焊墊的電容');return {farads:[straight(rows[0])[0],straight(rows[1])[0]],to};
}
/** The same readings with something taken off at every frequency. Points that cannot be worked out are masked. */
function change(n:NetworkView,by:(s:ComplexMatrix,k:number,w:number)=>ComplexMatrix):Network{
 const count=n.freqHz.length,data=new Float64Array(8*count),mask=new Uint8Array(4*count);
 for(let k=0;k<count;k++)try{if(!good(n,k))continue;by(pointOf(n,k),k,TAU*n.freqHz.at(k)!).forEach((r,i)=>r.forEach((c,j)=>{assertComplex(c);const a=index(n,k,i,j);data[a]=c.re;data[a+1]=c.im;mask[a/2]=1}))}catch{mask.fill(0,4*k,4*k+4)}
 return {ports:2,waveDef:'power',freqHz:Float64Array.from({length:count},(_,k)=>n.freqHz.at(k)!),data,mask,z0:n.z0,sourceId:n.sourceId,...(n.quality?{quality:Uint8Array.from({length:count},(_,k)=>n.quality!.at(k)!)}:{}),...(n.gaps?{gaps:n.gaps}:{})};
}
/** Without an admittance to ground at either end and without an impedance in line, half of it on each side: two small fixtures. */
const strip=(s:ComplexMatrix,z0:number,[y1,y2]:readonly [Complex,Complex],z:Complex):ComplexMatrix=>{
 const h=scale(z,.5);if(!magnitude(y1)&&!magnitude(y2)&&!magnitude(h))return s;
 return removeFixtures(s,abcdToScattering([[one,h],[y1,add(one,mul(y1,h))]],z0),abcdToScattering([[add(one,mul(h,y2)),h],[y2,one]],z0)).value;
};
/** Take pads off by their values: a capacitor to ground at either port, then an inductance in line, half on each side. */
export const removePads=(n:NetworkView,farads:readonly [number,number],henries=0):Network=>change(n,(s,_k,w)=>strip(s,n.z0[0].re,[{re:0,im:w*farads[0]},{re:0,im:w*farads[1]}],{re:0,im:w*henries}));
/** The pads from a board whose pads are joined with solder, and the device without them. */
export interface BridgedPads{/** To ground, each side: the pad and half of the bridge. */readonly farads:number;/** In line, both sides together with the bridge. */readonly henries:number;/** Highest frequency behind these two numbers. */readonly to:number;
 /** How unlike the two ends of the bridged board are: both are taken for the same. */readonly uneven:number;readonly network:Network;/** The device when the halves are put together the other way round. */readonly other:Network}
/** Half of the bridged board comes off on either side. Two equal and reciprocal halves leave one condition open. With an
 * admittance to ground and an impedance in line in each half there are only two unknowns (J. Song, F. Ling, G. Flynn,
 * W. Blood, E. Demircan, EPEP 2001, 10.1109/EPEP.2001.967628). With the admittance outside (L. Nan et al., RFIC 2007,
 * 10.1109/RFIC.2007.380889) the half has of the chain matrix (A, B; C, A) B/2 in line and C/(1+A) to ground. With the
 * impedance outside (M. J. Kobrinsky et al., IEEE Trans. Adv. Packag. 28(1), 2005, 10.1109/TADVP.2004.841672) it fits
 * the bridged board just as well; how far the two are apart tells what the choice matters. What is left is the device seen from the middle of the bridge:
 * `bridgeHenries` in line puts the bridge itself back. */
export function padsFromBridge(device:NetworkView,bridged:NetworkView,bridgeHenries=0):BridgedPads{
 const count=device.freqHz.length,z0=device.z0[0].re;if(bridged.ports!==2||bridged.freqHz.length!==count||bridged.z0[0].re!==z0||commonGrid([device,bridged]).hz.length!==count)throw Error('短接焊墊和待測件的頻率點要相同');
 const last=TAU*device.freqHz.at(count-1)!,low:{x:number;c:number;l:number;g:number}[]=[];let to=0,uneven=0,turned=false;
 const halves=(k:number)=>{
  if(!good(bridged,k))throw Error('沒有資料');const [[p,q],[r,t]]=pointOf(bridged,k),m=mul(q,r),back=scale(add(div(one,q),div(one,r)),.25),up=add(one,p),down=add(one,t),a=mul(add(sub(one,mul(p,t)),m),back),b=scale(mul(sub(mul(up,down),m),back),z0),c=scale(mul(sub(mul(sub(one,p),sub(one,t)),m),back),1/z0),half=add(one,a);
  return {a,b,c,y:div(c,half),z:div(b,half),p,t};
 };
 for(let k=0;k<count;k++)try{const w=TAU*device.freqHz.at(k)!,h=halves(k);uneven=Math.max(uneven,magnitude(sub(h.p,h.t)));if(h.a.re<0)turned=true;if(w>0&&!turned&&Number.isFinite(h.y.im+h.b.im)){low.push({x:(w/last)**2,c:h.y.im/w,l:h.b.im/w,g:w*w});to=w/TAU}}catch{/* no reading there */}
 if(low.length<3)throw Error('短接焊墊的頻率點太少');
 const take=(shuntOutside:boolean)=>change(device,(s,k,w)=>{
  const h=halves(k),x=shuntOutside?scale(h.b,.5):h.z,y=shuntOutside?h.y:scale(h.c,.5),both=add(one,mul(x,y)),left=shuntOutside?[[one,x],[y,both]]:[[both,x],[y,one]],right=shuntOutside?[[both,x],[y,one]]:[[one,x],[y,both]];
  const bare=removeFixtures(s,abcdToScattering(left,z0),abcdToScattering(right,z0)).value;return bridgeHenries?strip(bare,z0,[{re:0,im:0},{re:0,im:0}],{re:0,im:-w*bridgeHenries}):bare;
 });
 return {farads:straight(low.map(r=>({x:r.x,y:r.c,g:r.g})))[0],henries:straight(low.map(r=>({x:r.x,y:r.l,g:r.g})))[0],to,uneven,network:take(true),other:take(false)};
}
/** How far the two ways to halve are apart, up to a quarter of the band, half of it and all of it. */
export const spread=(b:BridgedPads):[number,number][]=>{const f=b.network.freqHz,last=f[f.length-1];return [last/4,last/2,last].map(top=>{let most=0;for(let k=0;k<f.length&&f[k]<=top;k++)for(let c=4*k;c<4*k+4;c++)if(b.network.mask[c]&&b.other.mask[c])most=Math.max(most,Math.hypot(b.network.data[2*c]-b.other.data[2*c],b.network.data[2*c+1]-b.other.data[2*c+1]));return [top,most]})};
