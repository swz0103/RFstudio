'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ParsedCache,estimatedParsedBytes}=require('../../build/packages/app/parsed-cache');
const {ownParsed}=require('../../build/packages/model/parsed-ownership');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {parseTable}=require('../../build/packages/parsers/table');
const {trace}=require('../../build/packages/chart/xy');
const {complexTrace,renderPlot}=require('../../build/packages/chart/multi');
const {rfMarkerDetails,nearestRfFrequency}=require('../../build/packages/app/rf-marker');
const {sourcePreview}=require('../../build/packages/app/source-management');
const {resolveCurves}=require('../../build/packages/app/resolve-plot');
const {stageSourceReplacement}=require('../../build/packages/app/replace-source');
const source=(id='a')=>({id:id.repeat(64),name:id+'.s2p',bytes:new ArrayBuffer(8)});
const network=()=>parseTouchstone('a.s2p','# GHz S RI R 50\n1 .3 .4 .8 0 .02 0 .2 0\n2 .1 -.2 .8 0 .02 0 .3 0');
test('network views own only the logical typed-array range and never expose mutable backing',()=>{
 const n=network(),full=new Float64Array([999,...n.freqHz,888]);const input={...n,freqHz:full.subarray(1,3)};
 const v=ownParsed({net:input,table:undefined}).net;
 assert.deepEqual(Array.from(v.freqHz),[1e9,2e9]);assert.equal(v.freqHz.byteLength,16);
 for(const field of ['freqHz','data','mask']){
  assert.ok(Object.isFrozen(v[field]));assert.equal(v[field].buffer,undefined);assert.equal(v[field].set,undefined);assert.equal(v[field].subarray,undefined);
  assert.throws(()=>{v[field][0]=42},TypeError);
 }
 full.fill(0);n.data.fill(0);n.mask.fill(0);n.z0[0].re=100;
 assert.equal(v.freqHz.at(0),1e9);assert.equal(v.data.at(0),.3);assert.equal(v.mask.at(0),1);assert.equal(v.z0[0].re,50);
 assert.throws(()=>{v.z0[0].re=75},TypeError);
 assert.throws(()=>{v.freqHz={}},TypeError);
 assert.throws(()=>{v.data.at=()=>0},TypeError);
});
test('network scalar views preserve exact projections, RF markers and source preview',()=>{
 const n=network();n.mask[4]=0;const original={net:n,table:undefined},owned=ownParsed(original);
 for(let i=0;i<2;i++)for(let j=0;j<2;j++){
  for(const mode of ['db','mag','phase','re','im'])assert.deepEqual(trace(owned.net,i,j,mode,1e9),trace(n,i,j,mode,1e9));
  assert.deepEqual(complexTrace(owned.net,i,j),complexTrace(n,i,j));
  assert.deepEqual(rfMarkerDetails(owned.net,i,j,0),rfMarkerDetails(n,i,j,0));
  assert.equal(nearestRfFrequency(owned.net,i,j,1.9e9),nearestRfFrequency(n,i,j,1.9e9));
  assert.deepEqual(sourcePreview(owned,0,i,j),sourcePreview(original,0,i,j));
 }
 const p={id:'p',title:'Plot',kind:'smith',grid:'z',traces:[{id:'t',sourceId:'a',param:'0,0',mode:'re',name:'S11',color:'#315d89'}],markers:[{traceId:'t',index:0}]};
 assert.equal(renderPlot(p,resolveCurves(p,()=>owned)),renderPlot(p,resolveCurves(p,()=>original)));
 const next=ownParsed({net:network(),table:undefined});
 assert.deepEqual(stageSourceReplacement([p],'a','b',id=>id==='a'?owned:next).plots[0].traces[0].sourceId,'b');
});
test('table admission freezes nested arrays and keeps shared sheets without duplicate storage',()=>{
 const table=parseTable('X,Y\n1,2\n3,');table.name='Sheet1';
 const input={net:undefined,table,sheets:[table,table]};
 const v=ownParsed(input);
 assert.equal(v.table,v.sheets[0]);assert.equal(v.sheets[0],v.sheets[1]);assert.equal(estimatedParsedBytes(v),estimatedParsedBytes(input));
 assert.throws(()=>{v.table.rows[0][1]=100},TypeError);
 assert.throws(()=>{v.table.columns.push('Z')},TypeError);
 assert.throws(()=>{v.sheets.pop()},TypeError);
 table.rows[0][1]=77;table.columns[1]='Changed';input.sheets.length=0;
 assert.deepEqual(v.table.rows,[[1,2],[3,null]]);assert.deepEqual(v.table.columns,['X','Y']);assert.equal(v.sheets.length,2);
});
test('cache shares a committed immutable view across repeated reads without new array copies',async()=>{
 const raw=network(),s=source();let calls=0;
 const c=new ParsedCache(async()=>{calls++;return {net:raw,table:undefined}});
 const [a,b]=await Promise.all([c.load(s),c.load(s)]);
 assert.equal(a,b);assert.equal(calls,1);assert.equal(a.net.sourceId,s.id);assert.equal(raw.sourceId,'');
 for(let k=0;k<1000;k++){assert.equal(c.get(s),a);assert.equal(c.get(s).net.data,a.net.data);}
 raw.data.fill(0);raw.freqHz.fill(0);assert.equal(c.get(s).net.data.at(0),.3);
 assert.equal(c.get(s).net.freqHz.at(0),1e9);assert.equal(c.estimatedBytes,estimatedParsedBytes(a));
 c.retain([]);assert.equal(c.estimatedBytes,0);assert.throws(()=>c.get(s),/尚未解析/);
});
test('cancelled parser result cannot publish or remove a newer request for the same key',async()=>{
 const s=source(),resolvers=[];const c=new ParsedCache(()=>new Promise(resolve=>resolvers.push(resolve)));
 const old=c.load(s);const failure=assert.rejects(old,/取消/);await Promise.resolve();
 c.retain([]);const fresh=c.load(s);await Promise.resolve();assert.equal(resolvers.length,2);
 resolvers[0]({net:network(),table:undefined});await failure;assert.equal(c.estimatedBytes,0);
 const newest=network();newest.data[0]=.9;resolvers[1]({net:newest,table:undefined});
 const value=await fresh;assert.equal(value.net.data.at(0),.9);assert.equal(c.get(s),value);
});
test('cache capacity rejects admission before snapshot allocation and preserves existing view',async()=>{
 const s=source(),other=source('b'),n=network(),size=estimatedParsedBytes({net:n,table:undefined});
 const c=new ParsedCache(async()=>({net:n,table:undefined}),size);
 const first=await c.load(s);
 await assert.rejects(c.load(other),/容量/);
 assert.equal(c.get(s),first);assert.equal(c.estimatedBytes,size);
 assert.throws(()=>c.get(other),/尚未解析/);
});
