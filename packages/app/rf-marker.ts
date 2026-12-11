import {index,type NetworkView} from '../model/network';
/** A marker is a real sample, identified by frequency index. No interpolation or inferred Z0. */
export function rfMarkerDetails(n:NetworkView,i:number,j:number,k:number){
 if(![i,j,k].every(Number.isSafeInteger)||i<0||j<0||i>=n.ports||j>=n.ports||k<0||k>=n.freqHz.length)throw Error('RF 標記索引錯誤');
 const offset=index(n,k,i,j),re=n.data.at(offset)!,im=n.data.at(offset+1)!,frequencyHz=n.freqHz.at(k)!;
 if(!n.mask.at(offset/2)!||![re,im,frequencyHz].every(Number.isFinite))throw Error('RF 標記無有效資料');
 const magnitude=Math.hypot(re,im);const phaseDeg=magnitude===0?null:Math.atan2(im,re)*180/Math.PI;
 // Logarithm computed in scaled form, so a large finite RI pair does not overflow before log10.
 const scale=Math.max(Math.abs(re),Math.abs(im));const db=scale===0?null:20*(Math.log10(scale)+Math.log10(Math.hypot(re/scale,im/scale)));
 const ref=n.z0[i];let impedance:{re:number;im:number}|null=null;
 let impedanceStatus:'finite'|'open'|'not-reflection'|'out-of-range'='not-reflection';
 const z0=i===j&&ref&&ref.im===0&&Number.isFinite(ref.re)&&ref.re>0&&n.waveDef==='power'?ref.re:null;
 if(i===j){impedanceStatus='out-of-range';if(z0!==null){
  // Z = Z0 * (2/(1-Gamma) - 1). Scale the denominator before inversion.
  const a=1-re,b=-im,s=Math.max(Math.abs(a),Math.abs(b));
  if(s===0)impedanceStatus='open';else{const u=a/s,v=b/s,d=u*u+v*v;const r=z0*((2*u/d)/s-1),x=z0*((-2*v/d)/s);if(Number.isFinite(r)&&Number.isFinite(x)){impedance={re:r,im:x};impedanceStatus='finite'}}
 }}
 return {frequencyHz,re,im,magnitude:Number.isFinite(magnitude)?magnitude:null,db,phaseDeg,z0,impedance,impedanceStatus};
}
/** Nearest valid sampled frequency, ties resolve to the earlier index. */
export function nearestRfFrequency(n:NetworkView,i:number,j:number,frequencyHz:number):number{
 if(!Number.isFinite(frequencyHz)||frequencyHz<0||![i,j].every(Number.isSafeInteger)||i<0||j<0||i>=n.ports||j>=n.ports)throw Error('RF 頻率或埠號錯誤');
 let best=-1,distance=Infinity;for(let k=0;k<n.freqHz.length;k++){const a=index(n,k,i,j),d=Math.abs(n.freqHz.at(k)!-frequencyHz);if(n.mask.at(a/2)!&&Number.isFinite(n.data.at(a)!)&&Number.isFinite(n.data.at(a+1)!)&&d<distance){best=k;distance=d}}return best;
}
