const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {solRows,correctedNetwork}=require('../../build/packages/calibration/session');
const {writeTouchstone}=require('../../build/packages/project/touchstone-writer');
const n=(id,v)=>({...parseTouchstone(id+'.s1p','# Hz S RI R 75\n1 '+v+' 0\n2 '+v+' 0'),sourceId:id});
test('SOL selection preserves distinct holdout, derived network and invalid rows',()=>{
 const standards=[n('short',-1),n('load',0),n('open',1)],dut=n('dut',.25);
 const s={known:standards,measured:standards,dut};
 const rows=[...solRows(s)];const corrected=correctedNetwork(s,rows);
 assert.equal(corrected.z0[0].re,75);
 assert.deepEqual([...corrected.freqHz],[1,2]);assert.deepEqual([...corrected.data],[.25,0,.25,0]);
 assert.equal(corrected.sourceId,'');assert.match(writeTouchstone(corrected),/# Hz S RI R 75/);
 assert.throws(()=>solRows({...s,dut:standards[0]}),/不同來源/);
 assert.throws(()=>solRows({...s,measured:[standards[0],standards[0],standards[2]]}),/不同來源/);
 assert.throws(()=>correctedNetwork(s,rows.slice(1)),/頻點數/);
 dut.mask[1]=0;const bad=[...solRows(s)];assert.equal(bad[1].status,'invalid');
 assert.throws(()=>correctedNetwork(s,bad),/無效/);
 const malformed={...dut,data:new Float64Array(1)};
 assert.throws(()=>[...solRows({...s,dut:malformed})],/參考阻抗/);
});

test('model standard uses exact 75-ohm grid and passive lumped impedance',()=>{
 const {modeledStandard}=require('../../build/packages/calibration/standard-network');
 const dut=n('dut',.25),model=modeledStandard(dut,{kind:'load',impedance:{re:50,im:0}});
 assert.deepEqual([...model.freqHz],[1,2]);assert.equal(model.z0[0].re,75);
 for(let i=0;i<2;i++)assert.ok(Math.abs(model.data[i*2]+.2)<1e-14);
 assert.equal(model.sourceId,'');assert.deepEqual([...dut.data],[.25,0,.25,0]);
 assert.throws(()=>modeledStandard(dut,{kind:'load',impedance:{re:-1,im:0}}),/被動/);
});

test('reusable SOL coefficients match one-shot for multiple independent DUTs and preserve solve gaps',()=>{
 const {solveSolCoefficients,applySolCoefficients}=require('../../build/packages/calibration/sol-coefficients');
 const known=[n('short',-1),n('load',0),n('open',1)];
 const coeff=solveSolCoefficients(known,known);
 assert.ok(Object.isFrozen(coeff.rows));assert.ok(Object.isFrozen(coeff.rows[0].solution.terms.directivity));
 for(const dut of [n('dut-a',.25),n('dut-b',-.4)]){
  assert.deepEqual([...applySolCoefficients(coeff,dut)],[...solRows({known,measured:known,dut})]);
 }
 assert.throws(()=>[...applySolCoefficients(coeff,known[0])],/不同來源/);
 const wrong=n('wrong',.25);wrong.freqHz[1]=3;
 assert.throws(()=>[...applySolCoefficients(coeff,wrong)],/網格/);
 known[1].mask[1]=0;const bad=solveSolCoefficients(known,known);
 assert.equal([...applySolCoefficients(bad,n('dut-c',.1))][1].status,'invalid');
 assert.equal([...applySolCoefficients(coeff,n('dut-c',.1))][1].status,'ok');
});

test('transient coefficient cache reuses only the same snapshots and clears on replacement',()=>{
 const {SolCoefficientCache}=require('../../build/packages/calibration/coefficient-cache');
 const {ownParsed}=require('../../build/packages/model/parsed-ownership');
 const view=(id,v)=>ownParsed({net:n(id,v),table:undefined}).net;
 const standards=[view('short',-1),view('load',0),view('open',1)];
 const cache=new SolCoefficientCache(),first=cache.resolve(standards,standards);
 assert.equal(first.reused,false);
 const second=cache.resolve(standards,standards);
 assert.equal(second.reused,true);assert.equal(first.coefficients,second.coefficients);
 const changed=[view('short',-1),standards[1],standards[2]];
 assert.equal(cache.resolve(changed,standards).reused,false);
 cache.clear();assert.equal(cache.resolve(changed,standards).reused,false);
});

test('coefficient reconciliation keeps unrelated imports but clears missing or replaced standard snapshots',()=>{
 const {SolCoefficientCache}=require('../../build/packages/calibration/coefficient-cache');
 const {ownParsed}=require('../../build/packages/model/parsed-ownership');
 const view=(id,v)=>ownParsed({net:n(id,v),table:undefined}).net;
 const standards=[view('short',-1),view('load',0),view('open',1)],cache=new SolCoefficientCache();
 const first=cache.resolve(standards,standards);
 cache.retain([...standards,...standards]);assert.equal(cache.resolve(standards,standards).coefficients,first.coefficients);
 cache.retain([undefined,...standards.slice(1),...standards]);assert.equal(cache.resolve(standards,standards).reused,false);
 cache.retain([view('short',-1),...standards.slice(1),...standards]);assert.equal(cache.resolve(standards,standards).reused,false);
});
