export interface TrlLineDesignInput{
 readonly effectivePermittivity:number;readonly thruLengthM:number;
 readonly lineLengthsM:readonly number[];readonly startHz:number;readonly stopHz:number;
}
export interface TrlLineBand{readonly lengthM:number;readonly deltaLengthM:number;readonly offsetDelaySeconds:number;readonly deltaDelaySeconds:number;readonly firstMinHz:number;readonly firstMaxHz:number;}
export interface TrlCoverageInterval{readonly minHz:number;readonly maxHz:number;}
/** Constant effective permittivity design estimate, first 20–160 degree
 * band only. No claims of actual loss, impedance or measured validity. */
export function designTrlLines(input:TrlLineDesignInput){
 const {effectivePermittivity:e,thruLengthM:t,lineLengthsM:lines,startHz:f0,stopHz:f1}=input;
 if(![e,t,f0,f1].every(Number.isFinite)||e<=0||t<0||f0<=0||f1<=f0||!lines.length||lines.length>64||new Set(lines).size!==lines.length)throw Error('Invalid TRL design inputs');
 const velocity=299792458/Math.sqrt(e),thruDelaySeconds=t/velocity;
 const bands:TrlLineBand[]=lines.map(lengthM=>{
  const deltaLengthM=lengthM-t,deltaDelaySeconds=deltaLengthM/velocity,offsetDelaySeconds=lengthM/velocity,firstMinHz=20/(360*deltaDelaySeconds),firstMaxHz=160/(360*deltaDelaySeconds);
  if(![lengthM,deltaDelaySeconds,offsetDelaySeconds,firstMinHz,firstMaxHz].every(Number.isFinite)||deltaLengthM<=0||firstMinHz<=0||firstMaxHz<=firstMinHz)throw Error('Line must be longer than thru');
  return {lengthM,deltaLengthM,offsetDelaySeconds,deltaDelaySeconds,firstMinHz,firstMaxHz};
 });
 const coverage:TrlCoverageInterval[]=[];
 for(const q of bands.map(b=>({minHz:Math.max(f0,b.firstMinHz),maxHz:Math.min(f1,b.firstMaxHz)})).filter(b=>b.minHz<=b.maxHz).sort((a,b)=>a.minHz-b.minHz)){
  const last=coverage.at(-1);if(last&&q.minHz<=last.maxHz)coverage[coverage.length-1]={minHz:last.minHz,maxHz:Math.max(last.maxHz,q.maxHz)};else coverage.push(q);
 }
 const gaps:TrlCoverageInterval[]=[];let cursor=f0;for(const q of coverage){if(q.minHz>cursor)gaps.push({minHz:cursor,maxHz:q.minHz});cursor=q.maxHz;}if(cursor<f1)gaps.push({minHz:cursor,maxHz:f1});
 return {velocity,thruDelaySeconds,bands,coverage,gaps,fullyCovered:gaps.length===0,scope:'constant-epsilon-first-band-design-only' as const};
}
/** A line is good for 20° to 160°, so for 8 to 1 in frequency (the convention as R. B. Marks states it, IEEE Trans. MTT 39(7), 1991,
 * 10.1109/22.85388, section IV). Multiline TRL takes 15 lines and the thru. */
const PER_LINE=160/20,MOST_LINES=15;
/** Lines whose first 20-160 degree bands cover the range, each centred on an equal share of it: the fewest, and as many `more` as
 * are asked for, which shares the range out finer. */
export function chooseTrlLines(effectivePermittivity:number,thruLengthM:number,startHz:number,stopHz:number,more=0):number[]{
 if(![effectivePermittivity,thruLengthM,startHz,stopHz].every(Number.isFinite)||effectivePermittivity<1||thruLengthM<0||startHz<=0||stopHz<=startHz||!Number.isInteger(more)||more<0)throw Error('Invalid TRL design inputs');
 // A range of exactly 8 to 1 takes one line, also when the last digit of the logarithm is off.
 const v=299792458/Math.sqrt(effectivePermittivity),count=Math.max(1,Math.ceil(Math.log(stopHz/startHz)/Math.log(PER_LINE)-1e-9))+more,ratio=(stopHz/startHz)**(1/count);
 if(count>MOST_LINES)throw Error('頻率範圍太寬，請分段設計');
 // A line that is 90 degrees in the middle of [f, f*ratio] stays within 20-160 degrees for ratios up to 8.
 return Array.from({length:count},(_,k)=>thruLengthM+v/(2*startHz*ratio**k*(1+ratio))).reverse();
}
/** How much larger the errors of the contacts come out in the calibration than with a thru and one line of exactly 90°, at the
 * worst frequency of the range: the normalized standard deviation of Marks (10.1109/22.85388, eqs. 78 and 79), for lines without
 * loss. Every line then adds a e^{jβℓ} + b e^{−jβℓ} to the same element of its transfer matrix, with the same spread, and least
 * squares over N lines give a and b a variance in proportion to N/(N²−|s|²), s = Σ e^{−2jβℓ}. With one pair that is 1/|sin βΔℓ|. */
export function errorGrowth(extraDelaysSeconds:readonly number[],startHz:number,stopHz:number):number{
 const delays=[0,...extraDelaysSeconds],n=delays.length,span=Math.max(...delays)-Math.min(...delays);let worst=0;
 // No phase turns by more than 1° from one frequency to the next, or the range is cut in 100000 parts.
 const steps=Math.min(1e5,Math.ceil(360*span*(stopHz-startHz)));
 for(let k=0;k<=steps;k++){const w=4*Math.PI*(startHz+(stopHz-startHz)*k/steps);let re=0,im=0;for(const t of delays){re+=Math.cos(w*t);im-=Math.sin(w*t)}worst=Math.max(worst,Math.sqrt(2*n/Math.max(n*n-re*re-im*im,0)))}
 return worst;
}
