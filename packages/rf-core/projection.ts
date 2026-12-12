/** Projection semantics are explicit. Existing project views must keep legacy-v1
 * until a persisted algorithm version and migration are implemented. */
export type ProjectionMode='db'|'mag'|'phase'|'re'|'im';
export type ProjectionPolicy='legacy-v1'|'engineering-v2';

export function projectComponent(re:number,im:number,mode:ProjectionMode,policy:ProjectionPolicy='engineering-v2'):number{
 if(policy==='legacy-v1'){
  // Preserve the original expression and IEEE signed-zero/overflow behavior.
  return mode==='db'?20*Math.log10(Math.hypot(re,im)):mode==='mag'?Math.hypot(re,im):mode==='phase'?Math.atan2(im,re)*180/Math.PI:mode==='re'?re:im;
 }
 if(policy!=='engineering-v2')throw Error('不支援的投影版本');
 if(!Number.isFinite(re)||!Number.isFinite(im))return NaN;
 if(mode==='re')return re;
 if(mode==='im')return im;
 const scale=Math.max(Math.abs(re),Math.abs(im));
 if(mode==='phase')return scale===0?NaN:Math.atan2(im,re)*180/Math.PI;
 if(mode==='db')return scale===0?-Infinity:20*(Math.log10(scale)+Math.log10(Math.hypot(re/scale,im/scale)));
 if(mode==='mag'){const m=Math.hypot(re,im);return Number.isFinite(m)?m:NaN;}
 throw Error('不支援的投影模式');
}
export type ImpedanceResult={status:'finite';value:{re:number;im:number}}|{status:'open'|'out-of-range';value:null};
/** Scalar reflection coefficient, positive real reference, power-wave convention.
 * This is not a multiport S-to-Z conversion or an inferred termination impedance. */
export function reflectionImpedance(re:number,im:number,z0:number):ImpedanceResult{
 if(![re,im,z0].every(Number.isFinite)||z0<=0)return {status:'out-of-range',value:null};
 const a=1-re,b=-im,s=Math.max(Math.abs(a),Math.abs(b));
 if(s===0)return {status:'open',value:null};
 const u=a/s,v=b/s,d=u*u+v*v;
 const r=z0*((2*u/d)/s-1),x=z0*((-2*v/d)/s);
 return Number.isFinite(r)&&Number.isFinite(x)?{status:'finite',value:{re:r,im:x}}:{status:'out-of-range',value:null};
}
