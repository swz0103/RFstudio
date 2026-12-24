const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {connectionRows}=require('../../build/packages/analysis/two-port-workspace');
const n=(id,t)=>({...parseTouchstone('x.s2p','# Hz S RI R 50\n1 0 0 '+t+' 0 '+t+' 0 0 0\n2 0 0 '+t+' 0 '+t+' 0 0 0'),sourceId:id});
/** The rows of an operation as a network, for the next operation. */
const network=(ref,rows)=>{assert.ok(rows.every(q=>q.status==='ok'));return {...ref,sourceId:'',freqHz:Float64Array.from(rows,q=>q.frequencyHz),data:Float64Array.from(rows.flatMap(q=>q.value.flat().flatMap(v=>[v.re,v.im]))),mask:new Uint8Array(rows.length*ref.ports**2).fill(1)}};
const worst=rows=>Math.max(...rows.map(q=>q.status==='ok'?Math.max(...q.value.flat().map(v=>Math.hypot(v.re,v.im))):Infinity));
test('cascade, oriented deembedding and distinct reference verification',()=>{
 const l=n('left',.8),r=n('right',.6),d=n('dut',.5),ld=network(l,[...connectionRows('cascade',[l,d])]),m=network(l,[...connectionRows('cascade',[ld,r])]);
 const rows=[...connectionRows('deembed',[m,l,r])],out={...network(m,rows),sourceId:'result'};
 assert.ok(rows.every(q=>q.status==='ok'&&q.reembedResidual<1e-12));for(let i=0;i<out.data.length;i++)assert.ok(Math.abs(out.data[i]-d.data[i])<1e-12);
 const v=[...connectionRows('verify',[out,d])];assert.ok(worst(v)<1e-9);
 assert.ok(worst([...connectionRows('verify',[l,d])])>.01);
 assert.throws(()=>[...connectionRows('verify',[d,d])],/distinct/);
 d.mask[0]=0;const bad=[...connectionRows('cascade',[l,d])];assert.equal(bad[0].status,'invalid');
 d.freqHz[1]=3;assert.throws(()=>[...connectionRows('cascade',[l,d])],/Grid/);
});

test('verification supports S1P and S4P and shows missing points',()=>{
 const make=(ports,id,v)=>({ports,sourceId:id,waveDef:'power',z0:Array.from({length:ports},()=>({re:50,im:0})),freqHz:new Float64Array([1e9,2e9]),data:Float64Array.from({length:4*ports*ports},(_,i)=>i%2===0?v:0),mask:new Uint8Array(2*ports*ports).fill(1)});
 for(const ports of [1,4]){const a=make(ports,'a',.25),b=make(ports,'b',.125),rows=[...connectionRows('verify',[a,b])];assert.equal(worst(rows),.125);if(ports===1)assert.throws(()=>[...connectionRows('cascade',[a,b])],/Unsupported/);else{const cascade=[...connectionRows('cascade',[a,b])];assert.equal(cascade.length,2);assert.ok(cascade.every(r=>r.status==='ok'&&r.value.length===4));assert.throws(()=>[...connectionRows('cascade',[a,make(2,'other',.1)])],/Port count/);}b.mask[0]=0;assert.equal(worst([...connectionRows('verify',[a,b])]),Infinity);}
});
