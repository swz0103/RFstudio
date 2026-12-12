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
