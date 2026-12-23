const test=require('node:test'),assert=require('node:assert/strict');
const {createDataBasedKit,restoreDataBasedKit}=require('../../build/packages/calibration/data-based-kit');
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
 const {prepareDualPortKit}=require('../../build/packages/calibration/automatic-kit-fit');
 const grid=Array.from({length:20},(_,i)=>i+1),a=net('a',1,grid),b=net('b',1,grid),c=net('c',1,grid),d=net('d',1,grid),t=net('e',2,grid);
 const q=prepareDualPortKit([a,b,c,c,d,d,t],{minHz:1,maxHz:20});
 assert.equal(q.commonPoints,20);assert.deepEqual(q.inputs.map(v=>v.slot),['p1-short','p2-short','p1-load','p2-load','p1-open','p2-open','p1-p2-thru']);
 assert.equal(q.inputs[1].network.sourceId,b.sourceId);
 assert.throws(()=>prepareDualPortKit([a,b,c,a,d,d,t]),/不同標準件類型/);
 assert.throws(()=>prepareDualPortKit([a,b,c,c,d,d,t],{minHz:1,maxHz:10}),/12/);
});

test('mixed SOLT requires all three source-bound reflection gates and retains the original full Thru',()=>{
 const {prepareMixedSoltKit}=require('../../build/packages/calibration/automatic-kit-fit');
 const {evaluateKitModel}=require('../../build/packages/calibration/kit-fit');
 const grid=Array.from({length:15},(_,i)=>(i+1)*1e9);
 const ids=['a','b','c','d'],nets=ids.map((id,i)=>net(id,i===3?2:1,grid));
 nets[0].data.forEach((_,i,a)=>{if(i%2===0)a[i]=1;});
 nets[1].data.forEach((_,i,a)=>{if(i%2===0)a[i]=-1;});
 nets[3].data.set([.025,.004,.92,-.1,.92,-.1,-.013,.002]);
 const kinds=['open','short','load','thru'],offset={delayPs:0,lossGohmPerS:0,offsetZ0:50};
 const params=[{C0:0,C1:0,C2:0,C3:0},{L0:0,L1:0,L2:0,L3:0},{loadRealOhm:50,loadImagOhm:0}];
 const results=kinds.slice(0,3).map((kind,i)=>({kind,sourceId:nets[i].sourceId,fit:{best:evaluateKitModel(nets[i],kind,offset,params[i],grid[0],grid.at(-1),.01)},holdout:{accepted:true,validationMaxError:0}}));
 const q={minHz:grid[0],maxHz:grid.at(-1),referenceZ0:50,tolerance:.01,results:[...results,{kind:'thru',sourceId:nets[3].sourceId,fit:null,holdout:null}]};
 const mixed=prepareMixedSoltKit(nets,q);
 assert.equal(mixed.thru,nets[3]);
 assert.deepEqual([...mixed.thru.data.slice(0,8)],[.025,.004,.92,-.1,.92,-.1,-.013,.002]);
 assert.equal(mixed.commonPoints,15);
 assert.deepEqual(mixed.reflections.map(r=>r.sourceId),nets.slice(0,3).map(n=>n.sourceId));
 assert.throws(()=>prepareMixedSoltKit(nets,{...q,results:q.results.map((r,i)=>i===1?{...r,holdout:{accepted:false,validationMaxError:.02}}:r)}),/short/);
 assert.throws(()=>prepareMixedSoltKit(nets,{...q,results:q.results.map((r,i)=>i===1?{...r,sourceId:'f'.repeat(64)}:r)}),/short/);
 const mismatch={...nets[3],freqHz:Float64Array.from(grid,v=>v+1)};
 assert.throws(()=>prepareMixedSoltKit([...nets.slice(0,3),mismatch],q),/frequency|頻/);
 const shifted={...results[0].fit.best,rows:results[0].fit.best.rows.map((r,i)=>i? r:{...r,frequencyHz:r.frequencyHz+1})};
 assert.throws(()=>prepareMixedSoltKit(nets,{...q,results:[{...results[0],fit:{best:shifted}},...q.results.slice(1)]}),/grid/);
});
