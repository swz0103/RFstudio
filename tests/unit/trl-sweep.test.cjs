const test=require('node:test'),assert=require('node:assert/strict');
const {calibrateTrlSweep}=require('../../build/packages/calibration/trl-sweep');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const f=[1e9,5e9,6e9],v=2e8,d=.02;
function net(id,ports,rows){return {...parseTouchstone(id+'.s'+ports+'p','# Hz S RI R 50\n'+f.map((x,i)=>[x,...rows(i,x)].join(' ')).join('\n')),sourceId:id};}
test('TRL sweep preserves singular rows and exact grid; switch-term zero correction',()=>{
 const thru=net('thru',2,()=>[0,0,1,0,1,0,0,0]),line=net('line',2,(_,x)=>{const a=-2*Math.PI*x*d/v;return [0,0,Math.cos(a),Math.sin(a),Math.cos(a),Math.sin(a),0,0];}),dut=net('dut',2,()=>[.2,.1,.7,.1,.3,-.1,-.1,.05]),reflect1=net('r1',1,()=>[-.9,.02]),reflect2=net('r2',1,()=>[-.9,.02]),forward=net('f',1,()=>[0,0]),reverse=net('r',1,()=>[0,0]);
 const input={thru,line,dut,reflect1,reflect2,thruLengthM:0,lineLengthM:d,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,expectedReflectPhaseRad:Math.PI,reflectPlane:'thru-midpoint',outputPlane:'thru-ends',isolation:'resolved',switchTerms:{kind:'measured',forward,reverse}};
 const q=[...calibrateTrlSweep(input)];assert.deepEqual(q.map(x=>x.frequencyHz),f);assert.deepEqual(q.map(x=>x.status),['ok','invalid','ok']);
 for(const i of [0,2])assert.ok(Math.abs(q[i].value.calibrated[1][0].re-.7)<1e-8);
 assert.throws(()=>[...calibrateTrlSweep({...input,line:thru})],/distinct/);
 assert.throws(()=>[...calibrateTrlSweep({...input,reflect1:{...reflect1,freqHz:Float64Array.from([1e9,4e9,6e9])}})],/grid/);
});

test('measured QR TRL explicit solver retains singular points and conditional S2P gate',()=>{
 const {trlRenormalizedTouchstone,trlDiagnosticCsv}=require('../../build/packages/project/trl-export');
 const thru=net('thru',2,()=>[0,0,1,0,1,0,0,0]),line=net('line',2,(_,x)=>{const a=-2*Math.PI*x*d/v;return [0,0,Math.cos(a),Math.sin(a),Math.cos(a),Math.sin(a),0,0];}),dut=net('dut',2,()=>[.2,.1,.7,.1,.3,-.1,-.1,.05]),reflect1=net('r1',1,()=>[-.9,.02]),reflect2=net('r2',1,()=>[-.9,.02]);
 const input={thru,line,dut,reflect1,reflect2,thruLengthM:0,lineLengthM:d,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,expectedReflectPhaseRad:Math.PI,reflectPlane:'thru-midpoint',outputPlane:'thru-ends',isolation:'resolved',switchTerms:{kind:'resolved'},solver:{kind:'measured-qr',standardTolerance:.01}};
 const rows=[...calibrateTrlSweep(input)];assert.deepEqual(rows.map(q=>q.status),['ok','invalid','ok']);assert.equal(rows[0].value.errorVector.length,7);
 const csv=trlDiagnosticCsv(input,rows);assert.match(csv,/error_vector_json/);
 const ref={kind:'user-attested-independent-constant-real-line-reference',naturalOhms:50,targetOhms:75,evidence:'test only'};
 assert.throws(()=>trlRenormalizedTouchstone(input,rows,ref),/Invalid TRL points/);
 assert.throws(()=>[...calibrateTrlSweep({...input,solver:{kind:'measured-qr',standardTolerance:0}})],/tolerance/);
});

// Software contract only, not physical accuracy evidence.
test('TRL raw paired reflect and leakage precede switch-term correction',()=>{
 const thru=net('thru',2,()=>[0,0,1,0,1,0,0,0]),line=net('line',2,(_,x)=>{const a=-2*Math.PI*x*d/v;return [0,0,Math.cos(a),Math.sin(a),Math.cos(a),Math.sin(a),0,0];}),dut=net('dut',2,()=>[.2,.1,.7,.1,.3,-.1,-.1,.05]),reflect=net('paired',2,()=>[-.9,.02,0,0,0,0,-.9,.02]),forward=net('f',1,()=>[0,0]),reverse=net('r',1,()=>[0,0]);
 const iso=net('isolation',2,()=>[0,0,.001,.002,-.003,.004,0,0]);
 const withLeak=n=>({...n,data:Float64Array.from(n.data,(x,i)=>i%8>=2&&i%8<=5?x+iso.data[i]:x)});
 const input={thru:withLeak(thru),line:withLeak(line),dut:withLeak(dut),reflect1:withLeak(reflect),reflect2:null,reflectInput:'paired-s2p',thruLengthM:0,lineLengthM:d,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,expectedReflectPhaseRad:Math.PI,reflectPlane:'thru-midpoint',outputPlane:'thru-ends',isolation:'measured',isolationNetwork:iso,switchTerms:{kind:'measured',forward,reverse}};input.reflect2=input.reflect1;
 iso.mask[0]=0;const rows=[...calibrateTrlSweep(input)];assert.deepEqual(rows.map(q=>q.status),['ok','invalid','ok']);assert.ok(Math.abs(rows[0].value.calibrated[1][0].re-.7)<1e-8);
 assert.throws(()=>[...calibrateTrlSweep({...input,switchTerms:{kind:'resolved'}})],/Measured isolation/);
 iso.mask[1]=0;assert.equal([...calibrateTrlSweep(input)][0].status,'invalid');
});

// Selecting a valid subband never changes or hides the original indices.
test('TRL explicit selected band retains original indices and refuses gaps or out-of-range bands',()=>{
 const {trlRenormalizedTouchstone,trlDiagnosticCsv}=require('../../build/packages/project/trl-export');
 const thru=net('thru',2,()=>[0,0,1,0,1,0,0,0]),line=net('line',2,(_,x)=>{const a=-2*Math.PI*x*d/v;return [0,0,Math.cos(a),Math.sin(a),Math.cos(a),Math.sin(a),0,0];}),dut=net('dut',2,()=>[.2,.1,.7,.1,.3,-.1,-.1,.05]),reflect1=net('r1',1,()=>[-.9,.02]),reflect2=net('r2',1,()=>[-.9,.02]);
 const input={thru,line,dut,reflect1,reflect2,thruLengthM:0,lineLengthM:d,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,expectedReflectPhaseRad:Math.PI,reflectPlane:'thru-midpoint',outputPlane:'thru-ends',isolation:'resolved',switchTerms:{kind:'resolved'},band:{startHz:6e9,stopHz:6e9}};
 const rows=[...calibrateTrlSweep(input)];assert.equal(rows.length,1);assert.equal(rows[0].index,2);assert.equal(rows[0].status,'ok');
 const ref={kind:'user-attested-independent-constant-real-line-reference',naturalOhms:50,targetOhms:75,evidence:'test only'};
 const text=trlRenormalizedTouchstone(input,rows,ref),parsed=parseTouchstone('selected.s2p',text);assert.deepEqual([...parsed.freqHz],[6e9]);assert.match(text,/"band":/);assert.match(trlDiagnosticCsv(input,rows),/requested_band_start_Hz/);
 assert.throws(()=>trlRenormalizedTouchstone({...input,band:undefined},rows,ref),/size mismatch/);
 assert.throws(()=>[...calibrateTrlSweep({...input,band:{startHz:2e9,stopHz:3e9}})],/no original samples/);
 assert.throws(()=>[...calibrateTrlSweep({...input,band:{startHz:0,stopHz:6e9}})],/bounds/);
});
