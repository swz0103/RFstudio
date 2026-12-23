'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {engineeringDisplayBounds}=require('../../build/packages/chart/settings');
const {downsample}=require('../../build/packages/chart/xy');
const {renderCurve}=require('../../build/packages/chart/curve-render');
const {viewport}=require('../../build/packages/chart/viewport');

test('RF near-flat range floor does not amplify decimal/ULP noise or change ordinary extents',()=>{
 const lo=1-2e-13,hi=1+3e-13,[a,b]=engineeringDisplayBounds(lo,hi);
 assert.ok(b-a>=9.99999e-9);assert.ok(a<lo&&b>hi);
 assert.deepEqual(engineeringDisplayBounds(-10,4),[-10,4]);
 assert.deepEqual(engineeringDisplayBounds(1,1),[1,1]);
 assert.deepEqual(engineeringDisplayBounds(Infinity,-Infinity),[Infinity,-Infinity]);
 const traces=[{id:'a',mode:'mag',projectionVersion:2}],curves=[{id:'a',points:[{x:1,y:lo},{x:2,y:hi}]}];
 const p={traces};
 assert.ok(viewport(p,curves).left[1]-viewport(p,curves).left[0]>1e-8);
 assert.deepEqual(viewport({...p,settings:{x:{scale:'linear'},left:{scale:'linear',min:.9,max:1.1},right:{scale:'linear'},legend:'bottom',references:[],notes:[]}},curves).left,[.9,1.1]);
});
for(const size of [3200,3201,10001,40001,100000,1000000]){
 test('exact reduction indices, extrema, gaps and SVG commands for '+size+' samples',()=>{
  const gapStart=Math.floor(size/3),gapEnd=gapStart+17,peak=Math.floor(size*.63),notch=Math.floor(size*.81);
  const points=Array.from({length:size},(_,i)=>({x:i,y:i>=gapStart&&i<gapEnd?NaN:i===peak?100000:i===notch?-100000:(i%37)-18}));
  const chosen=downsample(points,800),expected=[];
  if(size<=3200)expected.push(...points);
  else{
   const step=Math.ceil(size/800);
   for(const [start,end] of [[0,gapStart],[gapEnd,size]]){
    if(start!==0)expected.push(points[gapStart]);
    for(let i=start;i<end;i+=step){
     const last=Math.min(end,i+step)-1;
     let min=i,max=i;
     for(let k=i+1;k<=last;k++){if(points[k].y<points[min].y)min=k;if(points[k].y>points[max].y)max=k;}
     const indices=[i,min,max,last].sort((a,b)=>a-b).filter((v,k,a)=>k===0||v!==a[k-1]);
     for(const k of indices)expected.push(points[k]);
    }
   }
  }
  assert.deepEqual(chosen,expected);
  assert.ok(chosen.includes(points[peak])&&chosen.includes(points[notch]));
  assert.equal(chosen.filter(p=>!Number.isFinite(p.y)).length,size<=3200?17:1);
  // Renderer must preserve exact retained coordinates, with only four-digit
  // formatting. No line may bridge the missing run.
  const svg=renderCurve(points,{},'#315d89',x=>x,y=>y,true);
  let d='',open=false;
  for(const p of expected){if(!Number.isFinite(p.y)){open=false;continue;}d+=(open?'L':'M')+p.x.toFixed(4)+' '+p.y.toFixed(4);open=true;}
  assert.ok(svg.includes('d="'+d+'"'));
  assert.equal((d.match(/M/g)||[]).length,2);
  assert.equal(points.length,size);assert.ok(Number.isNaN(points[gapStart].y));
 });
}
