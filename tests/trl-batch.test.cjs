const test=require('node:test'),assert=require('node:assert/strict');
const {calibrateTrlBatch,calibrateTrlSweep}=require('../build/packages/calibration/trl-sweep');
const {parseTouchstone}=require('../build/packages/parsers/touchstone');
const f=[1e9,5e9,6e9],v=2e8,d=.02;
function net(id,ports,rows){return {...parseTouchstone(id+'.s'+ports+'p','# Hz S RI R 50\n'+f.map((x,i)=>[x,...rows(i,x)].join(' ')).join('\n')),sourceId:id};}
test('batch matches individual sweeps and isolates invalid DUT rows',()=>{
 const thru=net('thru',2,()=>[0,0,1,0,1,0,0,0]),line=net('line',2,(_,x)=>{const a=-2*Math.PI*x*d/v;return [0,0,Math.cos(a),Math.sin(a),Math.cos(a),Math.sin(a),0,0];}),reflect1=net('r1',1,()=>[-.9,.02]),reflect2=net('r2',1,()=>[-.9,.02]);
 const a=net('a',2,()=>[.2,.1,.7,.1,.3,-.1,-.1,.05]),b=net('b',2,i=>[.1,.1,i===0?0:.6,0,.2,-.1,-.1,.05]);
 const input={thru,line,reflect1,reflect2,thruLengthM:0,lineLengthM:d,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,expectedReflectPhaseRad:Math.PI,reflectPlane:'thru-midpoint',outputPlane:'thru-ends',isolation:'resolved',switchTerms:{kind:'resolved'}};
 const rows=[...calibrateTrlBatch({...input,duts:[a,b]})];
 assert.deepEqual(rows.map(q=>q.rows[0]),[...calibrateTrlSweep({...input,dut:a})]);assert.deepEqual(rows.map(q=>q.rows[1]),[...calibrateTrlSweep({...input,dut:b})]);
 assert.deepEqual(rows.map(q=>q.rows.map(r=>r.status)),[['ok','invalid'],['invalid','invalid'],['ok','ok']]);
 assert.throws(()=>[...calibrateTrlBatch({...input,duts:[a,a]})],/distinct/);
});
