const assert=require('node:assert/strict');const {test}=require('node:test');
const {renderPlot}=require('../../build/packages/chart/multi.js');
const {applyPlotCommand}=require('../../build/packages/app/plot-commands.js');
const {validatePlots}=require('../../build/packages/model/plot-validation.js');
test('independent inset viewports retain legacy compatibility and unique SVG clip ids',()=>{
 const p={id:'p',title:'Multiple',kind:'xy',grid:'z',traces:[],markers:[],inset:{min:1,max:2,position:'top-left'}};
 const a=p.inset,b={min:3,max:4,position:'bottom-right'};
 const q=validatePlots(applyPlotCommand([p],{type:'plot-edit',plotId:'p',patch:{inset:undefined,insets:[a,b]}}),[])[0];
 const cs=[{id:'a',name:'A',color:'#315d89',points:[{x:1,y:0},{x:2,y:4},{x:3,y:6},{x:4,y:5},{x:5,y:1}]}];
 const svg=renderPlot(q,cs);assert.equal((svg.match(/data-inset="true"/g)||[]).length,2);
 assert.match(svg,/plot-clip-p-inset"/);assert.match(svg,/plot-clip-p-inset-1"/);
 assert.equal((renderPlot(p,cs).match(/data-inset="true"/g)||[]).length,1);
 assert.deepEqual(validatePlots(JSON.parse(JSON.stringify([q])),[]),[q]);assert.deepEqual(p.inset,a);
 assert.throws(()=>validatePlots([{...q,insets:[a,{...b,position:a.position}]}],[]));
 assert.throws(()=>validatePlots([{...q,inset:a}],[]));
});
