'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {networkTrace}=require('../../build/packages/analysis/network-projection');
const {resolveCurves}=require('../../build/packages/app/resolve-plot');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {sha256}=require('../../build/packages/model/source');
const {stabilityModes}=require('../../build/packages/model/projection-version');
const {validateAdvancedAxes}=require('../../build/packages/model/rf-axis-policy');
const text='# Hz S RI R 75\n1 .2 0 2 0 .05 0 .1 0\n2 .1 0 2 0 0 0 .2 0\n3 .2 0 2 0 .05 0 .1 0';
test('stability projections share sample semantics, preserve undefined K and masks',()=>{
 const n=parseTouchstone('a.s2p',text);
 const k=networkTrace(n,0,0,'stability-k',1,'engineering-v2');
 assert.ok(Math.abs(k[0].y-4.782)<1e-12);assert.ok(Number.isNaN(k[1].y));
 n.mask[8]=0;
 for(const mode of stabilityModes)assert.ok(Number.isNaN(networkTrace(n,0,0,mode,1,'engineering-v2')[2].y));
 assert.throws(()=>networkTrace(n,0,0,'stability-k'));assert.throws(()=>networkTrace(n,1,0,'stability-k',1,'engineering-v2'));
});
test('stability traces persist in V4 and isolate incompatible axes',async()=>{
 const bytes=new TextEncoder().encode(text).buffer,s={id:await sha256(bytes),name:'a.s2p',bytes},n=parseTouchstone(s.name,text);
 const p={id:'p',title:'Stability',kind:'xy',grid:'z',markers:[],traces:stabilityModes.map((mode,i)=>({id:'t'+i,sourceId:s.id,param:'0,0',mode,projectionVersion:2,name:mode,color:'#315d89'}))};
 const a=await unpackProject(await packBinary([s],[p],null));assert.deepEqual(a.plots,[p]);
 const c=resolveCurves(a.plots[0],()=>({net:n}));assert.equal(c.length,4);assert.ok(Number.isNaN(c[0].points[1].y));
 assert.throws(()=>validateAdvancedAxes([...p.traces,{mode:'db'}]),/Y 軸/);
 await assert.rejects(packBinary([s],[{...p,kind:'smith'}],null));
});
