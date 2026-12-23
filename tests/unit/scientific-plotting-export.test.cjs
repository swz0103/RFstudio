const {test}=require('node:test');
const assert=require('node:assert/strict');
const {exportPlotBatch}=require('../../build/packages/app/export-plot-batch');
const {zipFiles}=require('../../build/packages/chart/export');
const {defaults}=require('../../build/packages/model/plot');
const plot=(id,kind)=>({id,kind,title:id,grid:'z',traces:[],markers:[],settings:defaults()});
const bytes=s=>new TextEncoder().encode(s);

test('batch archive preserves order, names, bytes, and a nested snapshot across asynchronous renders',async()=>{
 const plots=[plot('first','xy'),plot('second','smith'),plot('third','polar')];
 const axisBefore=plots[1].settings.x.scale;
 const {archive,count}=await exportPlotBatch(plots,'svg',async(p,format)=>{
  if(p.id==='first'){
   await Promise.resolve();
   plots[1].title='edited in workspace';
   plots[1].settings.x.scale='log';
   plots.reverse();
  }
  assert.equal(format,'svg');
  return bytes(p.kind+':'+p.title+':'+p.settings.x.scale);
 });
 assert.equal(count,3);
 assert.deepEqual(archive,zipFiles([
  {name:'chart-001.svg',bytes:bytes('xy:first:'+axisBefore)},
  {name:'chart-002.svg',bytes:bytes('smith:second:'+axisBefore)},
  {name:'chart-003.svg',bytes:bytes('polar:third:'+axisBefore)}
 ]));
});

test('batch rejects unsupported requests before rendering and stops at the first render failure',async()=>{
 const p=plot('p','xy');
 const calls=[];
 const render=chart=>{
  calls.push(chart.id);
  if(chart.id==='bad')throw Error('renderer failed');
  return bytes(chart.id);
 };
 await assert.rejects(exportPlotBatch([],'svg',render),/1–100/);
 await assert.rejects(exportPlotBatch(Array(101).fill(p),'svg',render),/1–100/);
 await assert.rejects(exportPlotBatch([p],'gif',render),/不支援/);
 assert.deepEqual(calls,[]);
 await assert.rejects(exportPlotBatch([p,plot('bad','xy'),plot('later','polar')],'png',render),/renderer failed/);
 assert.deepEqual(calls,['p','bad']);
});
