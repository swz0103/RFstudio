const {test}=require('node:test'),a=require('node:assert/strict');
const {validateOverviewColumns,validateTileLayout}=require('../../build/packages/model/plot-view');
const {packWorkspace,unpackWorkspace}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {migrateLegacy}=require('../../build/packages/project/legacy');
const {renderPlot}=require('../../build/packages/chart/multi');
const {History}=require('../../build/packages/app/history');
const plot={id:'a',title:'S11',kind:'smith',grid:'zy',traces:[],markers:[]};
test('overview columns and tile geometry reject malformed or unbounded inputs',()=>{
 a.equal(validateOverviewColumns(undefined),1);for(const n of [1,2,3])a.equal(validateOverviewColumns(n),n);
 for(const n of [null,'2',0,4,NaN,Infinity,2.1])a.throws(()=>validateOverviewColumns(n));
 for(const v of [null,[],{}, {span:4,minHeight:0},{span:'2',minHeight:0},{span:1,minHeight:-1},{span:1,minHeight:2001},{span:1,minHeight:1.5}])a.throws(()=>validateTileLayout(v));
 validateTileLayout({span:3,minHeight:2000});validateTileLayout(undefined);
});
test('tile layout is presentation-only, SVG unchanged and history preserves values',()=>{
 const changed={...plot,tile:{span:2,minHeight:500}},h=new History([plot]);
 a.equal(renderPlot(plot,[]),renderPlot(changed,[]));h.commit([changed]);a.deepEqual(h.undo(),[plot]);a.deepEqual(h.redo(),[changed]);
});
test('binary and JSON preserve overview layout, per-chart layout and selected plot',async()=>{
 const plots=[{...plot,tile:{span:2,minHeight:400}},{...plot,id:'b'}];
 const expected={sources:[],plots,view:null,plotView:'b',overviewColumns:3};
 a.deepEqual(await unpackProject(await packBinary([],plots,null,'b',3)),expected);
 const j=await packWorkspace([],plots,'b',3);a.deepEqual(await unpackProject(new Blob([JSON.stringify(j)])),expected);
 a.deepEqual(await unpackWorkspace(await packWorkspace([],plots)),{sources:[],plots,view:null});
 for(const raw of [{...j,overviewColumns:'3'},{...j,plots:[{...plot,tile:{span:2,minHeight:2001}},plots[1]]}])await a.rejects(()=>unpackWorkspace(raw));
 await a.rejects(packBinary([],plots,null,undefined,4));
});
test('legacy multi-page XY layout migration preserves columns and tile bounds, rejects unsupported geometry',async()=>{
 const snapshot={format:'RF Studio Plot',version:1,mode:'xy',settings:{kind:'line'},stores:{xy:{curves:[],markers:[]},smith:{curves:[],markers:[]},polar:{curves:[],markers:[]}}};
 const raw={format:'RF Studio Multi Plot',version:2,layout:3,active:0,data:[],pages:[{name:'a',snapshot,extras:{span:2,height:450,lines:[],notes:[]}},{name:'b',snapshot,extras:{lines:[],notes:[]}}]};
 const bytes=new TextEncoder().encode(JSON.stringify(raw)).buffer;
 const migrated=await migrateLegacy(raw,bytes);a.equal(migrated.overviewColumns,3);a.deepEqual(migrated.plots[0].tile,{span:2,minHeight:450});a.equal(migrated.plots[1].tile,undefined);a.equal(JSON.stringify(raw),new TextDecoder().decode(bytes));
 await a.rejects(migrateLegacy({...raw,layout:4},bytes));
 await a.rejects(migrateLegacy({...raw,pages:[{...raw.pages[0],extras:{...raw.pages[0].extras,height:-1}}]},bytes));
});
