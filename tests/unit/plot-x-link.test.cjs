const assert=require('node:assert/strict');const {test}=require('node:test');
const {applyPlotCommand}=require('../../build/packages/app/plot-commands.js');
const {defaults}=require('../../build/packages/model/plot.js');
test('persistent X link propagates explicit ranges atomically and preserves Y',()=>{
 const make=id=>({id,title:id,kind:'xy',grid:'z',traces:[],markers:[],settings:defaults()});
 const a=make('a'),b=make('b'),c=make('c');b.settings.left={scale:'linear',min:-20,max:0};
 let p=applyPlotCommand([a,b,c],{type:'plot-sync-x',plotIds:['a','b'],axis:{scale:'linear',min:1,max:10},linkGroup:'group'});
 assert.equal(p[1].xLink,'group');
 p=applyPlotCommand(p,{type:'plot-edit',plotId:'a',patch:{settings:{...p[0].settings,x:{scale:'linear',min:2,max:5}}}});
 assert.deepEqual(p[1].settings.x,p[0].settings.x);assert.deepEqual(p[1].settings.left,b.settings.left);assert.deepEqual(p[2],c);
 p=applyPlotCommand(p,{type:'plot-unlink-x',plotId:'b'});assert.equal(p[1].xLink,undefined);
 p=applyPlotCommand(p,{type:'plot-edit',plotId:'a',patch:{settings:defaults()}});assert.equal(p[0].xLink,undefined);
});
