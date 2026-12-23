const test=require('node:test'),assert=require('node:assert/strict');
const {emptyDrawing,addShape,connect}=require('../../build/packages/rf-visio/drawing.js');
const {history,apply,undo}=require('../../build/packages/rf-visio/editor.js');
test('selected network batch routing is atomic, preserves styles, endpoints, and external wires',()=>{
 const {routeSelectedWires}=require('../../build/packages/rf-visio/routing.js'),{wirePoints,styleWire,setVisibility}=require('../../build/packages/rf-visio/drawing.js');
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

test('reverse-facing connector avoids the interior of both endpoint bodies',()=>{
 const {routeAroundObstacles}=require('../../build/packages/rf-visio/routing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 const {wirePoints,shapeBounds,orientShapes}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 d=addShape(d,{id:'right',kind:'filter',x:180,y:40,width:40,height:20,label:'R'});
 d=addShape(d,{id:'left',kind:'filter',x:0,y:40,width:40,height:20,label:'L'});
 d=connect(d,{id:'reverse',from:{shapeId:'right',portId:'out'},to:{shapeId:'left',portId:'in'}});
 const check=(d,minPoints)=>{
  const r=routeAroundObstacles(d,'reverse',10),points=wirePoints(r,r.connectors[0]);
  assert.ok(points.length>=minPoints);
  const eps=1e-7;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];assert.ok(a.x===b.x||a.y===b.y);
   for(const box of d.shapes.map(shapeBounds)){
    const crosses=a.x===b.x?a.x>box.x+eps&&a.x<box.x+box.width-eps&&Math.max(a.y,b.y)>box.y+eps&&Math.min(a.y,b.y)<box.y+box.height-eps:a.y>box.y+eps&&a.y<box.y+box.height-eps&&Math.max(a.x,b.x)>box.x+eps&&Math.min(a.x,b.x)<box.x+box.width-eps;
    assert.equal(crosses,false);
   }
  }
  assert.deepEqual(parseDrawing(JSON.stringify(r)),r);
  assert.deepEqual(undo(apply(history(d),r)).present,d);
 };
 check(d,4);check(orientShapes(d,["right"],"rotate",90),3);
});

test('one-time selected routing can avoid unrelated visible wire segments atomically',()=>{
 const {routeSelectedWires}=require('../../build/packages/rf-visio/routing.js');
 const {wirePoints,styleWire}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x,y,rotation] of [['a',0,90,0],['b',200,90,0],['top',100,0,90],['bottom',100,180,90]])
  d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id,rotation});
 d=connect(d,{id:'horizontal',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 d=connect(d,{id:'vertical',from:{shapeId:'top',portId:'out'},to:{shapeId:'bottom',portId:'in'}});
 const before=JSON.stringify(d);
 const normal=routeSelectedWires(d,['a','b'],'internal',4,false,false);
 assert.deepEqual(normal.drawing.connectors[0].bends,[]);
 const q=routeSelectedWires(d,['a','b'],'internal',4,false,true);
 assert.equal(q.count,1);assert.deepEqual(q.drawing.connectors[1],d.connectors[1]);
 const points=wirePoints(q.drawing,q.drawing.connectors[0]);assert.ok(points.length>2);
 const other=wirePoints(d,d.connectors[1]),left=Math.min(...other.map(p=>p.x))-6,right=Math.max(...other.map(p=>p.x))+6,top=Math.min(...other.map(p=>p.y))-6,bottom=Math.max(...other.map(p=>p.y))+6;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];assert.ok(a.x===b.x||a.y===b.y);assert.equal(a.x===b.x?a.x>left&&a.x<right&&Math.max(a.y,b.y)>top&&Math.min(a.y,b.y)<bottom:a.y>top&&a.y<bottom&&Math.max(a.x,b.x)>left&&Math.min(a.x,b.x)<right,false);}
 assert.equal(JSON.stringify(d),before);assert.deepEqual(undo(apply(history(d),q.drawing)).present,d);
 const transparent=routeSelectedWires(styleWire(d,'vertical',{opacity:0}),['a','b'],'internal',4,false,true);assert.deepEqual(transparent.drawing.connectors[0].bends,[]);
 const {refreshDynamicRoutes}=require('../../build/packages/rf-visio/routing.js'),{parseDrawing}=require('../../build/packages/rf-visio/editor.js'),{moveShape,setWireBends}=require('../../build/packages/rf-visio/drawing.js');
 const dynamic=routeSelectedWires(d,['a','b'],'internal',4,true,true).drawing;
 assert.equal(dynamic.connectors[0].autoRouteAvoidWires,true);assert.deepEqual(parseDrawing(JSON.stringify(dynamic)),dynamic);
 const moved=moveShape(moveShape(dynamic,'top',70,30),'bottom',70,150),refreshed=refreshDynamicRoutes(moved);
 assert.notDeepEqual(refreshed.connectors[0].bends,dynamic.connectors[0].bends);assert.equal(refreshed.connectors[0].autoRouteAvoidWires,true);
 const pts=wirePoints(refreshed,refreshed.connectors[0]),v=wirePoints(refreshed,refreshed.connectors[1]),l=Math.min(...v.map(p=>p.x))-6,r=Math.max(...v.map(p=>p.x))+6,t=Math.min(...v.map(p=>p.y))-6,b=Math.max(...v.map(p=>p.y))+6;
 for(let i=1;i<pts.length;i++){const a=pts[i-1],z=pts[i];assert.ok(!(Math.max(a.x,z.x)>l&&Math.min(a.x,z.x)<r&&Math.max(a.y,z.y)>t&&Math.min(a.y,z.y)<b));}
 assert.deepEqual(undo(apply(history(dynamic),refreshed)).present,dynamic);
 const manual=setWireBends(dynamic,'horizontal',[]);assert.equal(manual.connectors[0].autoRouteAvoidWires,undefined);assert.equal(manual.connectors[0].autoRouteClearance,undefined);
 assert.throws(()=>parseDrawing(JSON.stringify({...dynamic,connectors:dynamic.connectors.map(w=>w.id==='horizontal'?{...w,autoRouteClearance:undefined}:w)})),/intent/);
 assert.throws(()=>routeSelectedWires(d,['a','b'],'internal',100,false,true),/obstacle/);assert.equal(JSON.stringify(d),before);
});


test('wire clearance protects rendered rounded-corner hull, not only original centerlines',()=>{
 const {wireCornerEnvelopes,connectorPath,styleWire,setWireBends}=require('../../build/packages/rf-visio/drawing.js');
 const {routeSelectedWires}=require('../../build/packages/rf-visio/routing.js');
 let d=emptyDrawing();
 for(const [id,x,y,w,h] of [['left',0,0,20,20],['end',100,100,20,20],['a',40,28,10,10],['b',85,28,10,10]])d=addShape(d,{id,kind:'filter',x,y,width:w,height:h,label:id});
 d=connect(d,{id:'rounded',from:{shapeId:'left',portId:'out'},to:{shapeId:'end',portId:'in'}});
 d=setWireBends(d,'rounded',[{x:100,y:10}]);
 d=styleWire(d,'rounded',{cornerRadius:40,strokeWidth:2});
 d=connect(d,{id:'target',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const w=d.connectors[0];assert.match(connectorPath(d,w),/Q100 10/);
 assert.deepEqual(wireCornerEnvelopes(d,w),[{left:60,right:100,top:10,bottom:50}]);
 const before=JSON.stringify(d);
 assert.throws(()=>routeSelectedWires(d,['a','b'],'internal',2,false,true),/obstacle/);
 assert.deepEqual(routeSelectedWires(styleWire(d,'rounded',{cornerRadius:0}),['a','b'],'internal',2,false,true).drawing.connectors[1].bends,[]);
 assert.deepEqual(wireCornerEnvelopes(d,{...w,autoRouteClearance:2}),[]);assert.equal(JSON.stringify(d),before);
});

test('joint dynamic routing ignores pending stale paths, honors larger pair clearance and remains atomic',()=>{
 const {refreshDynamicRoutes}=require('../../build/packages/rf-visio/routing.js');
 const {wirePoints}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y,rotation] of [['a',0,90,0],['b',220,90,0],['top',110,0,90],['bottom',110,200,90]])d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id,rotation});
 d=connect(d,{id:'h',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'},autoRouteClearance:4,autoRouteAvoidWires:true,bends:[]});
 // A stale path passes directly through h's port. It is not a permanent
 // obstacle because this connector will also be replanned in the same edit.
 d=connect(d,{id:'v',from:{shapeId:'top',portId:'out'},to:{shapeId:'bottom',portId:'in'},autoRouteClearance:12,autoRouteAvoidWires:true,bends:[{x:20,y:100},{x:20,y:150}]});
 const before=JSON.stringify(d),q=refreshDynamicRoutes(d);
 assert.notDeepEqual(q.connectors[1].bends,d.connectors[1].bends);
 assert.deepEqual(q.connectors.map(w=>w.autoRouteClearance),[4,12]);
 const a=wirePoints(q,q.connectors[0]),b=wirePoints(q,q.connectors[1]),gap=14;
 for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++){
  const p=a[i-1],v=a[i],r=b[j-1],s=b[j];
  const dx=Math.max(0,Math.min(p.x,v.x)-Math.max(r.x,s.x),Math.min(r.x,s.x)-Math.max(p.x,v.x));
  const dy=Math.max(0,Math.min(p.y,v.y)-Math.max(r.y,s.y),Math.min(r.y,s.y)-Math.max(p.y,v.y));
  assert.ok(Math.max(dx,dy)>=gap-1e-8,'pair clearance');
 }
 assert.equal(JSON.stringify(d),before);assert.deepEqual(parseDrawing(JSON.stringify(q)),q);assert.deepEqual(undo(apply(history(d),q)).present,d);
 assert.deepEqual(refreshDynamicRoutes(q),q);
 const impossible={...d,connectors:d.connectors.map(w=>({...w,autoRouteClearance:1000}))},snapshot=JSON.stringify(impossible);assert.throws(()=>refreshDynamicRoutes(impossible));assert.equal(JSON.stringify(impossible),snapshot);
});

test('pending high-clearance terminals reserve space before the first dynamic route',()=>{
 const {refreshDynamicRoutes,obstacleAvoidingBends}=require('../../build/packages/rf-visio/routing.js');
 const {wirePoints,portPosition}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y] of [['a',0,100],['b',240,100],['c',90,80],['e',180,20]])d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id});
 d=connect(d,{id:'h',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'},autoRouteClearance:1,autoRouteAvoidWires:true,bends:[]});
 d=connect(d,{id:'v',from:{shapeId:'c',portId:'out'},to:{shapeId:'e',portId:'in'},autoRouteClearance:20,autoRouteAvoidWires:true,bends:[]});
 // Without the pending wire and terminal guards the first path is straight:
 // the component body alone is clear, while its port needs a larger gap.
 assert.deepEqual(obstacleAvoidingBends({...d,connectors:[d.connectors[0]]},d.connectors[0],1,true,true),[]);
 const before=JSON.stringify(d),q=refreshDynamicRoutes(d),p=wirePoints(q,q.connectors[0]);
 assert.ok(p.length>2);
 for(const endpoint of [q.connectors[1].from,q.connectors[1].to]){
  const t=portPosition(q,endpoint);
  for(let i=1;i<p.length;i++){
   const a=p[i-1],b=p[i],dx=Math.max(0,Math.min(a.x,b.x)-t.x,t.x-Math.max(a.x,b.x)),dy=Math.max(0,Math.min(a.y,b.y)-t.y,t.y-Math.max(a.y,b.y));
   assert.ok(Math.max(dx,dy)>=22-1e-8);
  }
 }
 const v=wirePoints(q,q.connectors[1]);for(let i=1;i<p.length;i++)for(let j=1;j<v.length;j++){
  const a=p[i-1],b=p[i],c=v[j-1],e=v[j],dx=Math.max(0,Math.min(a.x,b.x)-Math.max(c.x,e.x),Math.min(c.x,e.x)-Math.max(a.x,b.x)),dy=Math.max(0,Math.min(a.y,b.y)-Math.max(c.y,e.y),Math.min(c.y,e.y)-Math.max(a.y,b.y));
  assert.ok(Math.max(dx,dy)>=22-1e-8,'actual pair clearance');
 }
 assert.equal(JSON.stringify(d),before);
 assert.deepEqual(parseDrawing(JSON.stringify(q)),q);
 assert.deepEqual(undo(apply(history(d),q)).present,d);
});


test('three dynamic routes retain distinct clearance, styles and atomic history',()=>{
 const {refreshDynamicRoutes}=require('../../build/packages/rf-visio/routing.js');
 const {wirePoints,styleWire,connectorPath}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y] of [['a',0,0],['b',240,0],['c',0,100],['e',240,100],['f',0,200],['g',240,200]])
  d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id});
 for(const [id,a,b,gap] of [['low','a','b',2],['high','c','e',20],['mid','f','g',10]]){
  d=connect(d,{id,from:{shapeId:a,portId:'out'},to:{shapeId:b,portId:'in'},autoRouteClearance:gap,autoRouteAvoidWires:true,bends:[]});
  d=styleWire(d,id,{strokeWidth:4});
 }
 const before=JSON.stringify(d),q=refreshDynamicRoutes(d);
 assert.deepEqual(q.connectors.map(w=>w.autoRouteClearance),[2,20,10]);
 for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){
  const a=wirePoints(q,q.connectors[i]),b=wirePoints(q,q.connectors[j]),gap=Math.max(q.connectors[i].autoRouteClearance,q.connectors[j].autoRouteClearance)+4;
  for(let k=1;k<a.length;k++)for(let l=1;l<b.length;l++){
   const p=a[k-1],v=a[k],r=b[l-1],s=b[l];
   const dx=Math.max(0,Math.min(p.x,v.x)-Math.max(r.x,s.x),Math.min(r.x,s.x)-Math.max(p.x,v.x));
   const dy=Math.max(0,Math.min(p.y,v.y)-Math.max(r.y,s.y),Math.min(r.y,s.y)-Math.max(p.y,v.y));
   assert.ok(Math.max(dx,dy)>=gap-1e-8);
  }
 }
 const reopened=parseDrawing(JSON.stringify(q));
 assert.deepEqual(reopened,q);
 assert.deepEqual(reopened.connectors.map(w=>connectorPath(reopened,w)),q.connectors.map(w=>connectorPath(q,w)));
 assert.deepEqual(undo(apply(history(d),q)).present,d);
 assert.equal(JSON.stringify(d),before);
});

test('three-route ordering fallback recovers a feasible orthogonal layout while preserving document order',()=>{
 const {refreshDynamicRoutes}=require('../../build/packages/rf-visio/routing.js'),{wirePoints,connectorPath}=require('../../build/packages/rf-visio/drawing.js'),{parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 const points=[[192,224,270],[48,96,0],[176,112,90],[16,224,180],[224,208,270],[32,128,0]],gaps=[20,15,8];
 points.forEach(([x,y,rotation],i)=>{d=addShape(d,{id:'p'+i,kind:'filter',x,y,width:20,height:20,label:'p'+i,rotation});});
 gaps.forEach((gap,i)=>{d=connect(d,{id:'w'+i,from:{shapeId:'p'+2*i,portId:'out'},to:{shapeId:'p'+(2*i+1),portId:'in'},autoRouteClearance:gap,autoRouteAvoidWires:true,bends:[]});});
 const before=JSON.stringify(d),q=refreshDynamicRoutes(d);
 assert.deepEqual(q.connectors.map(w=>w.id),['w0','w1','w2']);
 assert.deepEqual(q.connectors.map(w=>w.autoRouteClearance),gaps);
 for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){
  const a=wirePoints(q,q.connectors[i]),b=wirePoints(q,q.connectors[j]),gap=Math.max(gaps[i],gaps[j])+2;
  for(let k=1;k<a.length;k++)for(let l=1;l<b.length;l++){
   const p=a[k-1],v=a[k],r=b[l-1],s=b[l];
   assert.ok(p.x===v.x||p.y===v.y);assert.ok(r.x===s.x||r.y===s.y);
   const dx=Math.max(0,Math.min(p.x,v.x)-Math.max(r.x,s.x),Math.min(r.x,s.x)-Math.max(p.x,v.x));
   const dy=Math.max(0,Math.min(p.y,v.y)-Math.max(r.y,s.y),Math.min(r.y,s.y)-Math.max(p.y,v.y));
   assert.ok(Math.max(dx,dy)>=gap-1e-8,'pair clearance');
  }
 }
 assert.equal(JSON.stringify(d),before);assert.deepEqual(refreshDynamicRoutes(q),q);
 const reopened=parseDrawing(JSON.stringify(q));assert.deepEqual(reopened,q);
 assert.deepEqual(reopened.connectors.map(w=>connectorPath(reopened,w)),q.connectors.map(w=>connectorPath(q,w)));
 assert.deepEqual(undo(apply(history(d),q)).present,d);
});

test('explicit batch clearance override protects a previously routed manual wire without changing its rounded geometry',()=>{
 const {obstacleAvoidingBends}=require('../../build/packages/rf-visio/routing.js');
 const {wirePoints,styleWire,connectorPath}=require('../../build/packages/rf-visio/drawing.js');
 let d=emptyDrawing();
 for(const [id,x,y] of [['a',0,100],['b',240,100],['c',80,80],['e',160,80]])d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id});
 d=connect(d,{id:'manual',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'},bends:[]});
 d=connect(d,{id:'target',from:{shapeId:'c',portId:'out'},to:{shapeId:'e',portId:'in'},bends:[]});
 const before=JSON.stringify(d),w=d.connectors[1];
 assert.deepEqual(obstacleAvoidingBends(d,w,1,true,true),[]);
 assert.throws(()=>obstacleAvoidingBends(d,w,1,true,true,[],new Map([['manual',20]])),/obstacle/);
 assert.equal(JSON.stringify(d),before);
 assert.equal(d.connectors[0].autoRouteClearance,undefined);
});

test('A* fallback routes complex drawings with more than 32 visible obstacles deterministically',()=>{
 const {routeAroundObstacles}=require('../../build/packages/rf-visio/routing.js');
 const {wirePoints,shapeBounds,connectorPath}=require('../../build/packages/rf-visio/drawing.js');
 const {parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y,w,h] of [['a',0,40,20,20],['b',180,40,20,20],['middle',85,30,30,40],['at',10,0,20,30],['ab',10,70,20,30],['bt',170,0,20,30],['bb',170,70,20,30]])d=addShape(d,{id,kind:'filter',x,y,width:w,height:h,label:id});
 for(let i=0;i<96;i++)d=addShape(d,{id:'rack'+i,kind:'filter',x:300+(i%12)*31,y:120+Math.floor(i/12)*33+i/10,width:20,height:20,label:'rack'});
 d=connect(d,{id:'w',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});
 const before=JSON.stringify(d),q=routeAroundObstacles(d,'w',5),points=wirePoints(q,q.connectors[0]),rects=d.shapes.slice(2).map(shapeBounds);
 assert.ok(points.length>4&&points.length<=66);
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];assert.ok(a.x===b.x||a.y===b.y);
  for(const r of rects){if(a.x===b.x)assert.ok(a.x<=r.x-5||a.x>=r.x+r.width+5||Math.max(a.y,b.y)<=r.y-5||Math.min(a.y,b.y)>=r.y+r.height+5);
   else assert.ok(a.y<=r.y-5||a.y>=r.y+r.height+5||Math.max(a.x,b.x)<=r.x-5||Math.min(a.x,b.x)>=r.x+r.width+5);}
 }
 assert.equal(JSON.stringify(d),before);assert.deepEqual(routeAroundObstacles(d,'w',5),q);
 const reopened=parseDrawing(JSON.stringify(q));assert.deepEqual(reopened,q);assert.equal(connectorPath(reopened,reopened.connectors[0]),connectorPath(q,q.connectors[0]));assert.deepEqual(undo(apply(history(d),q)).present,d);
 for(let i=0;i<32;i++)d=addShape(d,{id:'extra'+i,kind:'filter',x:800+i*25,y:160+i,width:20,height:20,label:'extra'});
 const overBudget=JSON.stringify(d);assert.throws(()=>routeAroundObstacles(d,'w',5),/128-obstacle search budget/);assert.equal(JSON.stringify(d),overBudget);
});

test('matrix arrangement centers unequal cells, respects selection order, rigid group wires and atomic lock refusal',()=>{
 const {arrangeGrid}=require('../../build/packages/rf-visio/arrange.js'),{groupShapes,setWireBends,selectionBounds,setLocked,connectorPath}=require('../../build/packages/rf-visio/drawing.js'),{parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();
 for(const [id,x,y,width,height] of [['a',0,0,20,20],['b',40,0,20,20],['c',200,90,40,30],['d',70,100,30,10],['e',220,0,10,20]])d=addShape(d,{id,kind:'filter',x,y,width,height,label:id});
 d=groupShapes(d,['a','b'],'g');d=connect(d,{id:'inner',from:{shapeId:'a',portId:'out'},to:{shapeId:'b',portId:'in'}});d=setWireBends(d,'inner',[{x:30,y:10}]);
 d=connect(d,{id:'outer',from:{shapeId:'b',portId:'out'},to:{shapeId:'c',portId:'in'}});d=setWireBends(d,'outer',[{x:110,y:10}]);
 const original=JSON.stringify(d),q=arrangeGrid(d,['c','a','e','d'],2,10,15);
 const c=selectionBounds(q,['c']),g=selectionBounds(q,['a','b']),e=selectionBounds(q,['e']),r=selectionBounds(q,['d']);
 assert.equal(c.x,0);assert.equal(c.y,0);assert.equal(g.x,50);assert.equal(g.y,5);assert.equal(e.x,15);assert.equal(e.y,45);assert.equal(r.x,65);assert.equal(r.y,50);
 assert.deepEqual(q.connectors[0].bends,[{x:80,y:15}]);assert.deepEqual(q.connectors[1],d.connectors[1]);
 assert.equal(JSON.stringify(d),original);assert.deepEqual(arrangeGrid(q,['c','a','e','d'],2,10,15),q);
 const reopened=parseDrawing(JSON.stringify(q));assert.deepEqual(reopened,q);assert.equal(connectorPath(reopened,reopened.connectors[0]),connectorPath(q,q.connectors[0]));assert.deepEqual(undo(apply(history(d),q)).present,d);
 const locked=setLocked(d,['a'],true);assert.throws(()=>arrangeGrid(locked,['c','a','e','d'],2,10,15),/Locked/);
 assert.throws(()=>arrangeGrid(d,['a','b'],2,10,15),/independent/);assert.throws(()=>arrangeGrid(d,['a','c'],3,10,15),/Invalid grid/);
});

test('batch wire style applies only explicit properties, expands groups, skips hidden endpoints and is atomic',()=>{
 const {styleSelectedWires,styleWire,groupShapes,setVisibility,wirePoints,connectorPath}=require('../../build/packages/rf-visio/drawing.js'),{parseDrawing}=require('../../build/packages/rf-visio/editor.js'),{refreshDynamicRoutes}=require('../../build/packages/rf-visio/routing.js');
 let d=emptyDrawing();for(const [id,x,y] of [['a',0,0],['b',70,0],['c',160,0],['h',230,0]])d=addShape(d,{id,kind:'filter',x,y,width:20,height:20,label:id});
 d=groupShapes(d,['a','b'],'g');
 for(const [id,a,b] of [['internal','a','b'],['external','b','c'],['hidden','c','h']])d=connect(d,{id,from:{shapeId:a,portId:'out'},to:{shapeId:b,portId:'in'},bends:[]});
 d=styleWire(d,'internal',{stroke:'#112233',endArrow:true,cornerRadius:3});d=styleWire(d,'external',{stroke:'#446688',startArrow:true});d=setVisibility(d,['h'],false);
 const before=JSON.stringify(d),q=styleSelectedWires(d,['a'],'internal',{strokeWidth:4,lineType:'dash'});
 assert.equal(q.count,1);assert.equal(q.drawing.connectors[0].style.strokeWidth,4);assert.equal(q.drawing.connectors[0].style.lineType,'dash');assert.equal(q.drawing.connectors[0].style.stroke,'#112233');assert.equal(q.drawing.connectors[0].style.endArrow,true);assert.equal(q.drawing.connectors[0].style.cornerRadius,3);assert.deepEqual(q.drawing.connectors.slice(1),d.connectors.slice(1));
 const r=styleSelectedWires(d,['b','c'],'incident',{strokeWidth:5,startArrow:false,endArrow:false,cornerRadius:0});assert.equal(r.count,2);assert.deepEqual(r.drawing.connectors[2],d.connectors[2]);assert.ok(r.drawing.connectors.slice(0,2).every(w=>w.style.strokeWidth===5&&!w.style.startArrow&&!w.style.endArrow&&!w.style.cornerRadius));
 assert.deepEqual(r.drawing.shapes,d.shapes);assert.deepEqual(r.drawing.connectors.map(w=>[w.from,w.to,w.bends]),d.connectors.map(w=>[w.from,w.to,w.bends]));assert.equal(JSON.stringify(d),before);
 assert.throws(()=>styleSelectedWires(d,['b'],'incident',{strokeWidth:0}),/Invalid wire style/);assert.throws(()=>styleSelectedWires(d,['h'],'incident',{strokeWidth:2}),/visible/);assert.throws(()=>styleSelectedWires(d,['a'],'internal',{}),/Specify/);assert.equal(JSON.stringify(d),before);
 const refreshed=refreshDynamicRoutes(r.drawing),reopened=parseDrawing(JSON.stringify(refreshed));assert.deepEqual(reopened,refreshed);assert.deepEqual(reopened.connectors.map(w=>connectorPath(reopened,w)),refreshed.connectors.map(w=>connectorPath(refreshed,w)));assert.deepEqual(undo(apply(history(d),refreshed)).present,d);
});


test('selected network direction reversal preserves manual geometry, group scope, ports, arrows and undo',()=>{
 const {reverseSelectedWires,styleWire,groupShapes,setVisibility,setLocked,wirePoints}=require('../../build/packages/rf-visio/drawing.js'),{connectedSelection}=require('../../build/packages/rf-visio/interaction.js'),{parseDrawing}=require('../../build/packages/rf-visio/editor.js');
 let d=emptyDrawing();for(const [id,x] of [['a',0],['b',80],['c',160],['h',240]])d=addShape(d,{id,kind:'filter',x,y:0,width:20,height:20,label:id});
 for(const [id,a,b] of [['ab','a','b'],['bc','b','c'],['ch','c','h']])d=connect(d,{id,from:{shapeId:a,portId:'out'},to:{shapeId:b,portId:'in'},bends:[{x:d.shapes.find(s=>s.id===a).x+35,y:10},{x:d.shapes.find(s=>s.id===a).x+35,y:40}]});
 d=styleWire(d,'ab',{endArrow:true,stroke:'#112233',cornerRadius:2});d=setVisibility(d,['h'],false);const rest=JSON.stringify(d);
 assert.deepEqual(connectedSelection(d,['a'],'downstream'),['a','b','c']);
 const q=reverseSelectedWires(d,['a','b','c'],'internal');assert.equal(q.count,2);assert.deepEqual(q.drawing.connectors[2],d.connectors[2]);
 assert.deepEqual(q.drawing.connectors[0].from,d.connectors[0].to);assert.deepEqual(q.drawing.connectors[0].to,d.connectors[0].from);assert.deepEqual(wirePoints(q.drawing,q.drawing.connectors[0]),wirePoints(d,d.connectors[0]).reverse());assert.deepEqual(q.drawing.connectors[0].style,d.connectors[0].style);
 assert.deepEqual(connectedSelection(q.drawing,['c'],'downstream'),['a','b','c']);assert.deepEqual(connectedSelection(q.drawing,['a'],'downstream'),['a']);
 const r=reverseSelectedWires(d,['a','b'],'internal',true);assert.equal(r.drawing.connectors[0].style.startArrow,true);assert.equal(r.drawing.connectors[0].style.endArrow,false);
 assert.deepEqual(reverseSelectedWires(r.drawing,['a','b'],'internal',true).drawing,d);assert.deepEqual(parseDrawing(JSON.stringify(q.drawing)),q.drawing);assert.deepEqual(undo(apply(history(d),q.drawing)).present,d);
 assert.equal(reverseSelectedWires(groupShapes(d,['a','b'],'g'),['a'],'internal').count,1);
 assert.throws(()=>reverseSelectedWires(setLocked(d,['b'],true),['a'],'incident'),/Locked port/);assert.throws(()=>reverseSelectedWires(d,['h'],'incident'),/visible/);assert.equal(JSON.stringify(d),rest);
});
