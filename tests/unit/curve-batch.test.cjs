const test=require('node:test'),a=require('node:assert/strict');
const {runBatch,batchValues,batchRows,batchCurves}=require('../../build/packages/app/curve-batch'),{curveDefaults,runCurve}=require('../../build/packages/app/curve-tool');
const c=(k,n=41,x='f (GHz)')=>({x,y:'loss (dB)',points:Array.from({length:n},(_,i)=>({x:i/4,y:k*Math.sin(i/3)}))}),list=[{id:'1',name:'a',curve:c(1)},{id:'2',name:'b',curve:c(2)},{id:'3',name:'b',curve:c(3,21)},{id:'4',name:'odd',curve:c(1,41,'t (ns)')},{id:'5',name:'gone',curve:'讀不到'}];
test('every file gets the answer it would get alone, or a reason',()=>{
 const r=runBatch('stats',list,list[0].curve,undefined,curveDefaults);a.deepEqual(r.map(l=>l.why),['','','','欄位不同','讀不到']);a.deepEqual(r[1].answer,runCurve('stats',list[1].curve,undefined,curveDefaults));
 const v=batchValues(r);a.equal(v.columns[1],'曲線平均 (dB)');a.equal(v.rows.length,5);a.deepEqual(v.rows[4],['gone',...v.columns.slice(1).map(()=>null)]);a.ok(Math.abs(v.rows[1][1]-2*v.rows[0][1])<1e-12);
});
test('all peaks of all files stand in one list',()=>{const r=runBatch('peaks',list,list[0].curve,undefined,{...curveDefaults,prominence:.5}),t=batchRows(r);a.equal(t.rows.length,r.reduce((n,l)=>n+(l.answer?.table.rows.length??0),0));a.ok(t.rows.length>3);a.equal(t.rows[0].length,t.columns.length)});
test('curves share an X column only when they were measured at the same places',()=>{
 const t=batchCurves(runBatch('smooth',list,list[0].curve,undefined,curveDefaults),list[0].curve);a.deepEqual(t.columns,['f (GHz)','a','b','f (GHz) 2','b 2']);a.deepEqual(t.pairs,[[0,1],[0,2],[3,4]]);a.equal(t.rows.length,41);a.equal(t.rows[30][3],null);a.ok(Math.abs(t.rows[5][2]-2*t.rows[5][1])<1e-9);
 a.throws(()=>batchCurves(runBatch('stats',list,list[0].curve,undefined,curveDefaults),list[0].curve),/沒有可以畫/);
});
test('one curve is taken from all the others',()=>{const r=runBatch('math',list.slice(0,2),list[0].curve,list[0].curve,curveDefaults),t=batchCurves(r,list[0].curve);a.ok(t.rows.every(q=>q[1]===0));a.ok(Math.abs(t.rows[5][2]-list[0].curve.points[5].y)<1e-12)});
