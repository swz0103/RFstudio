'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WorkspaceController}=require('../../build/packages/app/workspace-controller');
const {resolveCurves,validateMarkers}=require('../../build/packages/app/resolve-plot');
const {parseSource}=require('../../build/packages/parsers/dispatch');
const {packJsonProject,unpackWorkspace}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {sha256}=require('../../build/packages/model/source');
async function fixture(){
 const bytes=new TextEncoder().encode('# Hz S RI R 75\n1 0 0\n2 .3 .4\n3 -1 0').buffer;
 const s={id:await sha256(bytes),name:'a.s1p',bytes},view={sourceId:s.id,param:'0,0',mode:'phase'},t={...view,id:'t',name:'S11',color:'#315d89'};
 const p={id:'p',title:'Phase',kind:'xy',grid:'z',traces:[t],markers:[]};
 const data=parseSource(s.name,s.bytes),lookup=id=>id===s.id?data:undefined;
 return {s,view,p,t,lookup};
}
test('V4 persists explicit strict projection and preview in both codecs; legacy stays V2',async()=>{
 const {s,view,p,t,lookup}=await fixture(),strict={...view,projectionVersion:2},plot={...p,traces:[{...t,projectionVersion:2}]};
 for(const pack of [packJsonProject,packBinary]){
  const blob=await pack([s],[plot],strict),a=await unpackProject(blob);
  assert.deepEqual(a.view,strict);assert.deepEqual(a.plots,[plot]);assert.deepEqual(a.sources[0].bytes,s.bytes);
  assert.ok(Number.isNaN(resolveCurves(a.plots[0],lookup)[0].points[0].y));
  const old=await unpackProject(await pack([s],[p],view));assert.equal(old.view.projectionVersion,undefined);assert.equal(resolveCurves(old.plots[0],lookup)[0].points[0].y,0);
 }
 const json=JSON.parse(await (await packJsonProject([s],[plot],strict)).text());assert.equal(json.version,4);
 assert.equal(JSON.parse(await (await packJsonProject([s],[p],view)).text()).version,2);
 for(const version of [2,3])await assert.rejects(unpackWorkspace({...json,version}),/V4/);
 await assert.rejects(unpackWorkspace({...json,version:1}),/V4/);
 const previewOnly=JSON.parse(await (await packJsonProject([s],[],strict)).text());assert.equal(previewOnly.version,4);
});
test('migration is undoable and refuses to invalidate an existing marker',async()=>{
 const {s,view,p,lookup}=await fixture(),w=new WorkspaceController(),verify=q=>validateMarkers(q,resolveCurves(q,lookup));
 w.reset([s],[{...p,markers:[{traceId:'t',index:0}]}],{view,overviewColumns:1});
 const cmd={type:'trace-projection',plotId:'p',traceId:'t',version:2},before=w.snapshot();
 assert.throws(()=>w.executePlotCommand(cmd,verify),/標記/);assert.deepEqual(w.snapshot(),before);assert.equal(w.canUndo,false);
 w.executePlotCommand({type:'marker-remove',plotId:'p',slot:0,expected:{traceId:'t',index:0}},verify);
 assert.equal(w.executePlotCommand(cmd,verify),true);assert.equal(w.plots[0].traces[0].projectionVersion,2);
 w.undo();assert.equal(w.plots[0].traces[0].projectionVersion,undefined);w.redo();assert.equal(w.plots[0].traces[0].projectionVersion,2);
});
test('derivation stores operand versions, rejects mixed versions and stays independent of source curve migration',async()=>{
 const {s,view,p,t,lookup}=await fixture(),v={...view,projectionVersion:2};
 const derived={...t,id:'d',projectionVersion:2,derivation:{version:1,op:'sub',a:v,b:v}};
 const q={...p,traces:[t,derived]},w=new WorkspaceController();
 w.reset([s],[q]);const points=resolveCurves(q,lookup)[1].points;
 w.executePlotCommand({type:'trace-projection',plotId:'p',traceId:'t',version:2},p=>resolveCurves(p,lookup));
 assert.deepEqual(resolveCurves(w.plots[0],lookup)[1].points,points);
 const a=await unpackProject(await packBinary([s],[q],null));assert.deepEqual(a.plots,[q]);
 const bad=structuredClone(q);delete bad.traces[1].derivation.b.projectionVersion;
 await assert.rejects(packBinary([s],[bad],null),/版本/);
 for(const projectionVersion of [0,1,3,'2',null])await assert.rejects(packJsonProject([s],[p],{...view,projectionVersion}),/版本/);
});
