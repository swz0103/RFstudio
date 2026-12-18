const test=require('node:test'),assert=require('node:assert/strict');
const {createDataBasedKit,restoreDataBasedKit}=require('../build/packages/calibration/data-based-kit');
// Schema and refusal tests only; these are not physical measurement evidence.
const net=(id,ports=1,grid=[1,2,3])=>({sourceId:id.repeat(64),ports,waveDef:'power',freqHz:Float64Array.from(grid),z0:Array.from({length:ports},()=>({re:50,im:0})),data:new Float64Array(grid.length*2*ports*ports),mask:new Uint8Array(grid.length*ports*ports).fill(1)});
test('portable data kit exact intersection and transactional source resolution',()=>{
 const a=net('a'),b=net('b',1,[0,1,3]),c=net('c'),d=net('d',2,[1,3,4]),ns=[a,a,b,b,c,c,d];
 assert.throws(()=>createDataBasedKit(ns,'exact','plane'),/identical/);
 const m=createDataBasedKit(ns,'exact-subset','plane');assert.equal(m.commonExactPoints,2);assert.equal(m.minHz,1);assert.equal(m.maxHz,3);
 const lookup=id=>ns.find(n=>n.sourceId===id);
 assert.deepEqual(restoreDataBasedKit(JSON.parse(JSON.stringify(m)),lookup).manifest,m);
 assert.throws(()=>restoreDataBasedKit(m,id=>id===d.sourceId?undefined:lookup(id)),/Original characterized source/);
 assert.throws(()=>restoreDataBasedKit({...m,commonExactPoints:9},lookup),/metadata/);
 assert.throws(()=>restoreDataBasedKit({...m,assignments:[...m.assignments].reverse()},lookup),/slot order/);
 assert.throws(()=>createDataBasedKit([a,a,a,b,c,c,d],'exact-subset','plane'),/distinct/);
 assert.throws(()=>createDataBasedKit(ns,'exact-subset',' '),/reference plane/);
 b.mask[0]=0;assert.throws(()=>restoreDataBasedKit(m,lookup),/Invalid characterized observation/);
});

test('dual port kit role planner preserves distinct short source, rejects cross-kind reuse and refuses insufficient common frequencies',()=>{
 const {prepareDualPortKit}=require('../build/packages/calibration/automatic-kit-fit');
 const grid=Array.from({length:20},(_,i)=>i+1),a=net('a',1,grid),b=net('b',1,grid),c=net('c',1,grid),d=net('d',1,grid),t=net('e',2,grid);
 const q=prepareDualPortKit([a,b,c,c,d,d,t],{minHz:1,maxHz:20});
 assert.equal(q.commonPoints,20);assert.deepEqual(q.inputs.map(v=>v.slot),['p1-short','p2-short','p1-load','p2-load','p1-open','p2-open','p1-p2-thru']);
 assert.equal(q.inputs[1].network.sourceId,b.sourceId);
 assert.throws(()=>prepareDualPortKit([a,b,c,a,d,d,t]),/不同標準件類型/);
 assert.throws(()=>prepareDualPortKit([a,b,c,c,d,d,t],{minHz:1,maxHz:10}),/12/);
});
