import type {Network} from '../model/network';
import type {NetworkView} from '../model/network';
import {type Complex,add,sub,mul,div,scale,magnitude} from '../rf-core/complex';
const c=(re:number,im=0):Complex=>({re,im}),one=c(1);
export interface KitOffset {delayPs:number;lossGohmPerS:number;offsetZ0:number}
export type KitKind='open'|'short'|'load'|'thru';
function sqrt(z:Complex):Complex{
 const m=magnitude(z);if(m===0)return c(0);
 if(z.re>=0){const re=Math.sqrt((m+z.re)/2);return c(re,z.im/(2*re));}
 const im=Math.sqrt((m-z.re)/2)*(z.im<0?-1:1);return c(z.im===0?0:z.im/(2*im),im);
}
function validate(o:KitOffset){if(![o.delayPs,o.lossGohmPerS,o.offsetZ0].every(Number.isFinite)||o.delayPs<0||o.lossGohmPerS<0||o.offsetZ0<=0)throw Error('Invalid Offset Delay / Loss / Z0');}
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
function preparePolyfit(f:number[],order:number){
 const center=(f[0]+f[f.length-1])/2,span=(f[f.length-1]-f[0])/2;if(!(span>0))throw Error('Frequency span is zero');
 const x=f.map(v=>(v-center)/span),q:number[][]=[],r=Array.from({length:order+1},()=>Array(order+1).fill(0)),dot=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+v*b[i],0);
 for(let j=0;j<=order;j++){let v=x.map(t=>t**j);for(let pass=0;pass<2;pass++)for(let i=0;i<j;i++){const d=dot(q[i],v);r[i][j]+=d;v=v.map((t,k)=>t-d*q[i][k]);}const norm=Math.sqrt(dot(v,v));if(norm<1e-10*Math.sqrt(x.length))throw Error('Polynomial fit rank deficient');r[j][j]=norm;q.push(v.map(t=>t/norm));}
 return (y:number[]):number[]=>{
 const a=q.map(v=>dot(v,y));for(let i=order;i>=0;i--){for(let j=i+1;j<=order;j++)a[i]-=r[i][j]*a[j];a[i]/=r[i][i];}
 const result=[0,0,0,0],choose=[[1],[1,1],[1,2,1],[1,3,3,1]];for(let j=0;j<=order;j++)for(let k=0;k<=j;k++)result[k]+=a[j]*choose[j][k]*(-center/span)**(j-k)/span**k;if(!result.every(Number.isFinite))throw Error('Nonfinite polynomial');return result;
 };
}
const evalPoly=(a:number[],f:number)=>a.reduceRight((s,v)=>s*f+v,0);
function report(kind:KitKind,offset:KitOffset,z:number,data:Sample[],parametersSI:Record<string,number>,model:(f:number,index:number)=>Complex[],limit:number,includeRows=true){
 let maxError=0,sum=0,count=0;const rows:{frequencyHz:number;observed:Complex[];modeled:Complex[]}[]=[];for(let i=0;i<data.length;i++){const q=data[i],modeled=model(q.f,i);for(let j=0;j<q.s.length;j++){const e=magnitude(sub(q.s[j],modeled[j]));maxError=Math.max(maxError,e);sum+=e*e;count++;}if(includeRows)rows.push({frequencyHz:q.f,observed:q.s.map(v=>({...v})),modeled:modeled.map(v=>({...v}))});}
 return {kind,offset,referenceZ0:z,minHz:data[0].f,maxHz:data[data.length-1].f,points:data.length,parametersSI,maxError,rmsError:Math.sqrt(sum/count),accepted:maxError<=limit,maxAllowedError:limit,rows};
}
function limitCheck(limit:number){if(!Number.isFinite(limit)||limit<=0||limit>=1)throw Error('Invalid fit tolerance');}
/** Fixed, explicit offsets: do not infer delay and parasitics jointly from one S1P. */
export function fitReflectionKit(n:NetworkView,kind:'open'|'short'|'load',o:KitOffset,order:number,min:number,max:number,limit:number,includeRows=true){
 return prepareReflectionKit(n,kind,order,min,max,limit)(o,includeRows);
}
/** Caller-scoped immutable grid and QR basis, reused for candidate offsets.
 * Every candidate still computes the full complex model and residuals. */
export function prepareReflectionKit(n:NetworkView,kind:'open'|'short'|'load',order:number,min:number,max:number,limit:number){
 limitCheck(limit);if(!['open','short','load'].includes(kind)||!Number.isInteger(order)||order<0||order>3)throw Error('Invalid reflection model / polynomial order');
 const {z,out}=read(n,1,min,max),f=out.map(q=>q.f),fit=kind==='load'?undefined:preparePolyfit(f,order);
 return (o:KitOffset,includeRows=true)=>{
 validate(o);const lines=out.map(q=>kitLine(q.f,o,z)),g=out.map((q,i)=>terminal(q.s[0],lines[i]));
 if(kind==='load'){const Z=g.map(v=>div(scale(add(one,v),z),sub(one,v))),R=Z.reduce((a,b)=>a+b.re,0)/f.length,X=Z.reduce((a,b)=>a+b.im,0)/f.length;if(R<0)throw Error('Nonpassive fitted Load');return report(kind,o,z,out,{loadRealOhm:R,loadImagOhm:X},(_hz,i)=>[embed(div(c(R-z,X),c(R+z,X)),lines[i])],limit,includeRows);}
 const y=g.map((v,i)=>kind==='open'?div(sub(one,v),scale(add(one,v),z)).im/(2*Math.PI*f[i]):div(scale(add(one,v),z),sub(one,v)).im/(2*Math.PI*f[i])),a=fit!(y),prefix=kind==='open'?'C':'L';
 return report(kind,o,z,out,Object.fromEntries(a.map((v,i)=>[prefix+i,v])),(hz,i)=>{const v=evalPoly(a,hz),q=kind==='open'?c(0,2*Math.PI*hz*v*z):c(0,2*Math.PI*hz*v/z);return [embed(kind==='open'?div(sub(one,q),add(one,q)):div(sub(q,one),add(q,one)),lines[i])];},limit,includeRows);
 };
}
/** Local damped least-squares fit on up to 256 samples; validate ALL selected points.
 * Initial delay must be near physical phase branch; no global optimum claim. */
export const KIT_THRU_FIT_VERSION=2;
export function fitThruKit(n:NetworkView,seed:KitOffset,min:number,max:number,limit:number){
 validate(seed);limitCheck(limit);const {z,out}=read(n,2,min,max),m=Math.min(256,out.length),samples=Array.from({length:m},(_,i)=>out[Math.round(i*(out.length-1)/(m-1))]);
 // Normalize the variables, finite-difference Jacobian and damped
 // least-squares solve. Trial steps are accepted only on lower objective.
 const scales=[Math.max(1,seed.delayPs),Math.max(1,seed.lossGohmPerS),seed.offsetZ0];
 const offset=(v:number[]):KitOffset=>({delayPs:v[0]*scales[0],lossGohmPerS:v[1]*scales[1],offsetZ0:v[2]*scales[2]});
 const residual=(a:number[])=>{const o=offset(a);const v:number[]=[];for(const q of samples){const model=kitLine(q.f,o,z);for(let j=0;j<4;j++){v.push(model[j].re-q.s[j].re,model[j].im-q.s[j].im);}}return v;};
 const score=(v:number[])=>v.reduce((sum,x)=>sum+x*x,0);
 const project=(a:number[])=>[Math.max(0,a[0]),Math.max(0,a[1]),Math.max(1e-6,a[2])];
 const solve=(A:number[][],b:number[])=>{const m=A.map((row,i)=>[...row,b[i]]);for(let j=0;j<3;j++){let p=j;for(let i=j+1;i<3;i++)if(Math.abs(m[i][j])>Math.abs(m[p][j]))p=i;[m[p],m[j]]=[m[j],m[p]];if(Math.abs(m[j][j])<1e-30)throw Error('Fit Jacobian rank deficient');const d=m[j][j];for(let k=j;k<4;k++)m[j][k]/=d;for(let i=0;i<3;i++)if(i!==j){const q=m[i][j];for(let k=j;k<4;k++)m[i][k]-=q*m[j][k];}}return m.map(row=>row[3]);};
 let a=[seed.delayPs/scales[0],seed.lossGohmPerS/scales[1],1],v=residual(a),best=score(v),lambda=1e-3;
 // A zero-delay seed has no loss sensitivity. A phase-slope seed is
 // evaluated as an alternative, without replacing the user's branch guess.
 let sx=0,sy=0,sxx=0,sxy=0,previous=0,unwrapped=0;
 for(let i=0;i<samples.length;i++){const q=samples[i],phase=Math.atan2(q.s[2].im,q.s[2].re);if(i===0)unwrapped=phase;else{let d=phase-previous;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;unwrapped+=d;}previous=phase;const x=q.f/1e9;sx+=x;sy+=unwrapped;sxx+=x*x;sxy+=x*unwrapped;}
 const den=samples.length*sxx-sx*sx,delay=-(samples.length*sxy-sx*sy)/den/(2*Math.PI)*1000;
 if(Number.isFinite(delay)&&delay>=0){const alt=project([delay/scales[0],a[1],a[2]]);try{const u=residual(alt),b=score(u);if(b<best){a=alt;v=u;best=b;}}catch{/* retain explicit seed */}}
 for(let iter=0;iter<60&&best>1e-25;iter++){
  const J:number[][]=[];for(let j=0;j<3;j++){const plus=[...a],minus=[...a],h=1e-5*Math.max(1,Math.abs(a[j]));plus[j]+=h;minus[j]-=h;const p=project(plus),m=project(minus),u=residual(p),w=residual(m),dx=p[j]-m[j];J.push(u.map((x,i)=>(x-w[i])/dx));}
  const dot=(x:number[],y:number[])=>x.reduce((s,t,i)=>s+t*y[i],0),A=J.map(x=>J.map(y=>dot(x,y))),b=J.map(x=>-dot(x,v));
  for(let j=0;j<3;j++)A[j][j]+=lambda*Math.max(A[j][j],1e-12);
  let next:number[];try{const dx=solve(A,b);next=project(a.map((x,j)=>x+dx[j]));}catch{lambda*=10;continue;}
  try{const u=residual(next),s=score(u);if(s<best){const change=best-s;a=next;v=u;best=s;lambda=Math.max(1e-12,lambda/3);if(change<1e-18*Math.max(1,best))break;}else lambda*=10;}catch{lambda*=10;}
  if(lambda>1e12)break;
 }
 if(!Number.isFinite(best))throw Error('Thru fit failed');const o=offset(a);return report('thru',o,z,out,{},hz=>kitLine(hz,o,z),limit);
}
export function calibrationPlan(ports:2|4){if(ports!==2&&ports!==4)throw Error('Use 2-port or 4-port VNA');const reflections=Array.from({length:ports},(_,i)=>({port:i+1,standards:['Open','Short','Load']})),pairs=[];for(let a=1;a<=ports;a++)for(let b=a+1;b<=ports;b++)pairs.push([a,b]);return {ports,reflections,pairs,scope:'measurement planning only; not full multiport error correction'};}

/** PNA nominal standard-definition table, Keysight 85033D manual table A-4.
 * Coefficients remain SI internally. Display scale is not a unit conversion
 * for the RF model itself. Verify the actual firmware screen before entry. */
export function pnaEntryFields(q:ReturnType<typeof fitThruKit>){
 const scale:Record<string,{factor:number;unit:string}>={C0:{factor:1e-15,unit:'×10^-15 F'},C1:{factor:1e-27,unit:'×10^-27 F/Hz'},C2:{factor:1e-36,unit:'×10^-36 F/Hz²'},C3:{factor:1e-45,unit:'×10^-45 F/Hz³'},L0:{factor:1e-12,unit:'×10^-12 H'},L1:{factor:1e-24,unit:'×10^-24 H/Hz'},L2:{factor:1e-33,unit:'×10^-33 H/Hz²'},L3:{factor:1e-42,unit:'×10^-42 H/Hz³'},loadRealOhm:{factor:1,unit:'Ω'},loadImagOhm:{factor:1,unit:'Ω'}};
 return [...Object.entries(q.parametersSI).map(([field,si])=>({field,value:si/scale[field].factor,unit:scale[field].unit,si})),{field:'Offset Delay',value:q.offset.delayPs,unit:'ps',si:q.offset.delayPs*1e-12},{field:'Offset Loss',value:q.offset.lossGohmPerS,unit:'GΩ/s @ 1 GHz',si:q.offset.lossGohmPerS*1e9},{field:'Offset Z0',value:q.offset.offsetZ0,unit:'Ω',si:q.offset.offsetZ0},{field:'Min Frequency',value:q.minHz/1e9,unit:'GHz',si:q.minHz},{field:'Max Frequency',value:q.maxHz/1e9,unit:'GHz',si:q.maxHz}];
}

/** Model reconstruction on the exact fitted grid; separate derived source. */
export function kitModelNetwork(q:ReturnType<typeof fitThruKit>):Network{
 const p=q.kind==='thru'?2:1,n=q.rows.length,freqHz=new Float64Array(n),data=new Float64Array(n*p*p*2),mask=new Uint8Array(n*p*p).fill(1);
 if(!n||n!==q.points)throw Error('Invalid fit rows');
 for(let i=0;i<n;i++){const row=q.rows[i];if(row.modeled.length!==p*p||!Number.isFinite(row.frequencyHz)||(i&&row.frequencyHz<=freqHz[i-1]))throw Error('Invalid model grid');freqHz[i]=row.frequencyHz;for(let j=0;j<p*p;j++){const v=row.modeled[j];if(!Number.isFinite(v.re)||!Number.isFinite(v.im))throw Error('Invalid model sample');data[(i*p*p+j)*2]=v.re;data[(i*p*p+j)*2+1]=v.im;}}
 return {ports:p,waveDef:'power',freqHz,data,mask,z0:Array.from({length:p},()=>({re:q.referenceZ0,im:0})),sourceId:''};
}

/** Published offset + termination model of one calibration standard at one frequency. */
export function standardResponse(kind:KitKind,o:KitOffset,p:Readonly<Record<string,number>>,hz:number,z:number):Complex[]{
 const line=hz===0?[c(0),one,one,c(0)]:kitLine(hz,o,z);if(kind==='thru')return line;
 if(kind==='load'){const R=p.loadRealOhm,X=p.loadImagOhm;return [embed(div(c(R-z,X),c(R+z,X)),line)];}
 const v=evalPoly((kind==='open'?['C0','C1','C2','C3']:['L0','L1','L2','L3']).map(k=>p[k]??0),hz),q=kind==='open'?c(0,2*Math.PI*hz*v*z):c(0,2*Math.PI*hz*v/z);
 return [embed(kind==='open'?div(sub(one,q),add(one,q)):div(sub(q,one),add(q,one)),line)];
}

/** Re-evaluate saved model parameters against the original known standard.
 * No optimizer, no trust in exported acceptance or residual fields. */
export function evaluateKitModel(n:NetworkView,kind:KitKind,o:KitOffset,parametersSI:Record<string,number>,min:number,max:number,limit:number){
 validate(o);limitCheck(limit);if(!['open','short','load','thru'].includes(kind))throw Error('Invalid standard kind');
 const names=kind==='open'?['C0','C1','C2','C3']:kind==='short'?['L0','L1','L2','L3']:kind==='load'?['loadRealOhm','loadImagOhm']:[];
 if(Object.keys(parametersSI).length!==names.length||names.some(k=>!Object.prototype.hasOwnProperty.call(parametersSI,k)||!Number.isFinite(parametersSI[k])))throw Error('Invalid saved model coefficients');
 const {z,out}=read(n,kind==='thru'?2:1,min,max),p=Object.fromEntries(names.map(k=>[k,parametersSI[k]]));
 if(kind==='load'&&p.loadRealOhm<0)throw Error('Nonpassive Load');
 return report(kind,{...o},z,out,p,hz=>standardResponse(kind,o,p,hz,z),limit);
}

/** Import a locally computed mature-library fit as UNTRUSTED evidence.
 * Recompute the published model against the original characterized source,
 * compare exact grid and all RI samples, and never promote a refused report.
 * The optimizer metadata is attestation, not a signed calibration certificate. */
export function restoreMatureKitFit(n:NetworkView,raw:unknown){
 const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid mature fit report');return v as Record<string,unknown>;};
 const finite=(v:unknown):number=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('Nonfinite mature fit parameter');return v;};
 const q=object(raw),kind=q.kind as KitKind,minimax=q.engine==='scipy.optimize.minimize:SLSQP';
 if((q.engine!=='scipy.optimize.least_squares:trf'&&!minimax)||typeof q.scipy!=='string'||typeof q.skrf!=='string'||!['open','short','load','thru'].includes(kind)||typeof q.source_sha256!=='string'||!n.sourceId||q.source_sha256!==n.sourceId||!/^[a-f0-9]{64}$/.test(q.source_sha256))throw Error('Mature fit source hash or engine mismatch');
 const joint=q.offset_fit_mode==='bounded-joint';
 if(q.offset_fit_mode!==undefined&&!['fixed','thru','bounded-joint'].includes(q.offset_fit_mode as string)||joint&&kind==='thru')throw Error('Invalid mature fit offset mode');
 for(const k of ['characterization_evidence','reference_plane_evidence',...(kind==='thru'?[]:[joint?'reflection_offset_fit_evidence':'fixed_offset_evidence'])]){const v=q[k];if(typeof v!=='string'||!v.trim()||v.length>500||/[\x00-\x1f]/.test(v))throw Error('Missing characterization evidence');}
 const off=object(q.offset),offset={delayPs:finite(off.delayPs),lossGohmPerS:finite(off.lossGohmPerS),offsetZ0:finite(off.offsetZ0)},params=Object.fromEntries(Object.entries(object(q.parametersSI)).map(([k,v])=>[k,finite(v)])),settings=object(q.settings);
 let freeCount=0;
 if(joint){const fit=object(settings.reflection_offset_fit),bounds=fit.bounds,initial=settings.initial_offset,actual=[offset.delayPs,offset.lossGohmPerS,offset.offsetZ0];if(!Array.isArray(bounds)||bounds.length!==2||!bounds.every(r=>Array.isArray(r)&&r.length===3)||!Array.isArray(initial)||initial.length!==3||fit.bounds_evidence!==q.reflection_offset_fit_evidence)throw Error('Missing joint offset bounds evidence');
  const lo:number[]=bounds[0].map(finite),hi:number[]=bounds[1].map(finite);for(let i=0;i<3;i++){const start=finite(initial[i]);if(lo[i]>hi[i]||start<lo[i]||start>hi[i]||actual[i]<lo[i]-1e-10||actual[i]>hi[i]+1e-10)throw Error('Joint fitted offset outside declared bounds');if(lo[i]<hi[i])freeCount++;else if(actual[i]!==lo[i])throw Error('Fixed offset parameter changed');}if(!freeCount||lo[0]<0||lo[1]<0||lo[2]<=0)throw Error('Invalid joint offset bounds');}
 // All solver modes must preserve their declared fixed parameters and
 // physical bounds. These metadata checks do not certify measurement truth.
 const actualOffset=[offset.delayPs,offset.lossGohmPerS,offset.offsetZ0];
 if(!joint){
  const initial=settings.initial_offset;
  if(!Array.isArray(initial)||initial.length!==3)throw Error('Missing declared initial offset');
  const start=initial.map(finite);
  if(start[0]<0||start[1]<0||start[2]<=0)throw Error('Invalid declared initial offset');
  if(kind==='thru'){
   const bounds=settings.thru_bounds;
   if(!Array.isArray(bounds)||bounds.length!==2||!bounds.every(r=>Array.isArray(r)&&r.length===3))throw Error('Missing Thru offset bounds');
   const lo:number[]=bounds[0].map(finite),hi:number[]=bounds[1].map(finite);
   if(lo[0]<0||lo[1]<0||lo[2]<=0||lo.some((v,i)=>v>=hi[i]||start[i]<v||start[i]>hi[i]||actualOffset[i]<v-1e-10||actualOffset[i]>hi[i]+1e-10))throw Error('Thru fitted offset outside declared bounds');
  }else if(start.some((v,i)=>v!==actualOffset[i]))throw Error('Fixed offset parameter changed');
 }
 const band=settings.band_hz;if(!Array.isArray(band)||band.length!==2)throw Error('Missing requested fit band');const min=finite(band[0]),max=finite(band[1]),limit=finite(q.maxAllowedError);
 const result=evaluateKitModel(n,kind,offset,params,min,max,limit);
 if(result.referenceZ0!==finite(q.referenceZ0)||result.minHz!==finite(q.minHz)||result.maxHz!==finite(q.maxHz)||result.points!==finite(q.points))throw Error('Mature fit grid/reference mismatch');
 const freq=q.frequency_Hz,indices=q.original_indices,observed=q.observed_ri,modeled=q.modeled_ri;
 if(![freq,indices,observed,modeled].every(v=>Array.isArray(v)&&v.length===result.points))throw Error('Mature fit array size mismatch');
 const f=freq as unknown[],ix=indices as unknown[],obs=observed as unknown[],mod=modeled as unknown[],p=kind==='thru'?2:1;
 const expectedIndices:number[]=[];for(let i=0;i<n.freqHz.length;i++){const hz=n.freqHz.at(i)!;if(hz>0&&hz>=min&&hz<=max)expectedIndices.push(i);}
 const partition=q.partition_policy??'interleaved-two-way',three=partition==='interleaved-three-way';
 if(partition!=='interleaved-two-way'&&!three||three&&result.points<12)throw Error('Invalid mature fit partition policy');
 const automatic=q.automatic_status!==undefined||q.candidate_fit_accepted!==undefined||q.workflow_status!==undefined;
 if(automatic&&(q.automatic_status!=='EXPLORATORY_ONLY'||q.accepted!==false||q.physical_parameter_status!=='NOT_INDEPENDENTLY_VALIDATED'||typeof q.candidate_fit_accepted!=='boolean'||!three||limit!==.01))throw Error('Invalid exploratory automatic fit report');
 if(automatic){
  const requested=q.automatic_requested_band_hz;
  let lower=0,upper=Infinity;
  if(requested!==undefined&&requested!==null){
   if(!Array.isArray(requested)||requested.length!==2)throw Error('Invalid automatic requested band');
   lower=finite(requested[0]);upper=finite(requested[1]);
   if(lower>=upper||lower<n.freqHz.at(0)!||upper>n.freqHz.at(n.freqHz.length-1)!)throw Error('Automatic requested band outside original source');
  }
  const exact:number[]=[];for(let i=0;i<n.freqHz.length;i++){const hz=n.freqHz.at(i)!;if(hz>0&&hz>=lower&&hz<=upper)exact.push(i);}
  if(exact.length!==expectedIndices.length||exact.some((i,k)=>i!==expectedIndices[k]))throw Error('Automatic requested band coverage mismatch');
 }
 let maxModelDelta=0,trainMax=0,holdoutMax=0,selectionMax=0;
 const read=(a:unknown,i:number,j:number):Complex=>{if(!Array.isArray(a)||a.length!==p||!Array.isArray(a[i])||a[i].length!==p||!Array.isArray(a[i][j])||a[i][j].length!==2)throw Error('Invalid mature fit matrix');return c(finite(a[i][j][0]),finite(a[i][j][1]));};
 for(let k=0;k<result.points;k++){
  const row=result.rows[k];if(finite(f[k])!==row.frequencyHz||finite(ix[k])!==expectedIndices[k])throw Error('Mature fit original index mismatch');
  for(let i=0;i<p;i++)for(let j=0;j<p;j++){const pos=i*p+j,actual=row.observed[pos],x=read(obs[k],i,j),y=read(mod[k],i,j),target=row.modeled[pos];
   // Same original bytes are SHA-checked; MA/DB parsing across mature
   // libraries can differ by roundoff. Compare parsed RI, not decimal strings.
   if(magnitude(sub(x,actual))>1e-12+1e-10*magnitude(actual))throw Error('Mature fit observed RI differs from original source');
   const delta=magnitude(sub(y,target));if(delta>1e-10+1e-8*magnitude(target))throw Error('Mature fit independent model reconstruction mismatch');
   maxModelDelta=Math.max(maxModelDelta,delta);const error=magnitude(sub(target,actual));if(k%(three?3:2)===0)trainMax=Math.max(trainMax,error);else if(three&&k%3===1)selectionMax=Math.max(selectionMax,error);else holdoutMax=Math.max(holdoutMax,error);
  }
 }
 const trainCount=Math.ceil(result.points/(three?3:2)),selectionCount=three?Math.floor((result.points+1)/3):0,holdCount=result.points-trainCount-selectionCount;
 if(Math.abs(result.maxError-finite(q.maxError))>1e-8||Math.abs(trainMax-finite(q.train_max))>1e-8||Math.abs(holdoutMax-finite(q.holdout_max))>1e-8||q.train_points!==trainCount||q.holdout_points!==holdCount||three&&(q.selection_points!==selectionCount||Math.abs(selectionMax-finite(q.selection_max))>1e-8))throw Error('Mature fit reported residual differs from reconstruction');
 const rank=finite(q.jacobian_rank),count=finite(q.parameter_count),rcond=finite(q.jacobian_rcond),singular=q.jacobian_singular_values;
 if(!Number.isInteger(rank)||!Number.isInteger(count)||count<1||count>4+freeCount||joint&&count!==freeCount+(kind==='load'?2:finite(settings.polynomial_order)+1)||rank<0||rank>count||rcond<0||rcond>1||!Array.isArray(singular)||singular.length!==count||singular.some(v=>finite(v)<0)||typeof q.accepted!=='boolean'||typeof q.solver_success!=='boolean')throw Error('Invalid mature solver diagnostics');
 const order=kind==='open'||kind==='short'?finite(settings.polynomial_order):0;
 if(!Number.isInteger(order)||order<0||order>3||count!==(kind==='thru'?3:freeCount+(kind==='load'?2:order+1)))throw Error('Mature fit parameter count mismatch');
 // Check the reported rank and reciprocal condition against singular
 // values; this is consistency, not a second Jacobian calculation.
 const spectrum=(singular as unknown[]).map(finite);
 if(spectrum.some((v,i)=>i>0&&v>spectrum[i-1]))throw Error('Mature fit singular values out of order');
 const expectedRcond=spectrum[0]>0?spectrum[count-1]/spectrum[0]:0;
 const threshold=spectrum[0]*Math.max(2*p*p*trainCount,count)*Number.EPSILON;
 const expectedRank=spectrum.filter(v=>v>threshold).length;
 if(rank!==expectedRank||Math.abs(rcond-expectedRcond)>1e-12*Math.max(expectedRcond,Number.EPSILON))throw Error('Mature fit Jacobian diagnostic mismatch');
 const rejectionReasons:string[]=[];
 if(!q.solver_success)rejectionReasons.push('solver-not-converged');
 if(rank!==count)rejectionReasons.push('rank-deficient');
 if(rcond<Math.sqrt(Number.EPSILON))rejectionReasons.push('ill-conditioned-scaled-jacobian');
 if(!result.accepted)rejectionReasons.push('complex-model-error-exceeds-tolerance');
 if(!q.accepted&&!rejectionReasons.length)rejectionReasons.push('source-report-refused');
 const objective=minimax?'minimax-training':'least-squares';
 if((q.fit_objective!==undefined&&q.fit_objective!==objective)||(settings.fit_objective!==undefined&&settings.fit_objective!==objective))throw Error('Mature fit objective mismatch');
 if(minimax){
  if(q.fit_objective!==objective||settings.fit_objective!==objective)throw Error('Missing minimax objective metadata');
  const d=object(q.minimax),initial=finite(d.initial_training_max),final=finite(d.final_training_max),epigraph=finite(d.epigraph),iterations=finite(d.iterations);
  if(initial<0||final<0||epigraph<0||!Number.isInteger(iterations)||iterations<0||typeof d.feasible!=='boolean'||typeof d.slsqp_success!=='boolean'||Math.abs(final-trainMax)>1e-8)throw Error('Invalid minimax training diagnostics');
  if(q.solver_success&&(!d.feasible||!d.slsqp_success||final>initial+1e-7*Math.max(1,initial)||(final/limit)**2>epigraph+1e-7*Math.max(1,epigraph)))throw Error('Minimax feasibility mismatch');
 }
 const numerical=q.solver_success&&rank===count&&rcond>=Math.sqrt(Number.EPSILON)&&result.accepted;
 if(automatic&&q.candidate_fit_accepted&&!numerical)throw Error('Automatic candidate acceptance conflicts with reconstructed model');
 const accepted=!automatic&&q.accepted&&numerical;
 return {report:{...result,accepted},evidence:{engine:q.engine,fitObjective:objective,minimax:q.minimax??null,scipy:q.scipy,skrf:q.skrf,sourceSha256:q.source_sha256,characterizationEvidence:q.characterization_evidence,referencePlaneEvidence:q.reference_plane_evidence,fixedOffsetEvidence:q.fixed_offset_evidence??null,reflectionOffsetFitEvidence:q.reflection_offset_fit_evidence??null,offsetFitMode:q.offset_fit_mode??'fixed',rank,count,rcond,rejectionReasons,trainMax,holdoutMax,selectionMax:three?selectionMax:null,partitionPolicy:partition,automaticCandidate:automatic,candidateFitAccepted:automatic?q.candidate_fit_accepted===true:null,maxModelDelta,scope:'Local solver report metadata is user supplied; original data and model revalidated; not physical qualification'}};
}

/** Any uniform reciprocal Thru line imposes S11=S22 and S12=S21.
 * Triangle inequality gives a rigorous lower bound on the maximum complex
 * residual, independent of the optimizer and line parameters. Use only
 * original measured points; never infer that a low bound proves fitability. */
export function uniformThruResidualBound(q:Pick<ReturnType<typeof fitThruKit>,'kind'|'rows'|'maxAllowedError'>){
 if(q.kind!=='thru'||!q.rows.length||!Number.isFinite(q.maxAllowedError)||q.maxAllowedError<=0)throw Error('Invalid uniform Thru diagnostic');
 let reflection={bound:0,frequencyHz:q.rows[0].frequencyHz},transmission={bound:0,frequencyHz:q.rows[0].frequencyHz},previous=-Infinity,impossiblePoints=0;
 for(const row of q.rows){
  if(!Number.isFinite(row.frequencyHz)||row.frequencyHz<=previous||row.observed.length!==4||row.observed.some(v=>!Number.isFinite(v.re)||!Number.isFinite(v.im)))throw Error('Invalid Thru diagnostic grid');
  previous=row.frequencyHz;const [s11,s12,s21,s22]=row.observed,r=magnitude(sub(s11,s22))/2,t=magnitude(sub(s12,s21))/2;
  if(!Number.isFinite(r)||!Number.isFinite(t))throw Error('Nonfinite Thru structural bound');
  if(r>reflection.bound)reflection={bound:r,frequencyHz:row.frequencyHz};
  if(t>transmission.bound)transmission={bound:t,frequencyHz:row.frequencyHz};
  if(Math.max(r,t)>q.maxAllowedError)impossiblePoints++;
 }
 const maximum=Math.max(reflection.bound,transmission.bound);
 return {reflection,transmission,maximum,impossiblePoints,totalPoints:q.rows.length,tolerance:q.maxAllowedError,modelIncompatible:maximum>q.maxAllowedError,scope:'uniform reciprocal line model only; lower bound is necessary, not sufficient for fit or calibration qualification'};
}

/** Contiguous runs of failing measured samples; never imply interpolated band edges. */
export function kitFailureBands(q:Pick<ReturnType<typeof fitThruKit>,'rows'|'maxAllowedError'>){
 if(!Number.isFinite(q.maxAllowedError)||q.maxAllowedError<=0||!q.rows.length)throw Error('Invalid fit diagnostics');
 const count=q.rows[0].observed.length;if(![1,4].includes(count))throw Error('Invalid fit matrix');const names=count===1?['S11']:['S11','S12','S21','S22'];
 const bands:{firstHz:number;lastHz:number;points:number;peakError:number;peakHz:number;element:string}[]=[];let current:typeof bands[number]|undefined,failed=0,previous=-Infinity;
 for(const row of q.rows){if(!Number.isFinite(row.frequencyHz)||row.frequencyHz<=previous||row.observed.length!==count||row.modeled.length!==count)throw Error('Invalid fit diagnostic grid');previous=row.frequencyHz;let peak=0,j=0;for(let i=0;i<count;i++){const e=magnitude(sub(row.observed[i],row.modeled[i]));if(!Number.isFinite(e))throw Error('Invalid model residual');if(e>peak){peak=e;j=i;}}if(peak<=q.maxAllowedError){current=undefined;continue;}failed++;if(!current){current={firstHz:row.frequencyHz,lastHz:row.frequencyHz,points:0,peakError:peak,peakHz:row.frequencyHz,element:names[j]};bands.push(current);}current.lastHz=row.frequencyHz;current.points++;if(peak>current.peakError){current.peakError=peak;current.peakHz=row.frequencyHz;current.element=names[j];}}
 return {bands,failed,passed:q.rows.length-failed,total:q.rows.length};
}

/** Evaluate a frozen model on a second characterized measurement, without
 * optimization, extrapolation or treating repeatability as traceable accuracy. */
export function verifyKitMeasurement(fitted:ReturnType<typeof fitThruKit>,fitSource:string,reference:NetworkView,tolerance:number,evidence:string){
 if(!fitSource||!reference.sourceId||fitSource===reference.sourceId)throw Error('Distinct measurement source required');
 if(typeof evidence!=='string'||!evidence.trim()||evidence.length>500||/[\x00-\x1f]/.test(evidence))throw Error('Matching standard and reference plane evidence required');
 if(reference.z0.some(v=>v.re!==fitted.referenceZ0||v.im!==0))throw Error('Reference impedance mismatch');
 const evaluated=evaluateKitModel(reference,fitted.kind,fitted.offset,fitted.parametersSI,fitted.minHz,fitted.maxHz,tolerance),coverage=evaluated.minHz===fitted.minHz&&evaluated.maxHz===fitted.maxHz;const grid=new Set(evaluated.rows.map(r=>r.frequencyHz)),matched=fitted.rows.filter(r=>grid.has(r.frequencyHz)).length,exactCoverage=coverage&&matched===fitted.rows.length;
 const originalGrid=new Set(fitted.rows.map(r=>r.frequencyHz));
 const originalRows=evaluated.rows.filter(r=>originalGrid.has(r.frequencyHz));
 const originalDiagnostics=originalRows.length?kitFailureBands({rows:originalRows,maxAllowedError:tolerance}):null;
 const diagnostics=kitFailureBands(evaluated);if(!Number.isFinite(evaluated.rmsError)||!Number.isFinite(evaluated.maxError))throw Error('Nonfinite model comparison');
 return {evaluated,diagnostics,originalDiagnostics,coverage,exactCoverage,matched,required:fitted.rows.length,accepted:exactCoverage&&evaluated.accepted,sourceId:reference.sourceId,evidence:evidence.trim(),qualification:'NOT_ESTABLISHED' as const};
}


/** Batch comparison of one frozen kit model against independently supplied
 * repeat measurements. Duplicate identities are a batch input error. A
 * rejected reference is retained in the output and prevents full acceptance.
 * This is numerical repeat comparison, never traceable physical qualification. */
export function verifyKitMeasurements(fitted:ReturnType<typeof fitThruKit>,fitSource:string,references:readonly NetworkView[],tolerance:number,evidence:string){
 if(!fitSource||references.length<1||references.length>16)throw Error('Select 1–16 independent repeat measurements');
 const ids=references.map(r=>r.sourceId);
 if(ids.some(id=>!id||id===fitSource)||new Set(ids).size!==ids.length)throw Error('Distinct measurement sources required');
 if(!Number.isFinite(tolerance)||tolerance<=0||!evidence.trim()||evidence.length>500||/[\x00-\x1f]/.test(evidence))throw Error('Valid tolerance and matching standard/reference plane evidence required');
 if(references.reduce((sum,r)=>sum+r.freqHz.length*r.ports*r.ports,0)>250000)throw Error('Repeat comparison exceeds 250000 complex sample budget');
 const results=references.map(reference=>{try{return {sourceId:reference.sourceId,comparison:verifyKitMeasurement(fitted,fitSource,reference,tolerance,evidence),diagnostic:null};}catch(e){return {sourceId:reference.sourceId,comparison:null,diagnostic:e instanceof Error?e.message:String(e)};}});
 return {results,passed:results.filter(r=>r.comparison?.accepted).length,accepted:results.every(r=>r.comparison?.accepted===true),qualification:'NOT_ESTABLISHED' as const};
}

/** Compare fixed candidates on precisely the same repeat files and original
 * fit grid. Ranking is numerical only, and withheld if any reference lacks
 * full coverage or could not be evaluated. No refitting or auto-assignment. */
export function compareKitRepeatModels(models:readonly {id:string;fit:ReturnType<typeof fitThruKit>}[],fitSource:string,references:readonly NetworkView[],tolerance:number,evidence:string){
 if(models.length<2||models.length>14||new Set(models.map(m=>m.id)).size!==models.length||models.some(m=>!m.id.trim()))throw Error('Select 2–14 distinct fixed models');
 const seed=models[0].fit;
 if(models.some(({fit})=>fit.kind!==seed.kind||fit.referenceZ0!==seed.referenceZ0||fit.minHz!==seed.minHz||fit.maxHz!==seed.maxHz||fit.rows.length!==seed.rows.length||fit.rows.some((r,i)=>r.frequencyHz!==seed.rows[i].frequencyHz)))throw Error('Models must share original frequency grid, kind and impedance');
 if(models.length*references.reduce((sum,r)=>sum+r.freqHz.length*r.ports*r.ports,0)>500000)throw Error('Candidate comparison exceeds 500000 complex sample budget');
 const results=models.map(({id,fit})=>{
  const batch=verifyKitMeasurements(fit,fitSource,references,tolerance,evidence),valid=batch.results.flatMap(r=>r.comparison?[r.comparison]:[]),complete=valid.length===references.length&&valid.every(c=>c.exactCoverage);
  const maxError=valid.length?Math.max(...valid.map(c=>c.evaluated.maxError)):null;
  let samples=0,squares=0;
  for(const c of valid){const n=c.evaluated.rows.reduce((sum,r)=>sum+r.observed.length,0);samples+=n;if(maxError)squares+=(c.evaluated.rmsError/maxError)**2*n;}
  const rmsError=maxError===null?null:maxError*Math.sqrt(samples?squares/samples:0);
  return {id,fitMaxError:fit.maxError,complete,maxError,rmsError,samples,batch};
 });
 const ranked=results.filter(r=>r.complete&&r.maxError!==null&&r.rmsError!==null).sort((a,b)=>a.maxError!-b.maxError!||a.rmsError!-b.rmsError!||a.id.localeCompare(b.id));
 // Avoid making a "best" claim when all candidates weren't fairly evaluated.
 return {results,ranking:ranked.length===results.length?ranked.map(r=>r.id):[],qualification:'NOT_ESTABLISHED' as const};
}
