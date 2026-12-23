const assert=require('node:assert/strict');const {test}=require('node:test');
const {deriveWorksheet,worksheetCsv}=require('../../build/packages/app/worksheet-formula.js');
const {parseTable}=require('../../build/packages/parsers/table.js');
test('worksheet formula preserves originals and undefined cells in CSV roundtrip',()=>{
 const t={columns:['X','Y'],rows:[[2,1],[3,0],[null,2],[4,2]],sourceId:'original'};
 const before=JSON.stringify(t),q=deriveWorksheet(t,{a:0,b:1,op:'div',scale:2,offset:1,name:'Ratio'});
 assert.deepEqual(q.rows.map(r=>r[2]),[5,null,null,5]);assert.equal(q.missing,2);
 assert.deepEqual(parseTable(worksheetCsv(q)).rows,q.rows);assert.equal(JSON.stringify(t),before);
 assert.throws(()=>deriveWorksheet(t,{a:0,b:5,op:'add',scale:1,offset:0,name:'x'}));
});
