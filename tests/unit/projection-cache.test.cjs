'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {ProjectionCache}=require('../../build/packages/app/projection-cache');
const {resolveCurves}=require('../../build/packages/app/resolve-plot');
const {ownParsed}=require('../../build/packages/model/parsed-ownership');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {renderPlot}=require('../../build/packages/chart/multi');
const net=()=>parseTouchstone('x.s2p','# Hz S RI R 50\n1 .3 .4 .8 0 .02 0 .1 0\n2 .1 -.2 .8 0 .03 0 .2 0');
const plot={id:'p',title:'Plot',kind:'xy',grid:'z',traces:[{id:'a',sourceId:'x',param:'0,0',mode:'db',name:'S11',color:'#315d89',projectionVersion:2}],markers:[{traceId:'a',index:0}]};
test('cache reuses committed immutable projection across style changes and preserves SVG and full data',()=>{
 const view=ownParsed({net:net(),table:undefined}),c=new ProjectionCache(4,4);
 const a=resolveCurves(plot,()=>view,c),fresh=resolveCurves(plot,()=>view);
 assert.deepEqual(a,fresh);assert.equal(renderPlot(plot,a),renderPlot(plot,fresh));
 const edited={...plot,traces:[{...plot.traces[0],color:'#abcdef'}]},b=resolveCurves(edited,()=>view,c);
 assert.equal(a[0].points,b[0].points);assert.throws(()=>{b[0].points[0].x=0},TypeError);
 const next=ownParsed({net:net(),table:undefined});assert.notEqual(resolveCurves(plot,()=>next,c)[0].points,a[0].points);
 resolveCurves({...plot,traces:[{...plot.traces[0],mode:'phase'}]},()=>next,c);
 assert.equal(c.points,4);assert.equal(c.entries,2);c.clear();assert.equal(c.points,0);
});
test('mutable input is never cached, different projection policies and chart kinds cannot alias',()=>{
 const raw={net:net(),table:undefined},c=new ProjectionCache();
 const a=resolveCurves(plot,()=>raw,c);raw.net.data[0]=.8;
 assert.notDeepEqual(resolveCurves(plot,()=>raw,c)[0].points,a[0].points);assert.equal(c.entries,0);
 const view=ownParsed(raw),p=resolveCurves(plot,()=>view,c);
 const legacy={...plot,traces:[{...plot.traces[0],projectionVersion:undefined}]};
 assert.notEqual(resolveCurves(legacy,()=>view,c)[0].points,p[0].points);
 assert.notEqual(resolveCurves({...plot,kind:'smith'},()=>view,c)[0].points,p[0].points);
});
