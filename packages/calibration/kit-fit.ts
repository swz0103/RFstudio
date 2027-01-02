import type {Network} from '../model/network';
import type {NetworkView} from '../model/network';
import {type Complex,add,sub,mul,div,scale,magnitude} from '../rf-core/complex';
const c=(re:number,im=0):Complex=>({re,im}),one=c(1);
/* Divisors that only a line or an end without any loss, and at infinite mismatch, brings to zero: limits of arithmetic, our own (docs/DERIVATIONS.md, 6). */
const LINE_SMALL=1e-12,END_SMALL=1e-14;
/** Most points of a file, for the time it takes; and fewest, as the simplest model has three numbers and four points are eight readings. */
const MOST=50000,FEWEST=4;
export interface KitOffset {delayPs:number;lossGohmPerS:number;offsetZ0:number;
 /** A piece of waveguide with this cut-off frequency. Without it, or at 0, the offset is coaxial. */cutoffHz?:number|undefined;/** Height over width of the guide, for the loss alone; half when nothing is said, 1.195 for a round one. */aspect?:number|undefined}
export type KitKind='open'|'short'|'load'|'thru';
function sqrt(z:Complex):Complex{
 const m=magnitude(z);if(m===0)return c(0);
 if(z.re>=0){const re=Math.sqrt((m+z.re)/2);return c(re,z.im/(2*re));}
 const im=Math.sqrt((m-z.re)/2)*(z.im<0?-1:1);return c(z.im===0?0:z.im/(2*im),im);
}
function validate(o:KitOffset){if(![o.delayPs,o.lossGohmPerS,o.offsetZ0,o.cutoffHz??0,o.aspect??0].every(Number.isFinite)||o.delayPs<0||o.lossGohmPerS<0||o.offsetZ0<=0||(o.cutoffHz??0)<0||(o.aspect??0)<0)throw Error('Invalid Offset Delay / Loss / Z0');}
/** Waves in a guide of this cut-off frequency turn as much per length as waves of this frequency do in free space:
 * sqrt(f² - fc²) (Agilent AN 1287-11, 5989-4840EN, 2011, eq. 1.11). Nothing passes at the cut-off frequency and below. */
export function guidedHz(f:number,cutoffHz:number|undefined):number{
 if(!cutoffHz)return f;if(!(f>cutoffHz))throw Error('低於波導的截止頻率');return Math.sqrt((f-cutoffHz)*(f+cutoffHz));
}
/** sqrt(ε0 / μ0), one over the wave impedance of free space. */
const FREE=1/(4e-7*Math.PI*299792458);
/** Offset of a rectangular guide in its lowest mode, AN 1287-11, eqs. 1.11 and 2C.14: the delay is that of the length in free space, the loss is
 * the one at the cut-off frequency. Impedances are relative to the guide itself (same note, p. 9), so nothing is reflected where it begins.
 * For a round guide 1/(2 · 0.4185) stands for height over width (app. C2.4). */
function guideLine(f:number,o:KitOffset):Complex[]{
 const fc=o.cutoffHz!,slow=guidedHz(f,fc)/f,t=o.delayPs*1e-12,a=o.lossGohmPerS*1e9*t*FREE*Math.sqrt(f/fc)*(1+2*(o.aspect??.5)*(fc/f)**2)/slow,b=2*Math.PI*f*slow*t,e=scale(c(Math.cos(b),-Math.sin(b)),Math.exp(-a));
 return [c(0),e,e,c(0)];
}
/** Keysight AN 1287-11 integrated RLCG model, not constant dB.
 * R=loss*delay*sqrt(f/1GHz), L=delay*Zoff+R/omega, C=delay/Zoff, G=0. */
export function kitLine(f:number,o:KitOffset,z:number):Complex[]{
 validate(o);if(o.cutoffHz)return guideLine(f,o);if(!Number.isFinite(f)||f<=0||!Number.isFinite(z)||z<=0)throw Error('Positive frequency and Z0 required');
 if(o.delayPs===0)return [c(0),one,one,c(0)];
 const w=2*Math.PI*f,t=o.delayPs*1e-12,R=o.lossGohmPerS*1e9*t*Math.sqrt(f/1e9),series=c(R,w*t*o.offsetZ0+R),shunt=c(0,w*t/o.offsetZ0);
 const g=sqrt(mul(series,shunt)),zc=sqrt(div(series,shunt)),e=scale(c(Math.cos(g.im),-Math.sin(g.im)),Math.exp(-g.re)),e2=mul(e,e),rho=div(sub(zc,c(z)),add(zc,c(z))),rho2=mul(rho,rho),den=sub(one,mul(rho2,e2));
 if(magnitude(den)<LINE_SMALL)throw Error('Offset line singular');
 const refl=div(mul(rho,sub(one,e2)),den),trans=div(mul(sub(one,rho2),e),den);return [refl,trans,trans,refl];
}
function embed(g:Complex,line:Complex[]){const den=sub(one,mul(line[3],g));if(magnitude(den)<END_SMALL)throw Error('Offset model singular');return add(line[0],div(mul(mul(line[1],line[2]),g),den));}
type Sample={f:number;s:Complex[]};
function read(n:NetworkView,p:number,min:number,max:number){const z=n.z0[0]?.re,N=n.freqHz.length;if(n.ports!==p||n.waveDef!=='power'||n.z0.length!==p||!Number.isFinite(z)||z<=0||n.z0.some(v=>v.re!==z||v.im!==0)||!N||N>MOST||n.data.length!==2*N*p*p||n.mask.length!==N*p*p||!Number.isFinite(min)||!Number.isFinite(max)||min<0||max<min)throw Error('Invalid fit input / range / Z0');
 const out:Sample[]=[];let prev=-Infinity;for(let i=0;i<N;i++){const f=n.freqHz.at(i)!;if(!Number.isFinite(f)||f<=prev||f<0)throw Error('Invalid frequency grid');prev=f;if(f<min||f>max||f===0)continue;const s=[];for(let j=0;j<p*p;j++){const k=i*p*p+j,re=n.data.at(2*k)!,im=n.data.at(2*k+1)!;if(!n.mask.at(k)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('Invalid sample within fit range');s.push(c(re,im));}out.push({f,s});}if(out.length<FEWEST)throw Error('At least four positive frequency samples required');return {z,out};}
const evalPoly=(a:number[],f:number)=>a.reduceRight((s,v)=>s*f+v,0);
function report(kind:KitKind,offset:KitOffset,z:number,data:Sample[],parametersSI:Record<string,number>,model:(f:number)=>Complex[],limit:number){
 let maxError=0,sum=0,count=0;const rows:{frequencyHz:number;observed:Complex[];modeled:Complex[]}[]=[];for(let i=0;i<data.length;i++){const q=data[i],modeled=model(q.f);for(let j=0;j<q.s.length;j++){const e=magnitude(sub(q.s[j],modeled[j]));maxError=Math.max(maxError,e);sum+=e*e;count++;}rows.push({frequencyHz:q.f,observed:q.s.map(v=>({...v})),modeled:modeled.map(v=>({...v}))});}
 return {kind,offset,referenceZ0:z,minHz:data[0].f,maxHz:data[data.length-1].f,points:data.length,parametersSI,maxError,rmsError:Math.sqrt(sum/count),accepted:maxError<=limit,maxAllowedError:limit,rows};
}
/** Numbers of a standard, and how far their model is from the readings. */
export type KitModel=ReturnType<typeof report>;
function limitCheck(limit:number){if(!Number.isFinite(limit)||limit<=0||limit>=1)throw Error('Invalid fit tolerance');}
/** PNA nominal standard-definition table, Keysight 85033D manual table A-4.
 * Coefficients remain SI internally. Display scale is not a unit conversion
 * for the RF model itself. Verify the actual firmware screen before entry. */
export function pnaEntryFields(q:KitModel){
 const scale:Record<string,{factor:number;unit:string}>={C0:{factor:1e-15,unit:'×10^-15 F'},C1:{factor:1e-27,unit:'×10^-27 F/Hz'},C2:{factor:1e-36,unit:'×10^-36 F/Hz²'},C3:{factor:1e-45,unit:'×10^-45 F/Hz³'},L0:{factor:1e-12,unit:'×10^-12 H'},L1:{factor:1e-24,unit:'×10^-24 H/Hz'},L2:{factor:1e-33,unit:'×10^-33 H/Hz²'},L3:{factor:1e-42,unit:'×10^-42 H/Hz³'},loadRealOhm:{factor:1,unit:'Ω'},loadImagOhm:{factor:1,unit:'Ω'},loadHenries:{factor:1e-12,unit:'×10^-12 H'}};
 return [...Object.entries(q.parametersSI).map(([field,si])=>({field,value:si/scale[field].factor,unit:scale[field].unit,si})),{field:'Offset Delay',value:q.offset.delayPs,unit:'ps',si:q.offset.delayPs*1e-12},{field:'Offset Loss',value:q.offset.lossGohmPerS,unit:'GΩ/s @ 1 GHz',si:q.offset.lossGohmPerS*1e9},{field:'Offset Z0',value:q.offset.offsetZ0,unit:'Ω',si:q.offset.offsetZ0},{field:'Min Frequency',value:q.minHz/1e9,unit:'GHz',si:q.minHz},{field:'Max Frequency',value:q.maxHz/1e9,unit:'GHz',si:q.maxHz}];
}

/** Model reconstruction on the exact fitted grid; separate derived source. */
export function kitModelNetwork(q:KitModel):Network{
 const p=q.kind==='thru'?2:1,n=q.rows.length,freqHz=new Float64Array(n),data=new Float64Array(n*p*p*2),mask=new Uint8Array(n*p*p).fill(1);
 if(!n||n!==q.points)throw Error('Invalid fit rows');
 for(let i=0;i<n;i++){const row=q.rows[i];if(row.modeled.length!==p*p||!Number.isFinite(row.frequencyHz)||(i&&row.frequencyHz<=freqHz[i-1]))throw Error('Invalid model grid');freqHz[i]=row.frequencyHz;for(let j=0;j<p*p;j++){const v=row.modeled[j];if(!Number.isFinite(v.re)||!Number.isFinite(v.im))throw Error('Invalid model sample');data[(i*p*p+j)*2]=v.re;data[(i*p*p+j)*2+1]=v.im;}}
 return {ports:p,waveDef:'power',freqHz,data,mask,z0:Array.from({length:p},()=>({re:q.referenceZ0,im:0})),sourceId:''};
}

/** Published offset + termination model of one calibration standard at one frequency. In a guide the ends are those of AN 1287-11, table 6
 * and p. 9: an open end radiates and is no standard, so the place of the open holds a second short with another offset, and the match is what
 * all impedances are relative to. */
export function standardResponse(kind:KitKind,o:KitOffset,p:Readonly<Record<string,number>>,hz:number,z:number):Complex[]{
 const line=hz===0&&!o.cutoffHz?[c(0),one,one,c(0)]:kitLine(hz,o,z);if(kind==='thru')return line;if(o.cutoffHz)return [embed(c(kind==='load'?0:-1),line)];
 if(kind==='load'){const R=p.loadRealOhm,X=p.loadImagOhm+2*Math.PI*hz*(p.loadHenries??0);return [embed(div(c(R-z,X),c(R+z,X)),line)];}
 const v=evalPoly((kind==='open'?['C0','C1','C2','C3']:['L0','L1','L2','L3']).map(k=>p[k]??0),hz),q=kind==='open'?c(0,2*Math.PI*hz*v*z):c(0,2*Math.PI*hz*v/z);
 return [embed(kind==='open'?div(sub(one,q),add(one,q)):div(sub(q,one),add(q,one)),line)];
}

/** Re-evaluate saved model parameters against the original known standard.
 * No optimizer, no trust in exported acceptance or residual fields. */
export function evaluateKitModel(n:NetworkView,kind:KitKind,o:KitOffset,parametersSI:Record<string,number>,min:number,max:number,limit:number){
 validate(o);limitCheck(limit);if(!['open','short','load','thru'].includes(kind))throw Error('Invalid standard kind');
 const names=kind==='open'?['C0','C1','C2','C3']:kind==='short'?['L0','L1','L2','L3']:kind==='load'?['loadRealOhm','loadImagOhm',...('loadHenries' in parametersSI?['loadHenries']:[])]:[];
 if(Object.keys(parametersSI).length!==names.length||names.some(k=>!Object.prototype.hasOwnProperty.call(parametersSI,k)||!Number.isFinite(parametersSI[k])))throw Error('Invalid saved model coefficients');
 const {z,out}=read(n,kind==='thru'?2:1,min,max),p=Object.fromEntries(names.map(k=>[k,parametersSI[k]]));
 if(kind==='load'&&p.loadRealOhm<0)throw Error('Nonpassive Load');
 return report(kind,{...o},z,out,p,hz=>standardResponse(kind,o,p,hz,z),limit);
}
