const assert=require('node:assert/strict');const {test}=require('node:test');
const {synthesizeLMatch,lMatchInput}=require('../build/packages/rf-core/l-match.js');
test('QuickSmith published 500-to-50 ohm at 100 MHz example',()=>{
 const load={re:500,im:0},q=synthesizeLMatch(50,load,1e8),lp=q.find(v=>v.series.kind==='L'&&v.shunt.kind==='C');
 assert.ok(Math.abs(lp.series.value*1e9-240)<2);assert.ok(Math.abs(lp.shunt.value*1e12-9.5)<.1);
 assert.equal(q.length,2);for(const v of q){const z=lMatchInput(v,load,1e8);assert.ok(Math.hypot(z.re-50,z.im)<1e-9);}
});
test('complex load topology and exact matched boundary',()=>{
 for(const z of [{re:15.7,im:5.3},{re:200,im:-100},{re:50,im:0}])for(const q of synthesizeLMatch(50,z,1.5e9)){const v=lMatchInput(q,z,1.5e9);assert.ok(Math.hypot(v.re-50,v.im)<1e-8);}
 assert.throws(()=>synthesizeLMatch(50,{re:0,im:1},1e9));
});
