// Cross-version synthetic renderer check. Requires a clean Alpha 0.26 build directory.
const assert=require('node:assert/strict'),path=require('node:path');
const before=require(path.resolve(process.argv[2],'packages/chart/multi.js')).renderPlot;
const after=require('../build/packages/chart/multi').renderPlot;
const base={id:'compare',title:'RF Chart',traces:[],markers:[]};
let count=0;
for(const kind of ['xy','smith','polar'])for(const grid of ['z','y','zy'])for(const aspectRatio of [undefined,1,1.5,2.5])for(const display of ['line','points','both']){
 const plot={...base,kind,grid,aspectRatio};const c={id:'c',name:'S11',color:'#315d89',display,points:[{x:.2,y:.3},{x:.6,y:.1},{x:NaN,y:NaN},{x:-.3,y:.5}]};assert.equal(after(plot,[c]),before(plot,[c]),`${kind}/${grid}/${aspectRatio}/${display}`);count++;
}
console.log(`PASS: ${count}/${count} complete default XY/Smith/Polar SVG byte-for-byte identical, including gaps and symbol modes`);
