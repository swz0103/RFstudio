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
 const p=plot({...benchPlotSettings(),appearance:lookAppearance('open'),legendAuto:false}),many=Array.from({length:6},(_,i)=>curve('c'+i,'curve '+i)),box={width:600,height:420};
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
const {viewport}=require('../../build/packages/chart/viewport.js');
const {arrange,defaultPage,freeCorner,pageSize,restorePage,english}=require('../../build/apps/web/bench/figure.js');
const {lookAppearance,lookOf,LOOKS}=require('../../build/packages/model/origin-style.js');
test('a new chart is a finished figure: round X ends, short legend names, data untouched',()=>{
 const p=plot(benchPlotSettings()),c=[{...curve('a','S21 file'),points:[{x:.1,y:-1},{x:20,y:-2}]},{...curve('b','S11 file'),points:[{x:.1,y:-30},{x:20,y:-31}]}],before=structuredClone({p,c});
 const size=arrange(p,c,pageSize(p,defaultPage())),svg=renderPlot(p,c,false,size);
 assert.deepEqual({p,c},before);assert.deepEqual(viewport(p,c,size).x,[0,20]);assert.match(svg,/>S21</);assert.ok(!/S21 file/.test(svg));
 assert.match(renderPlot(p,[c[0],{...c[1],name:'S11 other'}],false,size),/S21 file/,'two files keep their names');
 for(const [look] of LOOKS){const q={...p,settings:{...p.settings,appearance:lookAppearance(look)}};assert.equal(lookOf(q.settings.appearance),look);assert.match(renderPlot(q,c,false,arrange(q,c,{width:423,height:318})),/^<svg/)}
});
test('the automatic legend takes a corner without curves, or stands above the frame',()=>{
 const p=plot({...benchPlotSettings(),x:{scale:'linear',min:0,max:10}}),s={width:423,height:318,tight:true};
 const flat=y=>({...curve('a'+y,'S21'),points:[{x:0,y},{x:10,y}]});
 const busy=[flat(0),flat(-100),{...curve('d','S11'),points:[{x:5,y:0},{x:10,y:-100}]}];
 assert.equal(freeCorner(p,busy,s),null);assert.ok(arrange(p,busy,s).above>=1);
 assert.equal(arrange({...p,settings:{...p.settings,left:{scale:'linear',min:-100,max:0}}},[flat(-1)],s).corner,'bottom-right');
 assert.equal(arrange({...p,settings:{...p.settings,legendAuto:false}},busy,s).above,undefined,'a chosen place stays');
});
test('a round chart leaves room for its legend and keeps its grid',()=>{
 const {chartGeometry}=require('../../build/packages/model/plot-geometry.js');
 const base={...plot(benchPlotSettings()),kind:'smith'},c=[{...curve('a','S11'),points:[{x:0,y:0},{x:.5,y:.5}]}];
 assert.equal(base.settings.rfAppearance.grid,true);
 for(const auto of [true,false]){const p={...base,settings:{...base.settings,legendAuto:auto}},size=arrange(p,c,pageSize(p,defaultPage())),g=chartGeometry(p,1,false,size),at=Number(/data-legend="true"[^>]*translate\(([\d.]+)/.exec(renderPlot(p,c,false,size))[1]);
  assert.match(renderPlot(p,c,false,size),/data-legend=[^>]*><rect[^>]*fill-opacity="0"/,'the legend box does not cover the circle');
  assert.ok(g.cx-g.radius>=11&&g.cx+g.radius<=size.width-11);assert.ok(auto?at+60<g.cx-g.radius:at>g.cx+g.radius,`${auto} ${at} ${g.cx} ${g.radius}`);}
});
test('remembered paper settings are checked before use',()=>{
 assert.deepEqual(restorePage({widthMm:-1,pt:'8',dpi:7,format:'svg'}),{...defaultPage(),format:'svg'});assert.deepEqual(restorePage(null),defaultPage());assert.equal(english('頻率 (GHz)'),'Frequency (GHz)');
});
test('the product file holds the new interface only and loads nothing from the network',()=>{
 const dir=path.join(__dirname,'../../release'),product=fs.readFileSync(path.join(dir,'RF_Studio.html'),'utf8'),classic=fs.readFileSync(path.join(dir,'RF_Studio_R2_M1_preview.html'),'utf8');
 for(const old of ['source-manager.js','plot-workspace-renderer.js','ribbon.js','studio-home.js','workspace-shell.js','plot-inspector.js'])assert.ok(!product.includes('"apps/web/'+old+'":')&&classic.includes('"apps/web/'+old+'":'),old);
 for(const id of ['dataTools','sourceManager','plotWorkspace'])assert.ok(!product.includes('id="'+id+'"'),id);assert.equal(product.match(/id="rfAnalysisPanel"/g).length,1);assert.ok(!/__[A-Z_]+__/.test(product.slice(0,product.indexOf('<script'))));
 assert.match(product,/<html [^>]*data-shell="bench"/);assert.ok(!classic.includes('data-shell="bench"'));
 assert.ok(!/(src|href)="https?:/.test(product.slice(0,product.indexOf('<script'))),'nothing is loaded from the network');
});

test('recent projects: newest five, plain dates, a picture without words',()=>{
 const {rankRecent}=require('../../build/packages/platform/recent-projects.js'),{when,projectPicture}=require('../../build/apps/web/bench/recent.js');
 const r=rankRecent([3,9,1,7,5,8,2].map(at=>({at})));assert.deepEqual(r.keep.map(x=>x.at),[9,8,7,5,3]);assert.deepEqual(r.drop.map(x=>x.at),[2,1]);
 const now=new Date(2026,0,2,15,5).getTime();assert.match(when(new Date(2026,0,2,9,30).getTime(),now),/^今天 09:30$/);assert.equal(when(new Date(2026,0,1,23,59).getTime(),now),'昨天');assert.equal(when(new Date(2025,11,30).getTime(),now),'2025/12/30');
 const p=plot(benchPlotSettings()),before=structuredClone(p);for(const kind of ['xy','smith']){const svg=projectPicture({...p,kind},[curve('a','A')]);assert.match(svg,/^<svg/);assert.ok(!/<text/.test(svg))}
 assert.deepEqual(p,before);assert.equal(projectPicture(undefined,[]),'');
});
