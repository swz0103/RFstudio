const test=require('node:test');
const assert=require('node:assert/strict');
const {characterizeLineSweep}=require('../../build/packages/analysis/line-sweep.js');
function matched(freq,length,velocity){
 const data=new Float64Array(freq.length*8);
 for(let i=0;i<freq.length;i++){
  const p=-2*Math.PI*freq[i]*length/velocity;
  for(const off of [2,4]){data[i*8+off]=Math.cos(p);data[i*8+off+1]=Math.sin(p);}
 }
 return {ports:2,freqHz:Float64Array.from(freq),data,z0:[{re:50,im:0},{re:50,im:0}],waveDef:'power',mask:new Uint8Array(freq.length*4).fill(1),sourceId:'synthetic'};
}
test('sweep preserves grid, resolves wraps and rejects half-wave gaps',()=>{
 const v=2e8,length=.04,freq=[1e9,2.5e9,3e9,6e9,9e9];
 const input={longer:matched(freq,length,v),lengthM:length,referencePlane:'calibrated-line-ends',phaseVelocityMin:1.99e8,phaseVelocityMax:2.01e8};
 const rows=[...characterizeLineSweep(input)];
 assert.deepEqual(rows.map(x=>x.frequencyHz),freq);
 assert.equal(rows[1].status,'invalid');
 for(const i of [0,2,3,4]){
  const r=rows[i];assert.equal(r.status,'ok',r.diagnostic);
  assert.ok(Math.abs(r.value.gammaPerM.im-2*Math.PI*freq[i]/v)<1e-8);
  assert.ok(Math.abs(r.value.characteristicOhms.re-50)<1e-8);
 }
 assert.equal([...characterizeLineSweep({...input,phaseVelocityMin:1e7,phaseVelocityMax:3e8})][4].status,'invalid');
 assert.throws(()=>[...characterizeLineSweep({...input,shorter:{network:matched([1e9],.01,v),lengthM:.01}})],/grid/);
});
