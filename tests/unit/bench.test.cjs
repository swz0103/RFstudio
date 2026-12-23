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
const {composeFigure,defaultFigure,freeCorner,drawingSize,restoreFigure}=require('../../build/apps/web/bench/figure.js');
test('a paper figure keeps the data, ends its X axis at round values and leaves the chart alone',()=>{
 const p=plot(benchPlotSettings()),c=[{...curve('a','S21 file'),points:[{x:.1,y:-1},{x:20,y:-2}]},{...curve('b','S11 file'),points:[{x:.1,y:-30},{x:20,y:-31}]}],before=structuredClone({p,c});
 const f=composeFigure(p,c,defaultFigure());
 assert.deepEqual({p,c},before);assert.deepEqual(f.curves.map(v=>v.points),c.map(v=>v.points));assert.deepEqual(f.curves.map(v=>v.name),['S21','S11']);
 assert.equal(f.plot.settings.x.min,0);assert.equal(f.plot.settings.x.max,20);
 assert.deepEqual(composeFigure(p,[c[0],{...c[1],name:'S11 other'}],defaultFigure()).curves.map(v=>v.name),['S21 file','S11 other'],'two files keep their names');
 for(const look of ['paper','grid','half','open'])for(const ink of ['own','origin','mono']){const g=composeFigure(p,c,{...defaultFigure(),look,ink});assert.match(renderPlot(g.plot,g.curves,false,g.size),/^<svg/)}
});
test('the legend goes to a corner without curves, and above the frame when there is none',()=>{
 const p=plot({...benchPlotSettings(),x:{scale:'linear',min:0,max:10}}),s=drawingSize(defaultFigure());
 const flat=y=>({...curve('a'+y,'S21'),points:[{x:0,y},{x:10,y}]});
 assert.equal(freeCorner(p,[flat(0),flat(-100),{...curve('d','S11'),points:[{x:5,y:0},{x:10,y:-100}]}],s),null);
 assert.equal(freeCorner({...p,settings:{...p.settings,left:{scale:'linear',min:-100,max:0}}},[flat(-1)],s),'bottom-right');
});
test('a round chart leaves room for its legend and keeps its grid',()=>{
 const {chartGeometry}=require('../../build/packages/model/plot-geometry.js');
 const p={...plot(benchPlotSettings()),kind:'smith'},c=[{...curve('a','S11'),points:[{x:0,y:0},{x:.5,y:.5}]}];
 for(const legend of ['auto','top-right']){const f=composeFigure(p,c,{...defaultFigure(),legend}),g=chartGeometry(f.plot,1,false,f.size),svg=renderPlot(f.plot,f.curves,false,f.size),at=Number(/data-legend="true"[^>]*translate\(([\d.]+)/.exec(svg)[1]);
  assert.ok(g.cx-g.radius>=11&&g.cx+g.radius<=f.size.width-11);assert.ok(legend==='auto'?at+60<g.cx-g.radius:at>g.cx+g.radius,`${legend} ${at} ${g.cx} ${g.radius}`);assert.equal(f.plot.settings.rfAppearance.grid,true);}
});
test('remembered figure settings are checked before use',()=>{
 assert.deepEqual(restoreFigure({look:'x',widthMm:-1,pt:'8',font:'nope',ink:'mono'}),{...defaultFigure(),ink:'mono'});assert.deepEqual(restoreFigure(null),defaultFigure());
});
test('the product file is the same program in the workbench interface',()=>{
 const dir=path.join(__dirname,'../../release'),product=fs.readFileSync(path.join(dir,'RF_Studio.html'),'utf8'),classic=fs.readFileSync(path.join(dir,'RF_Studio_R2_M1_preview.html'),'utf8');
 const script=h=>h.slice(h.indexOf('<script'));assert.equal(script(product),script(classic));
 assert.match(product,/<html data-shell="bench"/);assert.ok(!classic.includes('data-shell="bench"'));assert.ok(!/__BOARDS__/.test(product));
 assert.ok(!/(src|href)="https?:/.test(product.slice(0,product.indexOf('<script'))),'nothing is loaded from the network');
});
