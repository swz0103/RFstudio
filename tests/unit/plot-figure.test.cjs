const assert=require('node:assert/strict');const {test}=require('node:test');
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
