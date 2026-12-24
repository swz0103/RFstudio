import type {NetworkView} from '../model/network';
import {index} from '../model/network';
const C=299792458;
export interface LineOnGrid{readonly lengthM:number;readonly network:NetworkView}
/** Effective permittivity from the phase of each longer line over the shortest one. Every
 * candidate is compared with all frequencies at once, so no phase unwrapping is needed. */
export function estimatePermittivity(lines:readonly LineOnGrid[]):{value:number;fit:number}|null{
 const sorted=[...lines].sort((a,b)=>a.lengthM-b.lengthM),base=sorted[0],count=base?.network.freqHz.length??0,use:{w:number;re:number;im:number}[]=[];
 if(sorted.length<2||count<4)return null;
 const s21=(n:NetworkView,k:number)=>{const o=index(n,k,1,0);return {re:n.data.at(o)!,im:n.data.at(o+1)!}};
 const step=Math.max(1,Math.ceil(count/600));
 for(const l of sorted.slice(1)){const d=l.lengthM-base.lengthM;if(!(d>0))return null;for(let k=0;k<count;k+=step){
  const a=s21(l.network,k),b=s21(base.network,k),re=a.re*b.re+a.im*b.im,im=a.im*b.re-a.re*b.im,m=Math.hypot(re,im);
  if(m>0&&Number.isFinite(m))use.push({w:2*Math.PI*base.network.freqHz.at(k)!*d/C,re:re/m,im:im/m});
 }}
 if(use.length<4)return null;
 const score=(root:number)=>{let s=0;for(const u of use){const p=u.w*root;s+=u.re*Math.cos(p)-u.im*Math.sin(p)}return s/use.length};
 let best=1,top=-2;const scan=(from:number,to:number,by:number)=>{for(let r=from;r<=to;r+=by){const v=score(r);if(v>top){top=v;best=r}}};
 scan(1,3.7,.004);scan(Math.max(1,best-.006),best+.006,.0002);
 return top>.5?{value:best*best,fit:top}:null;
}
export const velocityOf=(permittivity:number)=>C/Math.sqrt(permittivity);
