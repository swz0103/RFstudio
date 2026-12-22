const {test}=require('node:test'),a=require('node:assert/strict');
const {renderPlot}=require('../build/packages/chart/multi');
const {viewport}=require('../build/packages/chart/viewport');
const {svgExport}=require('../build/apps/web/browser-export');
test('compact Cartesian dual Y display preserves ranges and publication geometry',()=>{
 const p={id:'dual',title:'Data Plot',kind:'xy',grid:'z',traces:[],markers:[]};
 const curves=[{id:'left',name:'left',color:'#123456',points:[{x:1,y:2},{x:2,y:3}]},{id:'right',name:'right',color:'#654321',axis:'right',points:[{x:1,y:200},{x:2,y:400}]}];
 const original=renderPlot(p,curves),before=viewport(p,curves),mobile=viewport(p,curves,true),compact=renderPlot(p,curves,true,true);
 a.equal(mobile.layout.width,480);a.equal(before.layout.width,900);
 for(const k of ['x','left','right'])a.deepEqual(mobile[k],before[k]);
 a.match(compact,/viewBox="0 0 480 /);a.match(compact,/translate\(464 /);a.equal((compact.match(/data-plot-edit="right"/g)||[]).length,4);
 a.equal(svgExport(p,curves),original.replace(/viewBox="0 0 (\d+) (\d+)"/,(_,w,h)=>`viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"`));
});
