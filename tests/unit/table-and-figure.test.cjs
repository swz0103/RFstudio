const test=require('node:test'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
globalThis.crypto??=webcrypto;
const root='../../build/packages/';
const {parseExpression,compileExpression,expressionNames}=require(root+'analysis/expression.js');
const {fitCurve,fitModel,firstGuess,PRESETS}=require(root+'analysis/fit.js');
const {applyTableEdits,changeSheet,setCells,setMasked,parseClipboard,columnLetter}=require(root+'app/table-edits.js');
const {validateTableEdits}=require(root+'model/table-edit.js');
const {histogram,suggestedBins,mapGrid,contourSegments,scaleColor}=require(root+'chart/extras.js');
const {richText,plainText}=require(root+'format/rich-text.js');
const {resolveCurves}=require(root+'app/resolve-plot.js');
const {renderPlot}=require(root+'chart/multi.js');
const {viewport}=require(root+'chart/viewport.js');
const {applyPlotCommand}=require(root+'app/plot-commands.js');
const {validatePlots}=require(root+'model/plot-validation.js');
const {packBinary,unpackProject}=require(root+'project/binary.js');
const {WorkspaceController}=require(root+'app/workspace-controller.js');
const {sha256}=require(root+'model/source.js');
const ref=require('../fixtures/curve-fit/reference.json');
const near=(a,b,rel,note='')=>assert.ok(Math.abs(a-b)<=rel*Math.max(Math.abs(b),1e-300),`${note} ${a} vs ${b}`);
const run=(s,v={})=>{const t=parseExpression(s),n=expressionNames(t);return compileExpression(t,k=>n.indexOf(k))(n.map(k=>v[k]))};
const SID='a'.repeat(64),table=(columns,rows)=>({net:undefined,table:{columns,rows,sourceId:SID}});

test('formulas follow written mathematics and never reach the script engine',()=>{
 assert.equal(run('-2^2'),-4);assert.equal(run('2^3^2'),512);assert.equal(run('2^-1'),.5);assert.equal(run('8/4/2'),1);assert.equal(run('1 - 2 - 3'),-4);
 assert.equal(run('log(1000)'),Math.log10(1000));assert.equal(run('ln(x)*2',{x:Math.E}),2);assert.equal(run('[S21 (dB)]/2',{'S21 (dB)':-6}),-3);assert.equal(run('2×3÷4−1'),.5);
 for(const bad of ['','1+','(1','foo(1)','sin','max(1)','1 2','a..b','constructor(1)','__proto__(1)','x;y'])assert.throws(()=>parseExpression(bad),Error,bad);
 assert.throws(()=>parseExpression('('.repeat(390)),/公式/);
});
test('fits agree with SciPy, including the parameter errors',()=>{
 for(const [id,,formula] of PRESETS){const r=ref[id];if(!r)continue;const m=fitModel(formula),pts=r.x.map((x,i)=>({x,y:r.y[i]}));
  for(const start of [r.start,firstGuess(id,m,pts)]){const f=fitCurve(m,pts,start);assert.ok(f.converged,id);
   f.parameters.forEach((p,i)=>{near(Math.abs(p.value),Math.abs(r.value[i]),1e-6,id+' '+p.name);near(p.error,r.error[i],1e-5,id+' error '+p.name)});near(f.r2,r.r2,1e-9,id);near(f.rmse,r.rmse,1e-8,id)}}
});
test('a fit says so when the data cannot tell parameters apart',()=>{
 const pts=[0,1,2,3,4].map(x=>({x,y:2*x+.1*(x%2)})),f=fitCurve(fitModel('(a + b)*x'),pts,[1,1]);assert.ok(f.degenerate);assert.equal(f.parameters[0].error,null);near(f.parameters[0].value+f.parameters[1].value,2.02,.02);
 const held=fitCurve(fitModel('a + b*x'),pts,[0,1],[true,false]);assert.equal(held.parameters[0].value,0);assert.equal(held.parameters[0].error,null);
 assert.throws(()=>fitCurve(fitModel('a + b*x'),pts.slice(0,1),[1,1]),/至少需要 2 個點/);assert.throws(()=>fitModel('a + b'),/x/);assert.throws(()=>fitCurve(fitModel('a*ln(x)'),pts,[1]),/起始值/);
 const exact=fitCurve(fitModel('a + b*x'),[0,1,2].map(x=>({x,y:3+x})),[1,1]);near(exact.parameters[0].value,3,1e-9);assert.ok(exact.converged);
});
test('edits lie over the file, follow formulas and can be taken back',()=>{
 const base=table(['f','S21'],[[1,-3],[2,-4],[3,-90],[4,-5]]),t=base.table;let e;
 e=changeSheet(e,0,s=>setCells(t,s,[[1,1,-4.5],[5,0,6]]));let v=applyTableEdits(base,e).table;assert.equal(v.rows[1][1],-4.5);assert.equal(v.rows.length,6);assert.deepEqual([...v.rows[4]],[null,null]);assert.equal(t.rows[1][1],-4);
 e=changeSheet(e,0,s=>({...s,columns:[{name:'倍率',formula:'=10^(B/20)'},{name:'兩倍',formula:'[倍率]*2'}]}));e=changeSheet(e,0,s=>setMasked(s,[[2,1]],true));v=applyTableEdits(base,e).table;
 near(v.rows[0][3],2*10**(-3/20),1e-14);assert.equal(v.rows[2][1],null);assert.equal(v.rows[2][2],null,'a masked input leaves the formula empty');
 assert.equal(applyTableEdits(base,e),applyTableEdits(base,e),'same edits, same object');
 e=changeSheet(e,0,s=>setMasked(s,[[2,1]],false));assert.equal(applyTableEdits(base,e).table.rows[2][1],-90);
 assert.throws(()=>applyTableEdits(base,changeSheet(undefined,0,s=>({...s,columns:[{name:'p',formula:'D'},{name:'q',formula:'C'}]}))),/互相引用/);
 assert.throws(()=>applyTableEdits(base,changeSheet(undefined,0,s=>({...s,columns:[{name:'p',formula:'Z'}]}))),/沒有這一欄/);assert.throws(()=>changeSheet(e,0,s=>setCells(t,s,[[0,2,1]])),/公式/);
 assert.equal(changeSheet(changeSheet(undefined,0,s=>setCells(t,s,[[1,1,9]])),0,s=>setCells(t,s,[[1,1,-4]])),undefined,'typing the old number back leaves no record');
 for(const bad of [{},[{}],[{sheet:0,cells:[[0,0,NaN]],masked:[],rows:0,columns:[],names:[]}],[{sheet:0,cells:[],masked:[[0,-1]],rows:0,columns:[],names:[]}]])assert.throws(()=>validateTableEdits(bad));
 assert.deepEqual([0,25,26,701,702].map(columnLetter),['A','Z','AA','ZZ','AAA']);
});
test('numbers copied from a spreadsheet are read as shown',()=>{
 assert.deepEqual(parseClipboard('頻率\t增益\r\n1\t-3.5\r\n2\t\r\n'),{header:['頻率','增益'],rows:[[1,-3.5],[2,null]]});
 assert.deepEqual(parseClipboard('1,234.5\t12%\n−2\t1e-3').rows,[[1234.5,.12],[-2,.001]]);assert.deepEqual(parseClipboard('7').rows,[[7]]);assert.throws(()=>parseClipboard('1\t2\n3\tabc'),/abc/);
});
test('histogram counts agree with NumPy',()=>{
 const r=ref.histogram,h=histogram(r.values,12);assert.deepEqual(h.points.map(p=>p.y),r.counts);h.points.forEach((p,i)=>near(p.x,r.centres[i],1e-12));assert.equal(suggestedBins(r.values),r.bins);
});
test('a colour map needs a grid, and its contours lie on the level',()=>{
 const rows=[];for(let x=0;x<=10;x++)for(let y=0;y<=8;y++)rows.push([x,y,x+2*y]);const g=mapGrid(rows,'z');assert.deepEqual([g.xs.length,g.ys.length,g.lo,g.hi],[11,9,0,26]);
 const s=contourSegments(g,9.5);assert.ok(s.length>5);for(const [a,b,c,d] of s){near(a+2*b,9.5,1e-12);near(c+2*d,9.5,1e-12)}
 assert.throws(()=>mapGrid([[1,1,1],[2,2,2],[3,3,3]],'z'),/格點/);assert.throws(()=>mapGrid([...rows,rows[0]],'z'),/兩個數值/);assert.equal(scaleColor('viridis',0),'#440154');assert.equal(scaleColor('viridis',9),'#fde725');
});
test('subscripts, superscripts and Greek need braces or a backslash',()=>{
 assert.equal(richText('board_2 a<b'),'board_2 a&lt;b');assert.equal(plainText('S_{21} (\\mu m)'),'S21 (μm)');assert.match(richText('S_{21}'),/^S<tspan dy="[\d.]+em" font-size="72%">21<\/tspan>$/);assert.equal(plainText('C:\\data\\file'),'C:\\data\\file');
});
const plotOf=(t,settings={})=>({id:'p',title:'t',kind:'xy',grid:'z',markers:[],traces:t.map((q,i)=>({id:'t'+i,sourceId:SID,param:'1',mode:'table:0:0',name:'c'+i,color:'#1f5fa8',...q})),settings:{x:{scale:'linear'},left:{scale:'linear'},right:{scale:'linear'},legend:'none',references:[],notes:[],...settings}});
const draw=(p,d)=>{const q=validatePlots([p],[{id:SID}])[0],c=resolveCurves(q,()=>d);return {c,svg:renderPlot(q,c),view:viewport(q,c)}};
test('error bars, shading, bars and histograms widen the axes to what they show',()=>{
 const d=table(['x','y','±'],[[1,10,2],[2,12,null],[3,11,4]]);
 let r=draw(plotOf([{error:{from:'column',column:2,show:'bars'}}]),d);assert.match(r.svg,/data-error-bars="2"/);assert.ok(r.view.left[0]<7&&r.view.left[1]>15);
 r=draw(plotOf([{error:{from:'percent',value:10,show:'band'}}]),d);assert.deepEqual(r.c[0].err.map(v=>+v.toFixed(6)),[1,1.2,1.1]);assert.match(r.svg,/fill-opacity="0.2"/);
 r=draw(plotOf([{display:'bars'},{display:'bars',param:'2'}]),d);assert.equal(r.svg.match(/data-bars/g).length,2);assert.ok(r.view.left[0]<=0&&r.view.x[0]<=.5);
 r=draw(plotOf([{fill:{to:'t1'}},{param:'2'}]),d);assert.match(r.svg,/Z" fill="#1f5fa8" fill-opacity="0.16"/);
 r=draw(plotOf([{bins:2}]),d);assert.deepEqual(r.c[0].points.map(p=>p.y),[1,2]);assert.equal(r.c[0].yLabel,'次數');
 assert.throws(()=>draw(plotOf([{fill:{to:'nope'}}]),d));assert.throws(()=>draw(plotOf([{bins:0}]),d));assert.throws(()=>draw({...plotOf([{fill:{to:'zero'}}]),kind:'polar'},d));
 const p=plotOf([{fill:{to:'t1'}},{param:'2'}]);assert.equal(applyPlotCommand([p],{type:'trace-remove',plotId:'p',traceId:'t1'})[0].traces[0].fill,undefined);
 assert.equal('fill' in applyPlotCommand([p],{type:'trace-edit',plotId:'p',traceId:'t0',patch:{fill:undefined}})[0].traces[0],false);
});
test('a colour map shows its key, and notes carry their own font, size and arrow',()=>{
 const rows=[];for(let x=0;x<6;x++)for(let y=0;y<5;y++)rows.push([x,y,x*y-6]);
 const r=draw(plotOf([{map:{z:2,show:'both',colors:'diverge'}}],{notes:[{x:1,y:1,text:'f_{0}',size:20,font:'times',color:'#cf3b2e',to:{x:4,y:4}}]}),table(['x','y','增益 (dB)'],rows));
 assert.match(r.svg,/data-map="6x5"/);assert.match(r.svg,/data-contour="0"/);assert.match(r.svg,/data-color-bar/);assert.match(r.svg,/font-size="20" fill="#cf3b2e"/);assert.match(r.svg,/Times New Roman/);assert.doesNotMatch(r.svg,/NaN|undefined/);
});
test('edits travel with the project, undo with the workspace, and leave the file alone',async()=>{
 const bytes=new TextEncoder().encode('x,y\n1,2\n3,4\n').buffer,id=await sha256(bytes),w=new WorkspaceController();w.importSelected([{id,name:'a.csv',bytes}]);
 const base=table(['x','y'],[[1,2],[3,4]]),e=changeSheet(undefined,0,s=>setMasked(setCells(base.table,s,[[0,1,9]]),[[1,1]],true));
 assert.throws(()=>w.editTables(new Map([[id,e]]),()=>{throw Error('no')}),/no/);assert.equal(w.sources[0].edits,undefined);
 w.editTables(new Map([[id,e]]),()=>{});assert.deepEqual(w.sources[0].edits,e);assert.equal(new TextDecoder().decode(w.sources[0].bytes),'x,y\n1,2\n3,4\n');
 const blob=await packBinary([...w.sources],[],null),back=await unpackProject(blob);assert.deepEqual(back.sources[0].edits,e);assert.equal(back.sources[0].id,id);
 const text=Buffer.from(await blob.arrayBuffer()).toString('latin1');assert.match(text,/"version":5/);
 w.undo();assert.equal(w.sources[0].edits,undefined);w.redo();assert.deepEqual(w.sources[0].edits,e);
 const plain=Buffer.from(await (await packBinary([{id,name:'a.csv',bytes}],[],null)).arrayBuffer()).toString('latin1');assert.match(plain,/"version":2/);
});
