import type {NetworkView} from '../model/network';
import {index} from '../model/network';
type Limits={complex:number;amplitudeDb:number;phaseDeg:number};
type Row={frequencyHz:number;status:'pass'|'fail'|'missing'|'invalid';aRe?:number;aIm?:number;bRe?:number;bIm?:number;complexDelta?:number;amplitudeDeltaDb?:number;phaseDeltaDeg?:number};
function validate(n:NetworkView){
 const count=n.freqHz.length,z=n.z0[0]?.re;
 if(!count||count>200000||n.waveDef!=='power'||!Number.isInteger(n.ports)||n.ports<1||n.data.length!==2*count*n.ports*n.ports||n.mask.length!==count*n.ports*n.ports||n.z0.length!==n.ports||!Number.isFinite(z)||z<=0||n.z0.some(q=>q.re!==z||q.im!==0))throw Error('Complex comparison requires finite common real reference impedance');
 let prior=-Infinity;for(const f of n.freqHz){if(!Number.isFinite(f)||f<0||f<=prior)throw Error('Original frequencies must increase');prior=f;}return z;
}
/** Compare original complex Sij samples at the union of measured knots.
 * Missing knots/zero magnitude are explicitly incomplete, never interpolated.
 * Sample RMS is unweighted; no continuous-band qualification is asserted. */
export function complexMatchComparison(a:NetworkView,b:NetworkView,row:number,col:number,loHz:number,hiHz:number,limits:Limits){
 const z=validate(a);if(validate(b)!==z||a.ports!==b.ports||!a.sourceId||!b.sourceId||a.sourceId===b.sourceId)throw Error('Require distinct sources with same port count and reference impedance');
 if(!Number.isInteger(row)||!Number.isInteger(col)||row<0||col<0||row>=a.ports||col>=a.ports||!Number.isFinite(loHz)||!Number.isFinite(hiHz)||loHz<0||hiHz<=loHz||![limits.complex,limits.amplitudeDb,limits.phaseDeg].every(v=>Number.isFinite(v)&&v>=0)||limits.phaseDeg>180)throw Error('Invalid complex match limits or frequency band');
 const rows:Row[]=[];let i=0,j=0,valid=0,passed=0,maxComplex=0,maxAmplitudeDb=0,maxPhaseDeg=0,rmsComplex=0;
 const sample=(n:NetworkView,k:number)=>{const q=index(n,k,row,col),re=n.data.at(q)!,im=n.data.at(q+1)!;return n.mask.at(q/2)&&Number.isFinite(re)&&Number.isFinite(im)?{re,im}:undefined;};
 while(i<a.freqHz.length&&a.freqHz.at(i)!<loHz)i++;
 while(j<b.freqHz.length&&b.freqHz.at(j)!<loHz)j++;
 while(i<a.freqHz.length||j<b.freqHz.length){
  const fa=a.freqHz.at(i)??Infinity,fb=b.freqHz.at(j)??Infinity,frequencyHz=Math.min(fa,fb);if(frequencyHz>hiHz)break;
  if(fa!==fb){rows.push({frequencyHz,status:'missing'});if(fa<fb)i++;else j++;continue;}
  const x=sample(a,i++),y=sample(b,j++);if(!x||!y){rows.push({frequencyHz,status:'invalid'});continue;}
  const ma=Math.hypot(x.re,x.im),mb=Math.hypot(y.re,y.im),complexDelta=Math.hypot(x.re-y.re,x.im-y.im),amplitudeDeltaDb=20*(Math.log10(ma)-Math.log10(mb)),angle=Math.atan2(x.im,x.re)-Math.atan2(y.im,y.re),phaseDeltaDeg=Math.atan2(Math.sin(angle),Math.cos(angle))*180/Math.PI;
  if(!(ma>0)||!(mb>0)||![ma,mb,complexDelta,amplitudeDeltaDb,phaseDeltaDeg].every(Number.isFinite)){rows.push({frequencyHz,status:'invalid'});continue;}
  const pass=complexDelta<=limits.complex&&Math.abs(amplitudeDeltaDb)<=limits.amplitudeDb&&Math.abs(phaseDeltaDeg)<=limits.phaseDeg;
  valid++;if(pass)passed++;maxComplex=Math.max(maxComplex,complexDelta);maxAmplitudeDb=Math.max(maxAmplitudeDb,Math.abs(amplitudeDeltaDb));maxPhaseDeg=Math.max(maxPhaseDeg,Math.abs(phaseDeltaDeg));rmsComplex=Math.hypot(rmsComplex*Math.sqrt((valid-1)/valid),complexDelta/Math.sqrt(valid));
  rows.push({frequencyHz,status:pass?'pass':'fail',aRe:x.re,aIm:x.im,bRe:y.re,bIm:y.im,complexDelta,amplitudeDeltaDb,phaseDeltaDeg});
 }
 if(!rows.length)throw Error('No original frequency observations in requested band');
 const complete=valid===rows.length&&a.freqHz.at(0)!<=loHz&&b.freqHz.at(0)!<=loHz&&a.freqHz.at(-1)!>=hiHz&&b.freqHz.at(-1)!>=hiHz;
 return {rows,valid,passed,complete,coverage:valid/rows.length,verdict:!complete?'INCOMPLETE':passed===valid?'PASS':'FAIL',maxComplex:valid?maxComplex:null,maxAmplitudeDb:valid?maxAmplitudeDb:null,maxPhaseDeg:valid?maxPhaseDeg:null,rmsComplex:valid?rmsComplex:null,referenceOhms:z};
}

/** All ij elements of the same two original measured networks. Each element
 * retains its own pointwise verdict and CSV evidence. The aggregate plot
 * refuses an incomplete knot instead of disguising missing elements as a
 * lower matrix error. A confirmed exceedance is tracked even when coverage
 * is insufficient to assert a complete verdict. */
export function complexMatrixMatchComparison(a:NetworkView,b:NetworkView,loHz:number,hiHz:number,limits:Limits){
 const z=validate(a);
 if(validate(b)!==z||a.ports!==b.ports||!a.sourceId||!b.sourceId||a.sourceId===b.sourceId)throw Error('Require distinct sources with same port count and reference impedance');
 const elements=a.ports*a.ports;
 if(elements>256||elements*(a.freqHz.length+b.freqHz.length)>1000000)throw Error('Full matrix comparison exceeds 256 elements or 1,000,000 input element-samples; use single-element comparison');
 const comparisons=Array.from({length:elements},(_,i)=>{
  const row=Math.floor(i/a.ports),col=i%a.ports;
  return {row,col,...complexMatchComparison(a,b,row,col,loHz,hiHz,limits)};
 });
 const knots=comparisons[0].rows.map((point,i)=>{
  let valid=0,passed=0,maxComplex=0,maxAmplitudeDb=0,maxPhaseDeg=0;
  for(const q of comparisons){
   const r=q.rows[i];
   if(r.frequencyHz!==point.frequencyHz)throw Error('Inconsistent original frequency union');
   if(r.status==='fail'||r.status==='pass'){
    valid++;if(r.status==='pass')passed++;
    maxComplex=Math.max(maxComplex,r.complexDelta!);maxAmplitudeDb=Math.max(maxAmplitudeDb,Math.abs(r.amplitudeDeltaDb!));maxPhaseDeg=Math.max(maxPhaseDeg,Math.abs(r.phaseDeltaDeg!));
   }
  }
  const complete=valid===elements;
  return {frequencyHz:point.frequencyHz,valid,passed,failed:valid-passed,complete,maxComplex:complete?maxComplex:null,maxAmplitudeDb:complete?maxAmplitudeDb:null,maxPhaseDeg:complete?maxPhaseDeg:null};
 });
 const valid=comparisons.reduce((sum,q)=>sum+q.valid,0),passed=comparisons.reduce((sum,q)=>sum+q.passed,0),complete=comparisons.every(q=>q.complete);
 return {comparisons,knots,ports:a.ports,elements,referenceOhms:z,complete,valid,passed,failed:valid-passed,total:elements*knots.length,coverage:valid/(elements*knots.length),verdict:!complete?'INCOMPLETE':valid===passed?'PASS':'FAIL'};
}
