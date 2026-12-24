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
/** Fewest lines whose first 20-160 degree bands cover the range, each centred on an equal share of it. */
export function chooseTrlLines(effectivePermittivity:number,thruLengthM:number,startHz:number,stopHz:number):number[]{
 if(![effectivePermittivity,thruLengthM,startHz,stopHz].every(Number.isFinite)||effectivePermittivity<1||thruLengthM<0||startHz<=0||stopHz<=startHz)throw Error('Invalid TRL design inputs');
 const v=299792458/Math.sqrt(effectivePermittivity),count=Math.max(1,Math.ceil(Math.log(stopHz/startHz)/Math.log(8)-1e-9)),ratio=(stopHz/startHz)**(1/count);
 if(count>8)throw Error('頻率範圍太寬，請分段設計');
 // A line that is 90 degrees in the middle of [f, f*ratio] stays within 20-160 degrees for ratios up to 8.
 return Array.from({length:count},(_,k)=>thruLengthM+v/(2*startHz*ratio**k*(1+ratio))).reverse();
}
