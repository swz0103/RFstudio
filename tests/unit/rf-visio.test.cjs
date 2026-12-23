const test=require('node:test');
const assert=require('node:assert/strict');
const {emptyDrawing,addShape,connect,moveShape,removeShape,symbols}=require('../../build/packages/rf-visio/drawing.js');
const {renderSvg}=require('../../build/packages/rf-visio/svg.js');
test('all RF symbols render and labels are escaped',()=>{
 let d=emptyDrawing();
 for(const [i,kind] of Object.keys(symbols).entries()) d=addShape(d,{id:String(i),kind,x:i*80,y:10,width:60,height:40,label:'<script>&'});
 const svg=renderSvg(d);
 assert.equal((svg.match(/&lt;script&gt;&amp;/g)||[]).length,Object.keys(symbols).length);
 assert.ok(!svg.includes('<script>'));
});
test('connector follows moved shape and is removed with endpoint',()=>{
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',200]]) d=addShape(d,{id,kind:'amplifier',x,y:20,width:60,height:40,label:id});
 d=connect(d,{id:'wire',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 assert.ok(renderSvg(d).includes('M70 40 H135 H135 H200'));
 const moved=moveShape(d,'b',300,80);
 assert.ok(renderSvg(moved).includes('M70 40 H185 V100 H300'));
 assert.equal(removeShape(moved,'b').connectors.length,0);
 assert.equal(d.shapes[1].x,200);
});

const {parseDrawing,snapMove,history,apply,undo,redo}=require('../../build/packages/rf-visio/editor.js');
test('validated document roundtrip and dangling connector rejection',()=>{
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:60,height:40,label:'BPF'});
 assert.deepEqual(parseDrawing(JSON.stringify(d)),d);
 assert.throws(()=>parseDrawing(JSON.stringify({...d,connectors:[{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'missing',portId:'in'}}]})));
});
test('grid snapping, undo redo and divergent edit',()=>{
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:60,height:40,label:'BPF'});
 const h=apply(history(d),snapMove(d,'a',34,46,10));
 assert.equal(h.present.shapes[0].x,30);
 assert.equal(h.present.shapes[0].y,50);
 assert.deepEqual(undo(h).present,d);
 assert.deepEqual(redo(undo(h)).present,h.present);
 assert.equal(apply(undo(h),snapMove(d,'a',60,60,10)).future.length,0);
});

const {worldPoint,zoomAt,hitShape,beginDrag,previewDrag,finishDrag}=require('../../build/packages/rf-visio/interaction.js');
test('zoom preserves cursor world position and drag commits once',()=>{
 const v={x:20,y:30,zoom:2},p={x:100,y:110};
 assert.deepEqual(worldPoint(p,zoomAt(v,p,4)),worldPoint(p,v));
 let d=emptyDrawing();
 for(const id of ['a','b'])d=addShape(d,{id,kind:'filter',x:10,y:20,width:60,height:40,label:id});
 assert.equal(hitShape(d,{x:20,y:30}),'b');
 const drag=beginDrag(d,{x:20,y:30}),h=history(d);
 assert.equal(previewDrag(drag,{x:44,y:53},10).shapes[1].x,30);
 assert.equal(h.present.shapes[1].x,10);
 const committed=finishDrag(h,drag,{x:44,y:53},10);
 assert.equal(committed.past.length,1);
 assert.deepEqual(undo(committed).present,d);
 assert.throws(()=>finishDrag(committed,drag,{x:44,y:53},10));
 assert.equal(finishDrag(h,drag,{x:20,y:30},10),h);
});

const {alignShapes,distributeShapes}=require('../../build/packages/rf-visio/arrange.js');
test('alignment and equal gaps preserve unselected shapes and original drawing',()=>{
 let d=emptyDrawing();
 for(const [id,x,y,width] of [['a',10,20,20],['b',60,40,40],['c',180,60,30],['d',300,90,20]])d=addShape(d,{id,kind:'filter',x,y,width,height:20,label:id});
 const ids=['a','b','c'];
 const a=alignShapes(d,ids,'middle');
 assert.deepEqual(a.shapes.map(s=>s.y),[40,40,40,90]);
 const b=distributeShapes(d,ids,'horizontal');
 assert.deepEqual(b.shapes.map(s=>s.x),[10,85,180,300]);
 assert.equal(d.shapes[1].x,60);
 assert.throws(()=>alignShapes(d,['a','missing'],'left'));
});

test('appearance roundtrip, batch patch and unsafe SVG color rejection',()=>{
 const {styleShapes}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 const {renderSvg}=require('../../build/packages/rf-visio/svg.js');
 let d=emptyDrawing();
 for(const id of ['a','b'])d=addShape(d,{id,kind:'filter',x:10,y:20,width:80,height:55,label:id});
 const styled=styleShapes(d,['a','b'],{stroke:'#112233',strokeWidth:3,lineType:'dash',fill:'#ffffff'});
 assert.deepEqual(parseDrawing(JSON.stringify(styled)),styled);
 assert.equal(d.shapes[0].style,undefined);
 assert.match(renderSvg(styled),/stroke="#112233" stroke-width="3"/);
 assert.throws(()=>styleShapes(d,['a'],{stroke:'url(https://example.com)'}));
 assert.throws(()=>styleShapes(d,['a'],{opacity:2}));
});

test('multi-selection drag preserves relative offsets and one undo',()=>{
 const {beginDrag,previewDrag,finishDrag}=require('../../build/packages/rf-visio/interaction.js');
 const {history,undo}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y] of [['a',13,17],['b',86,49],['c',200,100]])d=addShape(d,{id,kind:'filter',x,y,width:30,height:20,label:id});
 const drag=beginDrag(d,{x:15,y:19},['a','b']);
 const p={x:32,y:32},preview=previewDrag(drag,p,10);
 assert.deepEqual(preview.shapes.map(s=>[s.x,s.y]),[[30,30],[103,62],[200,100]]);
 const h=finishDrag(history(d),drag,p,10);
 assert.equal(h.past.length,1);
 assert.deepEqual(undo(h).present,d);
 assert.equal(previewDrag(drag,drag.start,10),d);
});

test('marquee selects only fully contained shapes in either direction',()=>{
 const {marqueeSelection}=require('../../build/packages/rf-visio/interaction.js');
 let d=emptyDrawing();
 for(const [id,x,y] of [['a',10,10],['b',40,20],['c',90,90]])d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id});
 assert.deepEqual(marqueeSelection(d,{x:0,y:0},{x:50,y:50}),['a']);
 assert.deepEqual(marqueeSelection(d,{x:65,y:50},{x:0,y:0}),['a','b']);
 assert.deepEqual(marqueeSelection(d,{x:10,y:10},{x:10,y:10}),[]);
});

test('smart snap aligns edges and preserves group offsets',()=>{
 const {beginDrag,guidedDrag}=require('../../build/packages/rf-visio/interaction.js');
 let d=emptyDrawing();
 for(const [id,x,y] of [['a',10,10],['b',40,10],['c',100,80]])d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id});
 const drag=beginDrag(d,{x:15,y:15},['a','b']);
 const result=guidedDrag(drag,{x:73,y:84},0,3);
 assert.deepEqual(result.drawing.shapes.map(s=>[s.x,s.y]),[[70,80],[100,80],[100,80]]);
 assert.equal(result.guides.length,2);
 assert.equal(guidedDrag(drag,drag.start,10,6).drawing,d);
});

test('geometry inspector preserves aspect ratio and rejects invalid dimensions',()=>{
 const {setGeometry,portPosition}=require('../../build/packages/rf-visio/drawing.js');
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:80,height:40,label:'A'});
 const n=setGeometry(d,'a',{width:120},true);
 assert.equal(n.shapes[0].height,60);
 assert.deepEqual(portPosition(n,{shapeId:'a',portId:'out'}),{x:130,y:50});
 assert.equal(d.shapes[0].width,80);
 assert.throws(()=>setGeometry(d,'a',{height:0}));
});

test('resize handles preserve opposite anchor and aspect ratio',()=>{
 const {resizeShape}=require('../../build/packages/rf-visio/interaction.js');
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:80,height:40,label:'A'});
 const n=resizeShape(d,'a','nw',{x:-40,y:-20},true).shapes[0];
 assert.deepEqual([n.x,n.y,n.width,n.height],[-30,0,120,60]);
 const e=resizeShape(d,'a','e',{x:40,y:0},true).shapes[0];
 assert.deepEqual([e.x,e.y,e.width,e.height],[10,10,120,60]);
 assert.equal(d.shapes[0].width,80);
});

test('orientation preserves port identity and document roundtrip',()=>{
 const {orientShapes,portPosition}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 const {hitShape}=require('../../build/packages/rf-visio/interaction.js');
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:80,height:40,label:'A'});
 const n=orientShapes(d,['a'],'rotate',90);
 const p=portPosition(n,{shapeId:'a',portId:'out'});
 assert.ok(Math.abs(p.x-50)<1e-9&&Math.abs(p.y-80)<1e-9);
 assert.equal(hitShape(n,{x:50,y:75}),'a');
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 const f=orientShapes(n,['a'],'flipX');
 assert.ok(Math.abs(portPosition(f,{shapeId:'a',portId:'out'}).y)<1e-9);
});

test('rotated and flipped resize keeps opposite world anchor',()=>{
 const {resizeShape}=require('../../build/packages/rf-visio/interaction.js');
 const {transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 for(const flipX of [false,true]){
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:80,height:40,label:'A',rotation:90,flipX});
 const s=d.shapes[0],anchor=transformPoint(s,0,20);
 const n=resizeShape(d,'a','e',{x:0,y:flipX?-40:40},true).shapes[0];
 assert.ok(Math.abs(n.width-120)<1e-9&&Math.abs(n.height-60)<1e-9);
 const p=transformPoint(n,0,n.height/2);
 assert.ok(Math.hypot(p.x-anchor.x,p.y-anchor.y)<1e-9);
 }
});

test('marquee respects rotated shape extent rather than original rectangle',()=>{
 const {marqueeSelection}=require('../../build/packages/rf-visio/interaction.js');
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:80,height:40,label:'A',rotation:90});
 assert.deepEqual(marqueeSelection(d,{x:10,y:20},{x:90,y:60}),[]);
 assert.deepEqual(marqueeSelection(d,{x:30,y:0},{x:70,y:80}),['a']);
});

test('rotated alignment uses visual edges',()=>{
 const {alignShapes}=require('../../build/packages/rf-visio/arrange.js');
 const {shapeBounds}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 d=addShape(d,{id:'a',kind:'filter',x:10,y:20,width:80,height:40,label:'A',rotation:90});
 d=addShape(d,{id:'b',kind:'filter',x:100,y:20,width:20,height:20,label:'B'});
 const n=alignShapes(d,['a','b'],'left');
 assert.ok(Math.abs(shapeBounds(n.shapes[0]).x-shapeBounds(n.shapes[1]).x)<1e-9);
});

test('group membership survives roundtrip and common rotation preserves spacing',()=>{
 const {groupShapes,ungroupShapes,expandGroups,rotateSelection}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',50]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=groupShapes(d,['a','b'],'g');
 assert.deepEqual(expandGroups(d,['a']),['a','b']);
 assert.deepEqual(parseDrawing(JSON.stringify(d)),d);
 const n=rotateSelection(d,['a'],90);
 assert.ok(Math.abs(n.shapes[1].y-n.shapes[0].y-40)<1e-9);
 assert.deepEqual(ungroupShapes(n,['a']).shapes.map(s=>s.groupId),[undefined,undefined]);
});

test('group scale and reflection preserve transformed port relationships',()=>{
 const {groupShapes,selectionBounds,scaleSelection,mirrorSelection,portPosition}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',90]])d=addShape(d,{id,kind:'filter',x,y:20,width:40,height:20,label:id,rotation:35,flipY:true});
 d=groupShapes(d,['a','b'],'g');
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const b=selectionBounds(d,['a']),e=d.connectors[0].from,p=portPosition(d,e);
 const n=scaleSelection(d,['a'],2),q=portPosition(n,e);
 assert.ok(Math.hypot(q.x-(b.x+2*(p.x-b.x)),q.y-(b.y+2*(p.y-b.y)))<1e-9);
 for(const axis of ['x','y']){
 const f=mirrorSelection(d,['a'],axis),v=portPosition(f,e);
 assert.ok(Math.hypot(v.x-(axis==='x'?2*b.x+b.width-p.x:p.x),v.y-(axis==='y'?2*b.y+b.height-p.y:p.y))<1e-9);
 assert.deepEqual(f.connectors,d.connectors);
 }
 assert.throws(()=>scaleSelection(d,['a'],0));
});

test('group scale and mirror preserve transformed port relationships',()=>{
 const {groupShapes,scaleSelection,mirrorSelection,portPosition}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',50]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id,rotation:35});
 d=groupShapes(d,['a','b'],'g');
 const e={shapeId:'a',portId:'out'},p=portPosition(d,e);
 const n=scaleSelection(d,['a'],2,{x:0,y:0}),q=portPosition(n,e);
 assert.ok(Math.hypot(q.x-2*p.x,q.y-2*p.y)<1e-9);
 const m=mirrorSelection(d,['a'],'x'),v=portPosition(m,e);
 assert.ok(Math.abs(v.x+p.x-80)<1e-9&&Math.abs(v.y-p.y)<1e-9);
});

test('group corner resize and stable z-order preserve identity',()=>{
 const {groupShapes,resizeSelectionCorner,reorderShapes,selectionBounds}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',50],['c',100]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=groupShapes(d,['a','b'],'g');
 const n=resizeSelectionCorner(d,['a'],'se',{x:60,y:20});
 assert.deepEqual(selectionBounds(n,['a']),{x:10,y:20,width:120,height:40});
 assert.deepEqual(reorderShapes(d,['a'],'front').shapes.map(s=>s.id),['c','a','b']);
 assert.deepEqual(reorderShapes(d,['a'],'forward').shapes.map(s=>s.id),['c','a','b']);
});

test('clipboard remaps internal wires and excludes external wires',()=>{
 const {groupShapes,copySelection,pasteSelection}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',50],['c',100]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=groupShapes(d,['a','b'],'g');
 d=connect(d,{id:'ab',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 d=connect(d,{id:'bc',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'}});
 let i=0;const n=pasteSelection(d,copySelection(d,['a']),()=> 'new'+(++i));
 assert.equal(n.drawing.shapes.length,5);assert.equal(n.drawing.connectors.length,3);
 const wire=n.drawing.connectors[2];assert.ok(n.ids.includes(wire.from.shapeId)&&n.ids.includes(wire.to.shapeId));
 assert.notEqual(n.drawing.shapes[3].groupId,'g');
});

test('rename preserves shape identity, wires and history',()=>{
 const {renameShape}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',50]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const n=renameShape(d,'a','Input <BPF>');
 assert.equal(n.shapes[0].id,'a');assert.deepEqual(n.connectors,d.connectors);
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.ok(renderSvg(n).includes('Input &lt;BPF&gt;'));
 assert.deepEqual(undo(apply(history(d),n)).present,d);
 assert.throws(()=>renameShape(d,'missing','x'));assert.throws(()=>renameShape(d,'a','x'.repeat(2001)));
});

test('hidden objects retain connections but disappear from export and selection',()=>{
 const {setVisibility}=require('../../build/packages/rf-visio/drawing.js');
 const {hitShape,marqueeSelection}=require('../../build/packages/rf-visio/interaction.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',50]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id==='a'?'HIDDEN_LABEL':'VISIBLE_LABEL'});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const n=setVisibility(d,['a'],false);
 assert.deepEqual(n.connectors,d.connectors);assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.equal(hitShape(n,{x:20,y:30}),null);assert.deepEqual(marqueeSelection(n,{x:0,y:0},{x:100,y:100}),['b']);
 assert.ok(!renderSvg(n).includes('HIDDEN_LABEL'));assert.ok(!renderSvg(n).includes('M30 30 H40 V30 H50'));
 assert.ok(renderSvg(setVisibility(n,['a'],true)).includes('HIDDEN_LABEL'));
});

test('group locks persist and reject geometry or deletion while allowing visibility',()=>{
 const {setLocked,assertLockedUnchanged,groupShapes,setVisibility}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',50]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=setLocked(groupShapes(d,['a','b'],'g'),['a'],true);
 assert.ok(d.shapes.every(s=>s.locked));assert.deepEqual(parseDrawing(JSON.stringify(d)),d);
 assert.throws(()=>assertLockedUnchanged(d,moveShape(d,'a',100,20)));
 assert.throws(()=>assertLockedUnchanged(d,removeShape(d,'b')));
 assert.doesNotThrow(()=>assertLockedUnchanged(d,setVisibility(d,['a'],false)));
 assert.doesNotThrow(()=>assertLockedUnchanged(d,setLocked(d,['a'],false)));
});

test('label typography persists, renders and rejects unsafe values',()=>{
 const {styleShapes,defaultStyle}=require('../../build/packages/rf-visio/drawing.js');
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:60,height:40,label:'BPF'});
 const n=styleShapes(d,['a'],{fontFamily:'monospace',textAlign:'right'});
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.ok(renderSvg(n).includes('x="60" y="56" text-anchor="end" font-family="monospace"'));
 assert.ok(renderSvg(d).includes('text-anchor="middle" font-family="sans-serif"'));
 assert.throws(()=>styleShapes(d,['a'],{fontFamily:'" onload="bad'}));
 assert.throws(()=>styleShapes(d,['a'],{textAlign:'justify'}));
 const {fontFamily,textAlign,...legacy}=defaultStyle;
 const old=addShape(emptyDrawing(),{...d.shapes[0],style:legacy});
 assert.deepEqual(parseDrawing(JSON.stringify(old)),old);
});

test('wire appearance roundtrip and safe arrow rendering',()=>{
 const {styleWire}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',50]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const n=styleWire(d,'w',{stroke:'#123456',strokeWidth:3,lineType:'dash',opacity:.5,startArrow:true,endArrow:true});
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 const svg=renderSvg(n);assert.ok(svg.includes('stroke="#123456"'));assert.ok(svg.includes('stroke-dasharray="8 5"'));assert.equal((svg.match(/M0 0 L-8 -4 L-8 4 Z/g)||[]).length,2);
 assert.throws(()=>styleWire(d,'w',{stroke:'url(evil)'}));assert.throws(()=>styleWire(d,'w',{opacity:2}));
 assert.deepEqual(undo(apply(history(d),n)).present,d);
});

test('wire hit testing covers bends, tolerance, stacking and hidden endpoints',()=>{
 const {hitWire}=require('../../build/packages/rf-visio/interaction.js');
 const {setVisibility}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 d=addShape(d,{id:'a',kind:'filter',x:10,y:20,width:20,height:20,label:'A'});
 d=addShape(d,{id:'b',kind:'filter',x:110,y:80,width:20,height:20,label:'B'});
 for(const id of ['w1','w2'])d=connect(d,{id,from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 assert.equal(hitWire(d,{x:70,y:60},2),'w2');
 assert.equal(hitWire(d,{x:50,y:33},2),'w2');
 assert.equal(hitWire(d,{x:50,y:40},2),null);
 assert.equal(hitWire(setVisibility(d,['a'],false),{x:70,y:60},2),null);
 assert.throws(()=>hitWire(d,{x:0,y:0},-1));
});

test('shared wire path matches SVG and independent deletion is undoable',()=>{
 const {wirePoints,wirePath,removeWire}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x,y] of [['a',10,20],['b',90,70]])d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const path=wirePath(wirePoints(d,d.connectors[0]));
 assert.equal(path,'M30 30 H60 V80 H90');assert.ok(renderSvg(d).includes(path));
 const n=removeWire(d,'w');assert.deepEqual(n.shapes,d.shapes);assert.equal(n.connectors.length,0);
 assert.deepEqual(undo(apply(history(d),n)).present,d);assert.throws(()=>removeWire(d,'missing'));
});

test('reconnect preserves wire style and identity, rejects invalid and locked ports, and roundtrips',()=>{
 const {reconnectWire,styleWire,setLocked,setVisibility}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',50],['c',90]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 d=styleWire(d,'w',{endArrow:true,strokeWidth:3});
 const e={shapeId:'c',portId:'in'},n=reconnectWire(d,'w','to',e);
 assert.deepEqual(n.connectors[0],{...d.connectors[0],to:e});
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.deepEqual(undo(apply(history(d),n)).present,d);
 assert.throws(()=>reconnectWire(d,'w','to',d.connectors[0].from));
 assert.throws(()=>reconnectWire(d,'w','to',{shapeId:'c',portId:'missing'}));
 assert.throws(()=>reconnectWire(setLocked(d,['b'],true),'w','to',e));
 assert.throws(()=>reconnectWire(setVisibility(d,['c'],false),'w','to',e));
});

test('nearest port respects transformed geometry, exclusion and visibility',()=>{
 const {nearestPort}=require('../../build/packages/rf-visio/interaction.js');
 const {portPosition,setLocked,setVisibility}=require('../../build/packages/rf-visio/drawing.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:40,height:20,label:'A',rotation:90});
 const e={shapeId:'a',portId:'out'},p=portPosition(d,e);
 assert.deepEqual(nearestPort(d,p,1),e);
 assert.equal(nearestPort(d,p,1,e),null);
 assert.equal(nearestPort(setLocked(d,['a'],true),p,1),null);
 assert.equal(nearestPort(setVisibility(d,['a'],false),p,1),null);
 assert.equal(nearestPort(d,{x:p.x+2,y:p.y},1),null);
 assert.throws(()=>nearestPort(d,p,-1));
});

test('endpoint preview snaps consistently without mutating drawing',()=>{
 const {previewWireEndpoint}=require('../../build/packages/rf-visio/interaction.js');
 const {portPosition,wirePoints,reconnectWire}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x,y] of [['a',10,20],['b',90,70],['c',150,120]])d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const before=JSON.stringify(d),target={shapeId:'c',portId:'in'},p=portPosition(d,target);
 const preview=previewWireEndpoint(d,'w','to',p,2);
 assert.deepEqual(preview.target,target);
 const next=reconnectWire(d,'w','to',target);
 assert.deepEqual(preview.points,wirePoints(next,next.connectors[0]));
 assert.equal(JSON.stringify(d),before);
 const free=previewWireEndpoint(d,'w','from',{x:300,y:400},2);
 assert.equal(free.target,null);assert.deepEqual(free.points[0],{x:300,y:400});
 assert.throws(()=>previewWireEndpoint(d,'missing','to',p,2));
});

test('manual wire waypoints round trip and share endpoint preview geometry',()=>{
 const {setWireBends,wirePoints,wirePath}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',100]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const bends=[{x:50,y:80},{x:70,y:90}];const n=setWireBends(d,'w',bends);
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.deepEqual(wirePoints(n,n.connectors[0]).slice(1,-1),bends);
 assert.match(wirePath(wirePoints(n,n.connectors[0])),/L50 80 L70 90/);
 assert.throws(()=>setWireBends(d,'w',[{x:Infinity,y:0}]));
 assert.throws(()=>setWireBends(d,'w',Array(65).fill({x:0,y:0})));
 assert.deepEqual(setWireBends(n,'w',undefined),d);
});

test('group-aware arrangement preserves member geometry, connectors and undo',()=>{
 const {groupShapes,selectionBounds,setLocked}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x,y,w,h,rotation] of [['a',10,20,20,10,90],['b',40,45,20,20,0],['c',100,80,40,20,0],['e',240,110,20,20,0],['other',400,300,20,20,0]])
  d=addShape(d,{id,kind:'filter',x,y,width:w,height:h,label:id,rotation});
 d=groupShapes(d,['a','b'],'g');
 d=connect(d,{id:'internal',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const original=JSON.stringify(d),a=d.shapes[0],b=d.shapes[1];
 const rigid=n=>{
  assert.equal(n.shapes[1].x-n.shapes[0].x,b.x-a.x);
  assert.equal(n.shapes[1].y-n.shapes[0].y,b.y-a.y);
  assert.equal(n.shapes[0].rotation,a.rotation);
  assert.deepEqual(n.connectors,d.connectors);
  assert.equal(n.shapes[4],d.shapes[4]);
  assert.deepEqual(undo(apply(history(d),n)).present,d);
 };
 const aligned=alignShapes(d,['a','c'],'bottom');rigid(aligned);
 const g=selectionBounds(aligned,['a']),single=selectionBounds(aligned,['c']);
 assert.ok(Math.abs(g.y+g.height-single.y-single.height)<1e-10);
 const spaced=distributeShapes(d,['a','c','e'],'horizontal');rigid(spaced);
 const bounds=['a','c','e'].map(id=>selectionBounds(spaced,[id]));
 assert.ok(Math.abs((bounds[1].x-bounds[0].x-bounds[0].width)-(bounds[2].x-bounds[1].x-bounds[1].width))<1e-10);
 assert.throws(()=>alignShapes(d,['a','b'],'left'));
 assert.throws(()=>distributeShapes(d,['a','b','c'],'horizontal'));
 assert.throws(()=>alignShapes(setLocked(d,['a'],true),['a','c'],'bottom'));
 assert.equal(JSON.stringify(d),original);
});

test('explicit orthogonal obstacle routing preserves wire identity and roundtrips',()=>{
 const {routeAroundObstacles}=require('../../build/packages/rf-visio/routing.js');
 const {wirePoints,shapeBounds,setVisibility,styleWire}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x,y,w,h,rotation] of [['a',0,40,20,20,0],['b',180,40,20,20,0],['block',85,30,30,40,0]])
  d=addShape(d,{id,kind:'filter',x,y,width:w,height:h,label:id,rotation});
 d=connect(d,{id:'wire',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 d=styleWire(d,'wire',{stroke:'#123456',endArrow:true});
 const old=JSON.stringify(d),n=routeAroundObstacles(d,'wire',10);
 assert.deepEqual(n.shapes,d.shapes);assert.deepEqual(n.connectors[0].style,d.connectors[0].style);
 assert.equal(n.connectors[0].id,'wire');
 const points=wirePoints(n,n.connectors[0]),rect=shapeBounds(d.shapes[2]);
 assert.equal(points.length,4);
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  assert.ok(a.x===b.x||a.y===b.y);
  if(a.x===b.x)assert.ok(a.x<=rect.x-10||a.x>=rect.x+rect.width+10||Math.max(a.y,b.y)<=rect.y-10||Math.min(a.y,b.y)>=rect.y+rect.height+10);
  else assert.ok(a.y<=rect.y-10||a.y>=rect.y+rect.height+10||Math.max(a.x,b.x)<=rect.x-10||Math.min(a.x,b.x)>=rect.x+rect.width+10);
 }
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.deepEqual(undo(apply(history(d),n)).present,d);
 assert.equal(JSON.stringify(d),old);
 const hidden=routeAroundObstacles(setVisibility(d,['block'],false),'wire',10);
 assert.deepEqual(hidden.connectors[0].bends,[]);
 assert.throws(()=>routeAroundObstacles(d,'wire',100),/inside an obstacle/);
 assert.throws(()=>routeAroundObstacles(d,'wire',-1));
 assert.throws(()=>routeAroundObstacles(d,'missing'));
});

test('multi-obstacle orthogonal fallback finds a route requiring more than two bends',()=>{
 const {routeAroundObstacles}=require('../../build/packages/rf-visio/routing.js');
 const {wirePoints,shapeBounds}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x,y,w,h] of [['a',0,40,20,20],['b',180,40,20,20],['middle',85,30,30,40],
  ['at',10,0,20,30],['ab',10,70,20,30],['bt',170,0,20,30],['bb',170,70,20,30]])
  d=addShape(d,{id,kind:'filter',x,y,width:w,height:h,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const n=routeAroundObstacles(d,'w',5);
 const points=wirePoints(n,n.connectors[0]);
 assert.ok(points.length>4&&points.length<=66);
 const obstacles=d.shapes.slice(2).map(shapeBounds);
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  assert.ok(a.x===b.x||a.y===b.y);
  for(const r of obstacles){
   if(a.x===b.x)assert.ok(a.x<=r.x-5||a.x>=r.x+r.width+5||Math.max(a.y,b.y)<=r.y-5||Math.min(a.y,b.y)>=r.y+r.height+5);
   else assert.ok(a.y<=r.y-5||a.y>=r.y+r.height+5||Math.max(a.x,b.x)<=r.x-5||Math.min(a.x,b.x)>=r.x+r.width+5);
  }
 }
 assert.deepEqual(routeAroundObstacles(d,'w',5),n);
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.deepEqual(undo(apply(history(d),n)).present,d);
});

test('manual waypoint edit changes only one persisted bend and is undoable',()=>{
 const {moveWireBend,setWireBends,wirePoints}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',120]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 assert.throws(()=>moveWireBend(d,'w',0,{x:40,y:40}));
 d=setWireBends(d,'w',[{x:40,y:50},{x:90,y:50}]);
 const n=moveWireBend(d,'w',0,{x:60,y:70});
 assert.deepEqual(n.connectors[0].bends,[{x:60,y:70},{x:90,y:50}]);
 assert.deepEqual(d.connectors[0].bends,[{x:40,y:50},{x:90,y:50}]);
 assert.equal(n.shapes,d.shapes);assert.deepEqual(wirePoints(n,n.connectors[0]).slice(1,-1),n.connectors[0].bends);
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.deepEqual(undo(apply(history(d),n)).present,d);
 assert.throws(()=>moveWireBend(d,'w',2,{x:40,y:50}));
 assert.throws(()=>moveWireBend(d,'w',0,{x:Infinity,y:0}));
});

test('multi-page engineering book roundtrip keeps drawings separate and rejects malformed pages',()=>{
 const {parseDrawingBook,serializeDrawingBook}=require('../../build/packages/rf-visio/book.js');
 const a=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:20,height:20,label:'A'});
 const b=addShape(emptyDrawing(),{id:'a',kind:'filter',x:100,y:20,width:20,height:20,label:'B'});
 const book={version:2,activePageId:'p2',pages:[{id:'p1',name:'RF input',drawing:a},{id:'p2',name:'RF output',drawing:b}]};
 assert.deepEqual(parseDrawingBook(serializeDrawingBook(book)),book);
 assert.throws(()=>serializeDrawingBook({...book,activePageId:'missing'}));
 assert.throws(()=>serializeDrawingBook({...book,pages:[book.pages[0],book.pages[0]]}));
 assert.throws(()=>serializeDrawingBook({...book,pages:[{...book.pages[1],name:' ' }]}));
 assert.throws(()=>parseDrawingBook(JSON.stringify({...book,pages:[{...book.pages[1],drawing:{version:1,shapes:[],connectors:[{id:'w'}]}}]})));
});

test('page ordering and removal retain untouched page histories and enforce a last-page guard',()=>{
 const {movePage,removePage}=require('../../build/packages/rf-visio/book.js');
 const pages=['a','b','c'].map(id=>({id,state:history()}));
 const reordered=movePage(pages,'b',1);
 assert.deepEqual(reordered.map(p=>p.id),['a','c','b']);assert.equal(reordered[2],pages[1]);
 assert.deepEqual(pages.map(p=>p.id),['a','b','c']);
 assert.deepEqual(movePage(pages,'a',-1),pages);
 const next=removePage(reordered,'b');assert.equal(next.activePageId,'c');assert.equal(next.pages[1],pages[2]);
 assert.throws(()=>removePage([pages[0]],'a'));assert.throws(()=>movePage(pages,'missing',1));
});

test('page export names are portable, deterministic and unique by page order',()=>{
 const {pageExportName}=require('../../build/packages/rf-visio/book.js');
 assert.equal(pageExportName(0,'RF / Input','svg'),'01-RF _ Input.svg');
 assert.equal(pageExportName(1,'CON','png'),'02-CON.png');
 assert.equal(pageExportName(0,'RF\u202eInput\u2066\u2069\x7f','svg'),'01-RF_Input___.svg');
 assert.notEqual(pageExportName(0,'same','svg'),pageExportName(1,'same','svg'));
 assert.ok(Buffer.byteLength(pageExportName(31,'😀'.repeat(50),'png'))<255);
 assert.equal(pageExportName(0,'測'.repeat(47)+'.後續','svg'),'01-'+'測'.repeat(47)+'.svg');
 assert.equal(pageExportName(0,'測'.repeat(47)+' 後續','png'),'01-'+'測'.repeat(47)+'.png');
 assert.throws(()=>pageExportName(32,'x','png'));assert.throws(()=>pageExportName(0,'x','exe'));
});

test('named layers persist independently of stacking and support bulk visibility with group boundary guard',()=>{
 const {assignLayer,layerNames,layerShapeIds,setLayerVisibility,groupShapes}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',120],['c',240]])d=addShape(d,{id,kind:'filter',x,y:20,width:30,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const n=assignLayer(d,['a','b'],'RF signal');
 assert.deepEqual(layerNames(n),['Default','RF signal']);
 assert.deepEqual(layerShapeIds(n,'RF signal'),['a','b']);
 assert.equal(n.connectors,d.connectors);assert.equal(n.shapes[2],d.shapes[2]);
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 const hidden=setLayerVisibility(n,'RF signal',false);
 assert.equal(hidden.shapes[0].hidden,true);assert.equal(hidden.shapes[1].hidden,true);assert.equal(hidden.shapes[2].hidden,undefined);
 assert.ok(!renderSvg(hidden).includes('M40 30'));
 assert.deepEqual(undo(apply(history(n),hidden)).present,n);
 assert.throws(()=>assignLayer(n,['a'],'bad\nname'));assert.throws(()=>assignLayer(n,['missing'],'X'));
 const locked={...n,shapes:n.shapes.map(s=>s.id==='a'?{...s,locked:true}:s)};
 assert.throws(()=>assignLayer(locked,['a'],'Other'));
 const grouped=groupShapes(n,['b','c'],'g');
 assert.throws(()=>setLayerVisibility(grouped,'RF signal',false),/spans layers/);
 assert.deepEqual(layerShapeIds(assignLayer(grouped,['b'],'RF signal'),'RF signal'),['a','b','c']);
});

test('layer summaries, bulk locks and safe renaming are undoable and retain unrelated shapes',()=>{
 const {assignLayer,layerSummary,renameLayer,setLayerLocked,setLayerVisibility,groupShapes}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',120],['c',240]])d=addShape(d,{id,kind:'filter',x,y:20,width:30,height:20,label:id});
 d=assignLayer(d,['a','b'],'RF');
 const locked=setLayerLocked(d,'RF',true);
 assert.deepEqual(layerSummary(locked),[{name:'Default',count:1,visible:1,locked:0},{name:'RF',count:2,visible:2,locked:2}]);
 assert.equal(locked.shapes[2],d.shapes[2]);assert.throws(()=>renameLayer(locked,'RF','New'));
 const hidden=setLayerVisibility(locked,'RF',false);
 assert.equal(layerSummary(hidden)[1].visible,0);
 const unlocked=setLayerLocked(hidden,'RF',false),renamed=renameLayer(unlocked,'RF','Signal');
 assert.equal(renamed.shapes[0].layer,'Signal');assert.equal(renamed.shapes[2],d.shapes[2]);
 assert.deepEqual(parseDrawing(JSON.stringify(renamed)),renamed);
 assert.deepEqual(undo(apply(history(unlocked),renamed)).present,unlocked);
 assert.throws(()=>renameLayer(d,'RF','Default'));assert.throws(()=>renameLayer(d,'Default','New'));
 assert.throws(()=>setLayerLocked(groupShapes(d,['b','c'],'g'),'RF',true),/spans layers/);
});

test('declared empty layers persist across document roundtrip and undo without changing old drawings',()=>{
 const {createLayer,removeEmptyLayer,renameLayer,layerSummary,assignLayer}=require('../../build/packages/rf-visio/drawing.js');
 const original=emptyDrawing(),d=createLayer(original,'Bias');
 assert.deepEqual(layerSummary(d),[{name:'Default',count:0,visible:0,locked:0},{name:'Bias',count:0,visible:0,locked:0}]);
 assert.deepEqual(parseDrawing(JSON.stringify(d)),d);
 assert.deepEqual(parseDrawing(JSON.stringify(original)),original);
 const renamed=renameLayer(d,'Bias','Supply');
 assert.deepEqual(renamed.declaredLayers,['Supply']);
 assert.deepEqual(undo(apply(history(d),renamed)).present,d);
 const populated=addShape(renamed,{id:'s',kind:'filter',x:10,y:20,width:30,height:20,label:'s',layer:'Supply'});
 assert.throws(()=>removeEmptyLayer(populated,'Supply'));
 const moved=assignLayer(populated,['s'],'Default');
 assert.deepEqual(removeEmptyLayer(moved,'Supply').declaredLayers,[]);
 assert.throws(()=>createLayer(d,'Bias'));
 assert.throws(()=>parseDrawing(JSON.stringify({...original,declaredLayers:['x','x']})));
 assert.throws(()=>parseDrawing(JSON.stringify({...original,declaredLayers:['Default']})));
});

test('portable native assemblies preserve internal wiring and fresh IDs without sharing source locks',()=>{
 const {captureAssembly,parseAssembly,serializeAssembly,insertAssembly}=require('../../build/packages/rf-visio/assembly.js');
 const {groupShapes,setWireBends,assignLayer,setLocked}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',120],['c',240]])d=addShape(d,{id,kind:'filter',x,y:20,width:30,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 d=connect(d,{id:'outside',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'}});
 d=setWireBends(d,'w',[{x:60,y:40}]);d=assignLayer(d,['a','b'],'RF');
 d=groupShapes(d,['a','b'],'g');d=setLocked(d,['a'],true);
 const a=captureAssembly(d,['a'],'Front end');
 assert.deepEqual(parseAssembly(serializeAssembly(a)),a);
 assert.equal(a.drawing.shapes.length,2);assert.equal(a.drawing.connectors.length,1);
 let n=0;const pasted=insertAssembly(d,a,()=>`new-${++n}`,40,60);
 assert.equal(pasted.drawing.shapes.length,5);assert.equal(pasted.drawing.connectors.length,3);
 const added=pasted.drawing.shapes.slice(-2);
 assert.ok(added.every(s=>!s.locked&&s.layer==='RF'));
 assert.equal(added[0].x,40);assert.equal(added[0].y,60);
 assert.notEqual(added[0].groupId,'g');assert.equal(added[0].groupId,added[1].groupId);
 assert.deepEqual(pasted.drawing.connectors.at(-1).bends,[{x:90,y:80}]);
 assert.deepEqual(undo(apply(history(d),pasted.drawing)).present,d);
 assert.throws(()=>captureAssembly(d,[],'Empty'));
 assert.throws(()=>parseAssembly(JSON.stringify({...a,version:2})));
 assert.throws(()=>parseAssembly(JSON.stringify({...a,drawing:{version:1,shapes:[],connectors:[]}})));
});

test('assembly library validates every entry, duplicate names and total capacity',()=>{
 const {captureAssembly,serializeAssemblyLibrary,parseAssemblyLibrary}=require('../../build/packages/rf-visio/assembly.js');
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:30,height:20,label:'a'});
 const a=captureAssembly(d,['a'],'Filter'),b=captureAssembly(d,['a'],'Second');
 assert.deepEqual(parseAssemblyLibrary(serializeAssemblyLibrary([a,b])),{version:1,assemblies:[a,b]});
 assert.deepEqual(parseAssemblyLibrary(serializeAssemblyLibrary([])),{version:1,assemblies:[]});
 assert.throws(()=>serializeAssemblyLibrary([a,a]));
 assert.throws(()=>parseAssemblyLibrary(JSON.stringify({version:1,assemblies:[a,{...b,version:2}]})));
 assert.throws(()=>parseAssemblyLibrary(JSON.stringify({version:1,assemblies:Array.from({length:65},(_,i)=>({...a,name:String(i)}))})));
});

test('assembly library merge is atomic and refuses duplicate names without changing inputs',()=>{
 const {captureAssembly,mergeAssemblyLibraries}=require('../../build/packages/rf-visio/assembly.js');
 const d=addShape(emptyDrawing(),{id:'a',kind:'filter',x:10,y:20,width:30,height:20,label:'a'});
 const a=captureAssembly(d,['a'],'Filter'),b=captureAssembly(d,['a'],'Second');
 const current=[a],incoming=[b];
 assert.deepEqual(mergeAssemblyLibraries(current,incoming),{version:1,assemblies:[a,b]});
 assert.throws(()=>mergeAssemblyLibraries(current,[b,a]),/Duplicate/);
 assert.deepEqual(current,[a]);assert.deepEqual(incoming,[b]);
});

test('native primitive shapes and annotation are portable and only blocks expose RF ports',()=>{
 let d=emptyDrawing();
 for(const [i,kind] of ['block','rectangle','ellipse','annotation'].entries())d=addShape(d,{id:kind,kind,x:i*110,y:10,width:80,height:40,label:kind==='annotation'?'A < B & C':kind});
 assert.deepEqual(parseDrawing(JSON.stringify(d)),d);
 assert.deepEqual(symbols.rectangle,[]);assert.deepEqual(symbols.ellipse,[]);assert.deepEqual(symbols.annotation,[]);
 assert.deepEqual(symbols.block.map(p=>p.id),['in','out']);
 assert.throws(()=>connect(d,{id:'bad',from:{shapeId:'annotation',portId:'out'},to:{shapeId:'block',portId:'in'}}));
 const svg=renderSvg(d);assert.ok(svg.includes('<ellipse vector-effect="non-scaling-stroke"'));assert.ok(svg.includes('A &lt; B &amp; C'));assert.ok(svg.includes('dominant-baseline="central"'));
 const {captureAssembly,insertAssembly}=require('../../build/packages/rf-visio/assembly.js');
 const template=captureAssembly(d,['rectangle','annotation'],'Note box');let n=0;
 const added=insertAssembly(d,template,()=>`p${++n}`);
 assert.equal(added.drawing.shapes.length,6);
});

test('custom RF block ports preserve connected identity through edits and templates',()=>{
 const {shapePorts,setCustomPorts,portPosition}=require('../../build/packages/rf-visio/drawing.js');
 const {captureAssembly,insertAssembly}=require('../../build/packages/rf-visio/assembly.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:80,height:40,label:'A'});
 d=addShape(d,{id:'b',kind:'load',x:200,y:20,width:40,height:40,label:'B'});
 d=setCustomPorts(d,'a',[{id:'rf',x:1,y:.25},{id:'bias',x:.5,y:1}]);
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'rf'},to:{shapeId:'b',portId:'in'}});
 assert.deepEqual(portPosition(d,{shapeId:'a',portId:'rf'}),{x:90,y:30});
 const n=setCustomPorts(d,'a',[{id:'rf',x:1,y:.75}]);
 assert.deepEqual(portPosition(n,{shapeId:'a',portId:'rf'}),{x:90,y:50});
 assert.deepEqual(n.connectors,d.connectors);assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.throws(()=>setCustomPorts(d,'a',[]),/connected port/);
 assert.throws(()=>setCustomPorts(d,'a',[{id:'x',x:.5,y:.5}]));
 assert.throws(()=>setCustomPorts(d,'b',[]));
 assert.throws(()=>setCustomPorts(d,'a',[{id:'rf',x:1,y:0},{id:'rf',x:0,y:0}]));
 const template=captureAssembly(d,['a','b'],'Two port block');let serial=0;
 const pasted=insertAssembly(d,template,()=>`custom-${++serial}`);
 assert.deepEqual(shapePorts(pasted.drawing.shapes[2]),shapePorts(d.shapes[0]));
 assert.equal(pasted.drawing.connectors.at(-1).from.portId,'rf');
 assert.deepEqual(undo(apply(history(d),n)).present,d);
});

test('graphical port move projects onto transformed block perimeter without changing wire identity',()=>{
 const {moveCustomPort,portPosition,transformPoint,setCustomPorts}=require('../../build/packages/rf-visio/drawing.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:80,height:40,label:'A',rotation:90,flipX:true});
 d=addShape(d,{id:'b',kind:'load',x:200,y:20,width:40,height:40,label:'B'});
 d=setCustomPorts(d,'a',[{id:'rf',x:1,y:.25}]);
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'rf'},to:{shapeId:'b',portId:'in'}});
 const n=moveCustomPort(d,'a','rf',transformPoint(d.shapes[0],78,30));
 assert.deepEqual(n.shapes[0].ports,[{id:'rf',x:1,y:.75}]);assert.equal(n.connectors,d.connectors);
 assert.deepEqual(portPosition(n,{shapeId:'a',portId:'rf'}),transformPoint(d.shapes[0],80,30));
 assert.deepEqual(undo(apply(history(d),n)).present,d);
 assert.throws(()=>moveCustomPort(d,'a','missing',{x:0,y:0}));
});

test('custom block glyphs are bounded native vectors and persist with port identity',()=>{
 const {setCustomGlyph,setCustomPorts,portPosition}=require('../../build/packages/rf-visio/drawing.js');
 const {captureAssembly,insertAssembly}=require('../../build/packages/rf-visio/assembly.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:80,height:40,label:'A'});
 d=setCustomPorts(d,'a',[{id:'in',x:0,y:.5}]);
 const glyph=[{kind:'rect',x:10,y:10,width:80,height:80},{kind:'ellipse',x:30,y:20,width:40,height:30},{kind:'line',x1:0,y1:50,x2:100,y2:50}];
 const n=setCustomGlyph(d,'a',glyph);
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.deepEqual(portPosition(n,{shapeId:'a',portId:'in'}),portPosition(d,{shapeId:'a',portId:'in'}));
 assert.ok(renderSvg(n).includes('cx="50" cy="35" rx="20" ry="15"'));
 assert.ok(renderSvg(n).includes('M0 50 L100 50'));
 assert.deepEqual(setCustomGlyph(n,'a',undefined),d);
 assert.deepEqual(undo(apply(history(d),n)).present,d);
 assert.throws(()=>setCustomGlyph(d,'a',[{kind:'script',code:'alert(1)'}]));
 assert.throws(()=>setCustomGlyph(d,'a',[{kind:'rect',x:90,y:0,width:20,height:30}]));
 assert.throws(()=>setCustomGlyph(d,'a',[{kind:'line',x1:0,y1:0,x2:Infinity,y2:0}]));
 const template=captureAssembly(n,['a'],'Glyph');let serial=0;
 const pasted=insertAssembly(n,template,()=>`glyph-${++serial}`);
 assert.deepEqual(pasted.drawing.shapes[1].glyph,glyph);
});

test('glyph drawing converts transformed coordinates and appends bounded primitives without moving ports',()=>{
 const {appendGlyphFromDrag,transformPoint,setCustomPorts,portPosition}=require('../../build/packages/rf-visio/drawing.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:80,height:40,label:'A',rotation:90,flipX:true});
 d=setCustomPorts(d,'a',[{id:'in',x:0,y:.5}]);
 const s=d.shapes[0],world=(x,y)=>transformPoint(s,x,y);
 const first=appendGlyphFromDrag(d,'a','rect',world(8,4),world(72,36));
 assert.deepEqual(first.shapes[0].glyph,[{kind:'rect',x:10,y:10,width:80,height:80}]);
 const second=appendGlyphFromDrag(first,'a','line',world(0,20),world(90,20));
 assert.deepEqual(second.shapes[0].glyph[1],{kind:'line',x1:0,y1:50,x2:100,y2:50});
 assert.deepEqual(portPosition(second,{shapeId:'a',portId:'in'}),portPosition(d,{shapeId:'a',portId:'in'}));
 assert.deepEqual(undo(apply(history(first),second)).present,first);
 assert.throws(()=>appendGlyphFromDrag(d,'a','ellipse',world(0,0),world(0,0)));
 assert.equal(d.shapes[0].glyph,undefined);
});

test('port edit hit-testing ignores overlapping blocks and respects locks',()=>{
 const {nearestEditablePort}=require('../../build/packages/rf-visio/interaction.js');
 const {setCustomPorts,transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:80,height:40,label:'A',rotation:90});
 d=addShape(d,{id:'b',kind:'block',x:10,y:20,width:80,height:40,label:'B',rotation:90});
 d=setCustomPorts(d,'a',[{id:'a-out',x:1,y:.25}]);
 d=setCustomPorts(d,'b',[{id:'b-out',x:1,y:.25}]);
 const p=transformPoint(d.shapes[0],80,10);
 assert.deepEqual(nearestEditablePort(d,'a',{x:p.x+1,y:p.y},3),{shapeId:'a',portId:'a-out'});
 assert.deepEqual(nearestEditablePort(d,'b',p,3),{shapeId:'b',portId:'b-out'});
 assert.equal(nearestEditablePort(d,'a',{x:p.x+10,y:p.y},3),null);
 assert.equal(nearestEditablePort({...d,shapes:d.shapes.map(s=>s.id==='a'?{...s,locked:true}:s)},'a',p,3),null);
 assert.equal(nearestEditablePort(d,'missing',p,3),null);
});

test('glyph primitive translation clamps without deformation, ordering and delete preserve RF connections',()=>{
 const {setCustomGlyph,setCustomPorts,moveGlyphPrimitive,reorderGlyphPrimitive,removeGlyphPrimitive,transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:80,height:40,label:'A',rotation:90,flipX:true});
 d=addShape(d,{id:'b',kind:'load',x:200,y:20,width:40,height:40,label:'B'});
 d=setCustomPorts(d,'a',[{id:'rf',x:1,y:.25}]);
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'rf'},to:{shapeId:'b',portId:'in'}});
 const glyph=[{kind:'rect',x:10,y:10,width:40,height:30},{kind:'line',x1:20,y1:30,x2:80,y2:50}];
 d=setCustomGlyph(d,'a',glyph);const s=d.shapes[0],world=(x,y)=>transformPoint(s,x,y);
 const moved=moveGlyphPrimitive(d,'a',0,world(10,10),world(100,50));
 assert.deepEqual(moved.shapes[0].glyph[0],{kind:'rect',x:60,y:70,width:40,height:30});
 const line=moveGlyphPrimitive(moved,'a',1,world(0,0),world(-80,-40));
 assert.deepEqual(line.shapes[0].glyph[1],{kind:'line',x1:0,y1:0,x2:60,y2:20});
 const swapped=reorderGlyphPrimitive(line,'a',1,-1);
 assert.deepEqual(swapped.shapes[0].glyph,[line.shapes[0].glyph[1],line.shapes[0].glyph[0]]);
 const removed=removeGlyphPrimitive(swapped,'a',1);
 assert.equal(removed.shapes[0].glyph.length,1);assert.equal(removeGlyphPrimitive(removed,'a',0).shapes[0].glyph,undefined);
 assert.equal(removed.connectors,d.connectors);assert.deepEqual(removed.shapes[0].ports,d.shapes[0].ports);
 assert.deepEqual(undo(apply(history(d),moved)).present,d);
 assert.throws(()=>moveGlyphPrimitive(d,'a',2,world(0,0),world(1,1)));
});

test('glyph resize holds opposite local endpoint and preserves ports on rotated flipped blocks',()=>{
 const {setCustomGlyph,setCustomPorts,resizeGlyphPrimitive,transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:80,height:40,label:'A',rotation:90,flipX:true});
 d=setCustomPorts(d,'a',[{id:'rf',x:1,y:.25}]);
 d=setCustomGlyph(d,'a',[{kind:'rect',x:10,y:20,width:40,height:30},{kind:'line',x1:20,y1:30,x2:80,y2:50}]);
 const s=d.shapes[0],world=(x,y)=>transformPoint(s,x,y);
 const resized=resizeGlyphPrimitive(d,'a',0,'end',world(40,20),world(64,32));
 assert.deepEqual(resized.shapes[0].glyph[0],{kind:'rect',x:10,y:20,width:70,height:60});
 const clamped=resizeGlyphPrimitive(resized,'a',0,'start',world(8,8),world(-20,-20));
 assert.deepEqual(clamped.shapes[0].glyph[0],{kind:'rect',x:0,y:0,width:80,height:80});
 const line=resizeGlyphPrimitive(d,'a',1,'start',world(16,12),world(8,8));
 assert.deepEqual(line.shapes[0].glyph[1],{kind:'line',x1:10,y1:20,x2:80,y2:50});
 assert.equal(resizeGlyphPrimitive(d,'a',1,'start',world(16,12),world(64,20)),d);
 assert.deepEqual(resized.shapes[0].ports,d.shapes[0].ports);
 assert.deepEqual(undo(apply(history(d),resized)).present,d);
 assert.throws(()=>resizeGlyphPrimitive(d,'a',0,'invalid',world(0,0),world(1,1)));
});

test('individual glyph appearance is safe, inherited by default and preserved by geometry edits',()=>{
 const {setCustomGlyph,styleGlyphPrimitive,moveGlyphPrimitive,resizeGlyphPrimitive}=require('../../build/packages/rf-visio/drawing.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:100,height:100,label:'A'});
 d=setCustomGlyph(d,'a',[{kind:'line',x1:20,y1:30,x2:80,y2:50},{kind:'rect',x:10,y:10,width:20,height:30}]);
 const style={stroke:'#aabbcc',strokeWidth:3,lineType:'dash',fill:'#112233',opacity:.5};
 const n=styleGlyphPrimitive(d,'a',0,style);
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
 assert.equal(n.shapes[0].glyph[1].style,undefined);
 assert.ok(renderSvg(n).includes('fill="none" stroke="#aabbcc" stroke-width="3" stroke-dasharray="8 5" opacity="0.5"'));
 const moved=moveGlyphPrimitive(n,'a',0,{x:30,y:50},{x:35,y:55});
 assert.deepEqual(moved.shapes[0].glyph[0].style,style);
 const resized=resizeGlyphPrimitive(moved,'a',0,'end',{x:80,y:70},{x:85,y:75});
 assert.deepEqual(resized.shapes[0].glyph[0].style,style);
 assert.deepEqual(styleGlyphPrimitive(n,'a',0,undefined),d);
 assert.deepEqual(undo(apply(history(d),n)).present,d);
 assert.throws(()=>styleGlyphPrimitive(d,'a',0,{...style,fill:'url(javascript:alert(1))'}));
 assert.throws(()=>styleGlyphPrimitive(d,'a',0,{...style,strokeWidth:0}));
});

test('glyph canvas hit selects topmost visible geometry on transformed block, not empty bounding boxes',()=>{
 const {hitGlyphPrimitive}=require('../../build/packages/rf-visio/interaction.js');
 const {setCustomGlyph,transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 let d=addShape(emptyDrawing(),{id:'a',kind:'block',x:10,y:20,width:100,height:80,label:'A',rotation:90,flipX:true});
 const style={stroke:'#112233',strokeWidth:1,lineType:'solid',fill:'#ffffff',opacity:1};
 d=setCustomGlyph(d,'a',[{kind:'rect',x:10,y:10,width:80,height:80},{kind:'ellipse',x:30,y:30,width:40,height:40,style},{kind:'line',x1:0,y1:50,x2:100,y2:50}]);
 const s=d.shapes[0],world=(x,y)=>transformPoint(s,x,y);
 assert.equal(hitGlyphPrimitive(d,'a',world(50,40),1),2);
 assert.equal(hitGlyphPrimitive(d,'a',world(50,33),1),1);
 assert.equal(hitGlyphPrimitive(d,'a',world(20,20),1),null);
 assert.equal(hitGlyphPrimitive(d,'a',world(10,20),1),0);
 assert.equal(hitGlyphPrimitive(d,'a',world(31,25),0),null);
 assert.equal(hitGlyphPrimitive({...d,shapes:[{...s,locked:true}]},'a',world(50,40),1),null);
 assert.equal(hitGlyphPrimitive({...d,shapes:[{...s,style:{...style,opacity:0}}]},'a',world(50,33),1),null);
 assert.equal(hitGlyphPrimitive(d,'missing',world(50,40),1),null);
});

test('smart resize matches peer dimensions without moving opposite anchor',()=>{
 const {resizeShape}=require('../../build/packages/rf-visio/interaction.js');
 let d=emptyDrawing();
 d=addShape(d,{id:'a',kind:'filter',x:10,y:20,width:80,height:40,label:'A'});
 d=addShape(d,{id:'b',kind:'filter',x:200,y:20,width:100,height:50,label:'B'});
 const next=resizeShape(d,'a','se',{x:18,y:8},false,3);
 const a=next.shapes.find(s=>s.id==='a');
 assert.deepEqual([a.x,a.y,a.width,a.height],[10,20,100,50]);
 const plain=resizeShape(d,'a','se',{x:18,y:8},false);
 assert.equal(plain.shapes.find(s=>s.id==='a').width,98);
 const locked=resizeShape(d,'a','se',{x:18,y:8},true,3);
 assert.equal(locked.shapes.find(s=>s.id==='a').width,100);
 assert.equal(locked.shapes.find(s=>s.id==='a').height,50);
});

test('dynamic route recomputes after obstacle movement and manual waypoint disables it',()=>{
 const {enableDynamicRoute,refreshDynamicRoutes}=require('../../build/packages/rf-visio/routing.js');
 const {connect,moveShape,setWireBends}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y] of [['a',10,10],['b',210,10],['c',100,80]])d=addShape(d,{id,kind:'filter',x,y,width:40,height:20,label:id});
 const {shapePorts}=require('../../build/packages/rf-visio/drawing.js');
 d=connect(d,{id:'w',from:{shapeId:'a',portId:shapePorts(d.shapes[0])[1].id},to:{shapeId:'b',portId:shapePorts(d.shapes[1])[0].id}});
 d=enableDynamicRoute(d,'w',5);
 const next=refreshDynamicRoutes(moveShape(d,'c',100,10));
 assert.notDeepEqual(next.connectors[0].bends,d.connectors[0].bends);
 assert.equal(parseDrawing(JSON.stringify(next)).connectors[0].autoRouteClearance,5);
 const manual=setWireBends(next,'w',[{x:80,y:60}]);
 assert.equal(manual.connectors[0].autoRouteClearance,undefined);
 assert.deepEqual(refreshDynamicRoutes(moveShape(manual,'c',110,20)).connectors,manual.connectors);
});

test('wire node insertion preserves visible route and allows deletion',()=>{
 const {connect,shapePorts,wirePoints,insertWireNode,removeWireNode}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',0],['b',200]])d=addShape(d,{id,kind:'filter',x,y:0,width:40,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:shapePorts(d.shapes[0])[1].id},to:{shapeId:'b',portId:shapePorts(d.shapes[1])[0].id}});
 const next=insertWireNode(d,'w',{x:80,y:10},5);
 assert.equal(next.connectors[0].bends.length,3);
 assert.deepEqual(next.connectors[0].bends[0],{x:80,y:10});
 const removed=removeWireNode(next,'w',0);
 assert.equal(wirePoints(removed,removed.connectors[0]).length,4);
 assert.equal(removeWireNode(next,'w',0).connectors[0].bends.length,2);
});

test('manual rounded wire uses bounded quadratic corners and dynamic path stays orthogonal',()=>{
 const {connect,shapePorts,setWireBends,styleWire,connectorPath}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y] of [['a',0,0],['b',200,100]])d=addShape(d,{id,kind:'filter',x,y,width:40,height:20,label:id});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:shapePorts(d.shapes[0])[1].id},to:{shapeId:'b',portId:shapePorts(d.shapes[1])[0].id}});
 d=setWireBends(d,'w',[{x:100,y:10},{x:100,y:110}]);d=styleWire(d,'w',{cornerRadius:20});
 assert.match(connectorPath(d,d.connectors[0]),/Q100 10/);
 assert.equal(parseDrawing(JSON.stringify(d)).connectors[0].style.cornerRadius,20);
 assert.doesNotMatch(connectorPath(d,{...d.connectors[0],autoRouteClearance:12}),/Q/);
});

test('standalone polyline has editable geometry, no ports, and persists',()=>{
 const {addPolyline,shapePorts}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 const d=emptyDrawing(),next=addPolyline(d,'path',[{x:10,y:20},{x:30,y:20},{x:30,y:40}],true);
 assert.equal(d.shapes.length,0);assert.equal(next.shapes[0].glyph.length,3);assert.equal(shapePorts(next.shapes[0]).length,0);
 assert.deepEqual(parseDrawing(JSON.stringify(next)),next);
});

test('editing a closed polyline vertex preserves connected edges and undoable immutability',()=>{
 const {addPolyline,polylineNodes,editPolylineNode}=require('../../build/packages/rf-visio/drawing.js');
 const d=addPolyline(emptyDrawing(),'path',[{x:0,y:0},{x:100,y:0},{x:100,y:100}],true);
 const next=editPolylineNode(d,'path',0,{x:20,y:30});
 const p=next.shapes[0];assert.deepEqual(polylineNodes(p).points[0],{x:20,y:30});
 assert.equal(p.glyph[0].x1,p.glyph[2].x2);assert.equal(p.glyph[0].y1,p.glyph[2].y2);
 assert.deepEqual(polylineNodes(d.shapes[0]).points[0],{x:0,y:0});
 assert.throws(()=>editPolylineNode(d,'path',0,{x:100,y:0}));
});

test('vector topology edit splits and rejoins an edge without losing closed path or source geometry',()=>{
 const {addPolyline,polylineNodes,insertPolylineVertex,deletePolylineVertex}=require('../../build/packages/rf-visio/drawing.js');
 const d=addPolyline(emptyDrawing(),'p',[{x:0,y:0},{x:100,y:0},{x:100,y:100}],true);
 const next=insertPolylineVertex(d,'p',0);assert.deepEqual(polylineNodes(next.shapes[0]).points[1],{x:50,y:0});
 assert.deepEqual(deletePolylineVertex(next,'p',1),d);assert.equal(polylineNodes(next.shapes[0]).closed,true);
 const last=insertPolylineVertex(d,'p',2);assert.deepEqual(deletePolylineVertex(last,'p',3),d);
 assert.throws(()=>deletePolylineVertex(d,'p',0));
});

test('true cubic path preserves independent controls, export geometry and document roundtrip',()=>{
 const {addCubicPath,vectorNodes,editVectorNode}=require('../../build/packages/rf-visio/drawing.js');
 const {renderSvg}=require('../../build/packages/rf-visio/svg.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 const d=addCubicPath(emptyDrawing(),'c',[{x:0,y:0},{x:25,y:100},{x:75,y:100},{x:100,y:0}]);
 assert.match(renderSvg(d),/M0 0 C25 100 75 100 100 0/);
 const n=editVectorNode(d,'c',1,{x:40,y:80});
 assert.deepEqual(vectorNodes(n.shapes[0]).points[1],{x:40,y:80});
 assert.deepEqual(vectorNodes(d.shapes[0]).points[1],{x:25,y:100});
 assert.match(renderSvg(n),/M0 0 C40 80 75 100 100 0/);
 assert.deepEqual(parseDrawing(JSON.stringify(n)),n);
});

test('multi-segment cubic shares adjacent anchors and remains editable after document roundtrip',()=>{
 const {addCubicPath,vectorNodes,editVectorNode}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 const d=addCubicPath(emptyDrawing(),'c',[{x:0,y:0},{x:10,y:50},{x:30,y:20},{x:50,y:50},{x:70,y:80},{x:90,y:100},{x:100,y:100}]);
 const q=editVectorNode(d,'c',3,{x:60,y:40});
 assert.equal(q.shapes[0].glyph.length,2);assert.equal(vectorNodes(q.shapes[0]).points.length,7);
 assert.deepEqual([q.shapes[0].glyph[0].x2,q.shapes[0].glyph[0].y2],[60,40]);
 assert.deepEqual([q.shapes[0].glyph[1].x1,q.shapes[0].glyph[1].y1],[60,40]);
 assert.deepEqual(parseDrawing(JSON.stringify(q)),q);
 assert.deepEqual(vectorNodes(d.shapes[0]).points[3],{x:50,y:50});
 assert.throws(()=>addCubicPath(emptyDrawing(),'bad',[{x:0,y:0},{x:1,y:1},{x:2,y:2},{x:3,y:3},{x:4,y:4}]));
});

test('cubic midpoint insertion preserves the curve, another segment, and undo',()=>{
 const {addCubicPath,insertCubicAnchor,vectorNodes,editVectorNode,setLocked,setVisibility}=require('../../build/packages/rf-visio/drawing.js');
 const controls=[{x:0,y:0},{x:20,y:100},{x:80,y:100},{x:100,y:0},{x:95,y:20},{x:90,y:40},{x:90,y:50}];
 const d=addCubicPath(emptyDrawing(),'c',controls);
 const q=insertCubicAnchor(d,'c',0);
 const p=vectorNodes(q.shapes[0]).points;
 assert.deepEqual(p.slice(0,7),[{x:0,y:0},{x:10,y:50},{x:30,y:75},{x:50,y:75},{x:70,y:75},{x:90,y:50},{x:100,y:0}]);
 assert.deepEqual(q.shapes[0].glyph[2],d.shapes[0].glyph[1]);
 const evalAxis=(v,t,k)=>((1-t)**3*v[0][k]+3*(1-t)**2*t*v[1][k]+3*(1-t)*t*t*v[2][k]+t**3*v[3][k]);
 for(let i=0;i<=1000;i++){
  const t=i/1000,start=t<=.5?0:3,local=t<=.5?2*t:2*t-1;
  for(const axis of ['x','y']) assert.ok(Math.abs(evalAxis(controls,t,axis)-evalAxis(p.slice(start,start+4),local,axis))<1e-12);
 }
 const edited=editVectorNode(q,'c',3,{x:45,y:70}).shapes[0].glyph;
 assert.deepEqual([edited[0].x2,edited[0].y2,edited[1].x1,edited[1].y1],[45,70,45,70]);
 assert.deepEqual(parseDrawing(JSON.stringify(q)),q);
 const h=apply(history(d),q);assert.deepEqual(undo(h).present,d);assert.deepEqual(redo(undo(h)).present,q);
 for(const index of [1,2,6,-1,0.5])assert.throws(()=>insertCubicAnchor(d,'c',index));
 assert.throws(()=>insertCubicAnchor(setLocked(d,['c'],true),'c',0));
 assert.throws(()=>insertCubicAnchor(setVisibility(d,['c'],false),'c',0));
 const capped=addCubicPath(emptyDrawing(),'c',Array.from({length:385},(_,i)=>({x:i%101,y:i%10})));
 assert.throws(()=>insertCubicAnchor(capped,'c',0),/128/);
});

test('smooth cubic joint aligns opposite handles and translates adjacent controls atomically',()=>{
 const {addCubicPath,vectorNodes,editVectorNode}=require('../../build/packages/rf-visio/drawing.js');
 const d=addCubicPath(emptyDrawing(),'smooth',[{x:0,y:0},{x:20,y:20},{x:30,y:50},{x:50,y:50},{x:70,y:50},{x:80,y:80},{x:100,y:100}]);
 const q=editVectorNode(d,'smooth',2,{x:40,y:40},true),p=vectorNodes(q.shapes[0]).points;
 assert.ok(Math.abs((p[4].x-50)-(p[4].y-50))<1e-10);
 assert.ok(Math.abs(Math.hypot(p[4].x-50,p[4].y-50)-20)<1e-10);
 const r=vectorNodes(editVectorNode(q,'smooth',3,{x:55,y:55},true).shapes[0]).points;
 for(const i of [2,3,4]){assert.ok(Math.abs(r[i].x-p[i].x-5)<1e-10);assert.ok(Math.abs(r[i].y-p[i].y-5)<1e-10);}
 assert.deepEqual(vectorNodes(d.shapes[0]).points[4],{x:70,y:50});
});

test('inverse cubic subdivision merges exactly and refuses modified geometry',()=>{
 const {addCubicPath,insertCubicAnchor,mergeCubicAnchor,editVectorNode}=require('../../build/packages/rf-visio/drawing.js');
 const d=addCubicPath(emptyDrawing(),'c',[{x:0,y:0},{x:20,y:100},{x:80,y:100},{x:100,y:0}]),split=insertCubicAnchor(d,'c',0);
 assert.deepEqual(mergeCubicAnchor(split,'c',3),d);
 const edited=editVectorNode(split,'c',3,{x:50,y:70});
 assert.throws(()=>mergeCubicAnchor(edited,'c',3),/without changing/);
 assert.throws(()=>mergeCubicAnchor(split,'c',1));
});

test('closed cubic path shares seam anchor and keeps endpoint equality through edits',()=>{
 const {addCubicPath,vectorNodes,editVectorNode}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 const d=addCubicPath(emptyDrawing(),'closed',[{x:10,y:10},{x:20,y:90},{x:80,y:90},{x:90,y:10}],true);
 const v=vectorNodes(d.shapes[0]);assert.equal(v.closed,true);assert.equal(v.points.length,7);
 const q=editVectorNode(d,'closed',0,{x:20,y:20}),p=vectorNodes(q.shapes[0]);assert.deepEqual(p.points[0],p.points.at(-1));assert.equal(p.closed,true);
 const r=editVectorNode(q,'closed',6,{x:30,y:30});assert.deepEqual(vectorNodes(r.shapes[0]).points[0],{x:30,y:30});
 assert.deepEqual(parseDrawing(JSON.stringify(r)),r);assert.deepEqual(vectorNodes(d.shapes[0]).points[0],v.points[0]);
});

test('closed vector uses one compound fill contour and keeps original stroke geometry',()=>{
 const {addCubicPath,addPolyline,styleShapes}=require('../../build/packages/rf-visio/drawing.js');
 const {renderSvg}=require('../../build/packages/rf-visio/svg.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 const points=[{x:0,y:0},{x:20,y:100},{x:80,y:100},{x:100,y:0}];
 const d=addCubicPath(emptyDrawing(),'c',points,true),styled=styleShapes(d,['c'],{fill:'#abcdef'});
 const svg=renderSvg(styled);assert.equal((svg.match(/data-vector-fill=/g)||[]).length,1);assert.match(svg,/data-vector-fill="" d="M0 0 C20 100 80 100 100 0 C[^"]+ Z" fill="#abcdef" fill-rule="evenodd" stroke="none"/);
 assert.match(svg,/d="M0 0 C20 100 80 100 100 0" fill="none"/);
 assert.equal(renderSvg(parseDrawing(JSON.stringify(styled))),svg);
 assert.doesNotMatch(renderSvg(d),/data-vector-fill/);
 assert.doesNotMatch(renderSvg(styleShapes(addCubicPath(emptyDrawing(),'c',points),['c'],{fill:'#abcdef'})),/data-vector-fill/);
 assert.match(renderSvg(styleShapes(addPolyline(emptyDrawing(),'p',[{x:0,y:0},{x:100,y:0},{x:100,y:100}],true),['p'],{fill:'#abcdef'})),/data-vector-fill="" d="M0 0 L100 0 L100 100 Z"/);
});

test('join open cubic paths preserves original control geometry and reverses the second path as needed',()=>{
 const {addCubicPath,joinOpenVectors,vectorNodes,transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 const a=[{x:0,y:0},{x:10,y:30},{x:20,y:30},{x:30,y:0}],b=[{x:70,y:0},{x:60,y:30},{x:50,y:30},{x:40,y:0}];
 let d=addCubicPath(emptyDrawing(),'a',a);d=addCubicPath(d,'b',b);
 const q=joinOpenVectors(d,['a','b'],'joined'),s=q.shapes[0],v=vectorNodes(s),world=v.points.map(p=>transformPoint(s,p.x*s.width/100,p.y*s.height/100));
 assert.equal(q.shapes.length,1);assert.equal(s.glyph.length,3);assert.equal(v.closed,false);
 for(const [i,p] of [...a,...b.slice().reverse()].entries()){const w=world[i<4?i:i+2];assert.ok(Math.hypot(p.x-w.x,p.y-w.y)<1e-8);}
 assert.equal(d.shapes.length,2);assert.throws(()=>joinOpenVectors({...d,shapes:[{...d.shapes[0],locked:true},d.shapes[1]]},['a','b'],'bad'));
});

test('split open vector retains exact transformed geometry, styles and original path',()=>{
 const {addCubicPath,splitOpenVector,orientShapes,styleShapes}=require('../../build/packages/rf-visio/drawing.js');
 let d=addCubicPath(emptyDrawing(),'p',[{x:0,y:0},{x:10,y:30},{x:20,y:30},{x:30,y:0},{x:40,y:20},{x:50,y:20},{x:60,y:0}]);
 d=styleShapes(orientShapes(d,['p'],'rotate',37),['p'],{stroke:'#315d89'});
 const q=splitOpenVector(d,'p',3,'q');assert.equal(q.shapes.length,2);
 assert.deepEqual(q.shapes.flatMap(s=>s.glyph),d.shapes[0].glyph);
 for(const s of q.shapes){assert.equal(s.rotation,37);assert.deepEqual(s.style,d.shapes[0].style);assert.equal(s.width,d.shapes[0].width);}
 assert.equal(d.shapes.length,1);assert.throws(()=>splitOpenVector(d,'p',1,'q'));
});

test('fit vector control envelope shrinks split frame and preserves rotated mirrored world controls',()=>{
 const {addCubicPath,splitOpenVector,fitVectorFrame,vectorNodes,transformPoint,orientShapes}=require('../../build/packages/rf-visio/drawing.js');
 let d=addCubicPath(emptyDrawing(),'p',[{x:0,y:0},{x:10,y:15},{x:20,y:15},{x:30,y:0},{x:40,y:20},{x:80,y:100},{x:100,y:50}]);
 d=orientShapes(orientShapes(d,['p'],'rotate',37),['p'],'flipX');
 d=splitOpenVector(d,'p',3,'q');const a=d.shapes[0],before=JSON.stringify(d),n=fitVectorFrame(d,'p'),b=n.shapes[0];
 const world=s=>vectorNodes(s).points.map(p=>transformPoint(s,p.x*s.width/100,p.y*s.height/100));
 assert.ok(b.width<a.width&&b.height<a.height);
 for(const [i,p] of world(a).entries()){const q=world(b)[i];assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<1e-8);}
 assert.deepEqual(n.shapes[1],d.shapes[1]);assert.equal(JSON.stringify(d),before);
});

test('convex polygon intersection preserves original objects, handles opposite winding and refuses nonconvex input',()=>{
 const {addPolyline,intersectConvexVectors,vectorNodes,transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 let d=addPolyline(emptyDrawing(),'a',rect(0,0,100,100),true);d=addPolyline(d,'b',rect(50,25,100,100).reverse(),true);
 const q=intersectConvexVectors(d,['a','b'],'i'),s=q.shapes[2],p=vectorNodes(s).points.map(v=>transformPoint(s,v.x*s.width/100,v.y*s.height/100));
 assert.equal(q.shapes.length,3);assert.deepEqual(q.shapes.slice(0,2),d.shapes);
 assert.equal(p.length,4);assert.ok(Math.abs(s.x-50)<1e-9&&Math.abs(s.y-25)<1e-9&&Math.abs(s.width-50)<1e-9&&Math.abs(s.height-75)<1e-9);
 const far=addPolyline(d,'far',rect(200,200,30,30),true);assert.throws(()=>intersectConvexVectors(far,['a','far'],'i'),/No positive/);
 const concave=addPolyline(d,'c',[{x:0,y:0},{x:80,y:0},{x:20,y:20},{x:80,y:80},{x:0,y:80}],true);assert.throws(()=>intersectConvexVectors(concave,['a','c'],'i'),/convex/);
});

test('convex difference partitions a contained polygon hole into disjoint pieces and preserves original paths',()=>{
 const {addPolyline,intersectConvexVectors,polylineNodes,transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 let d=addPolyline(emptyDrawing(),'a',rect(0,0,100,100),true);d=addPolyline(d,'b',rect(25,25,50,50),true);
 const q=intersectConvexVectors(d,['a','b'],'diff',true);assert.equal(q.shapes.length,6);assert.deepEqual(q.shapes.slice(0,2),d.shapes);
 const area=s=>{const p=polylineNodes(s).points.map(v=>transformPoint(s,v.x*s.width/100,v.y*s.height/100));return Math.abs(p.reduce((a,v,i)=>{const n=p[(i+1)%p.length];return a+v.x*n.y-v.y*n.x;},0)/2);};
 assert.ok(Math.abs(q.shapes.slice(2).reduce((a,s)=>a+area(s),0)-7500)<1e-8);
 assert.throws(()=>intersectConvexVectors(d,['b','a'],'none',true),/No positive/);
 const disjoint=addPolyline(d,'c',rect(200,200,30,30),true),r=intersectConvexVectors(disjoint,['a','c'],'copy',true);
 assert.equal(r.shapes.length,4);assert.ok(Math.abs(area(r.shapes[3])-10000)<1e-8);
});

test('convex union partitions conserve area including disjoint and contained cases',()=>{
 const {addPolyline,unionConvexVectors,vectorNodes,transformPoint}=require('../../build/packages/rf-visio/drawing.js');
 const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 const area=s=>{const p=vectorNodes(s).points.map(v=>transformPoint(s,v.x*s.width/100,v.y*s.height/100));return Math.abs(p.reduce((a,v,i)=>{const w=p[(i+1)%p.length];return a+v.x*w.y-v.y*w.x;},0))/2;};
 for(const [x,y,w,h,expected] of [[50,25,100,100,16250],[20,20,20,20,10000],[200,0,50,50,12500]]){let d=addPolyline(emptyDrawing(),'a',rect(0,0,100,100),true);d=addPolyline(d,'b',rect(x,y,w,h),true);const q=unionConvexVectors(d,['a','b'],'u');assert.deepEqual(q.shapes.slice(0,2),d.shapes);assert.ok(Math.abs(q.shapes.slice(2).reduce((a,s)=>a+area(s),0)-expected)<1e-6);}
});

test('concave intersection preserves area and originals',()=>{const {addPolyline,intersectSimpleVectors,vectorNodes,transformPoint}=require('../../build/packages/rf-visio/drawing.js');const pts=a=>a.map(([x,y])=>({x,y}));let d=addPolyline(emptyDrawing(),'a',pts([[0,0],[100,0],[100,40],[40,40],[40,100],[0,100]]),true);d=addPolyline(d,'b',pts([[20,20],[80,20],[80,80],[20,80]]),true);const q=intersectSimpleVectors(d,['a','b'],'i');assert.deepEqual(q.shapes.slice(0,2),d.shapes);const area=q.shapes.slice(2).reduce((s,v)=>{const p=vectorNodes(v).points.map(w=>transformPoint(v,w.x*v.width/100,w.y*v.height/100));return s+Math.abs(p.reduce((a,w,i)=>a+w.x*p[(i+1)%p.length].y-w.y*p[(i+1)%p.length].x,0))/2;},0);assert.ok(Math.abs(area-2000)<1e-7);});

test('concave union and difference conserve positive area and preserve source objects',()=>{const {addPolyline,intersectSimpleVectors,vectorNodes,transformPoint}=require('../../build/packages/rf-visio/drawing.js');const pts=a=>a.map(([x,y])=>({x,y}));let d=addPolyline(emptyDrawing(),'a',pts([[0,0],[100,0],[100,40],[40,40],[40,100],[0,100]]),true);d=addPolyline(d,'b',pts([[20,20],[80,20],[80,80],[20,80]]),true);for(const [mode,expected] of [['difference',4400],['union',8000]]){const q=intersectSimpleVectors(d,['a','b'],'i',mode);assert.deepEqual(q.shapes.slice(0,2),d.shapes);const area=q.shapes.slice(2).reduce((s,v)=>{const p=vectorNodes(v).points.map(w=>transformPoint(v,w.x*v.width/100,w.y*v.height/100));return s+Math.abs(p.reduce((a,w,i)=>a+w.x*p[(i+1)%p.length].y-w.y*p[(i+1)%p.length].x,0))/2;},0);assert.ok(Math.abs(area-expected)<1e-7,mode+': '+area);}});

test('boolean intersection coalesces shared triangle edge into a single rectangle',()=>{const {addPolyline,intersectSimpleVectors,vectorNodes}=require('../../build/packages/rf-visio/drawing.js');const points=[{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:0,y:100}];let d=addPolyline(emptyDrawing(),'a',points,true);d=addPolyline(d,'b',points,true);const q=intersectSimpleVectors(d,['a','b'],'i');assert.equal(q.shapes.length,3);assert.equal(vectorNodes(q.shapes[2]).points.length,4);assert.deepEqual(q.shapes.slice(0,2),d.shapes);});

test('boolean union joins rectangles sharing part of an edge without changing area',()=>{const {addPolyline,intersectSimpleVectors,vectorNodes,transformPoint}=require('../../build/packages/rf-visio/drawing.js');const pts=a=>a.map(([x,y])=>({x,y}));let d=addPolyline(emptyDrawing(),'a',pts([[0,0],[100,0],[100,100],[0,100]]),true);d=addPolyline(d,'b',pts([[100,25],[150,25],[150,75],[100,75]]),true);const q=intersectSimpleVectors(d,['a','b'],'i','union');assert.equal(q.shapes.length,3);const v=q.shapes[2],p=vectorNodes(v).points.map(w=>transformPoint(v,w.x*v.width/100,w.y*v.height/100)),area=Math.abs(p.reduce((a,w,i)=>a+w.x*p[(i+1)%p.length].y-w.y*p[(i+1)%p.length].x,0))/2;assert.ok(Math.abs(area-12500)<1e-7);assert.deepEqual(q.shapes.slice(0,2),d.shapes);});

test('boolean replacement is atomic and keeps unrelated shapes and source drawing',()=>{const {addPolyline,booleanVectors}=require('../../build/packages/rf-visio/drawing.js');const p=[[0,0],[100,0],[100,100],[0,100]].map(([x,y])=>({x,y}));let d=addPolyline(emptyDrawing(),'a',p,true);d=addPolyline(d,'b',p,true);d=addPolyline(d,'c',p.map(v=>({x:v.x+200,y:v.y})),true);const q=booleanVectors(d,['a','b'],'i','intersection',true);assert.deepEqual(q.shapes.map(s=>s.id),['c','i']);assert.deepEqual(d.shapes.map(s=>s.id),['a','b','c']);assert.throws(()=>booleanVectors(d,['a','c'],'x','intersection',true),/positive-area/);assert.equal(d.shapes.length,3);});

test('symmetric difference excludes overlapping area and preserves operands',()=>{const {addPolyline,booleanVectors,vectorNodes,transformPoint}=require('../../build/packages/rf-visio/drawing.js');const p=[[0,0],[100,0],[100,100],[0,100]].map(([x,y])=>({x,y}));let d=addPolyline(emptyDrawing(),'a',p,true);d=addPolyline(d,'b',p.map(v=>({x:v.x+50,y:v.y})),true);const q=booleanVectors(d,['a','b'],'i','xor');assert.deepEqual(q.shapes.slice(0,2),d.shapes);assert.equal(q.shapes.length,4);const area=q.shapes.slice(2).reduce((sum,v)=>{const a=vectorNodes(v).points.map(w=>transformPoint(v,w.x*v.width/100,w.y*v.height/100));return sum+Math.abs(a.reduce((s,w,i)=>s+w.x*a[(i+1)%a.length].y-w.y*a[(i+1)%a.length].x,0))/2;},0);assert.ok(Math.abs(area-10000)<1e-7);});

test('reversing a polyline preserves frame and segment geometry and is involutive',()=>{const {addPolyline,reverseVector,vectorNodes}=require('../../build/packages/rf-visio/drawing.js');const d=addPolyline(emptyDrawing(),'a',[{x:0,y:0},{x:40,y:20},{x:100,y:80}],false);const q=reverseVector(d,'a');assert.deepEqual(vectorNodes(q.shapes[0]).points,vectorNodes(d.shapes[0]).points.slice().reverse());assert.deepEqual(reverseVector(q,'a'),d);});

test('close and reopen an existing polyline by deleting only its closing edge',()=>{const {addPolyline,changeVectorClosure,vectorNodes}=require('../../build/packages/rf-visio/drawing.js');const d=addPolyline(emptyDrawing(),'a',[{x:0,y:0},{x:40,y:20},{x:100,y:80}],false);const q=changeVectorClosure(d,'a',true);assert.equal(vectorNodes(q.shapes[0]).closed,true);assert.deepEqual(changeVectorClosure(q,'a',false,2),d);assert.equal(vectorNodes(d.shapes[0]).closed,false);});

test('vector length includes closing edge and exact straight cubic',()=>{const {addPolyline,addCubicPath,measureVector}=require('../../build/packages/rf-visio/drawing.js');let d=addPolyline(emptyDrawing(),'a',[{x:0,y:0},{x:30,y:0},{x:30,y:40}],true);assert.equal(measureVector(d,'a').length,120);d=addCubicPath(d,'b',[{x:0,y:0},{x:10,y:0},{x:20,y:0},{x:30,y:0}]);assert.equal(measureVector(d,'b').length,30);});

test('closed vector area preserves sign under reverse and exact triangle area',()=>{const {addPolyline,measureVectorArea,reverseVector}=require('../../build/packages/rf-visio/drawing.js');const d=addPolyline(emptyDrawing(),'a',[{x:0,y:0},{x:30,y:0},{x:30,y:40}],true);const a=measureVectorArea(d,'a'),b=measureVectorArea(reverseVector(d,'a'),'a');assert.ok(Math.abs(a.area-600)<1e-10);assert.ok(Math.abs(a.signedArea+b.signedArea)<1e-10);});

test('cubic geometry bounds evaluate actual extrema rather than control envelope',()=>{const {addCubicPath,measureVectorBounds}=require('../../build/packages/rf-visio/drawing.js');const d=addCubicPath(emptyDrawing(),'a',[{x:0,y:0},{x:0,y:100},{x:100,y:100},{x:100,y:0}]);const q=measureVectorBounds(d,'a');assert.ok(Math.abs(q.height-75)<1e-9);assert.equal(q.width,100);});

test('true geometry alignment uses cubic extrema instead of control envelope',()=>{const {addCubicPath,addPolyline,measureVectorBounds}=require('../../build/packages/rf-visio/drawing.js');const {alignShapes}=require('../../build/packages/rf-visio/arrange.js');let d=addCubicPath(emptyDrawing(),'a',[{x:0,y:0},{x:0,y:100},{x:100,y:100},{x:100,y:0}]);d=addPolyline(d,'b',[{x:200,y:0},{x:220,y:50}],false);const q=alignShapes(d,['a','b'],'bottom','a',true);assert.ok(Math.abs(measureVectorBounds(q,'a').bottom-measureVectorBounds(q,'b').bottom)<1e-9);assert.equal(d.shapes[1].y,0);});

test('center distribution preserves outer centers with unequal shape widths',()=>{const {distributeShapes}=require('../../build/packages/rf-visio/arrange.js');let d=emptyDrawing();for(const [id,x,w] of [['a',0,20],['b',30,60],['c',180,40]])d=addShape(d,{id,kind:'rectangle',x,y:0,width:w,height:20,label:id});const q=distributeShapes(d,['a','b','c'],'horizontal',undefined,false,'center');assert.deepEqual(q.shapes.map(s=>s.x+s.width/2),[10,105,200]);assert.equal(d.shapes[1].x,30);const exact=distributeShapes(d,['a','b','c'],'horizontal',50,false,'center');assert.deepEqual(exact.shapes.map(s=>s.x+s.width/2),[10,60,110]);});

test('match object size proportionally about fixed centers, including groups and lock refusal',()=>{const {matchShapeSize}=require('../../build/packages/rf-visio/arrange.js');const {groupShapes,shapeBounds,setLocked,selectionBounds}=require('../../build/packages/rf-visio/drawing.js');let d=emptyDrawing();for(const [id,x,w,h] of [['a',0,40,20],['b',60,20,10],['c',90,20,10],['r',200,100,50]])d=addShape(d,{id,kind:'rectangle',x,y:0,width:w,height:h,label:id});d=groupShapes(d,['b','c'],'g');const before=selectionBounds(d,['b','c']),q=matchShapeSize(d,['a','b','r'],'r','width');assert.equal(shapeBounds(q.shapes[0]).width,100);assert.equal(q.shapes[0].height,50);assert.equal(q.shapes[0].x+q.shapes[0].width/2,20);const after=selectionBounds(q,['b','c']);assert.equal(after.width,100);assert.equal(after.x+after.width/2,before.x+before.width/2);assert.deepEqual(q.shapes.find(s=>s.id==='r'),d.shapes.find(s=>s.id==='r'));assert.throws(()=>matchShapeSize(setLocked(d,['a'],true),['a','r'],'r','width'),/Locked/);});

test('rectangular assembly array preserves groups, internal wires, styled bends and single undo',()=>{
 const {duplicateSelectionArray,groupShapes,selectionBounds}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',100],['outside',400]])d=addShape(d,{id,kind:'amplifier',x,y:10,width:60,height:40,label:id});
 d=groupShapes(d,['a','b'],'g');
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'},bends:[{x:75,y:30},{x:75,y:40}]});
 d=connect(d,{id:'external',from:{shapeId:'b',portId:'out'},to:{shapeId:'outside',portId:'in'}});
 let n=0;const q=duplicateSelectionArray(d,['a'],()=> 'copy-'+(++n),2,3,20,15);
 assert.equal(q.ids.length,10);assert.equal(q.drawing.shapes.length,13);assert.equal(q.drawing.connectors.length,7);
 const b=selectionBounds(d,['a']),first=q.drawing.shapes.find(s=>s.id===q.ids[0]);assert.equal(first.x,10+b.width+20);
 assert.notEqual(first.groupId,'g');assert.equal(q.drawing.shapes.find(s=>s.id===q.ids[1]).groupId,first.groupId);
 const wire=q.drawing.connectors[2];assert.equal(wire.from.shapeId,q.ids[0]);assert.equal(wire.to.shapeId,q.ids[1]);assert.equal(wire.bends[0].x,75+b.width+20);
 assert.deepEqual(parseDrawing(JSON.stringify(q.drawing)),q.drawing);assert.deepEqual(undo(apply(history(d),q.drawing)).present,d);
 assert.equal(d.shapes.length,3);assert.throws(()=>duplicateSelectionArray(d,['a'],()=> 'a',2,2,20,20),/Duplicate/);assert.throws(()=>duplicateSelectionArray(d,['a'],()=> 'a',100,100,0,0),/Invalid/);
});

test('precise group position honors transformed anchor, translates only internal bends and refuses locked moves',()=>{
 const {placeSelection,selectionAnchor,groupShapes,setLocked}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x,rotation] of [['a',10,90],['b',100,0],['c',400,0]])d=addShape(d,{id,kind:'amplifier',x,y:20,width:60,height:40,rotation,label:id});
 d=groupShapes(d,['a','b'],'g');d=connect(d,{id:'inside',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'},bends:[{x:75,y:30}]});d=connect(d,{id:'outside',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'},bends:[{x:200,y:40}]});
 const a=selectionAnchor(d,['a'],'center'),q=placeSelection(d,['a'],'center',{x:a.x+25,y:a.y-15});
 assert.deepEqual(selectionAnchor(q,['a'],'center'),{x:a.x+25,y:a.y-15});
 assert.equal(q.shapes[0].x,35);assert.equal(q.shapes[1].x,125);assert.deepEqual(q.shapes[2],d.shapes[2]);
 assert.deepEqual(q.connectors[0].bends,[{x:100,y:15}]);assert.deepEqual(q.connectors[1],d.connectors[1]);
 assert.deepEqual(parseDrawing(JSON.stringify(q)),q);assert.deepEqual(undo(apply(history(d),q)).present,d);
 assert.throws(()=>placeSelection(setLocked(d,['a'],true),['a'],'center',{x:20,y:20}),/Locked/);
 assert.throws(()=>placeSelection(d,['unknown'],'center',{x:20,y:20}),/Invalid/);
});

test('replace a connected RF component with explicit distinct port mapping, preserving geometry and wire properties',()=>{
 const {replaceRfSymbol,portPosition,setLocked}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,kind,x,y] of [['split','splitter',0,0],['amp1','amplifier',200,0],['amp2','amplifier',200,90]])d=addShape(d,{id,kind,x,y,width:80,height:60,label:id});
 d=connect(d,{id:'a',from:{shapeId:'split',portId:'out1'},to:{shapeId:'amp1',portId:'in'},bends:[{x:125,y:15}]});
 d=connect(d,{id:'b',from:{shapeId:'split',portId:'out2'},to:{shapeId:'amp2',portId:'in'},bends:[{x:125,y:45}]});
 const q=replaceRfSymbol(d,'split','coupler',{out1:'out',out2:'coupled'});
 assert.deepEqual(q.shapes[0],{...d.shapes[0],kind:'coupler'});assert.equal(q.connectors[0].id,'a');assert.equal(q.connectors[1].id,'b');assert.equal(q.connectors[0].from.portId,'out');assert.equal(q.connectors[1].from.portId,'coupled');assert.deepEqual(q.connectors.map(w=>w.bends),d.connectors.map(w=>w.bends));
 assert.deepEqual(portPosition(q,q.connectors[0].from),{x:80,y:15});
 assert.deepEqual(parseDrawing(JSON.stringify(q)),q);assert.deepEqual(undo(apply(history(d),q)).present,d);
 assert.throws(()=>replaceRfSymbol(d,'split','coupler'),/destination/);
 assert.throws(()=>replaceRfSymbol(d,'split','coupler',{out1:'out',out2:'out'}),/distinct/);
 assert.throws(()=>replaceRfSymbol(setLocked(d,['split'],true),'split','coupler',{out1:'out',out2:'coupled'}),/unlocked/);
});

test('Boolean cutout is one editable compound polygon with an actual hole and no partition seams',()=>{
 const {addPolyline,booleanVectors,measureVector,measureVectorArea,measureVectorBounds,editVectorNode,insertPolylineVertex,deletePolylineVertex,styleShapes,defaultStyle,setLocked,mirrorSelection,copySelection,pasteSelection}=require('../../build/packages/rf-visio/drawing.js');
 const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 let d=addPolyline(emptyDrawing(),'outer',rect(0,0,100,100),true);
 d=addPolyline(d,'inner',rect(25,25,50,50).reverse(),true);
 d=styleShapes(d,['outer'],{...defaultStyle,fill:'#00aa00'});
 const q=booleanVectors(d,['outer','inner'],'cut','difference',true),[cut]=q.shapes;
 assert.equal(q.shapes.length,1);
 assert.deepEqual(cut.rings.map(r=>r.length),[4,4]);
 assert.deepEqual(measureVectorArea(q,'cut'),{area:7500,signedArea:7500,kind:'compound-polygon'});
 assert.deepEqual(measureVector(q,'cut'),{length:600,lower:600,upper:600,errorBound:0,closed:true,segments:8});
 assert.equal(measureVectorBounds(q,'cut').width,100);
 const svg=renderSvg(q);
 assert.match(svg,/<path [^>]*data-compound-polygon="" fill-rule="evenodd" d="M[^"]+ Z M[^"]+ Z"/);
 assert.equal((svg.match(/<path /g)||[]).length,1);
 assert.equal(parseDrawing(JSON.stringify(q)).shapes[0].style.fill,'#00aa00');
 assert.deepEqual(parseDrawing(JSON.stringify(q)),q);
 const idx=cut.rings[1].findIndex(p=>p.x===25&&p.y===25)+4,edit=editVectorNode(q,'cut',idx,{x:35,y:25});
 assert.deepEqual(edit.shapes[0].rings[0],cut.rings[0]);
 assert.equal(measureVectorArea(edit,'cut').area,7750);
 const split=insertPolylineVertex(q,'cut',7);
 assert.deepEqual(split.shapes[0].rings.map(r=>r.length),[4,5]);
 assert.equal(measureVectorArea(split,'cut').area,7500);
 assert.deepEqual(deletePolylineVertex(split,'cut',8),q);
 assert.throws(()=>editVectorNode(q,'cut',idx,{x:0,y:25}),/inside|touch/);
 assert.throws(()=>editVectorNode(setLocked(q,['cut'],true),'cut',idx,{x:30,y:30}));
 const inside=booleanVectors(addPolyline(q,'c',rect(10,10,20,20),true),['cut','c'],'out','intersection',true);assert.equal(inside.shapes.reduce((n,s)=>n+measureVectorArea(inside,s.id).area,0),375);
 const log=apply(history(d),q);
 assert.deepEqual(undo(log).present,d);
 assert.deepEqual(redo(undo(log)).present,q);
 const pasted=pasteSelection(q,copySelection(q,['cut']),()=> 'copy').drawing;
 assert.equal(measureVectorArea(pasted,'copy').area,7500);
 const reflected=mirrorSelection(q,['cut'],'x');
 assert.equal(measureVectorArea(reflected,'cut').signedArea,-7500);
 const invalid=(rings)=>parseDrawing(JSON.stringify({...q,shapes:[{...cut,rings}]}));
 assert.throws(()=>invalid([cut.rings[0],rect(10,10,50,50),rect(20,20,10,10)]),/overlap|nest/);
 assert.throws(()=>invalid([cut.rings[0],rect(90,90,15,15)]),/coordinate/);
});

test('Boolean boundaries keep disjoint and point-touching islands separate',()=>{
 const {addPolyline,booleanVectors,measureVectorArea}=require('../../build/packages/rf-visio/drawing.js');
 const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 for(const x of [20,30]){
  let d=addPolyline(emptyDrawing(),'a',rect(0,0,20,20),true);
  d=addPolyline(d,'b',rect(x,20,20,20),true);
  const q=booleanVectors(d,['a','b'],'u','union',true);
  assert.equal(q.shapes.length,2);
  assert.deepEqual(q.shapes.map(s=>measureVectorArea(q,s.id).area),[400,400]);
 }
 let d=addPolyline(emptyDrawing(),'a',rect(0,0,100,100),true);
 d=addPolyline(d,'bar',rect(40,-10,20,120),true);
 const q=booleanVectors(d,['a','bar'],'parts','difference',true);
 assert.equal(q.shapes.length,2);
 assert.deepEqual(q.shapes.map(s=>measureVectorArea(q,s.id).area.toFixed(7)),['4000.0000000','4000.0000000']);
});

test('compound Boolean operands preserve empty holes across repeated editing, including two compounds',()=>{
 const {addPolyline,booleanVectors,measureVectorArea}=require('../../build/packages/rf-visio/drawing.js');
 const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 let d=addPolyline(emptyDrawing(),'a',rect(0,0,100,100),true);
 d=addPolyline(d,'hole',rect(25,25,50,50),true);
 d=booleanVectors(d,['a','hole'],'ring','difference',true);
 const sum=q=>q.shapes.reduce((n,s)=>n+measureVectorArea(q,s.id).area,0);
 const insert=addPolyline(d,'insert',rect(30,30,40,40),true);
 assert.throws(()=>booleanVectors(insert,['ring','insert'],'empty','intersection',true),/No positive-area/);
 assert.equal(sum(booleanVectors(insert,['ring','insert'],'union','union',true)),9100);
 assert.equal(sum(booleanVectors(insert,['ring','insert'],'xor','xor',true)),9100);
 assert.equal(sum(booleanVectors(insert,['ring','insert'],'same','difference',true)),7500);
 let pair=addPolyline(d,'b',rect(50,0,100,100),true);
 pair=addPolyline(pair,'hole2',rect(75,25,50,50),true);
 pair=booleanVectors(pair,['b','hole2'],'ring2','difference',true);
 const overlap=booleanVectors(pair,['ring','ring2'],'overlap','intersection',true);
 assert.ok(Math.abs(sum(overlap)-2500)<1e-8);
 assert.ok(Math.abs(sum(booleanVectors(pair,['ring','ring2'],'u','union',true))-12500)<1e-8);
 assert.ok(Math.abs(sum(booleanVectors(pair,['ring','ring2'],'x','xor',true))-10000)<1e-8);
 assert.deepEqual(parseDrawing(JSON.stringify(overlap)),overlap);
});

test('compound contour edit preserves area, hole extraction and frame transforms',()=>{
 const {addPolyline,booleanVectors,editCompoundHole,measureVectorArea,measureVectorBounds,reverseVector,fitVectorFrame,setLocked,rotateSelection,mirrorSelection}=require('../../build/packages/rf-visio/drawing.js');
 const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 let d=addPolyline(emptyDrawing(),'outer',rect(0,0,100,100),true);
 d=addPolyline(d,'a',rect(15,15,20,20),true);d=booleanVectors(d,['outer','a'],'r','difference',true);
 d=addPolyline(d,'b',rect(60,60,20,20),true);d=booleanVectors(d,['r','b'],'ring','difference',true);
 assert.equal(d.shapes.length,1);assert.equal(d.shapes[0].rings.length,3);
 assert.equal(measureVectorArea(d,'ring').area,9200);
 const fill=editCompoundHole(d,'ring',1);assert.equal(fill.shapes[0].rings.length,2);assert.equal(measureVectorArea(fill,'ring').area,9600);
 const extract=editCompoundHole(fill,'ring',1,'new');assert.equal(extract.shapes.length,2);assert.equal(extract.shapes[0].rings,undefined);
 assert.ok(Math.abs(measureVectorArea(extract,'ring').area-10000)<1e-8);assert.ok(Math.abs(measureVectorArea(extract,'new').area-400)<1e-8);
 assert.deepEqual(parseDrawing(JSON.stringify(extract)),extract);assert.deepEqual(undo(apply(history(d),fill)).present,d);
 assert.throws(()=>editCompoundHole(d,'ring',0),/hole contour/);assert.throws(()=>editCompoundHole(setLocked(d,['ring'],true),'ring',1));
 const reflected=mirrorSelection(rotateSelection(d,['ring'],30),['ring'],'x'),reverse=reverseVector(reflected,'ring');
 assert.ok(Math.abs(measureVectorArea(reverse,'ring').signedArea+measureVectorArea(reflected,'ring').signedArea)<1e-8);
 assert.deepEqual(reverseVector(reverse,'ring'),reflected);
 const padded={...reflected,shapes:reflected.shapes.map(s=>({...s,rings:s.rings.map(r=>r.map(p=>({x:10+p.x*.8,y:10+p.y*.8})))}))};
 const tight=fitVectorFrame(padded,'ring'),before=measureVectorBounds(padded,'ring'),after=measureVectorBounds(tight,'ring');
 assert.ok(tight.shapes[0].width<padded.shapes[0].width);
 for(const key of Object.keys(before))assert.ok(Math.abs(before[key]-after[key])<1e-8,key);
 assert.ok(Math.abs(measureVectorArea(padded,'ring').area-measureVectorArea(tight,'ring').area)<1e-8);
});

test('precise assembly rotation about an external pivot preserves ports, internal bends and external route anchors',()=>{
 const {rotateSelection,groupShapes,portPosition,setLocked,setWireBends}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',100],['c',240]])d=addShape(d,{id,kind:'amplifier',x,y:20,width:60,height:40,label:id});
 d=connect(d,{id:'internal',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 d=connect(d,{id:'external',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'}});
 d=setWireBends(d,'internal',[{x:80,y:40}]);d=setWireBends(d,'external',[{x:200,y:40}]);d=groupShapes(d,['a','b'],'assembly');
 const pivot={x:10,y:20},r=rotateSelection(d,['a'],90,pivot);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);const turn=p=>({x:30-p.y,y:10+p.x});
 for(const id of ['a','b']){const before=d.shapes.find(s=>s.id===id),after=r.shapes.find(s=>s.id===id);const p=turn(portPosition(d,{shapeId:id,portId:'out'})),q=portPosition(r,{shapeId:id,portId:'out'});near(p.x,q.x);near(p.y,q.y);}
 const pp=r.connectors[0].bends[0];near(pp.x,-10);near(pp.y,90);
 assert.deepEqual(r.connectors[1],d.connectors[1]);assert.deepEqual(r.shapes[2],d.shapes[2]);
 const back=rotateSelection(r,['a'],-90,pivot);for(let i=0;i<2;i++){near(back.shapes[i].x,d.shapes[i].x);near(back.shapes[i].y,d.shapes[i].y)}
 assert.throws(()=>rotateSelection(setLocked(d,['a'],true),['a'],90,pivot),/Locked/);assert.throws(()=>rotateSelection(d,['a'],1,{x:Infinity,y:0}),/pivot/);
 assert.equal(rotateSelection(d,['a'],360,pivot),d);
});

test('anchored scaling and mirroring preserve RF ports, internal route geometry, external bends, and locked objects',()=>{
 const {scaleSelection,mirrorSelection,groupShapes,portPosition,setLocked,setWireBends,rotateSelection}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x] of [['a',10],['b',100],['c',240]])d=addShape(d,{id,kind:'amplifier',x,y:20,width:60,height:40,label:id});
 d=rotateSelection(d,['a'],30);d=connect(d,{id:'internal',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});d=connect(d,{id:'external',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'}});
 d=setWireBends(d,'internal',[{x:80,y:40}]);d=setWireBends(d,'external',[{x:200,y:40}]);d=groupShapes(d,['a','b'],'assembly');
 const pivot={x:10,y:20},scaled=scaleSelection(d,['a'],2,pivot),reflected=mirrorSelection(scaled,['a'],'x',100);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
 for(const id of ['a','b']){const p=portPosition(d,{shapeId:id,portId:'out'}),q=portPosition(reflected,{shapeId:id,portId:'out'});near(q.x,200-(10+2*(p.x-10)));near(q.y,20+2*(p.y-20));}
 assert.deepEqual(reflected.connectors[0].bends,[{x:50,y:60}]);assert.deepEqual(reflected.connectors[1],d.connectors[1]);assert.deepEqual(reflected.shapes[2],d.shapes[2]);
 const twice=mirrorSelection(reflected,['a'],'x',100);for(const id of ['a','b']){const p=portPosition(twice,{shapeId:id,portId:'in'}),q=portPosition(scaled,{shapeId:id,portId:'in'});near(p.x,q.x);near(p.y,q.y);}
 assert.throws(()=>scaleSelection(setLocked(d,['a'],true),['a'],2,pivot),/Locked/);
 assert.throws(()=>mirrorSelection(setLocked(d,['a'],true),['a'],'y',0),/Locked/);
 assert.throws(()=>mirrorSelection(d,['a'],'x',Infinity),/axis/);
});

test('key-object distribution holds interior reference fixed and moves only internal rigid group wire routes',()=>{
 const {alignShapes,distributeShapes,matchShapeSize}=require('../../build/packages/rf-visio/arrange.js');
 const {groupShapes,setWireBends,setLocked}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [id,x,y,width] of [['a',0,10,20],['b',40,10,20],['key',150,30,30],['r',260,50,20]])d=addShape(d,{id,kind:'amplifier',x,y,width,height:20,label:id});
 d=groupShapes(d,['a','b'],'g');d=connect(d,{id:'inside',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});d=connect(d,{id:'outside',from:{shapeId:'b',portId:'out'},to:{shapeId:'key',portId:'in'}});
 d=setWireBends(d,'inside',[{x:30,y:25}]);d=setWireBends(d,'outside',[{x:100,y:25}]);
 const locked=setLocked(d,['key'],true),q=distributeShapes(locked,['a','key','r'],'horizontal',20,false,'edge','key');
 assert.equal(q.shapes.find(s=>s.id==='key').x,150);assert.equal(q.shapes.find(s=>s.id==='a').x,70);assert.equal(q.shapes.find(s=>s.id==='b').x,110);assert.equal(q.shapes.find(s=>s.id==='r').x,200);
 assert.deepEqual(q.connectors[0].bends,[{x:100,y:25}]);assert.deepEqual(q.connectors[1],d.connectors[1]);
 const center=distributeShapes(locked,['a','key','r'],'horizontal',80,false,'center','key');assert.equal(center.shapes.find(s=>s.id==='key').x,150);assert.equal(center.shapes.find(s=>s.id==='a').x,55);assert.equal(center.shapes.find(s=>s.id==='r').x,235);
 const aligned=alignShapes(locked,['a','key'],'top','key');assert.deepEqual(aligned.connectors[0].bends,[{x:30,y:45}]);assert.deepEqual(aligned.connectors[1],d.connectors[1]);
 const matched=matchShapeSize(locked,['a','key'],'key','width');assert.deepEqual(matched.connectors[0].bends,[{x:30,y:22.5}]);assert.deepEqual(matched.connectors[1],d.connectors[1]);
 assert.throws(()=>distributeShapes(locked,['a','key','r'],'horizontal',20,false,'edge','missing'),/Reference/);
});

test('directed connectivity traverses RF branches and cycles, respects hidden cuts and groups',()=>{
 const {connectedSelection}=require('../../build/packages/rf-visio/interaction.js'),{groupShapes,setVisibility,setLocked}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();for(const [i,id] of ['input','split','top','bottom','loop','isolated','hidden','after','groupmate'].entries())d=addShape(d,{id,kind:id==='split'?'splitter':'amplifier',x:i*100,y:20,width:60,height:40,label:id});
 const wire=(id,a,b,port='out')=>{d=connect(d,{id,from:{shapeId:a,portId:port},to:{shapeId:b,portId:'in'}});};
 wire('w0','input','split');wire('w1','split','top','out1');wire('w2','split','bottom','out2');wire('w3','top','loop');wire('w4','loop','top');wire('w5','bottom','hidden');wire('w6','hidden','after');
 d=groupShapes(d,['bottom','groupmate'],'g');d=setVisibility(d,['hidden'],false);d=setLocked(d,['top'],true);
 assert.deepEqual(connectedSelection(d,['split'],'downstream'),['split','top','bottom','loop','groupmate']);
 assert.deepEqual(connectedSelection(d,['top'],'upstream'),['input','split','top','loop']);
 assert.deepEqual(connectedSelection(d,['split'],'both'),['input','split','top','bottom','loop','groupmate']);
 assert.deepEqual(connectedSelection(d,['after'],'both'),['after']);assert.throws(()=>connectedSelection(d,['hidden'],'both'),/visible/);
});


test('transparent connector does not intercept visible connector and survives undo and reopen',()=>{
 const {hitWire}=require('../../build/packages/rf-visio/interaction.js');
 const {styleWire}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x] of [['a',10],['b',100],['c',10],['e',100]])d=addShape(d,{id,kind:'filter',x,y:20,width:20,height:20,label:id});
 d=connect(d,{id:'lower',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 d=connect(d,{id:'upper',from:{shapeId:'c',portId:'out'},to:{shapeId:'e',portId:'in'}});
 const p={x:65,y:30};
 assert.equal(hitWire(d,p,2),'upper');
 const n=styleWire(d,'upper',{opacity:0});
 assert.equal(hitWire(n,p,2),'lower');
 assert.equal(hitWire(parseDrawing(JSON.stringify(n)),p,2),'lower');
 assert.equal(hitWire(undo(apply(history(d),n)).present,p,2),'upper');
 assert.equal(hitWire(styleWire(n,'lower',{opacity:0}),p,2),null);
 assert.equal(hitWire(styleWire(n,'upper',{opacity:.1}),p,2),'upper');
});


test('cross-page subnetwork copy anchors rotated bounds, preserves internal geometry and independent destination history',()=>{
 const {copyNetworkToPage,serializeDrawingBook,parseDrawingBook}=require('../../build/packages/rf-visio/book.js'),{groupShapes,styleWire,selectionAnchor,setVisibility}=require('../../build/packages/rf-visio/drawing.js'),{history,apply,undo,redo}=require('../../build/packages/rf-visio/editor.js');
 let source=emptyDrawing();for(const [id,x] of [['a',10],['b',100],['c',200]])source=addShape(source,{id,kind:'filter',x,y:20,width:40,height:20,label:id,...(id==='a'?{rotation:30,layer:'RF'}:{})});
 source=connect(source,{id:'ab',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'},bends:[{x:70,y:30},{x:70,y:60}]});source=connect(source,{id:'bc',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'}});source=styleWire(source,'ab',{stroke:'#123456',strokeWidth:4,endArrow:true});source=groupShapes(source,['a','b'],'g');
 const dest=addShape(emptyDrawing(),{id:'a',kind:'filter',x:-300,y:-200,width:20,height:20,label:'target',locked:true}),before=JSON.stringify(source),targetBefore=JSON.stringify(dest);let n=0;
 const anchor={x:320,y:140},from=selectionAnchor(source,['a'],'center'),q=copyNetworkToPage(source,dest,['a'],'center',anchor,()=> 'copy-'+(++n));
 assert.equal(q.ids.length,2);assert.equal(q.copiedWires,1);assert.equal(q.omittedExternalWires,1);assert.equal(JSON.stringify(source),before);assert.equal(JSON.stringify(dest),targetBefore);
 const actual=selectionAnchor(q.drawing,q.ids,'center');assert.ok(Math.abs(actual.x-anchor.x)<1e-10&&Math.abs(actual.y-anchor.y)<1e-10);
 assert.deepEqual(q.drawing.shapes[0],dest.shapes[0]);const copied=q.drawing.shapes.slice(1);assert.equal(copied[0].groupId,copied[1].groupId);assert.notEqual(copied[0].groupId,'g');assert.equal(copied[0].layer,'RF');assert.equal(copied[0].rotation,30);
 const w=q.drawing.connectors[0];assert.deepEqual(w.from,{shapeId:q.ids[0],portId:'out'});assert.deepEqual(w.to,{shapeId:q.ids[1],portId:'in'});assert.deepEqual(w.style,source.connectors[0].style);w.bends.forEach((p,i)=>{assert.ok(Math.abs(p.x-source.connectors[0].bends[i].x-(anchor.x-from.x))<1e-10);assert.ok(Math.abs(p.y-source.connectors[0].bends[i].y-(anchor.y-from.y))<1e-10);});
 const h=history(dest),after=apply(h,q.drawing);assert.deepEqual(undo(after).present,dest);assert.deepEqual(redo(undo(after)).present,q.drawing);
 const book={version:2,activePageId:'dest',pages:[{id:'source',name:'Source',drawing:source},{id:'dest',name:'Target',drawing:q.drawing}]},roundtrip=parseDrawingBook(serializeDrawingBook(book));assert.deepEqual(roundtrip,book);assert.equal(renderSvg(roundtrip.pages[1].drawing),renderSvg(q.drawing));
 assert.throws(()=>copyNetworkToPage(source,dest,['a'],'center',anchor,()=> 'ab'),/collides/);
 assert.throws(()=>copyNetworkToPage(setVisibility(source,['a'],false),dest,['a'],'center',anchor,()=> 'new'),/visible/);
 assert.throws(()=>copyNetworkToPage(source,source,['a'],'center',anchor,()=> 'new'),/another page/);
});
