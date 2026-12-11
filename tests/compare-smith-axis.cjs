// Run after a clean build of Alpha 0.24 and Alpha 0.25. Supply old build path.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const old=path.resolve(process.argv[2]);
const before=require(path.join(old,'packages/chart/smith.js')).smithGrid,after=require('../build/packages/chart/smith').smithGrid;
const gridPaths=s=>[...s.matchAll(/<path d="([^"]+)" stroke="([^"]+)" stroke-width="([^"]+)"\/>/g)].map(m=>m.slice(1));
let count=0;for(const mode of ['z','y','zy'])for(const R of [350,202,101,40.4,20.2,2,.202]){assert.deepEqual(gridPaths(after(mode,450,255,R)),gridPaths(before(mode,450,255,R)),`${mode} ${R}`);count++;}
console.log(`PASS: ${count}/${count} identical default Smith grid path sequences (d/stroke/width; excludes label masks and new tick leaders)`);
const renderOld=require(path.join(old,'packages/chart/multi.js')).renderPlot,renderNew=require('../build/packages/chart/multi').renderPlot;
const p={id:'compare',title:'Smith Chart',kind:'smith',grid:'zy',traces:[],markers:[]};const curve={id:'c',name:'S11',color:'#315d89',points:[{x:.2,y:.3},{x:.6,y:.1},{x:-.3,y:.5}]};
let other=0;for(const kind of ['xy','polar'])for(const ratio of [undefined,1,1.5,2.5])for(const cs of [[],[curve]]){const q={...p,kind,aspectRatio:ratio};assert.equal(renderOld(q,cs),renderNew(q,cs));other++;}
console.log(`PASS: ${other}/${other} default XY/Polar SVG byte-for-byte identical (synthetic samples, no explicit marker numbers)`);
if(process.argv[3]){const dest=process.argv[3];fs.mkdirSync(dest,{recursive:true});fs.writeFileSync(path.join(dest,'alpha24-smith-before.svg'),renderOld(p,[curve]));fs.writeFileSync(path.join(dest,'alpha25-smith-after.svg'),renderNew(p,[curve]));}
