const test=require('node:test'),assert=require('node:assert/strict');
const {emptyDrawing,addShape,connect}=require('../../build/packages/rf-visio/drawing.js');
const {history,apply,undo}=require('../../build/packages/rf-visio/editor.js');

test('matrix arrangement centers unequal cells, respects selection order, rigid group wires and atomic lock refusal',()=>{
 const {arrangeGrid}=require('../../build/packages/rf-visio/arrange.js'),{groupShapes,selectionBounds,setLocked}=require('../../build/packages/rf-visio/drawing.js'),{setWireBends}=require('../support/drawing-tools.cjs'),{parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y,width,height] of [['a',0,0,20,20],['b',40,0,20,20],['c',200,90,40,30],['d',70,100,30,10],['e',220,0,10,20]])d=addShape(d,{id,kind:'filter',x,y,width,height,label:id});
 d=groupShapes(d,['a','b'],'g');d=connect(d,{id:'inner',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});d=setWireBends(d,'inner',[{x:30,y:10}]);
 d=connect(d,{id:'outer',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'}});d=setWireBends(d,'outer',[{x:110,y:10}]);
 const original=JSON.stringify(d),q=arrangeGrid(d,['c','a','e','d'],2,10,15);
 const c=selectionBounds(q,['c']),g=selectionBounds(q,['a','b']),e=selectionBounds(q,['e']),r=selectionBounds(q,['d']);
 assert.equal(c.x,0);assert.equal(c.y,0);assert.equal(g.x,50);assert.equal(g.y,5);assert.equal(e.x,15);assert.equal(e.y,45);assert.equal(r.x,65);assert.equal(r.y,50);
 assert.deepEqual(q.connectors[0].bends,[{x:80,y:15}]);assert.deepEqual(q.connectors[1],d.connectors[1]);
 assert.equal(JSON.stringify(d),original);assert.deepEqual(arrangeGrid(q,['c','a','e','d'],2,10,15),q);
 const reopened=parseDrawing(JSON.stringify(q));assert.deepEqual(reopened,q);assert.deepEqual(undo(apply(history(d),q)).present,d);
 const locked=setLocked(d,['a'],true);assert.throws(()=>arrangeGrid(locked,['c','a','e','d'],2,10,15),/Locked/);
 assert.throws(()=>arrangeGrid(d,['a','b'],2,10,15),/independent/);assert.throws(()=>arrangeGrid(d,['a','c'],3,10,15),/Invalid grid/);
});

