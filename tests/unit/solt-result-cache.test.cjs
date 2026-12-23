'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {ownParsed}=require('../../build/packages/model/parsed-ownership');
const {prepareSolt,idealSoltStandard}=require('../../build/packages/calibration/solt-session');
const {calibrateSolt}=require('../../build/packages/calibration/solt-sweep');
const {SoltResultCache}=require('../../build/packages/calibration/solt-result-cache');
const {soltTouchstone,soltDiagnosticCsv,soltComparisonCsv}=require('../../build/packages/calibration/solt-export');
const raw={ports:2,waveDef:'power',freqHz:new Float64Array([1e9,2e9]),z0:[{re:50,im:0},{re:50,im:0}],data:new Float64Array([.1,.2,.05,0,.7,.1,.2,.3,.1,.2,.05,0,.7,.1,.2,.3]),mask:new Uint8Array(8).fill(1),sourceId:'dut'};
const own=n=>ownParsed({net:n,table:undefined}).net;
const make=()=>({standardMode:'ideal',measured:['short','load','open'].map(k=>own({...idealSoltStandard(raw,k),sourceId:k})),measuredThru:own({...idealSoltStandard(raw,'thru'),sourceId:'thru'}),dut:own(raw),isolation:{kind:'explicit-zero'}});
test('exact immutable input snapshots reuse SOLT rows and all export bytes',()=>{
 const s=make(),c=new SoltResultCache(),rows=[...calibrateSolt(prepareSolt(s))];
 assert.ok(rows.every(q=>q.status==='ok'));assert.equal(c.lookup(s),undefined);
 c.remember(s,rows);const hit=c.lookup({...s,measured:[...s.measured]});assert.equal(hit,rows);
 const fresh=[...calibrateSolt(prepareSolt(s))];
 assert.deepEqual(hit,fresh);
 for(const fn of [soltTouchstone,soltDiagnosticCsv,soltComparisonCsv])assert.equal(fn(s.dut,hit,'test'),fn(s.dut,fresh,'test'));
 assert.throws(()=>{hit[0].corrected[0][0].re=3},TypeError);
 assert.equal(c.lookup({...s,dut:own(raw)}),undefined);assert.equal(c.lookup({...s,standardMode:'known'}),undefined);
 c.retain(new Set(['short','open','thru','dut']));assert.equal(c.lookup(s),undefined);
});
test('mutable input and over-budget rows are not cached',()=>{
 const s=make(),rows=[...calibrateSolt(prepareSolt(s))],c=new SoltResultCache(1);
 c.remember(s,rows);assert.equal(c.lookup(s),undefined);
 const other=new SoltResultCache();other.remember({...s,dut:raw},rows);assert.equal(other.lookup(s),undefined);
});
