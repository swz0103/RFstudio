const {test}=require('node:test'),a=require('node:assert/strict');
const {validatePlotView,reconcilePlotView,visiblePlots,movePlot}=require('../../build/packages/model/plot-view');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {packWorkspace}=require('../../build/packages/project/workspace');
const {History}=require('../../build/packages/app/history');
const plots=['a','b','c'].map(id=>({id,title:id,kind:'xy',grid:'z',traces:[],markers:[]}));
test('plot navigation selects by stable identity, not list position; overview retains all',()=>{
 a.equal(visiblePlots(plots,undefined),plots);a.equal(visiblePlots(plots,'b')[0],plots[1]);
 a.equal(reconcilePlotView('gone',plots),undefined);a.equal(reconcilePlotView('b',[]),undefined);
 a.equal(validatePlotView('b',plots),'b');a.throws(()=>validatePlotView('gone',plots),/分頁/);a.throws(()=>validatePlotView(null,plots),/分頁/);a.throws(()=>validatePlotView(1,plots),/分頁/);
});
test('reorder is nonmutating, preserves identity, and supports undo/redo',()=>{
 const h=new History(plots),m=movePlot(plots,'b',-1);a.deepEqual(m.map(p=>p.id),['b','a','c']);a.deepEqual(plots.map(p=>p.id),['a','b','c']);a.equal(visiblePlots(m,'b')[0],plots[1]);
 a.deepEqual(movePlot(plots,'a',-1),plots);a.deepEqual(movePlot(plots,'c',1),plots);a.deepEqual(movePlot(plots,'gone',1),plots);h.commit(m);a.deepEqual(h.undo(),plots);a.deepEqual(h.redo(),m);
});
test('binary and JSON preserve optional selected plot and order; old projects omit selection',async()=>{
 const m=movePlot(plots,'b',-1);const expected={sources:[],view:null,plots:m,plotView:'b'};
 a.deepEqual(await unpackProject(await packBinary([],m,null,'b')),expected);
 a.deepEqual(await unpackProject(new Blob([JSON.stringify(await packWorkspace([],m,'b'))])),expected);
 const old=await unpackProject(await packBinary([],m,null));a.deepEqual(old,{sources:[],view:null,plots:m});
 await a.rejects(packBinary([],m,null,'missing'),/分頁/);await a.rejects(packWorkspace([],m,'missing'),/分頁/);
 const legacy=await packWorkspace([],m);await a.rejects(unpackProject(new Blob([JSON.stringify({...legacy,plotView:'missing'})])),/分頁/);
});
