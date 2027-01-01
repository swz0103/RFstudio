const {test}=require('node:test');
const assert=require('node:assert/strict');
const {preparePlotLoad}=require('../../build/packages/app/prepare-plot-load');
const {parseTable}=require('../../build/packages/parsers/table');

const source={id:'source',name:'sweep.csv',bytes:new ArrayBuffer(0)};
const view={sourceId:source.id,param:'1',mode:'table:0'};
const trace={...view,id:'trace',name:'Trace',color:'#315d89'};
const plot={id:'plot',title:'Sweep',kind:'xy',grid:'z',traces:[trace],markers:[{traceId:'trace',index:1}]};
const parse=async()=>({table:parseTable('Frequency,Gain\n1,2\n2,4\n3,6')});

test('plot load stages each source once and preserves a legacy table selection and markers',async()=>{
 const project={sources:[source],view,plots:[plot,{...plot,id:'second'}]};
 const snapshot=structuredClone(project);
 const calls=[];
 await preparePlotLoad(project,async s=>{calls.push(s.id);return parse();});
 assert.deepEqual(calls,[source.id]);
 assert.deepEqual(project,snapshot);
});

test('plot load rejects unknown view sources and plots with invalid markers before publication',async()=>{
 await assert.rejects(preparePlotLoad({sources:[source],view:{...view,sourceId:'missing'},plots:[plot]},parse),/曲線圖來源錯誤/);
 const invalid={...plot,markers:[{traceId:'trace',index:3}]};
 await assert.rejects(preparePlotLoad({sources:[source],plots:[invalid]},parse),/標記資料點無效/);
});
