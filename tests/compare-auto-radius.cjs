// Usage: node tests/compare-auto-radius.cjs /absolute/path/to/alpha23/build/packages/chart/multi.js
const assert=require('node:assert/strict');
if(!process.argv[2])throw Error('Provide the compiled Alpha 0.23 multi.js path');
const old=require(require('node:path').resolve(process.argv[2])).renderPlot;
const next=require('../build/packages/chart/multi').renderPlot;
let count=0;
for(const kind of ['xy','smith','polar'])for(const grid of ['z','y','zy'])for(const legend of ['bottom','top-left','top-right','bottom-left','bottom-right','none'])for(const n of [0,1,3,7]){
 const p={id:'a',kind,grid,title:'S parameters',traces:[],markers:[],settings:{x:{scale:'linear'},left:{scale:'linear'},right:{scale:'linear'},legend,references:[],notes:[]}};
 const cs=Array.from({length:n},(_,i)=>({id:String(i),name:'S'+i,color:'#315d89',points:[{x:0,y:.3},{x:1,y:-.2},{x:2,y:.4}]}));
 assert.equal(old(p,cs),next(p,cs));count++;
}
console.log(`PASS: ${count} auto-radius SVG outputs byte-identical to Alpha 0.23`);
