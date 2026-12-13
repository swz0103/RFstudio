import type {NetworkView} from '../model/network';
import {index} from '../model/network';
import {assertComplex,type Complex} from '../rf-core/complex';

export type TimeWindow='rectangular'|'hann';
export interface BandpassTimeResult{
 readonly frequencyStartHz:number;readonly frequencyStepHz:number;readonly inputPoints:number;
 readonly fftPoints:number;readonly timeStepSeconds:number;readonly periodSeconds:number;
 readonly window:TimeWindow;readonly impulse:readonly Complex[];
}
export interface TimeGate{readonly startSeconds:number;readonly stopSeconds:number;readonly taperSeconds:number}
const MAX_INPUT=50000,MAX_FFT=65536;
/** Radix-2 FFT with inverse normalized by N. Standard DFT convention:
 * h[n]=sum S[k] exp(+j2pi kn/N)/N; S[k]=sum h[n] exp(-j2pi kn/N).
 * Cooley/Tukey (1965), DOI 10.1090/S0025-5718-1965-0178586-1.
 * Typed buffers, stage-local twiddle, O(N log N), no external dependency. */
function fft(re:Float64Array,im:Float64Array,inverse:boolean){
 const n=re.length;
 if(n!==im.length||n<2||n>MAX_FFT||(n&(n-1))!==0)throw Error('Invalid FFT size');
 for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
 for(let size=2;size<=n;size*=2){
  const half=size/2,sign=inverse?1:-1;
  for(let j=0;j<half;j++){
   const angle=sign*2*Math.PI*j/size,c=Math.cos(angle),s=Math.sin(angle);
   for(let i=j;i<n;i+=size){
    const k=i+half,r=re[k]*c-im[k]*s,v=re[k]*s+im[k]*c,a=re[i],b=im[i];
    re[i]=a+r;im[i]=b+v;re[k]=a-r;im[k]=b-v;
   }
  }
 }
 for(let i=0;i<n;i++){if(inverse){re[i]/=n;im[i]/=n;}if(!Number.isFinite(re[i])||!Number.isFinite(im[i]))throw Error('FFT result is nonfinite');}
}
/** Complex bandpass/baseband envelope, not low-pass TDR impedance.
 * Exactly one original measured trace on an affine grid. No interpolation,
 * DC extrapolation, conjugate mirroring or invented samples inside the band.
 * Explicit zero padding outside the measured band only changes time sampling,
 * not true response resolution. Window has no amplitude compensation.
 * Keysight Time Domain Analysis Using a Network Analyzer, AN 5989-5723.
 */
export function bandpassTime(n:NetworkView,row:number,column:number,window:TimeWindow='rectangular'):BandpassTimeResult{
 const count=n.freqHz.length,p=n.ports;
 if(!Number.isInteger(p)||p<1||p>16||!Number.isInteger(row)||!Number.isInteger(column)||row<0||column<0||row>=p||column>=p||count<3||count>MAX_INPUT||!['rectangular','hann'].includes(window))throw Error('Invalid bandpass trace selection');
 const f0=n.freqHz.at(0)!,df=(n.freqHz.at(count-1)!-f0)/(count-1),period=1/df;
 if(!Number.isFinite(f0)||f0<0||!Number.isFinite(df)||df<=0||!Number.isFinite(period)||period<=0||n.data.length!==2*count*p*p||n.mask.length!==count*p*p)throw Error('Invalid frequency grid or data dimensions');
 let size=1;while(size<count)size*=2;
 const dt=period/size;
 if(!Number.isFinite(dt)||dt<=0)throw Error('Time grid not representable');
 const re=new Float64Array(size),im=new Float64Array(size);
 let previous=-Infinity;
 for(let k=0;k<count;k++){
  const hz=n.freqHz.at(k)!,expected=f0+k*df;
  // Accept only binary floating-point representation error, not an
  // intentionally nonuniform grid. Bound relative to actual step as well.
  const tol=Math.min(df*1e-8,8*Number.EPSILON*Math.max(1,Math.abs(hz),Math.abs(expected)));
  if(!Number.isFinite(hz)||hz<=previous||Math.abs(hz-expected)>tol)throw Error('Uniform frequency grid required; no interpolation');
  previous=hz;
  const j=index(n,k,row,column),z={re:n.data.at(j)!,im:n.data.at(j+1)!};assertComplex(z);
  if(!n.mask.at(j/2))throw Error('Trace contains invalid measurement; no zero fill');
  const w=window==='hann'?.5*(1-Math.cos(2*Math.PI*k/(count-1))):1;
  re[k]=z.re*w;im[k]=z.im*w;
 }
 fft(re,im,true);
 return {frequencyStartHz:f0,frequencyStepHz:df,inputPoints:count,fftPoints:size,timeStepSeconds:dt,periodSeconds:period,window,impulse:Array.from(re,(v,i)=>({re:v,im:im[i]}))};
}
/** Centered signed time; FFT bins remain in unshifted order internally. */
export function timeAt(r:BandpassTimeResult,i:number){
 if(!Number.isInteger(i)||i<0||i>=r.fftPoints)throw Error('Invalid time index');
 return (i<r.fftPoints/2?i:i-r.fftPoints)*r.timeStepSeconds;
}
/** Pass gate in complex bandpass envelope. Rectangular input window only:
 * never divide by a near-zero frequency window or claim missing-band recovery.
 * Raised cosine tapers lie inside the selected gate. No wrap-around gate.
 * Output is only the original measured-frequency bins, not a new measurement.
 */
export function gateBandpass(r:BandpassTimeResult,g:TimeGate){
 const {startSeconds:a,stopSeconds:b,taperSeconds:w}=g,n=r.fftPoints;
 if(r.window!=='rectangular'||![a,b,w].every(Number.isFinite)||a>=b||w<0||2*w>b-a||a< -r.periodSeconds/2||b>=r.periodSeconds/2||r.impulse.length!==n||r.inputPoints<3||r.inputPoints>n)throw Error('Invalid gate or window; require non-wrapping interval in signed time period');
 const re=new Float64Array(n),im=new Float64Array(n);let kept=0;
 for(let i=0;i<n;i++){
  const t=timeAt(r,i),z=r.impulse[i];assertComplex(z);
  let weight=0;
  if(t>=a&&t<=b){weight=1;if(w>0){const edge=Math.min(t-a,b-t);if(edge<w)weight=.5*(1-Math.cos(Math.PI*edge/w));}}
  if(weight>0)kept++;
  re[i]=z.re*weight;im[i]=z.im*weight;
 }
 if(!kept)throw Error('Gate contains no retained time samples');
 fft(re,im,false);
 return {value:Array.from({length:r.inputPoints},(_,i)=>({re:re[i],im:im[i]})),retainedTimeSamples:kept};
}

export type LowpassWindow='rectangular'|'raised-cosine';
export interface LowpassResult{
 readonly inputPoints:number;readonly fftPoints:number;readonly frequencyStepHz:number;
 readonly timeStepSeconds:number;readonly periodSeconds:number;readonly window:LowpassWindow;
 readonly dc: number;readonly dcImaginaryResidual:number;readonly dcSource:'file'|'user-supplied';readonly referenceOhms:number;
 readonly reflection:boolean;readonly timeSeconds:readonly number[];readonly impulse:readonly number[];
 readonly step:readonly number[];readonly apparentOhms:readonly (number|null)[];
}
/** Keysight low-pass time-domain and scikit-rf step_response conventions.
 * Require DC or a user-supplied REAL DC value when the first frequency is
 * exactly one bin above DC. Never silently extrapolate. Hermitian spectrum
 * includes all measured positive bins, with Nyquist bin outside the band.
 * Impulse is discrete dimensionless response (not impulse density).
 * Step integrates on the centered finite period using trapezoidal sums.
 * Apparent impedance is Z0*(1+rho)/(1-rho), not TDR peeling or a local Zc
 * estimate in the presence of multiple reflections/loss. */
export function lowpassTime(n:NetworkView,row:number,column:number,window:LowpassWindow='rectangular',suppliedDc?:number):LowpassResult{
 const p=n.ports,count=n.freqHz.length,z0=n.z0[0]?.re;
 if(!Number.isInteger(p)||p<1||p>16||!Number.isInteger(row)||!Number.isInteger(column)||row<0||column<0||row>=p||column>=p||count<3||count>32768||!['rectangular','raised-cosine'].includes(window))throw Error('Invalid lowpass trace or capacity');
 if(n.waveDef!=='power'||!Number.isFinite(z0)||z0<=0||n.z0.length!==p||n.z0.some(v=>v.re!==z0||v.im!==0))throw Error('Lowpass requires common positive real power-wave references');
 const f0=n.freqHz.at(0)!,df=(n.freqHz.at(count-1)!-f0)/(count-1),period=1/df;
 if(!Number.isFinite(f0)||f0<0||!Number.isFinite(df)||df<=0||!Number.isFinite(period)||period<=0||n.data.length!==2*count*p*p||n.mask.length!==count*p*p)throw Error('Invalid frequency grid or data dimensions');
 const offset=f0===0?0:1;
 if(offset?(Math.abs(f0-df)>Math.min(df*1e-8,8*Number.EPSILON*Math.max(1,f0,df))||!Number.isFinite(suppliedDc)):suppliedDc!==undefined)throw Error('Require file DC or explicit real DC for one missing DC bin; no extrapolation');
 let size=1;while(size<2*(count+offset))size*=2;
 if(size>MAX_FFT)throw Error('Lowpass FFT capacity exceeded');
 const dt=period/size;if(!Number.isFinite(dt)||dt<=0)throw Error('Time grid not representable');
 const re=new Float64Array(size),im=new Float64Array(size),lastBin=count+offset-1;
 if(offset)re[0]=suppliedDc!;
 let previous=-Infinity,dcImaginaryResidual=0;
 for(let k=0;k<count;k++){
  const hz=n.freqHz.at(k)!,bin=k+offset,expected=bin*df,tol=Math.min(df*1e-8,8*Number.EPSILON*Math.max(1,Math.abs(hz),Math.abs(expected)));
  if(!Number.isFinite(hz)||hz<=previous||Math.abs(hz-expected)>tol)throw Error('Uniform harmonic frequency grid required');
  previous=hz;const j=index(n,k,row,column),v={re:n.data.at(j)!,im:n.data.at(j+1)!};assertComplex(v);
  if(!n.mask.at(j/2))throw Error('Invalid measured trace; no zero fill');
  if(bin===0){dcImaginaryResidual=v.im;if(Math.abs(v.im)>1e-14*Math.max(1,Math.abs(v.re)))throw Error('File DC must be real for Hermitian lowpass');}
  const w=window==='raised-cosine'?.5*(1+Math.cos(Math.PI*bin/lastBin)):1;
  re[bin]=v.re*w;im[bin]=bin===0?0:v.im*w;
  if(bin!==0){re[size-bin]=re[bin];im[size-bin]=-im[bin];}
 }
 const dc=re[0];fft(re,im,true);
 let maxReal=0,maxImag=0;for(let i=0;i<size;i++){maxReal=Math.max(maxReal,Math.abs(re[i]));maxImag=Math.max(maxImag,Math.abs(im[i]));}
 if(maxImag>1e-12*Math.max(1,maxReal))throw Error('Hermitian FFT imaginary residual exceeded');
 const timeSeconds:number[]=[],impulse:number[]=[],step:number[]=[],apparentOhms:(number|null)[]=[];
 let rho=0,prev=0;const reflection=row===column;
 for(let i=0;i<size;i++){
  const j=(i+size/2)%size,v=re[j];timeSeconds.push((i-size/2)*dt);impulse.push(v);
  if(i)rho+=(prev+v)/2;prev=v;if(!Number.isFinite(rho))throw Error('Step response out of range');step.push(rho);
  const z=reflection&&rho>=-1&&rho<1?z0*((1+rho)/(1-rho)):null;
  apparentOhms.push(z!==null&&Number.isFinite(z)?z:null);
 }
 return {inputPoints:count,fftPoints:size,frequencyStepHz:df,timeStepSeconds:dt,periodSeconds:period,window,dc,dcImaginaryResidual,dcSource:offset?'user-supplied':'file',referenceOhms:z0,reflection,timeSeconds,impulse,step,apparentOhms};
}
