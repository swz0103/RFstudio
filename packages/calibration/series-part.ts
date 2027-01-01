import {commonGrid} from '../analysis/two-port-workspace';
import {usable,index,type Network,type NetworkView} from '../model/network';
import {add,assertComplex,div,magnitude,mul,scale,sub,type Complex} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {removeFixtures} from '../rf-core/network-matrix';
import {abcdToScattering} from '../rf-core/two-port';
/* A part soldered in line between two ports, and the pads it stands on. The board is read as a branch between the ports
 * with a capacitor to ground on either side: the branch is −1/Y21, what is left of Y11 and Y22 are the capacitors. */
const one:Complex={re:1,im:0},TAU=2*Math.PI;
export const pointOf=(n:NetworkView,k:number):ComplexMatrix=>[0,1].map(i=>[0,1].map(j=>{const a=index(n,k,i,j);return {re:n.data.at(a)!,im:n.data.at(a+1)!}}));
/** Impedance between the ports, and the admittance to ground at either one. */
export function branches([[a,b],[c,d]]:ComplexMatrix,z0:number):{series:Complex;shunt:readonly [Complex,Complex]}{
 const p=add(one,a),q=add(one,d),m=mul(b,c),size=sub(mul(p,q),m),y=scale(size,z0);
 return {series:scale(mul(size,add(div(one,b),div(one,c))),z0/4),shunt:[div(sub(add(mul(sub(one,a),q),m),scale(b,2)),y),div(sub(add(mul(p,sub(one,d)),m),scale(c,2)),y)]};
}
const good=(n:NetworkView,k:number)=>[0,1].every(i=>[0,1].every(j=>usable(n,k,i,j)));
export interface SeriesPart{readonly kind:'capacitor'|'inductor';/** Not for an inductor. */readonly farads?:number|undefined;readonly henries:number;readonly ohms:number;readonly resonanceHz?:number|undefined;/** Highest frequency of the fit. */readonly to:number;/** Distance of the fit from the readings, relative to them. */readonly misfit:number}
/** R, L and C in series that come closest to the reactance below the resonance. Points count by how much they move the
 * S-parameters. The fit ends at three quarters of the resonance, or at `to`. Nothing when the board is not such a part. */
export function seriesPart(n:NetworkView,to?:number):SeriesPart|undefined{
 if(n.ports!==2)return undefined;const z0=n.z0[0].re,all:{f:number;w:number;z:Complex;/** S11 + S21 = 1 holds for a part in line, S21 − S11 = 1 for one to ground. */line:number;ground:number}[]=[];
 for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!;if(!(f>0)||!good(n,k))continue;try{const s=pointOf(n,k),z=branches(s,z0).series;assertComplex(z);all.push({f,w:TAU*f,z,line:Math.hypot(s[0][0].re+s[1][0].re-1,s[0][0].im+s[1][0].im),ground:Math.hypot(s[1][0].re-s[0][0].re-1,s[1][0].im-s[0][0].im)})}catch{/* Nothing comes through here. */}}
 // Pads and lines blur this towards the top.
 if(all.length<6||all.slice(0,Math.ceil(all.length/4)).reduce((q,r)=>q+r.line-r.ground,0)>0)return undefined;
 const low=all.slice(0,5).map(r=>r.z.im).sort((a,b)=>a-b)[2],turn=low<0?all.findIndex((r,i)=>i>0&&r.z.im>=0&&all[i-1].z.im<0&&all[Math.min(i+1,all.length-1)].z.im>=0):-1,a=all[turn-1],b=all[turn],resonanceHz=turn>0?a.f+(b.f-a.f)*a.z.im/(a.z.im-b.z.im):undefined,top=to??(resonanceHz?resonanceHz*.75:Infinity),use=all.filter(r=>r.f<top);if(use.length<4)return undefined;
 const wide=use.map(r=>2*z0/((2*z0+r.z.re)**2+r.z.im**2)),u=use[use.length-1].w;let aa=0,ab=0,bb=0,ax=0,bx=0,ww=0,wr=0;
 use.forEach((r,i)=>{const g=wide[i]**2,x=r.w/u,y=low<0?-u/r.w:0;aa+=g*x*x;ab+=g*x*y;bb+=g*y*y;ax+=g*x*r.z.im;bx+=g*y*r.z.im;ww+=g;wr+=g*r.z.re});
 const det=aa*bb-ab*ab,l=low<0?(ax*bb-bx*ab)/det:ax/aa,c=low<0?(aa*bx-ab*ax)/det:0,ohms=wr/ww;if(low<0&&!(c>0)||low>=0&&!(l>0))return undefined;
 let e=0,s=0;use.forEach((r,i)=>{const g=wide[i]**2,x=l*r.w/u-c*u/r.w;e+=g*((r.z.im-x)**2+(r.z.re-ohms)**2);s+=g*(r.z.re**2+r.z.im**2)});const misfit=Math.sqrt(e/s);if(!(misfit<.3))return undefined;
 return {kind:low<0?'capacitor':'inductor',...(low<0?{farads:1/(c*u)}:{}),henries:l/u,ohms,resonanceHz,to:use[use.length-1].f,misfit};
}
/** Highest frequency for reading capacitors to ground: a third of the resonance of the part, or of the band. */
const lowEnd=(n:NetworkView,part?:SeriesPart)=>{const last=n.freqHz.at(n.freqHz.length-1)!;return Math.min(last,(part?.resonanceHz??last)/3)};
export interface PadShunt{readonly farads:readonly [number,number];readonly to:number}
/** Capacitance to ground on either side, from the slope of the susceptance at the low end. */
export function padShunt(n:NetworkView,to=lowEnd(n,seriesPart(n))):PadShunt{
 let ww=0,last=0,used=0;const s=[0,0];
 for(let k=0;k<n.freqHz.length;k++){const f=n.freqHz.at(k)!,w=TAU*f;if(!(f>0)||f>=to&&used>=5||!good(n,k))continue;const {shunt}=branches(pointOf(n,k),n.z0[0].re);ww+=w*w;shunt.forEach((y,i)=>{s[i]+=w*y.im});last=f;used++}
 if(used<3)throw Error('低頻的點太少，算不出焊墊的電容');return {farads:[s[0]/ww,s[1]/ww],to:last};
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
/** What an empty board and a bridged one say about the pads. The bridge is part of the bridged board and not of the
 * pads; a bridge as wide as the line adds a capacitance to ground, and as a piece of that line its inductance is the
 * square of the impedance times that. */
export interface PadBoards{readonly farads:readonly [number,number];/** Between the empty pads. */readonly gapFarads:number;/** Of the pads; only with a bridged board. */readonly henries?:number|undefined;readonly bridgeHenries?:number|undefined;/** Highest frequency for the capacitors. */readonly to:number;/** The device without what the boards show of its pads. */readonly network:Network}
/** Without a bridged board only the capacitors are measured, and `henries` is taken off as the inductance. */
export function padsFromBoards(device:NetworkView,empty:NetworkView,bridged:NetworkView|undefined,lineOhms:number,henries=0):PadBoards{
 const count=device.freqHz.length,z0=device.z0[0].re,boards=[empty,...(bridged?[bridged]:[])];for(const n of boards)if(n.ports!==2||n.freqHz.length!==count||n.z0[0].re!==z0||commonGrid([device,n]).hz.length!==count)throw Error('空焊墊、短接焊墊和待測件的頻率點要相同');
 const part=seriesPart(device),to=lowEnd(device,part),c=padShunt(empty,to),d=bridged&&padShunt(bridged,to),bridgeHenries=d&&lineOhms**2*(d.farads[0]+d.farads[1]-c.farads[0]-c.farads[1]),line=(n:NetworkView,k:number)=>div(one,branches(pointOf(n,k),z0).series),there=(k:number)=>boards.every(n=>good(n,k));
 // Series impedance of pads and bridge: what the bridged board has between its ports beyond the empty one.
 const left=(k:number)=>div(one,sub(line(bridged!,k),line(empty,k)));
 let ww=0,wx=0,wg=0;for(let k=0;k<count;k++){const w=TAU*device.freqHz.at(k)!;if(!(w>0)||w>=TAU*(part?.to??to)&&ww||!there(k))continue;ww+=w*w;wg+=w*line(empty,k).im;if(bridged)wx+=w*left(k).im}
 const network=change(device,(s,k,w)=>{
  if(!there(k))throw Error('沒有資料');const e=branches(pointOf(empty,k),z0),b=branches(s,z0),pads:Complex=bridged?sub(left(k),{re:0,im:w*bridgeHenries!}):{re:0,im:w*henries},z=sub(div(one,sub(div(one,b.series),div(one,e.series))),pads),y1=sub(b.shunt[0],e.shunt[0]),y2=sub(b.shunt[1],e.shunt[1]);
  // Back to a board of its own: what is still there to ground stays outside the branch.
  return abcdToScattering([[add(one,mul(z,y2)),z],[add(add(y1,y2),mul(mul(y1,y2),z)),add(one,mul(z,y1))]],z0);
 });
 return {farads:c.farads,gapFarads:wg/ww,...(bridged?{henries:wx/ww-bridgeHenries!,bridgeHenries}:{}),to:c.to,network};
}
