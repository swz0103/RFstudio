const {test}=require('node:test');
const assert=require('node:assert/strict');
const {resolveCurves,validateMarkers}=require('../../build/packages/app/resolve-plot');
const {phaseCurveMath}=require('../../build/packages/chart/operations');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {packJsonProject,packWorkspace}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {JsonProjectSizeError,LIMITS}=require('../../build/packages/project/archive');
const {sha256}=require('../../build/packages/model/source');

const xy={id:'phase',kind:'xy',grid:'z',title:'相位比較',traces:[],markers:[]};
const pts=(x,y)=>x.map((v,i)=>({x:v,y:y[i]}));
const source=async (name,bytes)=>({name,bytes,id:await sha256(bytes)});
const s1p=(name,rows)=>source(name,new TextEncoder().encode('# GHz S MA R 50\n'+rows).buffer);
function derived(a,b,op){
  const input=id=>({sourceId:id,param:'0,0',mode:'phase'});
  return {...input(a),id:'result',name:'相位結果',color:'#315d89',
    derivation:{version:1,op,a:input(a),b:input(b)}};
}
function lookup(sources){
  const values=new Map(sources.map(s=>[s.id,{net:parseTouchstone(s.name,new TextDecoder().decode(s.bytes))}]));
  return id=>values.get(id);
}

test('Touchstone phase subtraction across the branch cut uses the shortest arc at an interpolated knot',async()=>{
  const a=await s1p('reference.s1p','1 1 179\n3 1 -179');
  const b=await s1p('zero-phase.s1p','1 1 0\n2 1 0\n3 1 0');
  const plot={...xy,traces:[derived(a.id,b.id,'sub')],markers:[{traceId:'result',index:1}]};
  const [curve]=resolveCurves(plot,lookup([a,b]));
  assert.deepEqual(curve.points,pts([1,2,3],[179,-180,-179]));
  validateMarkers(plot,[curve]);
  const old=await packWorkspace([a,b],[plot]);
  const {sources,plots}=await unpackProject(new Blob([JSON.stringify(old)]));
  const reopened=resolveCurves(plots[0],lookup(sources));
  assert.deepEqual(reopened,[curve]);
  validateMarkers(plots[0],reopened);
});

test('phase addition and subtraction wrap the result and support a wrap in either direction',()=>{
  const a=pts([1,3],[-179,179]);
  const b=pts([1,2,3],[-2,-2,-2]);
  assert.deepEqual(phaseCurveMath(a,b,'add'),pts([1,2,3],[179,178,177]));
  assert.deepEqual(phaseCurveMath(a,b,'sub'),pts([1,2,3],[-177,-178,-179]));
  assert.deepEqual(phaseCurveMath(pts([1],[179]),pts([1],[-179]),'sub'),pts([1],[-2]));
  assert.throws(()=>phaseCurveMath(a,b,'mul'),/相位數值不支援乘除/);
});

test('phase alignment preserves missing samples, uses the overlap, and keeps the observed half-turn direction',()=>{
  const a=pts([0,1,2,3,4],[0,90,NaN,179,-179]);
  const b=pts([1,1.5,2,2.5,3,3.5],[0,0,0,0,0,0]);
  assert.deepEqual(phaseCurveMath(a,b,'sub'),pts([1,1.5,2,2.5,3,3.5],[90,NaN,NaN,NaN,179,-180]));
  assert.deepEqual(phaseCurveMath(pts([1,3],[0,180]),pts([2],[0]),'sub'),pts([2],[90]));
  assert.deepEqual(phaseCurveMath(pts([1,3],[0,-180]),pts([2],[0]),'sub'),pts([2],[-90]));
});

test('JSON project export is reopened by the public reader with its view, plots and exact source bytes',async()=>{
  const a=await s1p('量測.s1p','1 1 179\n3 1 -179');
  const b=await s1p('基準.s1p','1 1 0\n2 1 0\n3 1 0');
  const plot={...xy,traces:[derived(a.id,b.id,'sub')],markers:[{traceId:'result',index:1}]};
  const view={sourceId:a.id,param:'0,0',mode:'phase'};
  const json=await packJsonProject([a,b],[plot],view,plot.id,2);
  assert.equal(json.type,'application/json');
  const actual=await unpackProject(json);
  assert.deepEqual(actual,{sources:[a,b],plots:[plot],view,plotView:plot.id,overviewColumns:2});
  assert.equal(resolveCurves(actual.plots[0],lookup(actual.sources))[0].points[1].y,-180);
  await assert.rejects(packJsonProject([a],[xy],{...view,sourceId:'missing'}),/曲線圖來源錯誤/);
});

test('16 MiB source can exceed the JSON file-size limit and must use binary for a lossless round trip',async()=>{
  const raw=new Uint8Array(LIMITS.legacyBytes/4).fill(122);
  raw.set(new TextEncoder().encode('# GHz S RI R 50\n1 .2 .3\n!'));
  const s=await source('commented.s1p',raw.buffer);
  await assert.rejects(packJsonProject([s],[],null),error=>
    error instanceof JsonProjectSizeError && /64 MiB.*二進位/.test(error.message));
  const reopened=await unpackProject(await packBinary([s],[],null));
  assert.deepEqual(reopened.sources,[s]);
});
