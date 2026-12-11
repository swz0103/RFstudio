const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WorkspaceController}=require('../build/packages/app/workspace-controller');
const {applyPlotCommand}=require('../build/packages/app/plot-commands');
const {validatePlots}=require('../build/packages/model/plot-validation');
const {validatePlots:codecValidator}=require('../build/packages/project/workspace');
const source={id:'a'.repeat(64),name:'a.csv',bytes:new ArrayBuffer(8)};
const plot=(id='p')=>({id,title:'Plot',kind:'xy',grid:'z',traces:[],markers:[]});
const trace={id:'t',sourceId:source.id,param:'1',mode:'table:0',name:'Trace',color:'#315d89'};
const accept=()=>{};
const add=(w,p)=>w.executePlotCommand({type:'add',plot:p},accept);
test('lifecycle commands use one history, preserve view-independent order and isolate inputs',()=>{
 const w=new WorkspaceController(),p=plot();
 add(w,p);p.title='external mutation';
 assert.equal(w.plots[0].title,'Plot');
 w.executePlotCommand({type:'duplicate',id:'p',newId:'q'},accept);
 assert.deepEqual(w.plots.map(p=>[p.id,p.title]),[['p','Plot'],['q','Plot 副本']]);
 w.executePlotCommand({type:'move',id:'q',direction:-1},accept);
 assert.deepEqual(w.plots.map(p=>p.id),['q','p']);
 w.executePlotCommand({type:'remove',id:'p'},accept);
 assert.deepEqual(w.plots.map(p=>p.id),['q']);
 w.undo();assert.deepEqual(w.plots.map(p=>p.id),['q','p']);
 w.undo();assert.deepEqual(w.plots.map(p=>p.id),['p','q']);
 w.undo();assert.deepEqual(w.plots.map(p=>p.id),['p']);
 w.redo();assert.equal(w.plots.length,2);
});
test('failed command and no-op move preserve live state, undo and redo',()=>{
 const w=new WorkspaceController();add(w,plot());add(w,plot('q'));w.undo();
 const before=w.committedPlots;
 assert.throws(()=>add(w,plot()),/重複/);
 assert.throws(()=>w.executePlotCommand({type:'remove',id:'missing'},accept),/不存在/);
 assert.throws(()=>add(w,{...plot('r'),traces:[trace]}),/曲線設定/);
 assert.equal(w.executePlotCommand({type:'move',id:'p',direction:-1},accept),false);
 assert.deepEqual(w.plots,before);assert.equal(w.canRedo,true);
 w.redo();assert.equal(w.plots.length,2);
});
test('preflight failure leaves candidate unpublished and its mutations cannot escape',()=>{
 const w=new WorkspaceController();add(w,plot());add(w,plot('q'));w.undo();
 const candidate=plot('r');
 assert.throws(()=>w.executePlotCommand({type:'add',plot:candidate},p=>{p.title='verifier changed';throw Error('render failed')}),/render failed/);
 assert.equal(w.plots.length,1);assert.equal(w.canRedo,true);assert.equal(candidate.title,'Plot');
 assert.equal(w.executePlotCommand({type:'add',plot:candidate},p=>{p.title='verifier changed'}),true);
 assert.equal(w.plots[1].title,'Plot');assert.equal(w.canRedo,false);
});
test('shared schema rejects invalid hidden plot and marker before verification',()=>{
 const w=new WorkspaceController();w.importSelected([source]);add(w,{...plot(),traces:[trace]});
 let calls=0;
 const invalid={...plot('q'),traces:[{...trace,hidden:true}],markers:[{traceId:'missing',index:0}]};
 assert.throws(()=>w.executePlotCommand({type:'add',plot:invalid},()=>calls++),/標記設定/);
 assert.equal(calls,0);assert.equal(w.plots.length,1);assert.equal(validatePlots,codecValidator);
});
test('staged rebind preserves identity/order and undo; verifies only changed plots',()=>{
 const w=new WorkspaceController();w.importSelected([source]);add(w,plot());add(w,plot('q'));
 const next=w.committedPlots;next[1].traces.push(trace);
 assert.throws(()=>w.executePlotCommand({type:'replace',plots:next.slice().reverse()},accept),/識別或順序/);
 const calls=[];w.executePlotCommand({type:'replace',plots:next},p=>calls.push(p.id));
 assert.deepEqual(calls,['q']);next[1].traces[0].name='changed';
 assert.equal(w.plots[1].traces[0].name,'Trace');
 w.undo();assert.equal(w.plots[1].traces.length,0);
});
test('unfinished legacy draft cannot be silently included in a lifecycle command',()=>{
 const w=new WorkspaceController();add(w,plot());w.plots[0].title='draft';
 assert.throws(()=>add(w,plot('q')),/先完成或取消/);
 assert.equal(w.plots[0].title,'draft');assert.equal(w.committedPlots[0].title,'Plot');
});
test('pure planner never mutates its input and rejects invalid move direction',()=>{
 const initial=[plot(),plot('q')];const result=applyPlotCommand(initial,{type:'move',id:'q',direction:-1});
 result[0].title='changed';assert.deepEqual(initial.map(p=>p.title),['Plot','Plot']);
 assert.throws(()=>applyPlotCommand(initial,{type:'move',id:'q',direction:0}),/排序方向/);
});
