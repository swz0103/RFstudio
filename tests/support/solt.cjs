'use strict';
// SOLT helpers for the tests: ideal standards, and two-port files of the reflect standards given to the solver port by port.
const {calibrateSeparateSoltBatch}=require('../../build/packages/calibration/solt-sweep');
/** Ideal two-port standards on the grid of `reference`: a disconnected short, load or open on both ports, or a zero-length thru. */
function idealSoltStandard(reference,kind){
 const n=reference.freqHz.length,g=kind==='short'?-1:kind==='open'?1:0,t=kind==='thru'?1:0;
 return {ports:2,waveDef:'power',freqHz:Float64Array.from(reference.freqHz),data:Float64Array.from({length:n*8},(_,i)=>[g,0,t,0,t,0,g,0][i%8]),mask:new Uint8Array(n*4).fill(1),z0:reference.z0,sourceId:'ideal-model:'+kind};
}
/** The four standards as ideal, in the order the solver takes them: short, load, open and the thru. */
function idealStandards(reference){return {known:['short','load','open'].map(k=>idealSoltStandard(reference,k)),knownThru:idealSoltStandard(reference,'thru')}}
const port=(n,p)=>{
 const count=n.mask.length/4,data=new Float64Array(count*2),mask=new Uint8Array(count);
 for(let i=0;i<count;i++){data.set(n.data.slice(i*8+p*6,i*8+p*6+2),i*2);mask[i]=n.mask[i*4+p*3];}
 return {...n,ports:1,z0:[n.z0[p]],data,mask,sourceId:n.sourceId+'#'+(p+1)};
};
const pair=n=>[port(n,0),port(n,1)];
/** Several devices on one set of standards. */
const calibrateSoltBatch=s=>calibrateSeparateSoltBatch({...s,known:s.known.map(pair),measured:s.measured.map(pair)});
/** One device. */
function* calibrateSolt({dut,...s}){for(const row of calibrateSoltBatch({...s,duts:[dut]}))yield row.rows[0];}
module.exports={calibrateSolt,calibrateSoltBatch,idealSoltStandard,idealStandards};
