const {test}=require('node:test');const a=require('node:assert/strict');
const {sourcePreview}=require('../../build/packages/app/source-management');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {index}=require('../../build/packages/model/network');
test('arbitrary Sij preview follows output/input ordering and preserves exact complex values',()=>{
 const net=parseTouchstone('a.s2p','# GHz S RI R 50\n1 .1 .2 .3 .4 .5 .6 .7 .8\n2 .11 .22 .33 .44 .55 .66 .77 .88');
 const d={net,table:undefined};
 a.deepEqual(sourcePreview(d,0,1,0).rows,[[1e9,.3,.4],[2e9,.33,.44]]);
 a.deepEqual(sourcePreview(d,0,0,1).rows,[[1e9,.5,.6],[2e9,.55,.66]]);
 a.deepEqual(sourcePreview(d,0,1,1).columns,['頻率 (Hz)','S22 實部','S22 虛部']);
 net.mask[index(net,0,1,0)/2]=0;
 a.deepEqual(sourcePreview(d,0,1,0).rows[0],[1e9,null,null]);
 for(const [i,j] of [[-1,0],[0,2],[.5,0],[NaN,0],[0,Infinity]])a.throws(()=>sourcePreview(d,0,i,j),/索引/);
});
test('current dependency list includes direct, hidden and derived traces; bounded output still counts all references',()=>{
 const {sourceReferences,sourceUsage}=require('../../build/packages/app/source-management');
 const traces=Array.from({length:35},(_,i)=>({id:String(i),sourceId:'A',name:'T'+i,hidden:i===0,...(i===1?{derivation:{a:{sourceId:'A'},b:{sourceId:'B'}}}:{})}));
 const plots=[{id:'p',title:'Plot',traces}];
 const result=sourceReferences(plots,'A');a.equal(result.total,35);a.equal(result.rows.length,30);a.equal(result.rows[0].hidden,true);a.equal(result.rows[1].derived,true);a.equal(result.total,sourceUsage(plots).get('A'));a.deepEqual(sourceReferences(plots,'B').rows.map(r=>r.traceName),['T1']);a.deepEqual(sourceReferences(plots,'missing'),{total:0,rows:[]});
});
