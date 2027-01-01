const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WorkspaceController}=require('../../build/packages/app/workspace-controller');
const {applyPlotCommand}=require('../../build/packages/app/plot-commands');
const {validatePlots}=require('../../build/packages/model/plot-validation');
const {validatePlots:codecValidator}=require('../../build/packages/project/workspace');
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
test('detached plot snapshots cannot mutate engineering state or leak into later commands',()=>{
 const w=new WorkspaceController();add(w,plot());const draft=w.plots;draft[0].title='draft';draft.push(plot('external'));
 assert.equal(w.plots.length,1);assert.equal(w.plots[0].title,'Plot');assert.equal(w.committedPlots[0].title,'Plot');
 add(w,plot('q'));assert.deepEqual(w.plots.map(p=>p.title),['Plot','Plot']);
});
test('pure planner never mutates its input and rejects invalid move direction',()=>{
 const initial=[plot(),plot('q')];const result=applyPlotCommand(initial,{type:'move',id:'q',direction:-1});
 result[0].title='changed';assert.deepEqual(initial.map(p=>p.title),['Plot','Plot']);
 assert.throws(()=>applyPlotCommand(initial,{type:'move',id:'q',direction:0}),/排序方向/);
});

test('trace commands isolate source identity, style changes and associated markers in one undo step',()=>{
 const w=new WorkspaceController();w.importSelected([source]);add(w,plot());
 const dispatch=command=>w.executePlotCommand(command,accept);
 dispatch({type:'trace-add',plotId:'p',trace});dispatch({type:'trace-add',plotId:'p',trace:{...trace,id:'u'}});
 dispatch({type:'marker-add',plotId:'p',traceId:'t',index:0});
 dispatch({type:'marker-add',plotId:'p',traceId:'u',index:1});
 dispatch({type:'trace-edit',plotId:'p',traceId:'t',patch:{name:'Renamed',pointCount:10,hidden:true}});
 assert.equal(w.plots[0].traces[0].name,'Renamed');
 assert.equal(w.plots[0].traces[0].sourceId,source.id);
 assert.throws(()=>dispatch({type:'trace-edit',plotId:'p',traceId:'t',patch:{sourceId:'other'}}),/不允許/);
 assert.throws(()=>dispatch({type:'trace-edit',plotId:'p',traceId:'t',patch:{pointCount:0}}),/指定資料點數/);
 dispatch({type:'trace-remove',plotId:'p',traceId:'t'});
 assert.deepEqual(w.plots[0].markers.map(m=>m.traceId),['u']);
 w.undo();assert.equal(w.plots[0].traces.length,2);assert.equal(w.plots[0].markers.length,2);
 w.redo();assert.equal(w.plots[0].traces.length,1);
});
test('marker commands preserve numbering, reject stale indices and failed numeric preflight',()=>{
 const w=new WorkspaceController();w.importSelected([source]);add(w,{...plot(),traces:[trace],markers:[{traceId:'t',index:0}]});
 const dispatch=command=>w.executePlotCommand(command,accept);
 dispatch({type:'marker-add',plotId:'p',traceId:'t',index:2});
 assert.deepEqual(w.plots[0].markers.map(m=>m.number),[1,2]);
 const expected=structuredClone(w.plots[0].markers[1]);
 dispatch({type:'marker-update',plotId:'p',slot:1,expected,index:3});
 assert.throws(()=>dispatch({type:'marker-remove',plotId:'p',slot:1,expected}),/已變更/);
 assert.throws(()=>w.executePlotCommand({type:'marker-add',plotId:'p',traceId:'t',index:999},()=>{throw Error('invalid sample')}),/invalid sample/);
 assert.equal(w.plots[0].markers.length,2);
 dispatch({type:'marker-remove',plotId:'p',slot:1,expected:w.plots[0].markers[1]});
 assert.deepEqual(w.plots[0].markers.map(m=>m.number),[1]);
 w.undo();assert.equal(w.plots[0].markers[1].index,3);
});
test('trace edit and marker update no-op keep redo available',()=>{
 const w=new WorkspaceController();w.importSelected([source]);add(w,{...plot(),traces:[trace],markers:[{traceId:'t',index:0}]});
 add(w,plot('q'));w.undo();
 assert.equal(w.executePlotCommand({type:'trace-edit',plotId:'p',traceId:'t',patch:{name:trace.name}},accept),false);
 assert.equal(w.executePlotCommand({type:'marker-update',plotId:'p',slot:0,expected:w.plots[0].markers[0],index:0},accept),false);
 assert.equal(w.canRedo,true);
});
test('preflight cannot re-enter command or legacy mutators and change history',()=>{
 const w=new WorkspaceController();w.importSelected([source]);add(w,plot());add(w,plot('q'));w.undo();
 const state=w.committedPlots;
 for(const mutate of [()=>w.undo(),()=>w.redo(),()=>w.reset(),()=>w.clearHistory(),()=>w.rename(source.id,'alias'),()=>w.remove([source.id]),()=>w.importSelected([]),()=>add(w,plot('nested'))]){
  assert.throws(()=>w.executePlotCommand({type:'add',plot:plot('r')},mutate),/曲線圖命令正在處理/);
  assert.deepEqual(w.committedPlots,state);assert.equal(w.canRedo,true);assert.equal(w.sources[0].alias,undefined);
 }
 assert.equal(add(w,plot('r')),true);
});

test('plot settings edits preserve unrelated traces and markers and reject invalid settings atomically',()=>{
 const w=new WorkspaceController();w.importSelected([source]);add(w,{...plot(),traces:[trace],markers:[{traceId:'t',index:0}]});
 const settings={x:{scale:'log',min:1,max:10},left:{scale:'linear'},right:{scale:'linear'},legend:'bottom',references:[],notes:[]};
 const command={type:'plot-edit',plotId:'p',patch:{settings,title:'New',tile:{span:2,minHeight:400},aspectRatio:1.5}};
 assert.equal(w.executePlotCommand(command,accept),true);
 settings.x.min=0;assert.equal(w.plots[0].settings.x.min,1);assert.equal(w.plots[0].markers.length,1);
 assert.throws(()=>w.executePlotCommand(command,accept),/座標範圍/);
 assert.throws(()=>w.executePlotCommand({type:'plot-edit',plotId:'p',patch:{traces:[]}},accept),/不允許/);
 assert.equal(w.plots[0].traces.length,1);
 w.undo();assert.equal(w.plots[0].settings,undefined);w.redo();assert.equal(w.plots[0].title,'New');
});
test('plot optional field clearing and no-op edit preserve redo',()=>{
 const w=new WorkspaceController();add(w,{...plot(),aspectRatio:1.5});
 w.executePlotCommand({type:'plot-edit',plotId:'p',patch:{aspectRatio:undefined}},accept);
 assert.equal(Object.hasOwn(w.plots[0],'aspectRatio'),false);w.undo();
 assert.equal(w.executePlotCommand({type:'plot-edit',plotId:'p',patch:{title:'Plot'}},accept),false);
 assert.equal(w.canRedo,true);w.redo();assert.equal(w.plots[0].aspectRatio,undefined);
});
test('source metadata reads and admissions are isolated along with raw bytes',()=>{
 const w=new WorkspaceController(),s={...source};w.importSelected([s]);s.name='changed.csv';w.sources[0].name='other.csv';
 assert.equal(w.sources[0].name,'a.csv');assert.deepEqual(w.sources[0].bytes,source.bytes);assert.notEqual(w.sources[0].bytes,source.bytes);
});
test('reset validates plot schema before replacing prior workspace',()=>{
 const w=new WorkspaceController();add(w,plot());
 assert.throws(()=>w.reset([], [{...plot('q'),kind:'bad'}]),/曲線圖設定/);
 assert.equal(w.plots[0].id,'p');assert.equal(w.canUndo,true);
});
