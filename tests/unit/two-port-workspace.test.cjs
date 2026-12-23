const {connectionCsv}=require('../../build/packages/project/connection-export');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {connectionRows,connectionNetwork,verificationSummary}=require('../../build/packages/analysis/two-port-workspace');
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

test('verification supports S1P and S4P without treating residual as physical network',()=>{
 const make=(ports,id,v)=>({ports,sourceId:id,waveDef:'power',z0:Array.from({length:ports},()=>({re:50,im:0})),freqHz:new Float64Array([1e9,2e9]),data:Float64Array.from({length:4*ports*ports},(_,i)=>i%2===0?v:0),mask:new Uint8Array(2*ports*ports).fill(1)});
 for(const ports of [1,4]){const a=make(ports,'a',.25),b=make(ports,'b',.125),rows=[...connectionRows('verify',[a,b])],q=verificationSummary(rows,.13);assert.equal(q.accepted,true);assert.equal(q.maxError,.125);assert.equal(q.rmsError,.125);assert.equal(connectionCsv('verify',a,rows,'ids').split('\r\n')[0].split(',').length,11+2*ports*ports);if(ports===1)assert.throws(()=>[...connectionRows('cascade',[a,b])],/Unsupported/);else{const cascade=[...connectionRows('cascade',[a,b])];assert.equal(cascade.length,2);assert.ok(cascade.every(r=>r.status==='ok'&&r.value.length===4));assert.equal(connectionNetwork('cascade',a,cascade).ports,4);assert.throws(()=>[...connectionRows('cascade',[a,make(2,'other',.1)])],/Port count/);}b.mask[0]=0;assert.equal(verificationSummary([...connectionRows('verify',[a,b])],1).accepted,false);}
});
