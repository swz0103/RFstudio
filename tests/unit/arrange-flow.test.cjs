'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),B='../../build/packages/rf-visio/';
const {emptyDrawing,addShape,connect,wirePoints,shapeBounds,setLocked}=require(B+'drawing'),{arrangeSignalFlow}=require(B+'arrange'),{refreshSmart}=require(B+'smart-route');
const draw=(...parts)=>parts.reduce((d,[id,kind,x,y])=>addShape(d,{id,kind,x,y,width:60,height:60,label:id}),emptyDrawing());
const wire=(d,a,b,to='in',from='out')=>connect(d,{id:a+b,from:{shapeId:a,portId:from},to:{shapeId:b,portId:to}});
const ids=d=>d.shapes.map(s=>s.id),tidy=d=>refreshSmart(d,arrangeSignalFlow(d,ids(d))),at=(d,id)=>shapeBounds(d.shapes.find(s=>s.id===id));
const apart=d=>{const b=d.shapes.map(shapeBounds);b.forEach((p,i)=>b.slice(i+1).forEach(q=>assert.ok(p.x+p.width<=q.x||q.x+q.width<=p.x||p.y+p.height<=q.y||q.y+q.height<=p.y,'two parts overlap')))};
const front=()=>{let d=draw(['lna','amplifier',80,40],['bpf','filter',300,420],['mix','mixer',20,250],['lo','source',400,20],['pa','amplifier',210,120],['ant','antenna',60,480],['note','annotation',900,900]);d=wire(d,'lna','bpf');d=wire(d,'bpf','mix');d=wire(d,'lo','mix','lo');return wire(wire(d,'pa','mix','out','in'),'pa','ant')};

test('a receiver chain becomes one straight row with the oscillator below the mixer',()=>{
 const d=front(),before=JSON.stringify(d),q=tidy(d);assert.equal(JSON.stringify(d),before);apart(q);
 const row=['lna','bpf','mix','pa'].map(id=>at(q,id));row.slice(1).forEach((b,i)=>{assert.ok(b.x>row[i].x+row[i].width);assert.equal(b.y,row[i].y)});
 for(const id of ['lnabpf','bpfmix','pamix'])assert.equal(new Set(wirePoints(q,q.connectors.find(w=>w.id===id)).map(p=>p.y)).size,1,id+' is straight');
 assert.ok(at(q,'lo').y>at(q,'mix').y+at(q,'mix').height&&at(q,'lo').x<at(q,'pa').x);assert.ok(at(q,'ant').y+at(q,'ant').height<=at(q,'pa').y+at(q,'pa').height/2,'the antenna stands above its wire');
 assert.deepEqual(at(q,'note'),at(d,'note'),'a part without a wire stays');assert.deepEqual(tidy(q).shapes,q.shapes,'a second time changes nothing');
});
test('branches are stacked and nothing overlaps',()=>{
 let d=front();for(const [id,kind,x,y] of [['if','amplifier',300,560],['det','filter',500,600]])d=addShape(d,{id,kind,x,y,width:60,height:60,label:id});
 const q=tidy(wire(wire(d,'bpf','if'),'if','det'));apart(q);assert.equal(at(q,'if').x,at(q,'mix').x);assert.equal(at(q,'det').y,at(q,'if').y);
 assert.ok(Math.abs((at(q,'mix').y+at(q,'if').y)/2-at(q,'bpf').y)<1e-9,'a branch opens evenly around the part it leaves');
});
test('what cannot be put in order is said, and nothing moves',()=>{
 const two=draw(['a','amplifier',0,0],['b','filter',100,0]);assert.throws(()=>arrangeSignalFlow(two,['a','b']),/先用線/);
 const loop=wire(wire(two,'a','b'),'b','a');assert.throws(()=>arrangeSignalFlow(loop,['a','b']),/繞成一圈/);
 assert.throws(()=>arrangeSignalFlow(setLocked(wire(two,'a','b'),['a'],true),['a','b']),/鎖定/);
});
