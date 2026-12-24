'use strict';
/** Ideal two-port standards on the grid of `reference`: a disconnected short, load or open on both ports, or a zero-length thru. */
function idealSoltStandard(reference,kind){
 const n=reference.freqHz.length,g=kind==='short'?-1:kind==='open'?1:0,t=kind==='thru'?1:0;
 return {ports:2,waveDef:'power',freqHz:Float64Array.from(reference.freqHz),data:Float64Array.from({length:n*8},(_,i)=>[g,0,t,0,t,0,g,0][i%8]),mask:new Uint8Array(n*4).fill(1),z0:reference.z0,sourceId:'ideal-model:'+kind};
}
/** The four standards as ideal, in the order the solver takes them: short, load, open and the thru. */
function idealStandards(reference){return {known:['short','load','open'].map(k=>idealSoltStandard(reference,k)),knownThru:idealSoltStandard(reference,'thru')}}
module.exports={idealSoltStandard,idealStandards};
