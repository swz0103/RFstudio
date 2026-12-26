const test=require('node:test'),a=require('node:assert/strict');
const {applyTableEdits,changeSheet,setCells,setCellFormulas,addColumns,dropColumns,formulaKept,formulaShown,shiftFormula,readClipboard,columnOrder,emptyEdit}=require('../../build/packages/app/table-edits');
const {validateTableEdits}=require('../../build/packages/model/table-edit'),{ownParsed}=require('../../build/packages/model/parsed-ownership'),{listed,listedAll,cellOf,columnName}=require('../../build/packages/model/dataset');
const {parseSource}=require('../../build/packages/parsers/dispatch'),{parseCellFormula,forOneCell}=require('../../build/packages/analysis/cell-formula'),{visibleRows}=require('../../build/apps/web/data/view');
const base=ownParsed({net:undefined,table:{sourceId:'s',columns:['x','y'],rows:[[1,10],[2,20],[3,30],[4,null]]}}),t=base.table;
const run=e=>applyTableEdits(base,validateTableEdits(JSON.parse(JSON.stringify([e])))).table;
const one=(f,at=[0,1])=>run(setCellFormulas(t,emptyEdit(0),[[...at,f]])).rows[at[0]][at[1]];

test('a cell follows other cells, ranges and its own row',()=>{
 a.equal(one('A2*3'),6);a.equal(one('=$A$3+a4'),7);a.equal(one('SUM(A1:A4)'),10);a.equal(one('average(A1:A4, 10)'),4);a.equal(one('A*100',[2,1]),300);a.equal(one('1+2'),3);
 a.equal(one('MEDIAN(A1:A4)'),2.5);a.equal(one('MAX(A1:A4)-MIN(A1:A4)'),3);a.ok(Math.abs(one('STDEV(A1:A4)')-1.2909944487358056)<1e-15);
 a.equal(one('COUNT(B2:B4)',[0,1]),2,'an empty cell is passed over');a.equal(one('B4*2',[0,1]),null,'and makes a sum blank');a.equal(one('A1/0'),null);a.equal(one('log10(A1)+atan2(0,1)'),0,'functions are not cells');
});
test('cells that use one another are worked out in order, and a circle is refused',()=>{
 let e=setCellFormulas(t,emptyEdit(0),[[0,1,'B2+1'],[1,1,'B3+1'],[2,1,'A1']]);a.deepEqual(run(e).rows.map(r=>r[1]),[3,2,1,null]);
 a.throws(()=>run(setCellFormulas(t,emptyEdit(0),[[0,1,'B2'],[1,1,'B1']])),/互相引用/);a.throws(()=>run(setCellFormulas(t,emptyEdit(0),[[0,1,'SUM(B1:B3)']])),/互相引用/);a.throws(()=>one('A9'),/沒有 A9/);a.throws(()=>one('A1:A3'),/範圍要放在/);a.throws(()=>one('SUM(A1:)'));
 e=addColumns(t,emptyEdit(0),[{name:'twice',formula:'B*2'}]);e=setCellFormulas(t,e,[[3,1,'SUM(C1:C3)']]);const r=run(e).rows;a.equal(r[3][1],120);a.equal(r[3][2],240,'the column goes on from the cell');
 a.throws(()=>run(setCellFormulas(t,e,[[2,1,'C3']])),/互相引用/);a.throws(()=>setCellFormulas(t,e,[[0,2,'A1']]),/公式算出來/);
 const many=Array.from({length:3000},(_,i)=>[i,1,i?`B${i}+1`:'1']);a.equal(run(setCellFormulas(t,emptyEdit(0),many)).rows[2999][1],3000);
});
test('writing over a formula, masking and undoing it',()=>{
 let e=setCellFormulas(t,emptyEdit(0),[[0,1,'A1*7']]);a.equal(run({...e,masked:[[0,1]]}).rows[0][1],null);e=setCells(t,e,[[0,1,10]]);a.equal(changeSheet(undefined,0,()=>e),undefined,'the number of the file: nothing is left of the change');
});
test('letters follow the columns, a $ holds a reference when it is filled on',()=>{
 const names=['x','y','S21'],order=[1,0,2];a.equal(formulaKept('=A1+$B$2*SUM(A1:B3)',names,order),'=B1+$A$2*SUM(B1:A3)');a.equal(formulaShown('B1+$A$2',names,order),'A1+$B$2');a.equal(formulaKept('S21*A1+log10(b2)',names,order),'S21*B1+log10(A2)','a column called S21 is that column');
 a.equal(shiftFormula('A1+$A1+A$1+$A$1+S21+log10(B2)',names,2,1),'B3+$A3+B$1+$A$1+S21+log10(C4)');a.throws(()=>shiftFormula('A1',names,-1,0),/表格外/);
 a.equal(forOneCell(parseCellFormula('B*2'),names),false);a.equal(forOneCell(parseCellFormula('S21*2'),names),false);a.equal(forOneCell(parseCellFormula('B/B1'),names),true);a.equal(forOneCell(parseCellFormula('3*4'),names),true);
});
test('a column that a cell formula reads is only put aside',()=>{
 let e=addColumns(t,emptyEdit(0),[{name:'c'}]);e=setCellFormulas(t,setCells(t,e,[[0,2,5]]),[[0,1,'C1*2']]);const d=dropColumns(t,e,new Set([2]),()=>false);a.equal(run(d).rows[0][1],10);a.deepEqual(run(d).shown,[0,1]);
});
const file=text=>ownParsed(parseSource('a.csv',new TextEncoder().encode(text).buffer));
test('columns of words and dates come with the file and keep the numbers of the others',()=>{
 const p=file('date,f,note,a\n2026-12-01,1,first,5\n2026-12-02,2,,6\n').table;a.deepEqual(p.columns,['f','a']);a.deepEqual(p.rows,[[1,5],[2,6]]);a.deepEqual(listedAll(p).map(i=>columnName(p,i)),['date','f','note','a']);a.deepEqual(listed(p),[0,1]);
 a.equal(cellOf(p,1,-1),'2026-12-02');a.equal(cellOf(p,1,-2),null);a.ok(Object.isFrozen(p.texts[0].values));
 a.deepEqual(file('name,y\nr1,3\nr2,4\n').table.rows,[[3],[4]]);a.deepEqual(file('t\ty\tz\n12:30:05\t1\t2\n12:30:06\t3\t4\n').table.texts[0].values,['12:30:05','12:30:06']);
 a.throws(()=>file('x,y\n1,2\n2026-1,3x\n'));
});
test('words are edited, sorted, filtered and moved like any column',()=>{
 const b=file('note,f,a\nb,1,5\na10,2,6\na9,3,7\n'),q=b.table,go=e=>applyTableEdits(b,validateTableEdits(JSON.parse(JSON.stringify([e])))).table;
 let e=setCells(q,emptyEdit(0),[[0,-1,'new'],[4,-1,7]]);const n=go(e);a.equal(cellOf(n,0,-1),'new');a.equal(cellOf(n,4,-1),'7');a.equal(n.rows.length,5);a.deepEqual(n.rows[0],[1,5]);
 a.deepEqual(visibleRows(q,{filters:[],sort:{column:-1,down:false}}),[2,1,0]);a.deepEqual(visibleRows(q,{filters:[{column:-1,text:'A'}]}),[1,2]);
 const moved=dropColumns(q,{...emptyEdit(0),names:[[-1,'remark']]},new Set([0]),()=>false);a.deepEqual(columnOrder(q,moved),[-1,1]);const m=go(moved);a.equal(columnName(m,-1),'remark');a.deepEqual(m.columns,['f','a']);
 a.throws(()=>go({...emptyEdit(0),names:[[-1,'a']]}),/重複/);a.throws(()=>formulaKept('A1',['f','a'],[-1,0,1]),/文字欄/);a.throws(()=>setCellFormulas(q,emptyEdit(0),[[0,-1,'B1']]),/文字欄/);
});
test('an empty column takes words, one with numbers does not, and it takes numbers again once they are gone',()=>{
 let e=addColumns(t,emptyEdit(0),[{name:'who'}]);e=setCells(t,e,[[0,2,'wafer 3'],[1,2,4]]);a.deepEqual(e.texts,[2]);let r=run(e);a.deepEqual(r.texts[0].values,['wafer 3','4',null,null]);a.deepEqual(listed(r),[0,1]);
 e=setCells(t,e,[[0,2,null],[1,2,null]]);e=setCells(t,e,[[0,2,8]]);a.equal(e.texts,undefined);a.equal(run(e).rows[0][2],8);
 a.throws(()=>setCells(t,emptyEdit(0),[[0,1,'oops']]),/不是數字/);a.throws(()=>setCells(t,emptyEdit(0),[[0,1,'x'.repeat(501)]]));
 a.throws(()=>validateTableEdits([{...emptyEdit(0),cells:[[0,1,'word']]}]));a.throws(()=>validateTableEdits([{...emptyEdit(0),texts:[-1]}]));a.throws(()=>validateTableEdits([{...emptyEdit(0),cells:[[0,1,2]],formulas:[[0,1,'A1']]}]));a.throws(()=>validateTableEdits([{...emptyEdit(0),formulas:[[0,-1,'A1']]}]));
 a.equal(run(setCells(t,emptyEdit(0),[0,1,2,3].map(i=>[i,1,'w'+i]))).texts[0].values[3],'w3','all numbers written over at once');
});
test('words are pasted with their header',()=>{
 a.deepEqual(readClipboard('name\tv\nA\t1\nB\t2'),{header:['name','v'],rows:[['A',1],['B',2]]});a.deepEqual(readClipboard('A\nB'),{header:null,rows:[['A'],['B']]});a.deepEqual(readClipboard('1,234'),{header:null,rows:[[1234]]});
});
