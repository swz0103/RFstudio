const test=require('node:test'),at=require('node:assert/strict');
const {defaults,typeLimit}=require('../../build/packages/model/plot.js'),{applyPlotCommand}=require('../../build/packages/app/plot-commands.js'),{changeView,viewport}=require('../../build/packages/chart/viewport.js');
const line=(id,k,axis)=>({id,name:id,color:'#123456',...(axis?{axis}:{}),points:[0,1,2,3,4].map(x=>({x,y:k*x}))}),trace=(id,mode='db',axis)=>({id,sourceId:'s',param:'1,0',mode,name:id,color:'#123456',...(axis?{axis}:{})});
const plot=(traces,change=()=>{})=>{const settings=defaults();change(settings);return {id:'p',title:'T',kind:'xy',grid:'z',traces,markers:[],settings}};
const zoom=(p,curves)=>applyPlotCommand([p],{type:'plot-edit',plotId:'p',patch:{settings:changeView(p,curves,([a,b])=>[a+(b-a)*.2,b-(b-a)*.2])}})[0],remove=(p,traceId)=>applyPlotCommand([p],{type:'trace-remove',plotId:'p',traceId})[0];
const big=line('big',100),small=line('small',1),both=[big,small];
test('after a zoom, a chart without one of its curves fits those that are left',()=>{
 const p=plot([trace('big'),trace('small')]),near=zoom(p,both);at.ok(viewport(near,both).left[1]>300);const v=viewport(remove(near,'big'),[small]),fresh=viewport(plot([trace('small')]),[small]);at.deepEqual([v.x,v.left],[fresh.x,fresh.left])});
test('limits that were typed stay, before and after a zoom',()=>{
 const p=plot([trace('big'),trace('small')],s=>{s.left.min=-7;s.x.max=3});let s=remove(p,'big').settings;at.deepEqual([s.left.min,s.x.max],[-7,3]);
 const near=zoom(zoom(p,both),both);s=remove(near,'big').settings;at.deepEqual([s.left,s.x],[{scale:'linear',min:-7},{scale:'linear',max:3}].map((a,i)=>({...defaults()[i?'x':'left'],...a})));
 typeLimit(near.settings.left,'max',42);s=remove(near,'big').settings;at.deepEqual([s.left.min,s.left.max],[-7,42])});
test('curves that are left at the right side take the left axis',()=>{
 const p=remove(plot([trace('big'),trace('small','group-delay','right')],s=>{s.right.min=-3}),'big');at.equal(p.traces[0].axis,undefined);at.equal(p.settings.left.min,-3)});
