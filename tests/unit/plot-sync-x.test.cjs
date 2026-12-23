const assert=require('node:assert/strict');const {test}=require('node:test');
const {applyPlotCommand}=require('../../build/packages/app/plot-commands.js');
const {defaults}=require('../../build/packages/model/plot.js');
test('synchronize X ranges atomically while leaving Y and original plots unchanged',()=>{
 const make=(id)=>({id,title:id,kind:'xy',grid:'z',traces:[],markers:[],settings:defaults()});
 const a=make('a'),b=make('b'),c=make('c');b.settings.left={scale:'linear',min:-20,max:10};
 const plots=[a,b,c],next=applyPlotCommand(plots,{type:'plot-sync-x',plotIds:['a','b'],axis:{scale:'log',min:1,max:10}});
 assert.deepEqual(next[0].settings.x,next[1].settings.x);assert.deepEqual(next[1].settings.left,b.settings.left);
 assert.deepEqual(next[2],c);assert.equal(a.settings.x.min,undefined);
 assert.throws(()=>applyPlotCommand(plots,{type:'plot-sync-x',plotIds:['a','b'],axis:{scale:'log',min:0,max:10}}));
});
