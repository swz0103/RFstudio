/** Principal result in [-180, 180); invalid values stay NaN, signed zero becomes +0. */
export function wrapDegrees(value:number):number {
 const degrees=value%360;
 return degrees>=180?degrees-360:degrees< -180?degrees+360:degrees===0?0:degrees;
}

/** Version-1 phase-curve contract: endpoints are principal atan2 phases in
 * [-180, 180], t is inside the segment. Exactly +/-180 retains its observed
 * direction. The interpolated value is unwrapped locally; wrap only the result.
 * This does not define zero-magnitude projection, marker delta or global unwrap. */
export function interpolatePrincipalDegrees(from:number,to:number,t:number):number {
 const step=to-from;
 return from+t*(step>180?step-360:step< -180?step+360:step);
}

/** Shortest signed phase difference; a half-turn keeps the observed direction.
 * Reduce operands separately to avoid overflow for finite, unwrapped inputs. */
export function wrappedPhaseDelta(from:number,to:number):number{
 if(!Number.isFinite(from)||!Number.isFinite(to))return NaN;
 const a=from%360,b=to%360,d=b-a;
 let result=d%360;
 if(result>180)result-=360;else if(result< -180)result+=360;
 if(Math.abs(result)===180)result=to>=from?180:-180;
 return result===0?0:result;
}
/** Unwrap each valid run independently. Missing phase never bridges a gap. */
export function unwrapDegrees(values:Iterable<number>):number[]{
 const out:number[]=[];let previous=NaN,accumulated=NaN;
 for(const v of values){
  if(!Number.isFinite(v)){out.push(NaN);previous=accumulated=NaN;continue;}
  accumulated=Number.isFinite(previous)?accumulated+wrappedPhaseDelta(previous,v):wrapDegrees(v);
  out.push(accumulated);previous=v;
 }
 return out;
}
/** Group delay in seconds. Frequency in Hz, phase in degrees.
 * Nonuniform three-point derivative inside each valid run; one-sided secants
 * at endpoints; singleton runs have no derivative. Never cross missing phase. */
export function groupDelaySeconds(frequencyHz:readonly number[],principalDegrees:readonly number[]):number[]{
 if(frequencyHz.length!==principalDegrees.length)throw Error('頻率與相位長度不一致');
 let previous=-Infinity;
 for(const f of frequencyHz){if(!Number.isFinite(f)||f<0||f<=previous)throw Error('頻率須非負且嚴格遞增');previous=f;}
 const phase=principalDegrees,out=Array<number>(phase.length).fill(NaN);
 // Local phase increments avoid subtracting two large accumulated phase values.
 const slope=(a:number,b:number)=>{const step=wrappedPhaseDelta(phase[a],phase[b]),df=frequencyHz[b]-frequencyHz[a],q=step/df;return Number.isFinite(q)?q/(-360):(step/(-360))/df;};
 for(let i=0;i<phase.length;){
  if(!Number.isFinite(phase[i])){i++;continue;}
  const start=i;while(i<phase.length&&Number.isFinite(phase[i]))i++;
  if(i-start<2)continue;
  const end=i-1;out[start]=slope(start,start+1);out[end]=slope(end-1,end);
  for(let k=start+1;k<end;k++){
   const h0=frequencyHz[k]-frequencyHz[k-1],h1=frequencyHz[k+1]-frequencyHz[k];
   const span=h0+h1;out[k]=(h1/span)*slope(k-1,k)+(h0/span)*slope(k,k+1);
  }
 }
 return out.map(v=>Number.isFinite(v)?v:NaN);
}
