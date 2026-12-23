import type {Network,NetworkView} from '../model/network';
import {type Complex,assertComplex,add,sub,mul,div,magnitude} from '../rf-core/complex';
function grid(n:NetworkView,ports:number){
 const count=n.freqHz.length,z=n.z0[0]?.re;
 if(n.ports!==ports||!count||count>50000||n.waveDef!=='power'||n.z0.length!==ports||!Number.isFinite(z)||z<=0||n.z0.some(v=>v.re!==z||v.im!==0)||n.data.length!==2*ports*ports*count||n.mask.length!==ports*ports*count)throw Error('Standard network: invalid dimensions or Z0');
 const freqHz=new Float64Array(count);
 for(let i=0;i<count;i++){const hz=n.freqHz.at(i)!;if(!Number.isFinite(hz)||hz<0||(i&&hz<=freqHz[i-1]))throw Error('Standard network: invalid frequency grid');freqHz[i]=hz;}
 return {count,z,freqHz};
}
function sample(n:NetworkView,k:number){const re=n.data.at(2*k)!,im=n.data.at(2*k+1)!;if(!n.mask.at(k)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('Standard network: invalid sample');return {re,im};}
/** Construct a disconnected reflect standard, not a physical coupled network.
 * Two independently characterized S1P files define the two reference planes.
 * An explicit zero S12/S21 is part of this model, not an isolation measurement. */
export function pairReflectStandards(port1:NetworkView,port2:NetworkView):Network{
 const a=grid(port1,1),b=grid(port2,1);
 if(a.count!==b.count||a.z!==b.z||a.freqHz.some((v,i)=>v!==b.freqHz[i]))throw Error('Standard pair: frequency grid or Z0 mismatch');
 const data=new Float64Array(a.count*8),mask=new Uint8Array(a.count*4).fill(1);
 for(let i=0;i<a.count;i++){const x=sample(port1,i),y=sample(port2,i);data.set([x.re,x.im,0,0,0,0,y.re,y.im],i*8);}
 return {ports:2,waveDef:'power',sourceId:'',freqHz:a.freqHz,data,mask,z0:[{re:a.z,im:0},{re:a.z,im:0}]};
}
/** Input reflection of a characterized two-port with explicit termination
 * Gamma at the opposite port. Matched means Gamma=0, not an open circuit.
 * Reject near singular feedback; no interpolation or fixture removal. */
export function terminatedReflection(n:NetworkView,port:1|2,termination:Complex):Network{
 if(port!==1&&port!==2)throw Error('Port must be 1 or 2');assertComplex(termination);
 if(magnitude(termination)>1+1e-12)throw Error('Termination must be passive');
 const {count,z,freqHz}=grid(n,2),data=new Float64Array(count*2),mask=new Uint8Array(count).fill(1),p=port-1,q=1-p;
 for(let i=0;i<count;i++){
  const at=(a:number,b:number)=>sample(n,i*4+a*2+b),direct=at(p,p);
  let result=direct;
  if(termination.re!==0||termination.im!==0){
   const feedback=mul(at(q,q),termination),den=sub({re:1,im:0},feedback);
   if(magnitude(den)<=1e-12*Math.max(1,magnitude(feedback)))throw Error('Termination: near-singular denominator');
   result=add(direct,div(mul(mul(at(p,q),at(q,p)),termination),den));
  }
  assertComplex(result);data[2*i]=result.re;data[2*i+1]=result.im;
 }
 return {ports:1,waveDef:'power',sourceId:'',freqHz,data,mask,z0:[{re:z,im:0}]};
}
