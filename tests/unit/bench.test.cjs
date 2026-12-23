const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {renderPlot}=require('../../build/packages/chart/multi.js');
const {chartGeometry}=require('../../build/packages/model/plot-geometry.js');
const {benchPlotSettings}=require('../../build/packages/model/origin-style.js');
const {applyPlotCommand}=require('../../build/packages/app/plot-commands.js');
const {defaults}=require('../../build/packages/model/plot.js');
const plot=(settings)=>({id:'p',title:'t',kind:'xy',settings,markers:[],traces:[{id:'a',sourceId:'s',name:'A',param:'S11',mode:'db',color:'#1c6fe0',axis:'left'}]});
const curve=(id,name)=>({id,name,color:'#1c6fe0',points:[{x:0,y:0},{x:10,y:-20}],xLabel:'頻率 (GHz)',yLabel:'幅度 (dB)',axis:'left'});
test('a chart given a box is drawn exactly that size; without one it keeps the published shape',()=>{
 const p=plot(benchPlotSettings()),c=[curve('a','A')];
 assert.match(renderPlot(p,c,false,{width:777,height:431}),/viewBox="0 0 777 431"/);
 assert.match(renderPlot(p,c,false),/viewBox="0 0 900 /);
});
test('open axes keep the horizontal grid only and put the legend above the plot',()=>{
 const p=plot(benchPlotSettings()),many=Array.from({length:6},(_,i)=>curve('c'+i,'curve '+i)),box={width:600,height:420};
 const one=chartGeometry(p,1,false,box),six=chartGeometry(p,6,false,box);
 assert.equal(one.head,0);assert.ok(six.head>0);assert.ok(six.layout.top>one.layout.top,'legend rows get their own room');
 assert.equal(chartGeometry(plot(defaults()),6,false,box).head??0,0);
 assert.match(renderPlot(p,many,false,box),/curve 5/);
});
test('trace-view changes parameter and format of one curve and can be undone by the caller',()=>{
 const p=plot(benchPlotSettings()),before=structuredClone([p]);
 const after=applyPlotCommand([p],{type:'trace-view',plotId:'p',traceId:'a',param:'S21',mode:'phase'});
 const t=after[0].traces[0];assert.equal(t.param,'S21');assert.equal(t.mode,'phase');assert.deepEqual([p],before);
});
test('the product file is the same program in the workbench interface',()=>{
 const dir=path.join(__dirname,'../../release'),product=fs.readFileSync(path.join(dir,'RF_Studio.html'),'utf8'),classic=fs.readFileSync(path.join(dir,'RF_Studio_R2_M1_preview.html'),'utf8');
 const script=h=>h.slice(h.indexOf('<script'));assert.equal(script(product),script(classic));
 assert.match(product,/<html data-shell="bench"/);assert.ok(!classic.includes('data-shell="bench"'));assert.ok(!/__DESK__/.test(product));
 assert.ok(!/(src|href)="https?:/.test(product.slice(0,product.indexOf('<script'))),'nothing is loaded from the network');
});
