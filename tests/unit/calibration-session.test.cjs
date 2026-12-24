const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {solRows}=require('../../build/packages/calibration/session');
const n=(id,v)=>({...parseTouchstone(id+'.s1p','# Hz S RI R 75\n1 '+v+' 0\n2 '+v+' 0'),sourceId:id});
test('SOL selection preserves distinct holdout, corrected values and invalid rows',()=>{
 const standards=[n('short',-1),n('load',0),n('open',1)],dut=n('dut',.25);
 const s={known:standards,measured:standards,dut};
 const rows=[...solRows(s)];
 assert.deepEqual(rows.map(q=>[q.index,q.frequencyHz,q.status,q.corrected]),[[0,1,'ok',{re:.25,im:0}],[1,2,'ok',{re:.25,im:0}]]);
 assert.throws(()=>solRows({...s,dut:standards[0]}),/不同來源/);
 assert.throws(()=>solRows({...s,measured:[standards[0],standards[0],standards[2]]}),/不同來源/);
 dut.mask[1]=0;const bad=[...solRows(s)];assert.equal(bad[1].status,'invalid');
 const malformed={...dut,data:new Float64Array(1)};
 assert.throws(()=>[...solRows({...s,dut:malformed})],/參考阻抗/);
});
