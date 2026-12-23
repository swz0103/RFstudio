const assert=require('node:assert/strict');const {test}=require('node:test');
const {renderPlot}=require('../../build/packages/chart/multi.js');
const {applyPlotCommand}=require('../../build/packages/app/plot-commands.js');
const {validatePlots}=require('../../build/packages/model/plot-validation.js');
test('inset is persisted, shares original curves and renders one independently clipped nested SVG',()=>{
 const p={id:'p',title:'Test',kind:'xy',grid:'z',traces:[],markers:[]};
 const q=applyPlotCommand([p],{type:'plot-edit',plotId:'p',patch:{inset:{min:2,max:4,position:'top-right'}}})[0];
 const cs=[{id:'a',name:'A',color:'#315d89',points:[{x:1,y:0},{x:2,y:4},{x:3,y:6},{x:4,y:5},{x:5,y:1}]}],before=JSON.stringify(cs);
 const svg=renderPlot(q,cs);assert.match(svg,/data-inset="true"/);assert.match(svg,/plot-clip-p-inset/);assert.equal((svg.match(/<svg /g)||[]).length,2);
 assert.equal(JSON.stringify(cs),before);assert.deepEqual(validatePlots([q],[])[0].inset,q.inset);
 assert.equal(applyPlotCommand([q],{type:'plot-edit',plotId:'p',patch:{inset:undefined}})[0].inset,undefined);
 assert.throws(()=>validatePlots([{...q,inset:{min:4,max:2,position:'top-right'}}],[]));
});
