const test=require('node:test'),assert=require('node:assert/strict'),{gridRoute,segmentClear,simplifyRoute}=require('../../build/packages/rf-visio/routing');
const edges=(a,b,rects)=>[new Set([a.x,b.x,...rects.flatMap(r=>[r.left,r.right])]),new Set([a.y,b.y,...rects.flatMap(r=>[r.top,r.bottom])])];
const length=p=>p.slice(1).reduce((n,q,i)=>n+Math.abs(q.x-p[i].x)+Math.abs(q.y-p[i].y),0),route=(a,b,rects,bend=30)=>gridRoute(a,b,rects,...edges(a,b,rects),bend);
test('a wire goes round what stands in its way, by the shorter side',()=>{
 const a={x:0,y:50},b={x:200,y:50},wall={left:80,right:120,top:40,bottom:200};
 assert.deepEqual(route(a,b,[]),[a,b]);const p=route(a,b,[wall]);assert.equal(length(p),220);assert.ok(p.every((q,i)=>!i||segmentClear(p[i-1],q,[wall])));assert.ok(p.every(q=>q.y<=50));
 // Along the edge is allowed, through the middle is not.
 assert.ok(segmentClear({x:80,y:0},{x:80,y:300},[wall]));assert.ok(!segmentClear({x:81,y:0},{x:81,y:300},[wall]));assert.ok(!segmentClear({x:0,y:0},{x:9,y:9},[]),'only level and upright');
});
test('fewer bends win when the way is as long, and more bends only when they are worth it',()=>{
 const a={x:0,y:0},b={x:100,y:100},stairs=[{left:40,right:60,top:-10,bottom:40},{left:-10,right:30,top:60,bottom:90}],p=route(a,b,stairs);assert.equal(length(p),200);assert.ok(p.length<=4,JSON.stringify(p));
});
test('a wire that cannot get out is refused, and so is a search without end',()=>{
 const a={x:50,y:50},b={x:300,y:50},box=[{left:0,right:100,top:0,bottom:10},{left:0,right:100,top:90,bottom:100},{left:0,right:10,top:0,bottom:100},{left:90,right:100,top:0,bottom:100}];
 assert.throws(()=>route(a,b,box),/No clear/);assert.throws(()=>route(a,b,Array.from({length:129},(_,i)=>({left:i,right:i+1,top:900,bottom:901}))),/budget/);
});
test('points in line are taken out, a turn back is kept',()=>assert.deepEqual(simplifyRoute([{x:0,y:0},{x:5,y:0},{x:5,y:0},{x:9,y:0},{x:9,y:4},{x:9,y:2}]),[{x:0,y:0},{x:9,y:0},{x:9,y:4},{x:9,y:2}]));
