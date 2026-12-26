/** A number for people: fixed places, a true minus sign, no minus zero, nothing for an unknown value. */
export const fixed=(v:number|undefined,places=1)=>v===undefined||!Number.isFinite(v)?'':(Math.abs(v)<.5*10**-places?0:v).toFixed(places).replace('-','−');
/** A number for reading: `digits` significant, a real minus sign, no exponent for ordinary sizes. */
export const show=(v:number|undefined,digits=4)=>v===undefined||Number.isNaN(v)?'':Number.isFinite(v)?String(Number(v.toPrecision(digits))).replace('-','−'):v>0?'∞':'−∞';
