'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {networkTrace}=require('../../build/packages/analysis/network-projection');
const {groupDelaySeconds}=require('../../build/packages/rf-core/phase');
const {resolveCurves,validateMarkers}=require('../../build/packages/app/resolve-plot');
const {packJsonProject}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {sha256}=require('../../build/packages/model/source');
const text='# GHz S MA R 75\n1 1 170\n1.1 1 134\n1.2 0 0\n1.3 1 -170\n1.4 1 154';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12*Math.abs(b),a+' != '+b);
test('network analysis preserves sample indices, seconds, mask and zero-phase gaps',()=>{
 const n=parseTouchstone('delay.s1p',text);
 const d=networkTrace(n,0,0,'group-delay',1e9,'engineering-v2');
 assert.equal(d.length,5);assert.equal(d[2].x,1.2);assert.ok(Number.isNaN(d[2].y));
 for(const k of [0,1,3,4])near(d[k].y,1e-9);
 const u=networkTrace(n,0,0,'phase-unwrapped',1e9,'engineering-v2');
 assert.ok(Math.abs(u[4].y+206)<1e-10);assert.ok(Number.isNaN(u[2].y));
 n.mask[1]=0;const m=networkTrace(n,0,0,'group-delay',1e9,'engineering-v2');assert.ok(Number.isNaN(m[0].y));assert.ok(Number.isNaN(m[1].y));
 assert.throws(()=>networkTrace(n,0,0,'group-delay'),/V2/);
});
test('local derivative handles tiny finite Hz spacing without intermediate overflow',()=>{
 const d=groupDelaySeconds([0,1e-308],[0,-36]);for(const x of d)near(x,1e307);
});
test('advanced modes roundtrip via V4 codecs and refuse inappropriate operations',async()=>{
 const bytes=new TextEncoder().encode(text).buffer,s={id:await sha256(bytes),name:'delay.s1p',bytes};
 const data={net:parseTouchstone(s.name,text)},lookup=id=>id===s.id?data:undefined;
 const view={sourceId:s.id,param:'0,0',mode:'group-delay',projectionVersion:2};
 const t={...view,id:'t',name:'delay',color:'#315d89'},p={id:'p',title:'Delay',kind:'xy',grid:'z',traces:[t],markers:[{traceId:'t',index:0}]};
 for(const pack of [packJsonProject,packBinary]){
  const a=await unpackProject(await pack([s],[p],view));
  assert.deepEqual(a.view,view);assert.deepEqual(a.plots,[p]);
  const c=resolveCurves(a.plots[0],lookup);assert.equal(c[0].yLabel,'群延遲 (s)');near(c[0].points[0].y,1e-9);validateMarkers(p,c);
  assert.throws(()=>validateMarkers({...p,markers:[{traceId:'t',index:2}]},c));
 }
 const old={...t};delete old.projectionVersion;
 await assert.rejects(packBinary([s],[{...p,traces:[old]}],null),/版本/);
 await assert.rejects(packBinary([s],[{...p,kind:'smith'}],null),/直角/);
 await assert.rejects(packBinary([s],[{...p,traces:[{...t,derivation:{version:1,op:'sub',a:view,b:view}}]}],null),/衍生|原始/);
});

test('group delay uses an engineering-scale Y range, not a +/-0.5 second fallback',()=>{
 const {viewport}=require('../../build/packages/chart/viewport'),{svg}=require('../../build/packages/chart/xy');
 const t={id:'d',sourceId:'a',param:'0,0',mode:'group-delay',projectionVersion:2,name:'delay',color:'#315d89'};
 const p={id:'p',title:'Delay',kind:'xy',grid:'z',traces:[t],markers:[]};
 const points=[{x:1,y:1e-9},{x:2,y:1e-9}],c={...t,points,yLabel:'群延遲 (s)'};
 const v=viewport(p,[c]);assert.ok(v.left[0]<1e-9&&v.left[1]>1e-9);assert.ok(v.left[1]-v.left[0]<1e-9);
 const image=svg(points,'group-delay','頻率 (GHz)',1,'群延遲 (s)');assert.doesNotMatch(image,/NaN|Infinity/);assert.match(image,/e-10|e-9/);
});
test('advanced quantity axis isolation preserves legacy mixed axes and chooses free right axis',()=>{
 const {axisForNewTrace,validateAdvancedAxes}=require('../../build/packages/model/rf-axis-policy');
 const a={mode:'phase-unwrapped'},b={mode:'group-delay',axis:'right'},old={mode:'db'};
 assert.equal(axisForNewTrace([a],'group-delay'),'right');assert.equal(axisForNewTrace([a,b],'group-delay'),'right');
 assert.throws(()=>axisForNewTrace([a,b],'db'),/Y 軸/);assert.throws(()=>validateAdvancedAxes([a,{mode:'group-delay'}]),/Y 軸/);
 assert.doesNotThrow(()=>validateAdvancedAxes([a,b]));assert.doesNotThrow(()=>validateAdvancedAxes([old,{mode:'phase'}]));
});
