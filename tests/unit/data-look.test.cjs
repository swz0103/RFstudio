const test=require('node:test'),at=require('node:assert/strict');
const {contourLevels,mapRange,renderErrorBars,scaleColor,scaleOfMap}=require('../../build/packages/chart/extras.js'),{figureCells}=require('../../build/packages/model/plot.js'),{setFormat,emptyEdit}=require('../../build/packages/app/table-edits.js'),{validFormat}=require('../../build/packages/model/table-edit.js');
const grid={xs:[0,1],ys:[0,1],z:[[0,4],[6,10]],lo:0,hi:10,label:'z'};
test('limits, contours and colours of a map',()=>{
 at.deepEqual(mapRange(grid,{colors:'viridis',min:2}),[2,10]);at.deepEqual(mapRange(grid,{colors:'viridis',min:20}),[20,21],'a limit past the values still gives a range');
 at.deepEqual(contourLevels(grid,{colors:'gray',step:4}),[4,8]);at.deepEqual(contourLevels(grid,{colors:'gray',step:4,max:5}),[4]);at.ok(contourLevels(grid,{colors:'gray',step:1e-9}).length<20,'never too many');
 at.deepEqual(contourLevels(grid),contourLevels(grid,{colors:'viridis'}));const own=scaleOfMap({colors:'own',own:['#000000','#ffffff']});at.equal(scaleColor(own,0),scaleColor(['#000000','#ffffff'],0));at.notEqual(scaleColor(own,0),scaleColor(own,1))});
test('an error bar keeps the old look until it has one of its own',()=>{
 const c=errLook=>({id:'a',name:'a',color:'#111111',points:[{x:1,y:2}],err:[1],errorShow:'bars',...(errLook?{errLook}:{})}),id=v=>v,draw=l=>renderErrorBars(c(l),'#111111',id,id,{left:0,right:9,top:0,bottom:9,reversed:{left:false,right:false}});
 at.equal(draw(),draw({}));at.match(draw(),/stroke="#111111" stroke-width="1" fill/);at.match(draw({color:'#aa0000',width:2,cap:0,opacity:.5}),/stroke="#aa0000" stroke-width="2" stroke-opacity="0.5"/)});
test('charts of one sheet take the first place that is free',()=>{
 const f=(columns,spans,n=4)=>figureCells({plotIds:['a','b','c','d'].slice(0,n),columns,...(spans?{spans}:{})});at.deepEqual(f(2).cells.map(c=>[c.x,c.y]),[[0,0],[1,0],[0,1],[1,1]]);
 const g=f(3,[['a',2,2]]);at.deepEqual(g.cells.map(c=>[c.x,c.y,c.w,c.h]),[[0,0,2,2],[2,0,1,1],[2,1,1,1],[0,2,1,1]]);at.equal(g.rows,3);at.equal(f(3,undefined,2).cells[1].x,1)});
test('the way numbers are written belongs to a column and can be taken away',()=>{
 const e=setFormat(emptyEdit(0),[1,2],{style:'fixed',digits:2});at.deepEqual(e.formats.map(f=>f[0]),[1,2]);at.equal(setFormat(e,[1,2],undefined).formats,undefined);at.ok(!validFormat({style:'fixed',digits:16})&&!validFormat({style:'digits',digits:0})&&validFormat({style:'sci',digits:0}))});
