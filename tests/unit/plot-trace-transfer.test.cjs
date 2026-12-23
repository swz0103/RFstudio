const assert=require('node:assert/strict');const {test}=require('node:test');
const {applyPlotCommand}=require('../../build/packages/app/plot-commands.js');
const {validatePlots}=require('../../build/packages/model/plot-validation.js');
test('atomic transfer preserves source, style, derivation and markers, resolves id collision',()=>{
 const t={id:'a',sourceId:'src',param:'0,0',mode:'db',name:'S11',color:'#315d89',width:2};
 const p={id:'p',title:'P',kind:'xy',grid:'z',traces:[t,{...t,id:'b'}],markers:[{traceId:'a',index:2},{traceId:'b',index:1}]};
 const q={id:'q',title:'Q',kind:'xy',grid:'z',traces:[{...t}],markers:[{traceId:'a',index:0,number:8}]};
 const orig=JSON.stringify([p,q]),run=move=>validatePlots(applyPlotCommand([p,q],{type:'trace-transfer',plotId:'p',traceId:'a',targetId:'q',move}),[{id:'src'}]);
 let r=run(false);assert.equal(r[0].traces.length,2);assert.equal(r[1].traces[1].id,'a-copy-1');assert.deepEqual(r[1].traces[1],{...t,id:'a-copy-1'});assert.deepEqual(r[1].markers[1],{traceId:'a-copy-1',index:2,number:9});
 r=run(true);assert.deepEqual(r[0].traces,[{...t,id:'b'}]);assert.deepEqual(r[0].markers,[{traceId:'b',index:1,number:2}]);assert.equal(JSON.stringify([p,q]),orig);
 assert.throws(()=>applyPlotCommand([p,{...q,kind:'smith'}],{type:'trace-transfer',plotId:'p',traceId:'a',targetId:'q',move:true}));
});
