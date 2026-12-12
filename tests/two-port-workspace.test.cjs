const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseTouchstone}=require('../build/packages/parsers/touchstone');
const {connectionRows,connectionNetwork,connectionCsv,verificationSummary}=require('../build/packages/analysis/two-port-workspace');
const n=(id,t)=>({...parseTouchstone('x.s2p','# Hz S RI R 50\n1 0 0 '+t+' 0 '+t+' 0 0 0\n2 0 0 '+t+' 0 '+t+' 0 0 0'),sourceId:id});
test('cascade, oriented deembedding and distinct reference verification',()=>{
 const l=n('left',.8),r=n('right',.6),d=n('dut',.5),ld=connectionNetwork('cascade',l,[...connectionRows('cascade',[l,d])]),m=connectionNetwork('cascade',l,[...connectionRows('cascade',[ld,r])]);
 const rows=[...connectionRows('deembed',[m,l,r])],out={...connectionNetwork('deembed',m,rows),sourceId:'result'};
 assert.ok(rows.every(q=>q.status==='ok'&&q.reembedResidual<1e-12));for(let i=0;i<out.data.length;i++)assert.ok(Math.abs(out.data[i]-d.data[i])<1e-12);
 const v=[...connectionRows('verify',[out,d])];assert.equal(verificationSummary(v,1e-9).accepted,true);
 assert.equal(verificationSummary([...connectionRows('verify',[l,d])],.01).accepted,false);
 assert.throws(()=>[...connectionRows('verify',[d,d])],/distinct/);assert.throws(()=>connectionNetwork('verify',out,v),/not a physical/);
 assert.match(connectionCsv('deembed',m,rows,'ids'),/reembed_residual/);
 d.mask[0]=0;const bad=[...connectionRows('cascade',[l,d])];assert.equal(bad[0].status,'invalid');assert.throws(()=>connectionNetwork('cascade',l,bad),/Invalid points/);
 d.freqHz[1]=3;assert.throws(()=>[...connectionRows('cascade',[l,d])],/Grid/);
});
