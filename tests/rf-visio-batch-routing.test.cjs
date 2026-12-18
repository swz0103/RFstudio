const test=require('node:test'),assert=require('node:assert/strict');
const {emptyDrawing,addShape,connect}=require('../build/packages/rf-visio/drawing.js');
const {history,apply,undo}=require('../build/packages/rf-visio/editor.js');
test('selected network batch routing is atomic, preserves styles, endpoints, and external wires',()=>{
 const {routeSelectedWires}=require('../build/packages/rf-visio/routing.js'),{wirePoints,styleWire,setVisibility}=require('../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x,y,w,h] of [['a',0,40,20,20],['b',180,40,20,20],['c',320,40,20,20],['block',80,25,40,50]])d=addShape(d,{id,kind:'filter',x,y,width:w,height:h,label:id});
 d=connect(d,{id:'internal',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});d=connect(d,{id:'external',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'}});
 d=styleWire(d,'internal',{stroke:'#123456',endArrow:true});const original=JSON.stringify(d),q=routeSelectedWires(d,['a','b'],'internal',8,true);
 assert.equal(q.count,1);assert.equal(q.drawing.connectors[0].autoRouteClearance,8);assert.deepEqual(q.drawing.connectors[0].style,d.connectors[0].style);assert.deepEqual(q.drawing.connectors[1],d.connectors[1]);assert.deepEqual(q.drawing.shapes,d.shapes);
 const p=wirePoints(q.drawing,q.drawing.connectors[0]);assert.ok(p.some(v=>v.y<=17||v.y>=83));assert.ok(p.every((v,i)=>!i||v.x===p[i-1].x||v.y===p[i-1].y));
 const all=routeSelectedWires(d,['b'],'incident',8);assert.equal(all.count,2);assert.ok(all.drawing.connectors.every(w=>Array.isArray(w.bends)));
 assert.throws(()=>routeSelectedWires(d,['a','b'],'incident',100),/obstacle/);assert.equal(JSON.stringify(d),original);
 assert.equal(routeSelectedWires(setVisibility(d,['c'],false),['b'],'incident',8).count,1);
 assert.deepEqual(undo(apply(history(d),q.drawing)).present,d);
});
