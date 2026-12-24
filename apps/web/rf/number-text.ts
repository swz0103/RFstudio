/** A number for people: fixed places, a true minus sign, no minus zero, nothing for an unknown value. */
export const fixed=(v:number|undefined,places=1)=>v===undefined||!Number.isFinite(v)?'':(Math.abs(v)<.5*10**-places?0:v).toFixed(places).replace('-','−');
