'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const B='../../build/',{renderPlot,axisName}=require(B+'packages/chart/multi'),{arrange}=require(B+'apps/web/figure'),{viewport}=require(B+'packages/chart/viewport');
const {benchPlotSettings,lookAppearance}=require(B+'packages/model/origin-style'),{numberWidth}=require(B+'packages/chart/gutter');
const {axisForNewTrace}=require(B+'packages/model/rf-axis-policy'),{applyPlotCommand}=require(B+'packages/app/plot-commands'),{delayInNanoseconds}=require(B+'packages/model/delay-unit');
const {parseTable}=require(B+'packages/parsers/table'),{figureTable,chartable}=require(B+'packages/chart/figure-table');
const trace=(id,mode,more={})=>({id,sourceId:'s',param:'0,0',mode,projectionVersion:2,name:id,color:'#1f5fa8',...more});
const plot=(traces,settings={},more={})=>({id:'p',title:'P',kind:'xy',grid:'z',traces,markers:[],settings:{...benchPlotSettings(),...settings},...more});
const curve=(t,y,yLabel)=>({...t,axis:t.axis??'left',xLabel:'頻率 (GHz)',yLabel,points:y.map((v,k)=>({x:k+1,y:v}))});
const box={width:421,height:317};
/** Left edges of the numbers right-aligned beside the left axis, and right edges on the other side. */
const reach=(svg,size)=>[...svg.matchAll(/<text x="([-\d.]+)" y="[-\d.]+" text-anchor="(end|start)">(-?[\d.E-]+)<\/text>/g)].map(m=>m[2]==='end'?Number(m[1])-numberWidth(m[3],size):Number(m[1])+numberWidth(m[3],size));

test('long numbers stay on the sheet and off the axis names, on both sides and in every look',()=>{
 for(const look of ['paper','grid','half','open'])for(const [a,b] of [[[12345.01,12345.05,12345.09],[-0.00012,-0.00013,-0.00011]],[[1.5e7,1.7e7],[2.0001,2.0009]]]){
  const ts=[trace('a','table:0:0'),trace('b','table:0:0',{axis:'right'})].map(({projectionVersion,...t})=>t),p=plot(ts,{appearance:{...lookAppearance(look==='open'?'open':'paper'),...(look==='grid'?{grid:true}:look==='half'?{frame:false,tickDirection:'out'}:{})},legend:'none',legendAuto:false}),cs=[curve(ts[0],a,'A (V)'),curve(ts[1],b,'B (V)')],svg=renderPlot(p,cs,false,arrange(p,cs,box)),x=reach(svg,14),room=look==='open'?0:24;
  assert.ok(x.length>=6,look);assert.ok(Math.min(...x)>=room&&Math.max(...x)<=box.width-room,`${look}: ${Math.min(...x)} … ${Math.max(...x)}`);
 }
});
test('a constant reading is a flat line with short numbers; small values keep their detail',()=>{
 const t=trace('a','db'),p=plot([t]),flat=[-3,-3.0000005,-2.9999995,-3],r=viewport(p,[curve(t,flat,'幅度 (dB)')]).left;assert.ok(r[1]-r[0]>=.001);
 const labels=[...renderPlot(p,[curve(t,flat,'幅度 (dB)')],false,arrange(p,[curve(t,flat,'幅度 (dB)')],box)).matchAll(/text-anchor="end">(-?[\d.]+)</g)].map(m=>m[1]);assert.ok(labels.length>=3&&labels.every(s=>s.length<=7),labels.join());
 const m=trace('a','mag'),small=viewport(plot([m]),[curve(m,[1e-4,2e-4,1.5e-4],'幅度')]).left;assert.ok(small[1]-small[0]<1.2e-4,'a small magnitude is not flattened');
});
test('numbers and angles of a polar chart do not touch each other or the edge',()=>{
 const t=trace('a','db'),p=plot([t],{},{kind:'polar'}),c={...t,points:[{x:0,y:1},{x:1,y:0},{x:0,y:-1}]};
 for(const size of [box,{width:1100,height:700},{width:320,height:320}]){
  const svg=renderPlot(p,[c],false,arrange(p,[c],size)),boxes=[...svg.matchAll(/<text data-polar-label="true" x="([-\d.e]+)" y="([-\d.e]+)" text-anchor="(\w+)" font-size="([\d.]+)"[^>]*>([^<]+)</g)].map(([,x,y,a,f,s])=>{const w=numberWidth(s,+f);return {s,l:+x-(a==='end'?w:a==='start'?0:w/2),r:+x+(a==='start'?w:a==='end'?0:w/2),t:+y-f*.75,b:+y}});
  assert.ok(boxes.some(q=>q.s==='90°')&&boxes.some(q=>q.s==='-90°')&&boxes.some(q=>q.s==='1'),boxes.map(q=>q.s).join());
  for(const [i,q] of boxes.entries()){assert.ok(q.l>=0&&q.t>=0&&q.r<=size.width&&q.b<=size.height,`${q.s} leaves the sheet`);for(const o of boxes.slice(i+1))assert.ok(q.r<=o.l||o.r<=q.l||q.b<=o.t||o.b<=q.t,`${q.s} on ${o.s}`)}
 }
});
test('another format moves a curve to the axis where it belongs',()=>{
 const view=(p,id,mode)=>applyPlotCommand([p],{type:'trace-view',plotId:'p',traceId:id,param:'0,0',mode})[0],at=p=>p.traces.map(t=>t.axis??'left').join();
 let p=plot([trace('a','db'),trace('b','db')],{left:{scale:'linear',min:-40,max:0},right:{scale:'linear',min:1},references:[{axis:'left',value:-10}],axisTitles:{left:'Gain'}});
 p=view(p,'a','group-delay');assert.equal(at(p),'right,left');assert.deepEqual(p.settings.left,{scale:'linear',min:-40,max:0});assert.deepEqual(p.settings.right,{scale:'linear'},'old limits do not hide the new quantity');
 p=view(p,'b','group-delay');assert.equal(at(p),'left,left','both on one axis again');assert.deepEqual(p.settings.left,{scale:'linear'});assert.deepEqual(p.settings.references,[]);assert.equal(p.settings.axisTitles?.left,undefined);
 p=view(p,'a','re');p=view(p,'b','im');assert.equal(at(p),'left,left','plain numbers share an axis');p=view(p,'b','db');assert.equal(at(p),'left,right');
 p.traces.push(trace('c','re'));assert.throws(()=>view(p,'c','phase'),/左右兩個 Y 軸都有別的單位/);
 assert.equal(axisForNewTrace([trace('a','db')],'re'),'right');assert.equal(axisForNewTrace([{mode:'table:0:0'}],'db'),'left','a column may hold the same quantity');
});
test('names of a shared axis are short',()=>{
 assert.equal(axisName(['實部','虛部']),'實部、虛部');assert.equal(axisName(['Id (mA)','Ig (mA)']),'Id、Ig (mA)');assert.equal(axisName(['a very long column name (V)','another long column name (V)']),'(V)');assert.equal(axisName(['a very long column name','another long column name']),'');
});
test('limits typed for a group delay in seconds are read in nanoseconds',()=>{
 const old=plot([trace('a','group-delay')],{left:{scale:'linear',min:5e-10,max:7e-10},references:[{axis:'left',value:6e-10},{axis:'x',value:3}]}),[now]=delayInNanoseconds([old]);
 assert.ok(Math.abs(now.settings.left.min-.5)<1e-9&&Math.abs(now.settings.references[0].value-.6)<1e-9);assert.equal(now.settings.references[1].value,3);assert.equal(old.settings.left.min,5e-10);assert.deepEqual(delayInNanoseconds([now]),[now]);
 const db=plot([trace('a','mag')],{left:{scale:'linear',min:0,max:1e-6}});assert.deepEqual(delayInNanoseconds([db]),[db]);
});
test('legend columns, a line at a value and the font of names reach the drawing',()=>{
 const ts=['a','b','c','d'].map(k=>trace(k,'db')),cs=ts.map((t,k)=>curve(t,[-1-k,-2-k],'幅度 (dB)')),draw=s=>{const p=plot(ts,s);return renderPlot(p,cs,false,arrange(p,cs,box))},style=c=>({background:'#ffeecc',opacity:1,border:true,columns:c}),rows=svg=>new Set([...svg.slice(svg.indexOf('data-legend')).matchAll(/<text x="\d+(?:\.\d+)?" y="([\d.]+)"/g)].map(m=>m[1])).size;
 for(const c of [1,2,4]){const svg=draw({legendAuto:false,legendStyle:style(c)});assert.equal(rows(svg),Math.ceil(4/c),c+' columns');assert.match(svg,/fill="#ffeecc"/)}
 const box1=svg=>/data-lw="([\d.]+)" data-lh="([\d.]+)"/.exec(svg).slice(1).map(Number),one=box1(draw({legendAuto:false,legendStyle:style(1)})),big=box1(draw({legendAuto:false,legendStyle:{...style(1),wide:2,high:1.5}})),low=box1(draw({legendAuto:false,legendStyle:{...style(1),wide:.6}}));assert.ok(Math.abs(big[0]-10-2*(one[0]-10))<.1&&Math.abs(big[1]-10-1.5*(one[1]-10))<.1);assert.ok(low[0]<=one[0]&&low[0]>40,'never narrower than the names');
 const p=plot([ts[0]],{references:[{axis:'left',value:-10}]});assert.ok(viewport(p,[cs[0]]).left[0]<=-10,'the line is in sight');
 assert.match(draw({appearance:{...lookAppearance('paper'),textFont:'times'}}),/data-axis-title="left"[^>]*>|font-family="Times/);
});
test('the picture of an analysis becomes a table a chart can be drawn from',()=>{
 const a={id:'a',name:'S11',color:'#000000',xLabel:'頻率 (GHz)',yLabel:'幅度 (dB)',points:[{x:1,y:-3},{x:2,y:NaN},{x:3,y:-5}]},b={...a,id:'b',name:'S11',points:a.points.map(q=>({x:q.x,y:1}))},line={id:'l',name:'≤ -10 dB',color:'#000000',points:[{x:1,y:-10},{x:3,y:-10}]};
 const {text,at}=figureTable([a,b,line]),t=parseTable(text);assert.deepEqual(at,[{x:0,y:1},{x:0,y:2},{x:3,y:4}]);assert.equal(new Set(t.columns).size,5);assert.equal(t.columns[1],'S11 (dB)');
 assert.equal(t.rows[1][1],null);assert.deepEqual(t.rows.map(r=>r[4]),[-10,-10,null]);
 assert.ok(chartable({curves:[a],kind:'xy'}));assert.ok(!chartable({curves:[a],kind:'smith'}));assert.ok(!chartable({curves:[],kind:'xy'}));
});
