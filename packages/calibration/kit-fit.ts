import type {NetworkView} from '../model/network';
import {type Complex,add,sub,mul,div,scale,magnitude} from '../rf-core/complex';
const c=(re:number,im=0):Complex=>({re,im}),one=c(1);
export interface KitOffset {delayPs:number;lossGohmPerS:number;offsetZ0:number}
export type KitKind='open'|'short'|'load'|'thru';
function sqrt(z:Complex):Complex{const m=magnitude(z),re=Math.sqrt(Math.max(0,(m+z.re)/2));return c(re,re===0?Math.sqrt(Math.max(0,(m-z.re)/2))*(z.im<0?-1:1):z.im/(2*re));}
function validate(o:KitOffset){if(![o.delayPs,o.lossGohmPerS,o.offsetZ0].every(Number.isFinite)||o.delayPs<0||o.lossGohmPerS<0||o.offsetZ0<=0||o.delayPs===0&&o.lossGohmPerS!==0)throw Error('Invalid Offset Delay / Loss / Z0');}
/** Keysight AN 1287-11 integrated RLCG model, not constant dB.
 * R=loss*delay*sqrt(f/1GHz), L=delay*Zoff+R/omega, C=delay/Zoff, G=0. */
export function kitLine(f:number,o:KitOffset,z:number):Complex[]{
 validate(o);if(!Number.isFinite(f)||f<=0||!Number.isFinite(z)||z<=0)throw Error('Positive frequency and Z0 required');
 if(o.delayPs===0)return [c(0),one,one,c(0)];
 const w=2*Math.PI*f,t=o.delayPs*1e-12,R=o.lossGohmPerS*1e9*t*Math.sqrt(f/1e9),series=c(R,w*t*o.offsetZ0+R),shunt=c(0,w*t/o.offsetZ0);
 const g=sqrt(mul(series,shunt)),zc=sqrt(div(series,shunt)),e=scale(c(Math.cos(g.im),-Math.sin(g.im)),Math.exp(-g.re)),e2=mul(e,e),rho=div(sub(zc,c(z)),add(zc,c(z))),rho2=mul(rho,rho),den=sub(one,mul(rho2,e2));
 if(magnitude(den)<1e-12)throw Error('Offset line singular');
 const refl=div(mul(rho,sub(one,e2)),den),trans=div(mul(sub(one,rho2),e),den);return [refl,trans,trans,refl];
}
function terminal(g:Complex,line:Complex[]){const d=sub(g,line[0]),den=add(mul(line[1],line[2]),mul(line[3],d));if(magnitude(den)<1e-14)throw Error('Offset removal ill-conditioned');return div(d,den);}
function embed(g:Complex,line:Complex[]){const den=sub(one,mul(line[3],g));if(magnitude(den)<1e-14)throw Error('Offset model singular');return add(line[0],div(mul(mul(line[1],line[2]),g),den));}
type Sample={f:number;s:Complex[]};
function read(n:NetworkView,p:number,min:number,max:number){const z=n.z0[0]?.re,N=n.freqHz.length;if(n.ports!==p||n.waveDef!=='power'||n.z0.length!==p||!Number.isFinite(z)||z<=0||n.z0.some(v=>v.re!==z||v.im!==0)||!N||N>50000||n.data.length!==2*N*p*p||n.mask.length!==N*p*p||!Number.isFinite(min)||!Number.isFinite(max)||min<0||max<min)throw Error('Invalid fit input / range / Z0');
 const out:Sample[]=[];let prev=-Infinity;for(let i=0;i<N;i++){const f=n.freqHz.at(i)!;if(!Number.isFinite(f)||f<=prev||f<0)throw Error('Invalid frequency grid');prev=f;if(f<min||f>max||f===0)continue;const s=[];for(let j=0;j<p*p;j++){const k=i*p*p+j,re=n.data.at(2*k)!,im=n.data.at(2*k+1)!;if(!n.mask.at(k)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('Invalid sample within fit range');s.push(c(re,im));}out.push({f,s});}if(out.length<4)throw Error('At least four positive frequency samples required');return {z,out};}
/** Centered/scaled, reorthogonalized QR. Return Hz-based SI coefficients. */
function polyfit(f:number[],y:number[],order:number):number[]{
 const center=(f[0]+f[f.length-1])/2,span=(f[f.length-1]-f[0])/2;if(!(span>0))throw Error('Frequency span is zero');
 const x=f.map(v=>(v-center)/span),q:number[][]=[],r=Array.from({length:order+1},()=>Array(order+1).fill(0)),dot=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+v*b[i],0);
 for(let j=0;j<=order;j++){let v=x.map(t=>t**j);for(let pass=0;pass<2;pass++)for(let i=0;i<j;i++){const d=dot(q[i],v);r[i][j]+=d;v=v.map((t,k)=>t-d*q[i][k]);}const norm=Math.sqrt(dot(v,v));if(norm<1e-10*Math.sqrt(x.length))throw Error('Polynomial fit rank deficient');r[j][j]=norm;q.push(v.map(t=>t/norm));}
 const a=q.map(v=>dot(v,y));for(let i=order;i>=0;i--){for(let j=i+1;j<=order;j++)a[i]-=r[i][j]*a[j];a[i]/=r[i][i];}
 const result=[0,0,0,0],choose=[[1],[1,1],[1,2,1],[1,3,3,1]];for(let j=0;j<=order;j++)for(let k=0;k<=j;k++)result[k]+=a[j]*choose[j][k]*(-center/span)**(j-k)/span**k;if(!result.every(Number.isFinite))throw Error('Nonfinite polynomial');return result;
}
const evalPoly=(a:number[],f:number)=>a.reduceRight((s,v)=>s*f+v,0);
function report(kind:KitKind,offset:KitOffset,z:number,data:Sample[],parametersSI:Record<string,number>,model:(f:number)=>Complex[],limit:number){
 let maxError=0,sum=0,count=0;const rows=data.map(q=>{const modeled=model(q.f);for(let j=0;j<q.s.length;j++){const e=magnitude(sub(q.s[j],modeled[j]));maxError=Math.max(maxError,e);sum+=e*e;count++;}return {frequencyHz:q.f,observed:q.s,modeled};});
 return {kind,offset,referenceZ0:z,minHz:data[0].f,maxHz:data[data.length-1].f,points:data.length,parametersSI,maxError,rmsError:Math.sqrt(sum/count),accepted:maxError<=limit,maxAllowedError:limit,rows};
}
function limitCheck(limit:number){if(!Number.isFinite(limit)||limit<=0||limit>=1)throw Error('Invalid fit tolerance');}
/** Fixed, explicit offsets: do not infer delay and parasitics jointly from one S1P. */
export function fitReflectionKit(n:NetworkView,kind:'open'|'short'|'load',o:KitOffset,order:number,min:number,max:number,limit:number){
 validate(o);limitCheck(limit);if(!Number.isInteger(order)||order<0||order>3)throw Error('Invalid polynomial order');
 const {z,out}=read(n,1,min,max),f=out.map(q=>q.f),g=out.map(q=>terminal(q.s[0],kitLine(q.f,o,z)));
 if(kind==='load'){const Z=g.map(v=>div(scale(add(one,v),z),sub(one,v))),R=Z.reduce((a,b)=>a+b.re,0)/f.length,X=Z.reduce((a,b)=>a+b.im,0)/f.length;if(R<0)throw Error('Nonpassive fitted Load');return report(kind,o,z,out,{loadRealOhm:R,loadImagOhm:X},hz=>[embed(div(c(R-z,X),c(R+z,X)),kitLine(hz,o,z))],limit);}
 const y=g.map((v,i)=>kind==='open'?div(sub(one,v),scale(add(one,v),z)).im/(2*Math.PI*f[i]):div(scale(add(one,v),z),sub(one,v)).im/(2*Math.PI*f[i])),a=polyfit(f,y,order),prefix=kind==='open'?'C':'L';
 return report(kind,o,z,out,Object.fromEntries(a.map((v,i)=>[prefix+i,v])),hz=>{const v=evalPoly(a,hz),q=kind==='open'?c(0,2*Math.PI*hz*v*z):c(0,2*Math.PI*hz*v/z);return [embed(kind==='open'?div(sub(one,q),add(one,q)):div(sub(q,one),add(q,one)),kitLine(hz,o,z))];},limit);
}
/** Local bounded-search fit on up to 256 samples; validate ALL selected points.
 * Initial delay must be near physical phase branch; no global optimum claim. */
export function fitThruKit(n:NetworkView,seed:KitOffset,min:number,max:number,limit:number){
 validate(seed);limitCheck(limit);const {z,out}=read(n,2,min,max),m=Math.min(256,out.length),samples=Array.from({length:m},(_,i)=>out[Math.round(i*(out.length-1)/(m-1))]);
 const score=(o:KitOffset)=>{try{return samples.reduce((sum,q)=>sum+kitLine(q.f,o,z).reduce((a,v,j)=>a+magnitude(sub(v,q.s[j]))**2,0),0);}catch{return Infinity;}};
 let a=[seed.delayPs,seed.lossGohmPerS,seed.offsetZ0],step=[Math.max(.01,seed.delayPs*.2),Math.max(.01,seed.lossGohmPerS*.5),Math.max(.1,seed.offsetZ0*.1)];const offset=(v:number[]):KitOffset=>({delayPs:v[0],lossGohmPerS:v[1],offsetZ0:v[2]});let best=score(offset(a));
 for(let iter=0;iter<100;iter++){let improved=false;for(let j=0;j<3;j++)for(const sign of [-1,1]){const next=[...a];next[j]+=sign*step[j];if(next[0]<0||next[1]<0||next[2]<=0)continue;const s=score(offset(next));if(s<best){best=s;a=next;improved=true;}}if(!improved)step=step.map(v=>v*.5);if(Math.max(...step)<1e-7)break;}
 if(!Number.isFinite(best))throw Error('Thru fit failed');const o=offset(a);return report('thru',o,z,out,{},hz=>kitLine(hz,o,z),limit);
}
export function calibrationPlan(ports:2|4){if(ports!==2&&ports!==4)throw Error('Use 2-port or 4-port VNA');const reflections=Array.from({length:ports},(_,i)=>({port:i+1,standards:['Open','Short','Load']})),pairs=[];for(let a=1;a<=ports;a++)for(let b=a+1;b<=ports;b++)pairs.push([a,b]);return {ports,reflections,pairs,scope:'measurement planning only; not full multiport error correction'};}
