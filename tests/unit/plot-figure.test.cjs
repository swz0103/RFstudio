const assert=require('node:assert/strict');const {test}=require('node:test');
const {renderFigure}=require('../../build/packages/chart/figure.js');
test('multi-panel vector figure preserves panel aspect, order and unique SVG ids',()=>{
 const p={id:'a',title:'Panel A',kind:'xy',grid:'z',traces:[],markers:[],inset:{min:1,max:2,position:'top-left'}};
 const q={...p,id:'a-inset',title:'Panel B',inset:undefined,aspectRatio:2};
 const curves=[{id:'a',name:'A',color:'#315d89',points:[{x:1,y:0},{x:2,y:4},{x:3,y:6}]}];
 const before=JSON.stringify([p,q,curves]),svg=renderFigure([{plot:p,curves},{plot:q,curves}],2,20);
 assert.match(svg,/width="1860"/);assert.match(svg,/Panel A/);assert.match(svg,/Panel B/);assert.ok(svg.indexOf('Panel A')<svg.indexOf('Panel B'));
 const ids=Array.from(svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 assert.match(svg,/plot-clip-figure-panel-0-inset/);assert.match(svg,/plot-clip-figure-panel-1/);
 assert.equal(JSON.stringify([p,q,curves]),before);assert.throws(()=>renderFigure([],2,20));assert.throws(()=>renderFigure([{plot:p,curves}],4,20));
});

test('figure layout persists with plot commands and prunes removed panels without mutating input',()=>{
 const {validatePlots}=require('../../build/packages/model/plot-validation.js');
 const {applyPlotCommand}=require('../../build/packages/app/plot-commands.js');
 const a={id:'a',title:'A',kind:'xy',grid:'z',traces:[],markers:[]},b={...a,id:'b'},c={...a,id:'c'};
 const before=JSON.stringify([a,b,c]),figure={plotIds:['a','b'],columns:2,gap:12};
 const saved=validatePlots(applyPlotCommand([a,b,c],{type:'plot-edit',plotId:'a',patch:{figure}}),[]);
 assert.deepEqual(validatePlots(JSON.parse(JSON.stringify(saved)),[]),saved);assert.deepEqual(saved[0].figure,figure);
 const removed=validatePlots(applyPlotCommand(saved,{type:'remove',id:'b'}),[]);assert.deepEqual(removed[0].figure.plotIds,['a']);
 const duplicated=applyPlotCommand(saved,{type:'duplicate',id:'a',newId:'d'});assert.equal(duplicated.at(-1).figure,undefined);
 assert.throws(()=>validatePlots([{...a,figure:{...figure,plotIds:['missing']}}],[]));
 assert.equal(JSON.stringify([a,b,c]),before);
});
