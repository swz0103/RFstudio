'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WorkspaceController}=require('../../build/packages/app/workspace-controller');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {sha256}=require('../../build/packages/model/source');
const {packJsonProject}=require('../../build/packages/project/workspace');
const plot=id=>({id,title:id,kind:'xy',grid:'z',traces:[],markers:[]});
const source=(id='a')=>({id:id.repeat(64),name:id+'.csv',bytes:new ArrayBuffer(8)});
const preview=(s,param='1')=>({sourceId:s.id,param,mode:'table:0:0'});
const add=(w,id)=>w.executePlotCommand({type:'add',plot:plot(id)},()=>{});
test('presentation is detached and navigation increments revision without touching engineering history',()=>{
 const w=new WorkspaceController(),s=source();w.importSelected([s],preview(s));add(w,'p');add(w,'q');w.undo();
 const before=w.revision,p={view:preview(s),plotView:'p',overviewColumns:2};
 assert.equal(w.setPresentation(p),true);assert.equal(w.revision,before+1);assert.equal(w.canRedo,true);
 p.view.param='999';const snapshot=w.snapshot();snapshot.view.param='bad';snapshot.plots[0].title='bad';
 assert.equal(w.presentation.view.param,'1');assert.equal(w.plots[0].title,'p');
 assert.equal(w.setPresentation(w.presentation),false);assert.equal(w.revision,before+1);
 w.redo();assert.equal(w.presentation.plotView,'p');assert.equal(w.presentation.overviewColumns,2);
});
test('invalid presentation references and failed selection preflight leave revision unchanged',()=>{
 const w=new WorkspaceController(),s=source();w.importSelected([s],preview(s));add(w,'p');
 const before=w.snapshot();
 for(const p of [{...w.presentation,view:preview(source('b'))},{...w.presentation,plotView:'absent'},{...w.presentation,overviewColumns:4}])assert.throws(()=>w.setPresentation(p));
 assert.throws(()=>w.setPresentation({...w.presentation,view:preview(s,'999')},()=>{throw Error('invalid sample')}),/invalid sample/);
 assert.deepEqual(w.snapshot(),before);
});
test('removed sources and plots invalidate dangling presentation without resurrecting old navigation',()=>{
 const w=new WorkspaceController(),s=source();w.importSelected([s],preview(s));add(w,'p');
 w.setPresentation({...w.presentation,plotView:'p',overviewColumns:3});
 w.executePlotCommand({type:'remove',id:'p'},()=>{});assert.equal(w.presentation.plotView,undefined);
 w.undo();assert.equal(w.presentation.plotView,undefined);assert.equal(w.presentation.overviewColumns,3);
 w.remove([s.id]);assert.equal(w.presentation.view,null);w.undo();assert.equal(w.presentation.view,null);
});
test('reset and import validate presentation before publishing and preserve old snapshot on failure',()=>{
 const w=new WorkspaceController(),s=source();w.importSelected([s],preview(s));add(w,'p');const before=w.snapshot();
 assert.throws(()=>w.importSelected([source('b')],preview(source('c'))),/曲線圖來源/);
 assert.throws(()=>w.reset([],[],{view:preview(s),overviewColumns:1}),/曲線圖來源/);
 assert.deepEqual(w.snapshot(),before);assert.equal(w.canUndo,true);
 w.reset([s],[plot('q')],{view:preview(s),plotView:'q',overviewColumns:2});
 assert.equal(w.presentation.plotView,'q');assert.equal(w.canUndo,false);
});
test('snapshot persists exactly through existing JSON and binary codecs',async()=>{
 const bytes=new TextEncoder().encode('X,Y\n1,2').buffer,s={id:await sha256(bytes),name:'a.csv',bytes},w=new WorkspaceController();
 w.importSelected([s],preview(s));add(w,'p');w.setPresentation({...w.presentation,plotView:'p',overviewColumns:2});
 const v=w.snapshot();for(const pack of [packJsonProject,packBinary]){
  const blob=await pack([...v.sources],v.plots,v.view,v.plotView,v.overviewColumns);
  const a=await unpackProject(blob),next=new WorkspaceController();next.reset(a.sources,a.plots,{view:a.view,plotView:a.plotView,overviewColumns:a.overviewColumns??1});
  assert.deepEqual(next.presentation,w.presentation);assert.deepEqual(next.plots,w.plots);assert.deepEqual(next.sources[0].bytes,bytes);
 }
});
test('revision changes for real project mutations and remains stable for no-op commands',()=>{
 const w=new WorkspaceController(),s=source();assert.equal(w.revision,0);w.undo();assert.equal(w.revision,0);
 w.importSelected([s],preview(s));const one=w.revision;w.importSelected(w.sources,preview(s));assert.equal(w.revision,one);
 add(w,'p');const two=w.revision;w.executePlotCommand({type:'move',id:'p',direction:-1},()=>{});assert.equal(w.revision,two);
 w.undo();assert.equal(w.revision,two+1);w.redo();assert.equal(w.revision,two+2);
});
