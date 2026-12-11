const {test}=require('node:test');
const assert=require('node:assert/strict');
const {ownSource,sourceByteLength,copySourceBytes,sameSourceBytes,sha256,withSourceAlias}=require('../build/packages/model/source');
const {WorkspaceController}=require('../build/packages/app/workspace-controller');
const {stageSources}=require('../build/packages/app/import-sources');
const {packBinary,unpackProject}=require('../build/packages/project/binary');
const {pack,unpack}=require('../build/packages/project/archive');
async function fixture(){const bytes=new TextEncoder().encode('X,Y\n1,2').buffer;return {id:await sha256(bytes),name:'a.csv',bytes};}
test('owned raw bytes resist input mutations, public reads, and transferred copies',async()=>{
 const input=await fixture(),original=input.bytes.slice(0),s=ownSource(input);
 new Uint8Array(input.bytes).fill(0);new Uint8Array(s.bytes).fill(255);
 const transferable=copySourceBytes(s);structuredClone(transferable,{transfer:[transferable]});
 assert.equal(transferable.byteLength,0);assert.equal(sourceByteLength(s),original.byteLength);
 assert.deepEqual(s.bytes,original);assert.equal(await sha256(s.bytes),s.id);
 assert.equal(ownSource(s),s);assert.ok(Object.isFrozen(s));
});
test('history and alias variants share immutable backing without copies per snapshot',async()=>{
 const s=await fixture(),w=new WorkspaceController();w.importSelected([s]);const owned=w.sources[0];
 w.rename(s.id,'alias');assert.ok(sameSourceBytes(owned,w.sources[0]));
 w.remove([s.id]);const retained=w.retainedSources[0];assert.ok(sameSourceBytes(owned,retained));
 new Uint8Array(retained.bytes).fill(0);w.undo();assert.equal(await sha256(w.sources[0].bytes),s.id);
 w.undo();assert.equal(w.sources[0].alias,undefined);assert.ok(sameSourceBytes(owned,w.sources[0]));
 assert.ok(sameSourceBytes(owned,withSourceAlias(owned,'other')));
});
test('staging isolates parser callbacks and retained reimport reuses private backing',async()=>{
 const s=await fixture(),file={name:s.name,size:s.bytes.byteLength,arrayBuffer:async()=>s.bytes};
 const first=await stageSources([], [file], async source=>{new Uint8Array(source.bytes).fill(0)});
 assert.equal(await sha256(first.active.bytes),s.id);
 const w=new WorkspaceController();w.importSelected(first.selected);
 const next=await stageSources(w.retainedSources,[file],async source=>{new Uint8Array(source.bytes).fill(42)});
 assert.ok(sameSourceBytes(w.sources[0],next.active));w.importSelected(next.selected);
 assert.equal(await sha256(w.sources[0].bytes),s.id);
});
test('owned originals preserve byte-exact JSON and binary codecs after attempted mutations',async()=>{
 const input=await fixture(),s=ownSource(input),original=s.bytes;
 new Uint8Array(input.bytes).fill(0);new Uint8Array(s.bytes).fill(99);
 const json=await unpack(await pack([s],null)),binary=await unpackProject(await packBinary([s],[],null));
 for(const restored of [json,binary]){assert.deepEqual(restored.sources[0].bytes,original);assert.equal(restored.sources[0].id,s.id);}
});
test('reset admissions and detached buffers cannot corrupt a prior or current raw snapshot',async()=>{
 const input=await fixture(),w=new WorkspaceController();w.reset([input],[]);
 const current=w.sources[0];new Uint8Array(input.bytes).fill(0);
 const detached=current.bytes;structuredClone(detached,{transfer:[detached]});
 assert.equal(await sha256(w.sources[0].bytes),current.id);
});
