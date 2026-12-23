const test=require('node:test'),assert=require('node:assert/strict');
const {calibrateTrlBatch,calibrateTrlSweep}=require('../../build/packages/calibration/trl-sweep');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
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
 assert.throws(()=>[...calibrateTrlBatch({...input,reflect2:reflect1,duts:[a,b]})],/distinct/);
 assert.throws(()=>[...calibrateTrlBatch({...input,switchTerms:{kind:'measured',forward:reflect1,reverse:reflect2},duts:[a,b]})],/distinct/);
});

test('raw TRL grid policy refuses missing calibration and preserves selected DUT indices (logic only)',()=>{
 const thru=net('thru',2,()=>[0,0,1,0,1,0,0,0]),line=net('line',2,(_,x)=>{const a=-2*Math.PI*x*d/v;return [0,0,Math.cos(a),Math.sin(a),Math.cos(a),Math.sin(a),0,0];}),reflect1=net('r1',1,()=>[-.9,.02]),reflect2=net('r2',1,()=>[-.9,.02]);
 const full=net('dut',2,()=>[.2,.1,.7,.1,.3,-.1,-.1,.05]),slice=(n,ids)=>({...n,freqHz:Float64Array.from(ids,i=>n.freqHz.at(i)),data:Float64Array.from(ids.flatMap(i=>Array.from({length:2*n.ports*n.ports},(_,j)=>n.data.at(i*2*n.ports*n.ports+j)))),mask:new Uint8Array(ids.length*n.ports*n.ports).fill(1)}),dut=slice(full,[0,2]);
 const input={thru,line,reflect1,reflect2,thruLengthM:0,lineLengthM:d,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,expectedReflectPhaseRad:Math.PI,reflectPlane:'thru-midpoint',outputPlane:'thru-ends',isolation:'resolved',switchTerms:{kind:'resolved'},dut};
 assert.throws(()=>[...calibrateTrlSweep(input)],/grid/);
 const q=[...calibrateTrlSweep({...input,measuredGrid:'exact-subset'})];assert.equal(q.length,2);assert.ok(q.every(r=>r.status==='ok'));assert.equal(q[1].frequencyHz,f[2]);
 const direct=[...calibrateTrlSweep({...input,thru:slice(thru,[0,2]),line:slice(line,[0,2]),reflect1:slice(reflect1,[0,2]),reflect2:slice(reflect2,[0,2])})];assert.deepEqual(q,direct);
 assert.throws(()=>[...calibrateTrlSweep({...input,measuredGrid:'exact-subset',line:slice(line,[0,1])})],/missing exact/);
 const band=[...calibrateTrlSweep({...input,measuredGrid:'exact-subset',line:slice(line,[2]),band:{startHz:f[2],stopHz:f[2]}})];assert.deepEqual(band,q.slice(1));
});
