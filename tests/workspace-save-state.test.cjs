'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WorkspaceSaveState}=require('../build/packages/app/workspace-save-state');
const {WorkspaceController}=require('../build/packages/app/workspace-controller');
test('save acknowledgement is revision-specific and export or open cannot mark another revision saved',()=>{
 const w=new WorkspaceController(),s=new WorkspaceSaveState();assert.equal(s.isSaved(0),false);
 const revision=w.revision;w.executePlotCommand({type:'add',plot:{id:'p',title:'p',kind:'xy',grid:'z',traces:[],markers:[]}},()=>{});
 s.acknowledge('generation-a',revision);assert.equal(s.isSaved(w.revision),false);
 s.acknowledge('generation-b',w.revision);assert.equal(s.isSaved(w.revision),true);
 w.undo();assert.equal(s.isSaved(w.revision),false);
 s.invalidate();assert.equal(s.generation,'generation-b');assert.equal(s.savedRevision,null);
});
test('invalid acknowledgement cannot replace a known saved revision',()=>{
 const s=new WorkspaceSaveState();s.acknowledge('a',2);
 for(const [g,r] of [['',1],['b',-1],['b',NaN],['b',1.5]])assert.throws(()=>s.acknowledge(g,r));
 assert.equal(s.generation,'a');assert.equal(s.savedRevision,2);
});
