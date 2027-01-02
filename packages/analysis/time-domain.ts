import {dft,radix2} from '../rf-core/fourier';
import {extended,predictorOrder,type Complexes} from '../rf-core/band-extension';
import {spline} from '../rf-core/spline';
import type {NetworkView} from '../model/network';
import {index} from '../model/network';
import {sweepTolerance} from '../model/frequency-grid';
import type {Complex} from '../rf-core/complex';

/** Kaiser windows by their β. The names are for the screen; `width` is how far apart two paths of equal strength have to be, as the
 * −3 dB width of one path in units of 1 / band, and `lobes` the highest side lobe in dB, both measured on the window itself. */
export const TIME_WINDOWS={none:{beta:0,width:.89,lobes:-13},some:{beta:6,width:1.4,lobes:-44},strong:{beta:13,width:1.98,lobes:-98}} as const;
export type TimeWindow=keyof typeof TIME_WINDOWS;
/** Modified Bessel function of the first kind and order zero, by its power series. */
const bessel0=(x:number)=>{let sum=1,term=1;for(let k=1;term>1e-17*sum;k++){term*=(x/(2*k))**2;sum+=term}return sum};
/** J. F. Kaiser and R. W. Schafer, IEEE Trans. Acoust., Speech, Signal Process. 28(1), 1980, 10.1109/TASSP.1980.1163349; x from −1 to 1. */
const kaiser=(w:TimeWindow)=>{const b=TIME_WINDOWS[w].beta,full=bessel0(b);return (x:number)=>bessel0(b*Math.sqrt(Math.max(0,1-x*x)))/full};

const MAX_INPUT=50000,MAX_FFT=2**20;
const sizeFor=(n:number)=>{let size=1;while(size<n)size*=2;if(size>MAX_FFT)throw Error('Time-domain capacity exceeded');return size};
function fft(re:Float64Array,im:Float64Array,inverse:boolean){radix2(re,im,inverse);for(let i=0;i<re.length;i++)if(!Number.isFinite(re[i])||!Number.isFinite(im[i]))throw Error('FFT result is nonfinite')}
/** One S-parameter at evenly spaced frequencies. `firstBin` counts the steps from 0 Hz to the first point; it is a whole number when
 * the trace was asked to fit 0 Hz. `reachSeconds` is there when the points had to be moved: what arrives later is not reliable. */
export interface EvenTrace extends Complexes{readonly stepHz:number;readonly firstBin:number;readonly reachSeconds?:number}
/** A spline through points a step apart follows a path as long as it turns by less than a quarter turn in that step. On twenty uneven
 * grids an echo as strong as the signal read .7 % wrong when it turned a quarter within the widest step, .2 % at a tenth of a turn and
 * 4 % at .4. An even grid itself ends at half a turn. */
const TURN=.25;
export function evenTrace(n:NetworkView,row:number,column:number,harmonic:boolean):EvenTrace{
 const count=n.freqHz.length,p=n.ports;
 if(!Number.isInteger(p)||p<1||!Number.isInteger(row)||!Number.isInteger(column)||row<0||column<0||row>=p||column>=p||count<4||count>MAX_INPUT)throw Error('Invalid trace selection');
 const f=Float64Array.from({length:count},(_,k)=>n.freqHz.at(k)!),re=new Float64Array(count),im=new Float64Array(count);let gap=0;
 for(let k=0;k<count;k++){const j=index(n,k,row,column);if(!n.mask.at(j/2))throw Error('Trace contains invalid measurement; no zero fill');re[k]=n.data.at(j)!;im[k]=n.data.at(j+1)!;
  if(![f[k],re[k],im[k]].every(Number.isFinite)||f[k]<0||k&&f[k]<=f[k-1])throw Error('Invalid frequency grid or data');if(k)gap=Math.max(gap,f[k]-f[k-1])}
 const top=f[count-1],mean=(top-f[0])/(count-1),near=(k:number,hz:number)=>Math.abs(f[k]-hz)<=sweepTolerance(f,k),even=f.every((_,k)=>near(k,f[0]+k*mean));
 const bins=Math.round(top/mean),whole=top/bins;
 if(even&&(!harmonic||f.every((_,k)=>near(k,(bins-count+1+k)*whole))))return {re,im,stepHz:harmonic?whole:mean,firstBin:harmonic?bins-count+1:f[0]/mean};
 const from=!harmonic?f[0]/mean:f[0]===0?0:Math.ceil(f[0]/whole-1e-9),step=harmonic?whole:mean,at=Float64Array.from({length:harmonic?bins-from+1:count},(_,k)=>harmonic?(from+k)*whole:k===count-1?top:f[0]+k*mean),a=spline(f,re),b=spline(f,im);
 return {re:at.map(a),im:at.map(b),stepHz:step,firstBin:from,reachSeconds:TURN/gap};
}
/** A reflection behind another one reads too small, because the one in front sends part of the wave back, twice. Without loss it lets
 * through 1 − |Γ|² of the power, so the later reflection is divided by that (masking: L. Deng, X. Chen and Y. Li, PIER Letters, 2016,
 * 10.2528/PIERL16050609). Loss in between stays in the number. */
export const unmasked=(value:readonly Complex[],front:readonly Complex[]):readonly Complex[]=>value.map((v,k)=>{const d=1-front[k].re**2-front[k].im**2;return d>0?{re:v.re/d,im:v.im/d}:{re:NaN,im:NaN}});
export interface BandpassTime{readonly stepHz:number;readonly points:number;readonly fftPoints:number;readonly timeStepSeconds:number;readonly periodSeconds:number;readonly window:TimeWindow;readonly impulse:readonly Complex[];readonly reachSeconds?:number|undefined}
/** Complex envelope of the measured band, not low-pass TDR: one path of strength one reads one, h(t) = Σ w S e^(j2πkΔf·t) / Σ w
 * (F. J. Harris, Proc. IEEE 66(1), 51-83, 1978, 10.1109/PROC.1978.10837, coherent gain). At least eight times as many points in time
 * as in frequency, so that the top of a path cannot fall between two of them. That adds points, not resolution. */
export function bandpassTime(t:EvenTrace,window:TimeWindow='none'):BandpassTime{
 const count=t.re.length,size=sizeFor(8*count),re=new Float64Array(size),im=new Float64Array(size),shape=kaiser(window),period=1/t.stepHz;let sum=0;
 for(let k=0;k<count;k++){const w=shape(2*k/(count-1)-1);sum+=w;re[k]=t.re[k]*w;im[k]=t.im[k]*w}
 fft(re,im,true);const scale=size/sum;
 return {stepHz:t.stepHz,points:count,fftPoints:size,timeStepSeconds:period/size,periodSeconds:period,window,impulse:Array.from(re,(v,i)=>({re:v*scale,im:im[i]*scale})),reachSeconds:t.reachSeconds};
}
/** Centered signed time; FFT bins remain in unshifted order internally. */
export function timeAt(r:BandpassTime,i:number){
 if(!Number.isInteger(i)||i<0||i>=r.fftPoints)throw Error('Invalid time index');
 return (i<r.fftPoints/2?i:i-r.fftPoints)*r.timeStepSeconds;
}
export interface TimeGate{readonly startSeconds:number;readonly stopSeconds:number;readonly taperSeconds:number}
/** The trace with as many further points on both sides as were measured, to be gated. Worked out once for all gates. */
export const beyondBand=(t:EvenTrace):Complexes=>extended(t,predictorOrder(t.re.length,4),t.re.length,t.re.length);
/** A result at evenly spaced frequencies, brought back to those of the file. */
export function atFile(n:NetworkView,t:EvenTrace,value:readonly Complex[]):readonly Complex[]{
 if(t.reachSeconds===undefined)return value;const at=value.map((_,k)=>(t.firstBin+k)*t.stepHz),re=spline(at,value.map(v=>v.re)),im=spline(at,value.map(v=>v.im));return Array.from(n.freqHz,f=>({re:re(f),im:im(f)}));
}
/** What passes between two times. A gate smears every frequency over its neighbours, and at the ends of the band half of them are
 * missing. So the band is first continued on both sides, `beyondBand`, and only the measured part of the result is kept. What is then
 * missing at the far ends is divided out with a path in the middle of the gate, which has to come back unchanged (gating effects:
 * J. Dunsmore, 72nd ARFTG, 2008, 10.1109/ARFTG.2008.4804303). Raised-cosine tapers lie inside the gate. No wrap-around. */
export function gateBandpass(t:EvenTrace,wide:Complexes,g:TimeGate):{readonly value:readonly Complex[];readonly retainedTimeSamples:number}{
 const {startSeconds:a,stopSeconds:b,taperSeconds:w}=g,count=t.re.length,all=wide.re.length,size=sizeFor(8*count),period=1/t.stepHz,dt=period/size;
 if(![a,b,w].every(Number.isFinite)||a>=b||w<0||2*w>b-a||a< -period/2||b>=period/2||all!==3*count)throw Error('Invalid gate; require non-wrapping interval in signed time period');
 const weight=new Float64Array(size);let kept=0;
 for(let i=0;i<size;i++){const s=(i<size/2?i:i-size)*dt,edge=Math.min(s-a,b-s);if(edge<0)continue;weight[i]=w>0&&edge<w?.5*(1-Math.cos(Math.PI*edge/w)):1;if(weight[i]>0)kept++}
 if(!kept)throw Error('Gate contains no retained time samples');
 const through=(x:(k:number)=>Complex)=>{const re=new Float64Array(size),im=new Float64Array(size);for(let k=0;k<all;k++){const z=x(k);re[k]=z.re;im[k]=z.im}fft(re,im,true);for(let i=0;i<size;i++){re[i]*=weight[i];im[i]*=weight[i]}fft(re,im,false);return {re,im}};
 const middle=-2*Math.PI*((a+b)/2%period)*t.stepHz,path=(k:number):Complex=>({re:Math.cos(middle*k),im:Math.sin(middle*k)}),out=through(k=>({re:wide.re[k],im:wide.im[k]})),ref=through(path);
 return {retainedTimeSamples:kept,value:Array.from({length:count},(_,i)=>{const k=count+i,r=path(k),gr=ref.re[k]*r.re+ref.im[k]*r.im,gi=ref.im[k]*r.re-ref.re[k]*r.im,d=gr*gr+gi*gi;return {re:(out.re[k]*gr+out.im[k]*gi)/d,im:(out.im[k]*gr-out.re[k]*gi)/d}})};
}

/** Missing points below the first one are predicted from the others. Tried with up to a tenth as many missing as measured. */
export const MOST_MISSING=.1;
export const reachesZero=(t:EvenTrace):boolean=>t.firstBin<=Math.max(1,Math.floor(t.re.length*MOST_MISSING));
export interface LowpassTime{
 readonly points:number;readonly fftPoints:number;readonly timeStepSeconds:number;readonly window:TimeWindow;
 readonly dc:number;readonly dcSource:'file'|'predicted'|'typed';/** Frequencies below this one were not measured. */readonly measuredFromHz:number;
 readonly timeSeconds:readonly number[];readonly impulse:readonly number[];readonly step:readonly number[];readonly apparentOhms:readonly (number|null)[];
 /** Impedance with the earlier reflections taken off, for a reflection. */readonly peeled?:{readonly timeSeconds:readonly number[];readonly ohms:readonly (number|null)[]}|undefined;readonly reachSeconds?:number|undefined;
}
/** Real response to an impulse and to a step, from a trace that fits 0 Hz. Points between 0 Hz and the first one are predicted by the
 * same method that continues the band, `band-extension.ts`, unless the value at 0 Hz is given; only its real part counts there.
 * Conjugate symmetric spectrum, step by trapezoidal sums over the centered period (conventions of Keysight AN 5989-5723 and of
 * scikit-rf). Apparent impedance is Z0 (1+ρ)/(1−ρ), which takes what comes back late for a change of the line. */
export function lowpassTime(t:EvenTrace,reflection:boolean,z0:number,window:TimeWindow='none',typedDc?:number):LowpassTime{
 const count=t.re.length,first=t.firstBin,top=first+count-1;
 if(!Number.isInteger(first)||!reachesZero(t))throw Error('Lowpass needs points close to 0 Hz');if(!(z0>0)||!Number.isFinite(z0))throw Error('Lowpass requires a positive real reference');
 if(typedDc!==undefined&&!Number.isFinite(typedDc))throw Error('Invalid DC value');if(!first&&Math.abs(t.im[0])>1e-14*Math.max(1,Math.abs(t.re[0])))throw Error('File DC must be real for Hermitian lowpass');
 // Only the lowest points tell about 0 Hz; four thousand of them give the predictor its largest order.
 const low=Math.min(count,4000),full=first?extended({re:t.re.slice(0,low),im:t.im.slice(0,low)},predictorOrder(low,4),first,0):undefined,shape=kaiser(window),spectrum:Complexes={re:new Float64Array(top+1),im:new Float64Array(top+1)};
 for(let k=0;k<=top;k++){const w=shape(k/top);spectrum.re[k]=(k<first?full!.re[k]:t.re[k-first])*w;spectrum.im[k]=(k<first?full!.im[k]:t.im[k-first])*w}
 if(first&&typedDc!==undefined)spectrum.re[0]=typedDc;spectrum.im[0]=0;
 const size=sizeFor(2*(top+1)),dt=1/(t.stepHz*size),re=new Float64Array(size),im=new Float64Array(size);re[0]=spectrum.re[0];
 for(let k=1;k<=top;k++){re[k]=re[size-k]=spectrum.re[k];im[k]=spectrum.im[k];im[size-k]=-spectrum.im[k]}
 fft(re,im,true);const ohmsOf=(rho:number)=>rho>=-1&&rho<1?z0*((1+rho)/(1-rho)):null,timeSeconds:number[]=[],impulse:number[]=[],step:number[]=[],apparentOhms:(number|null)[]=[];let rho=0,prev=0;
 for(let i=0;i<size;i++){const v=re[(i+size/2)%size];timeSeconds.push((i-size/2)*dt);impulse.push(v);if(i)rho+=(prev+v)/2;prev=v;step.push(rho);const z=reflection?ohmsOf(rho):null;apparentOhms.push(z!==null&&Number.isFinite(z)?z:null)}
 return {points:count,fftPoints:size,timeStepSeconds:dt,window,dc:spectrum.re[0],dcSource:!first?'file':typedDc===undefined?'predicted':'typed',measuredFromHz:first*t.stepHz,timeSeconds,impulse,step,apparentOhms,peeled:reflection?peel(spectrum,t.stepHz,z0):undefined,reachSeconds:t.reachSeconds};
}
/** The line taken for many short pieces without loss, each as long as half a sample. What comes back first tells the first step; with it,
 * the waves behind that step are known, and so on (A. M. Bruckstein and T. Kailath, SIAM Review 29(3), 359-389, 1987, 10.1137/1029075;
 * C.-W. Hsue and T.-W. Pan, IEEE Trans. Microw. Theory Techn. 45(1), 32-38, 1997, 10.1109/22.552029). Loss is taken for reflection.
 * It starts sixteen samples early, for the part of a reflection at the port that the cut band puts before its time, and ends after
 * four thousand, which keeps long files quick; both numbers are our own. */
function peel(x:Complexes,stepHz:number,z0:number):{readonly timeSeconds:readonly number[];readonly ohms:readonly (number|null)[]}{
 const top=x.re.length-1,size=2*top,re=new Float64Array(size),im=new Float64Array(size),early=Math.min(16,top>>1),count=Math.min(top,4000)+early,dt=1/(size*stepHz),timeSeconds:number[]=[],ohms:(number|null)[]=[];
 // The real result of the inverse transform is the same as that of the forward one with the sign of time turned.
 for(let k=0;k<top;k++){re[k]=x.re[k];im[k]=-x.im[k];if(k){re[size-k]=x.re[k];im[size-k]=x.im[k]}}re[top]=x.re[top];
 const h=dft(re,im).re,u=Float64Array.from({length:count},(_,k)=>h[(k-early+size)%size]/size),d=new Float64Array(count);d[0]=1;let z:number|null=z0;
 for(let k=0;k<count;k++){
  const r:number=u[0]/d[0];if(!(Math.abs(r)<1))z=null;if(z!==null)z*=(1+r)/(1-r);timeSeconds.push((k-early+.5)*dt);ohms.push(z);if(z===null)continue;
  const q=1/Math.sqrt(1-r*r),left=count-k-1;for(let i=0;i<left;i++){const a=d[i],b=u[i],c=d[i+1],e=u[i+1];u[i]=(e-r*c)*q;d[i]=(a-r*b)*q}
 }
 return {timeSeconds,ohms};
}
