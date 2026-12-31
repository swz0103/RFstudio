// Run with node --expose-gc tests/benchmark/benchmark.cjs. SVG generation only, not UI paint or file parsing.
const {performance}=require('node:perf_hooks');
const assert=require('node:assert/strict');
const {renderPlot}=require('../../build/packages/chart/multi');
const {thin}=require('../../build/packages/chart/xy');
console.log(process.version,process.platform,process.arch);
for(const n of [10000,100000,1000000]){
  const points=Array.from({length:n},(_,x)=>({x,y:x===Math.floor(n/2)?100:Math.sin(x*.001)}));
  const plot={id:'bench',title:'bench',kind:'xy',grid:'z',traces:[],markers:[]};
  const curve={id:'c',name:'test',color:'#315d89',points};
  renderPlot(plot,[curve]); // warmup
  const times=[];global.gc?.();const before=process.memoryUsage().heapUsed;let svg='';
  for(let i=0;i<5;i++){const t=performance.now();svg=renderPlot(plot,[curve]);times.push(performance.now()-t)}
  global.gc?.();const d=thin(points,x=>x/n*800,()=>true,0,800);assert(d.some(q=>q.y===100));assert(svg.startsWith('<svg'));
  console.log(JSON.stringify({n,ms:times.map(x=>+x.toFixed(2)),medianMs:+[...times].sort((a,b)=>a-b)[2].toFixed(2),retained:d.length,svgBytes:Buffer.byteLength(svg),retainedHeapDeltaBytes:process.memoryUsage().heapUsed-before}));
}
