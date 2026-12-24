import type {NetworkView} from '../model/network';
import {evaluateKitModel} from './kit-fit';
type KitModel=ReturnType<typeof evaluateKitModel>;
/** Repeatability assumed for a real one-port measurement (-60 dB). It is treated as a
 * systematic error, so taking more frequency points does not make it smaller. */
export const ASSUMED_REPEATABILITY=1e-3;
export interface KitIdentifiability{
 /** Range (about 95 %) over which each value could move without the data noticing. */
 readonly delayRangePs:number;
 readonly leading:{readonly name:'C0'|'L0';readonly value:number;readonly range:number};
 /** +-1 means that the data only sees the sum of delay and C0 / L0. */
 readonly correlation:number;
 readonly separable:boolean;
}
interface Parameter{readonly key:string;readonly step:number}
const dot=(a:readonly number[],b:readonly number[])=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s;};
/** Offset loss and polynomial steps are scaled so that each moves the reflection by a similar amount. */
function parameters(kind:'open'|'short',order:number,z:number,maxHz:number):Parameter[]{
 const letter=kind==='open'?'C':'L',unit=kind==='open'?1e-14/z:1e-14*z;
 return [{key:'delayPs',step:.01},{key:'lossGohmPerS',step:.01},...Array.from({length:order+1},(_,k)=>({key:letter+k,step:unit/maxHz**k}))];
}
const moved=(n:NetworkView,m:KitModel,deltas:readonly {key:string;delta:number}[])=>{
 const offset={...m.offset},coefficients={...m.parametersSI};
 for(const {key,delta} of deltas){
  if(key==='delayPs'||key==='lossGohmPerS')offset[key]=Math.max(0,offset[key]+delta);
  else coefficients[key]+=delta;
 }
 return evaluateKitModel(n,m.kind,offset,coefficients,m.minHz,m.maxHz,m.maxAllowedError);
};
function jacobian(n:NetworkView,m:KitModel,list:readonly Parameter[]):number[][]{
 return list.map(({key,step})=>{const a=moved(n,m,[{key,delta:step}]);
  return a.rows.flatMap((r,i)=>{const u=r.modeled[0],v=m.rows[i].modeled[0];return [u.re-v.re,u.im-v.im];});});
}
/** Solve (A + damping*diag A) x = b by Gaussian elimination with pivoting. */
function solveDamped(A:readonly (readonly number[])[],b:readonly number[],damping:number):number[]|null{
 const n=b.length,m=A.map((r,i)=>[...r.map((v,j)=>i===j?v*(1+damping):v),b[i]]);
 for(let j=0;j<n;j++){
  let p=j;for(let i=j+1;i<n;i++)if(Math.abs(m[i][j])>Math.abs(m[p][j]))p=i;
  [m[p],m[j]]=[m[j],m[p]];if(!(Math.abs(m[j][j])>0))return null;
  for(let i=0;i<n;i++)if(i!==j){const q=m[i][j]/m[j][j];for(let k=j;k<=n;k++)m[i][k]-=q*m[j][k];}
 }
 const x=m.map((r,i)=>r[n]/r[i]);return x.every(Number.isFinite)?x:null;
}
/** Damped least squares on the complex reflection itself, with the offset impedance held at
 * the reference. Unlike a search that minimizes the largest error, it is unbiased by noise. */
export function refineReflectionLeastSquares(n:NetworkView,kind:'open'|'short',order:number,delayHintPs:number,min:number,max:number,limit:number):KitModel|null{
 if(!Number.isInteger(order)||order<0||order>3||!Number.isFinite(delayHintPs)||delayHintPs<0)throw Error('Invalid least-squares start');
 const z=n.z0[0].re,letter=kind==='open'?'C':'L',zero=Object.fromEntries([0,1,2,3].map(k=>[letter+k,0]));
 let best:KitModel|null=null;
 for(const share of [1,.7,.35]){
  // The phase left over by a shorter line starts out as end capacitance or inductance.
  const delayPs=delayHintPs*share,rest=(delayHintPs-delayPs)*1e-12;
  let m=evaluateKitModel(n,kind,{delayPs,lossGohmPerS:1,offsetZ0:z},{...zero,[letter+0]:kind==='open'?rest/z:rest*z},min,max,limit),damping=1e-3;
  const list=parameters(kind,order,z,m.maxHz);
  for(let turn=0;turn<40&&damping<1e8;turn++){
   const J=jacobian(n,m,list),r=m.rows.flatMap(q=>[q.observed[0].re-q.modeled[0].re,q.observed[0].im-q.modeled[0].im]);
   const A=J.map(u=>J.map(v=>dot(u,v))),b=J.map(u=>dot(u,r));let next:KitModel|null=null;
   while(!next&&damping<1e8){
    const x=solveDamped(A,b,damping);
    if(x)try{const q=moved(n,m,list.map((p,i)=>({key:p.key,delta:x[i]*p.step})));if(q.rmsError<m.rmsError)next=q;}catch{/* outside the model range: shorten the step */}
    if(!next)damping*=8;
   }
   if(!next)break;
   const gain=1-next.rmsError/m.rmsError;m=next;damping=Math.max(1e-12,damping/20);
   if(gain<1e-9||m.rmsError<1e-13)break;
  }
  if(!best||m.rmsError<best.rmsError)best=m;
 }
 return best;
}
/** Reflection phase at low frequency is -2w(delay + C0*Z0) or -2w(delay + L0/Z0): a line and a
 * small end capacitance look alike. Report how far both could move together unnoticed. */
export function kitIdentifiability(n:NetworkView,fit:KitModel,order=3,relativeLimit=.1,repeatability=ASSUMED_REPEATABILITY):KitIdentifiability|null{
 const {kind,offset,parametersSI,maxHz,referenceZ0:z}=fit;
 if(kind!=='open'&&kind!=='short'||offset.delayPs<=0)return null;
 if(!(relativeLimit>0&&relativeLimit<1)||!(repeatability>=0&&repeatability<1))throw Error('Invalid identifiability limit');
 const name=(kind==='open'?'C0':'L0') as 'C0'|'L0',list=parameters(kind,order,z,maxHz),J=jacobian(n,fit,list),count=J[0].length;
 if(count<=list.length)return null;
 // Remove what the other parameters can imitate; the rest is what the data can tell apart.
 const basis:number[][]=[];
 const project=(v:readonly number[])=>{let w=[...v];for(let pass=0;pass<2;pass++)for(const q of basis){const h=dot(q,w);w=w.map((x,i)=>x-h*q[i]);}return w;};
 list.forEach((p,i)=>{if(p.key==='delayPs'||p.key===name)return;const w=project(J[i]),norm=Math.sqrt(dot(w,w));if(norm>1e-9*Math.sqrt(dot(J[i],J[i])))basis.push(w.map(x=>x/norm));});
 const di=list.findIndex(p=>p.key==='delayPs'),ci=list.findIndex(p=>p.key===name),u=project(J[di]),v=project(J[ci]),uu=dot(u,u),vv=dot(v,v),uv=dot(u,v),det=uu*vv-uv*uv;
 const random=2*fit.rmsError*Math.sqrt(count/2/(count-list.length)),systematic=repeatability*Math.sqrt(count/2),size=Math.hypot(random,systematic);
 const resolved=det>1e-18*uu*vv,delayRangePs=resolved?size*Math.sqrt(vv/det)*list[di].step:Infinity,range=resolved?size*Math.sqrt(uu/det)*list[ci].step:Infinity,value=parametersSI[name];
 return {delayRangePs,leading:{name,value,range},correlation:uu*vv>0?-uv/Math.sqrt(uu*vv):-1,separable:delayRangePs<=relativeLimit*offset.delayPs&&range<=relativeLimit*Math.abs(value)};
}
