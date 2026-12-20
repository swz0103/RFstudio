const {test}=require('node:test');
const assert=require('node:assert/strict');
const {snapshotManifest,restoreSnapshot}=require('../build/packages/project/snapshot');
const {packBinary,unpackProject}=require('../build/packages/project/binary');
const {sha256}=require('../build/packages/model/source');

const source=async (name,text,alias)=>{const bytes=new TextEncoder().encode(text).buffer;return {name,bytes,id:await sha256(bytes),...(alias?{alias}:{})}};
const fixture=async()=>{
  const a=await source('a.s1p','# GHz S MA R 50\n1 1 10\n2 1 20\n','天線 A');
  const b=await source('b.s1p','# GHz S MA R 50\n1 .5 0\n2 .5 0\n');
  const input=id=>({sourceId:id,param:'0,0',mode:'phase'});
  const plot={id:'p1',kind:'xy',grid:'z',title:'比較',markers:[{traceId:'d',index:1}],traces:[
    {...input(a.id),id:'t1',name:'A',color:'#315d89'},
    {...input(a.id),id:'d',name:'A-B',color:'#b46d60',derivation:{version:1,op:'sub',a:input(a.id),b:input(b.id)}}]};
  return {a,b,plot,view:{sourceId:b.id,param:'0,0',mode:'db'}};
};
const lookupOf=sources=>{const m=new Map(sources.map(s=>[s.id,s.bytes]));return id=>m.get(id)};

test('workspace snapshot round-trips the same workspace a binary project carries',async()=>{
  const {a,b,plot,view}=await fixture();
  const manifest=snapshotManifest([a,b],[plot],view,plot.id,2);
  assert.equal(manifest.version,3);
  assert.deepEqual(manifest.sources.map(s=>s.id),[a.id,b.id]);
  assert.ok(!JSON.stringify(manifest).includes('"bytes"'),'manifest must reference, not embed, raw bytes');
  const restored=await restoreSnapshot(structuredClone(manifest),lookupOf([a,b]));
  const binary=await unpackProject(await packBinary([a,b],[plot],view,plot.id,2));
  assert.deepEqual(restored,binary);
  assert.equal(restored.sources[0].alias,'天線 A');
});

test('empty workspace snapshot is valid',async()=>{
  const restored=await restoreSnapshot(snapshotManifest([],[],null),()=>undefined);
  assert.deepEqual(restored,{sources:[],plots:[],view:null});
});

test('snapshot restore rejects missing, tampered or resized raw sources',async()=>{
  const {a,b,plot,view}=await fixture();
  const manifest=snapshotManifest([a,b],[plot],view);
  await assert.rejects(restoreSnapshot(manifest,lookupOf([a])),/原始檔不存在：b\.s1p/);
  const bad=new Uint8Array(b.bytes.slice(0));bad[3]^=1;
  await assert.rejects(restoreSnapshot(manifest,id=>id===b.id?bad.buffer:a.bytes),/完整性錯誤：b\.s1p/);
  await assert.rejects(restoreSnapshot(manifest,id=>id===b.id?b.bytes.slice(1):a.bytes),/完整性錯誤/);
});

test('snapshot restore rejects malformed manifests and dangling references',async()=>{
  const {a,b,plot,view}=await fixture();
  const manifest=snapshotManifest([a,b],[plot],view);
  const lookup=lookupOf([a,b]);
  await assert.rejects(restoreSnapshot({...manifest,format:'x'},lookup),/不支援/);
  await assert.rejects(restoreSnapshot(null,lookup),/不支援/);
  await assert.rejects(restoreSnapshot({...manifest,sources:[manifest.sources[0],manifest.sources[0]]},lookup),/重複來源/);
  await assert.rejects(restoreSnapshot({...manifest,sources:[manifest.sources[0]]},lookup));
  await assert.rejects(restoreSnapshot({...manifest,sources:[{...manifest.sources[0],length:-1},manifest.sources[1]]},lookup),/長度/);
  await assert.rejects(restoreSnapshot({...manifest,version:2},lookup),/V3/);
  const marker=structuredClone(manifest);marker.plots[0].markers[0].traceId='missing';
  await assert.rejects(restoreSnapshot(marker,lookup),/標記/);
});

test('snapshot manifest validates the workspace before it is stored',async()=>{
  const {a,plot}=await fixture();
  assert.throws(()=>snapshotManifest([a],[plot],null),/來源/);
  assert.throws(()=>snapshotManifest([a,a],[],null),/重複/);
  assert.throws(()=>snapshotManifest([a],[],{sourceId:'f'.repeat(64),param:'0,0',mode:'db'}));
});
