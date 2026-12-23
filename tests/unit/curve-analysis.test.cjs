const {test}=require('node:test');
const assert=require('node:assert/strict');
const {curveMath,phaseCurveMath,intersections}=require('../../build/packages/analysis/curve-operations');
const {wrapDegrees,interpolatePrincipalDegrees}=require('../../build/packages/rf-core/phase');
const pts=(xs,ys)=>xs.map((x,i)=>Object.freeze({x,y:ys[i]}));

test('principal phase contract preserves branch cuts, half-turn direction and signed zero',()=>{
 assert.equal(wrapDegrees(180),-180);assert.equal(wrapDegrees(-540),-180);
 assert.equal(wrapDegrees(541),-179);assert.equal(Object.is(wrapDegrees(-0),0),true);
 for(const x of [NaN,Infinity,-Infinity])assert.ok(Number.isNaN(wrapDegrees(x)));
 assert.equal(interpolatePrincipalDegrees(179,-179,.5),180);
 assert.equal(interpolatePrincipalDegrees(-179,179,.5),-180);
 assert.equal(interpolatePrincipalDegrees(0,180,.5),90);
 assert.equal(interpolatePrincipalDegrees(0,-180,.5),-90);
});

test('merge handles unequal grids, exact knots, singleton overlap and immutable inputs',()=>{
 const a=Object.freeze(pts([0,2,4],[0,20,40])),b=Object.freeze(pts([1,2,3],[1,2,3]));
 assert.deepEqual(curveMath(a,b,'add'),pts([1,2,3],[11,22,33]));
 assert.deepEqual(curveMath(a,pts([2],[2]),'sub'),pts([2],[18]));
 assert.deepEqual(curveMath(a,pts([5],[1]),'add'),[]);
 assert.deepEqual(curveMath([],b,'add'),[]);
});

test('missing knots stay gaps and interpolation never bridges them',()=>{
 const a=pts([0,1,2,3],[0,NaN,20,30]),b=pts([0,.5,1,1.5,2,2.5,3],[0,0,0,0,0,0,0]);
 assert.deepEqual(curveMath(a,b,'add'),pts([0,.5,1,1.5,2,2.5,3],[0,NaN,NaN,NaN,20,25,30]));
 assert.deepEqual(phaseCurveMath(a,b,'sub'),pts([0,.5,1,1.5,2,2.5,3],[0,NaN,NaN,NaN,20,25,30]));
});

test('division inserts a gap at a denominator sign crossing and rejects nonfinite results',()=>{
 assert.deepEqual(curveMath(pts([0,2],[2,2]),pts([0,2],[-1,1]),'div'),pts([0,1,2],[-2,NaN,2]));
 assert.deepEqual(curveMath(pts([0,1],[2,Number.MAX_VALUE]),pts([0,1],[0,2]),'mul'),pts([0,1],[0,NaN]));
});

test('validation covers invalid tails even outside the common domain',()=>{
 for(const bad of [pts([0,0],[1,2]),pts([1,0],[1,2]),pts([0,Infinity],[1,2]),pts([NaN],[1])]){
  assert.throws(()=>curveMath(bad,pts([0],[0]),'add'),/嚴格遞增/);
  assert.throws(()=>phaseCurveMath([],bad,'sub'),/嚴格遞增/);
 }
 assert.throws(()=>phaseCurveMath([],[],'div'),/相位數值不支援乘除/);
});

test('intersection crossings, coincident spans and missing boundaries keep their semantics',()=>{
 assert.deepEqual(intersections(pts([0,2],[0,2]),pts([0,1,2],[2,1,0])),{points:[{x:1,y:1}],coincident:[]});
 assert.deepEqual(intersections(pts([0,1,2,3],[0,1,NaN,3]),pts([0,1,2,3],[0,1,2,3])),{points:[{x:3,y:3}],coincident:[[0,1]]});
});

test('seeded staggered grids agree exactly with an independent exhaustive interval oracle',()=>{
 let seed=1701;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
 function sample(points,x,angular){
  const exact=points.find(p=>p.x===x);if(exact)return exact.y;
  for(let i=1;i<points.length;i++)if(points[i-1].x<x&&x<points[i].x){
   const a=points[i-1],b=points[i];if(!Number.isFinite(a.y)||!Number.isFinite(b.y))return NaN;
   const t=(x-a.x)/(b.x-a.x),step=b.y-a.y;
   return angular?a.y+t*(step>180?step-360:step< -180?step+360:step):(1-t)*a.y+t*b.y;
  }
  return NaN;
 }
 for(let trial=0;trial<80;trial++){
  const make=()=>{let x=0;return Array.from({length:20},()=>({x:x+=1+Math.floor(random()*4),y:random()<.15?NaN:Math.floor(random()*360)-180}))};
  const a=make(),b=make(),lo=Math.max(a[0].x,b[0].x),hi=Math.min(a.at(-1).x,b.at(-1).x);
  const grid=[...new Set([...a,...b].map(p=>p.x))].filter(x=>x>=lo&&x<=hi).sort((x,y)=>x-y);
  for(const angular of [false,true])for(const op of ['add','sub']){
   const expected=grid.map(x=>{const av=sample(a,x,angular),bv=sample(b,x,angular);let y=op==='add'?av+bv:av-bv;
    if(angular){y%=360;if(y>=180)y-=360;else if(y< -180)y+=360;if(y===0)y=0}
    return {x,y};});
   assert.deepEqual((angular?phaseCurveMath:curveMath)(a,b,op),expected);
  }
 }
});
