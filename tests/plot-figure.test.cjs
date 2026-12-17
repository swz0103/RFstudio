const assert=require('node:assert/strict');const {test}=require('node:test');
const {renderFigure}=require('../build/packages/chart/figure.js');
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
