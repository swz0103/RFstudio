'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),B='../../build/packages/rf-visio/';
const {emptyDrawing,addShape,connect,portsAfterSwap,swapPart,setLocked,portPosition}=require(B+'drawing'),{spec}=require(B+'symbols');
const at=(id,kind,x,extra={})=>({id,kind,x,y:100,width:60,height:60,label:spec(kind).name,...extra}),wire=(d,a,p,b,q)=>connect(d,{id:a+b,from:{shapeId:a,portId:p},to:{shapeId:b,portId:q}});
let d=emptyDrawing();for(const s of [at('a','lna',0,{params:{gainDb:15,nfDb:1,value:'X1'}}),at('s','splitter',200),at('b','filter',400),at('c','filter',400)])d=addShape(d,s);
d=wire(wire(wire(d,'a','out','s','in'),'s','out1','b','in'),'s','out2','c','in');
test('a part changes and keeps its wires on the side they were on',()=>{
 const before=JSON.stringify(d),q=swapPart(d,'s','switch');assert.equal(JSON.stringify(d),before);assert.equal(q.connectors.length,3);const s=q.shapes.find(v=>v.id==='s');assert.equal(s.kind,'switch');assert.equal(s.label,spec('switch').name);
 for(const w of q.connectors)assert.ok(portPosition(q,w.from)&&portPosition(q,w.to));assert.ok(portPosition(q,q.connectors[1].from).y<portPosition(q,q.connectors[2].from).y,'upper stays upper');
 assert.equal(portsAfterSwap(d,'s','filter'),null,'two outputs do not fit on one');assert.throws(()=>swapPart(d,'s','filter'),/接點/);assert.throws(()=>swapPart(setLocked(d,['s'],true),'s','switch'),/unlocked/);
});
test('size keeps its scale and place, and a gain does not become a loss',()=>{
 const big={...d,shapes:d.shapes.map(s=>s.id==='a'?{...s,width:2*spec('lna').width,height:2*spec('lna').height}:s)},q=swapPart(big,'a','attenuator').shapes[0],c=spec('attenuator');
 assert.deepEqual([q.width,q.height],[2*c.width,2*c.height]);assert.ok(Math.abs(q.x+q.width/2-spec('lna').width)<1e-9);assert.deepEqual(q.params,{value:'X1'});assert.equal(swapPart(d,'a','pa').shapes[0].params.gainDb,15);
});
