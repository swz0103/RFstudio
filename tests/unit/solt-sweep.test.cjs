const {test}=require('node:test');
const assert=require('node:assert/strict');
const {calibrateSolt}=require('../../build/packages/calibration/solt-sweep');
const {embedTwelveTerm}=require('../../build/packages/calibration/twelve-term');
const c=(re,im=0)=>({re,im}),z=c(0),o=c(1);
const f={directivity:c(.03,.01),sourceMatch:c(.12,-.07),reflectionTracking:c(.88,.04),loadMatch:c(.11,.03),transmissionTracking:c(.75,-.1),isolation:c(.002,.003)};
const r={...f,sourceMatch:c(-.08,.06),loadMatch:c(.04,-.09),isolation:c(-.004,.001)},e={forward:f,reverse:r};
const net=(sourceId,m)=>({sourceId,ports:2,waveDef:'power',z0:[c(75),c(75)],freqHz:new Float64Array([1e9,2e9]),data:new Float64Array([...m.flat().flatMap(v=>[v.re,v.im]),...m.flat().flatMap(v=>[v.re,v.im])]),mask:new Uint8Array(8).fill(1)});
test('SOLT full sweep uses known nonideal thru and independently measured isolation',()=>{
 const standards=[[[c(-1),z],[z,o]],[[z,z],[z,c(-1)]],[[o,z],[z,z]]];
 const thru=[[c(.07,.04),c(.61,-.3)],[c(.72,-.21),c(-.05,.08)]],dut=[[c(.3,-.1),c(.02,.04)],[c(1.3,-.1),c(-.2,.03)]];
 const known=standards.map((m,i)=>net('k'+i,m)),measured=standards.map((m,i)=>net('m'+i,embedTwelveTerm(m,e)));
 const s={known,measured,knownThru:net('kt',thru),measuredThru:net('mt',embedTwelveTerm(thru,e)),dut:net('dut',embedTwelveTerm(dut,e)),isolation:{kind:'measured',network:net('iso',[[z,r.isolation],[f.isolation,z]])}};
 const rows=[...calibrateSolt(s)];assert.equal(rows.length,2);
 const iso=s.isolation.network;iso.mask[0]=iso.mask[3]=0;assert.deepEqual([...calibrateSolt(s)],rows);iso.mask[1]=0;assert.equal([...calibrateSolt(s)][0].status,'invalid');iso.mask[1]=1;
 assert.throws(()=>[...calibrateSolt({...s,isolation:{kind:'measured',network:s.measured[0]}})],/獨立/);
 for(const q of rows){assert.equal(q.status,'ok');for(let i=0;i<2;i++)for(let j=0;j<2;j++)assert.ok(Math.hypot(q.corrected[i][j].re-dut[i][j].re,q.corrected[i][j].im-dut[i][j].im)<1e-12);}
 const changed={...s.dut,freqHz:new Float64Array([1e9,3e9])};
 assert.throws(()=>[...calibrateSolt({...s,dut:changed})],/網格/);
 assert.throws(()=>[...calibrateSolt({...s,dut:s.measuredThru})],/不同來源/);
 s.dut.mask[4]=0;assert.equal([...calibrateSolt(s)][1].status,'invalid');
});

test('SOLT reflect standards ignore unused transmission masks; exports reject invalid correction and preserve ordering',()=>{
 const {prepareSolt}=require('../../build/packages/calibration/solt-session');
 const {soltTouchstone,soltComparisonCsv,soltDiagnosticCsv}=require('../../build/packages/calibration/solt-export');
 const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
 const standards=[net('short',[[c(-1),z],[z,c(-1)]]),net('load',[[z,z],[z,z]]),net('open',[[o,z],[z,o]])];
 for(const n of standards){n.mask[1]=0;n.mask[2]=0;}
 const thru=net('thru',[[z,o],[o,z]]),dut=net('dut',[[c(.1,.2),c(.03,.04)],[c(.7,.1),c(.2,.3)]]);
 const s=prepareSolt({standardMode:'ideal',measured:standards,measuredThru:thru,dut,isolation:{kind:'explicit-zero'}});
 const rows=[...calibrateSolt(s)];assert.ok(rows.every(q=>q.status==='ok'));
 const text=soltTouchstone(dut,rows,'{"test":true}'),parsed=parseTouchstone('corrected.s2p',text);
 assert.deepEqual([...parsed.data],[...dut.data]);assert.deepEqual([...parsed.freqHz],[...dut.freqHz]);
 assert.equal(soltTouchstone(dut,rows,'{"test":true}'),text);
 assert.match(soltComparisonCsv(dut,rows),/S21_cal_real/);assert.match(soltDiagnosticCsv(dut,rows,'test'),/reverse_isolation_imag/);
 dut.mask[0]=0;const bad=[...calibrateSolt(s)];assert.equal(bad[0].status,'invalid');assert.throws(()=>soltTouchstone(dut,bad,'test'),/無效/);
 assert.equal(soltComparisonCsv(dut,bad).split('\r\n')[1].split(',')[1],'0');
 assert.throws(()=>prepareSolt({standardMode:'ideal',measured:standards,measuredThru:thru,dut:thru,isolation:{kind:'explicit-zero'}}),/不同來源/);
});

test('full two-port accepts asymmetric known standards',()=>{
 const {prepareSolt}=require('../../build/packages/calibration/solt-session');
 const known=[net('ks',[[c(-.9),z],[z,c(-1)]]),net('kl',[[z,z],[z,c(.03)]]),net('ko',[[o,z],[z,c(.8)]])];
 const thru=net('kt',[[c(.1),c(.8)],[c(.7),c(.2)]]);
 const measured=known.map((n,i)=>({...n,sourceId:'m'+i}));
 const dut=net('dut',[[c(.1),c(.3)],[c(.7),c(.2)]]);
 const rows=[...calibrateSolt(prepareSolt({standardMode:'known',known,knownThru:thru,measured,measuredThru:{...thru,sourceId:'mt'},dut,isolation:{kind:'explicit-zero'}}))];
 assert.ok(rows.every(q=>q.status==='ok'));
});

test('SOLT independent reference report rejects reused DUT, retains invalid and mismatch rows',()=>{
 const {prepareSolt}=require('../../build/packages/calibration/solt-session');
 const {soltVerificationCsv}=require('../../build/packages/calibration/solt-export');
 const standards=[net('short',[[c(-1),z],[z,c(-1)]]),net('load',[[z,z],[z,z]]),net('open',[[o,z],[z,o]])],thru=net('thru',[[z,o],[o,z]]),dut=net('dut',[[c(.1),c(.3)],[c(.7),c(.2)]]);
 const rows=[...calibrateSolt(prepareSolt({standardMode:'ideal',measured:standards,measuredThru:thru,dut,isolation:{kind:'explicit-zero'}}))];
 const ref=net('independent-reference',[[c(.1),c(.3)],[c(.7),c(.2)]]);
 assert.throws(()=>soltVerificationCsv(dut,rows,dut,1e-8,'test'),/Distinct/);
 assert.equal(soltVerificationCsv(dut,rows,ref,1e-8,'test').accepted,true);
 ref.data[0]+=.1;assert.equal(soltVerificationCsv(dut,rows,ref,1e-8,'test').passed,1);
 ref.mask[4]=0;const bad=soltVerificationCsv(dut,rows,ref,1e-8,'test');assert.equal(bad.valid,1);assert.equal(bad.accepted,false);
 assert.equal(bad.csv.split('\r\n').filter(Boolean).length,3);
});

test('SOLT verification exact overlap never promotes incomplete coverage to full acceptance',()=>{
 const {soltVerificationCsv}=require('../../build/packages/calibration/solt-export');
 const dut=net('dut',[[z,c(.2)],[c(.3),z]]),reference={...net('reference',[[z,c(.2)],[c(.3),z]]),freqHz:Float64Array.of(2e9),data:dut.data.slice(8),mask:dut.mask.slice(4)};
 const rows=[0,1].map(i=>({index:i,frequencyHz:dut.freqHz[i],status:'ok',corrected:[[z,c(.2)],[c(.3),z]]}));
 assert.throws(()=>soltVerificationCsv(dut,rows,reference,.01,'test'),/grid/);
 const out=soltVerificationCsv(dut,rows,reference,.01,'test','exact-overlap');assert.equal(out.compared,1);assert.equal(out.overlapAccepted,true);assert.equal(out.accepted,false);assert.match(out.csv,/uncompared/);
 assert.throws(()=>soltVerificationCsv(dut,rows,{...reference,freqHz:Float64Array.of(3e9)},.01,'test','exact-overlap'),/No exact/);
});

// Boundary and policy test, not physical accuracy evidence.
test('paired characterized SOLT supports exact known-grid subsets only by explicit policy',()=>{
 const {prepareSolt}=require('../../build/packages/calibration/solt-session');
 const standards=[net('short',[[c(-1),z],[z,c(-1)]]),net('load',[[z,z],[z,z]]),net('open',[[o,z],[z,o]])],thru=net('thru',[[z,o],[o,z]]),dut=net('dut',[[c(.1),c(.3)],[c(.7),c(.2)]]);
 const dense=n=>({...n,sourceId:'known-'+n.sourceId,freqHz:Float64Array.of(1e9,1.5e9,2e9),data:Float64Array.from([...n.data.slice(0,8),...n.data]),mask:new Uint8Array(12).fill(1)});
 const input={standardMode:'known',known:standards.map(dense),knownThru:dense(thru),measured:standards,measuredThru:thru,dut,isolation:{kind:'explicit-zero'}};
 assert.throws(()=>[...calibrateSolt(prepareSolt(input))],/尺寸/);
 const rows=[...calibrateSolt(prepareSolt({...input,knownGrid:'exact-subset'}))];assert.ok(rows.every(q=>q.status==='ok'));
 assert.deepEqual(rows.map(q=>q.corrected.flat().flatMap(v=>[v.re,v.im])).flat(),[...dut.data]);
 input.known[0].freqHz[2]=2.1e9;assert.throws(()=>[...calibrateSolt(prepareSolt({...input,knownGrid:'exact-subset'}))],/missing exact frequency/);
});

test('explicit SOLT coverage intersects exact frequency knots without dropping invalid or altering original RI data',()=>{
 const {planSoltExactCoverage,copySoltCoverageDut}=require('../../build/packages/calibration/solt-session');
 const make=(id,freq,ports=2)=>({ports,sourceId:id,waveDef:'power',z0:Array.from({length:ports},()=>({re:50,im:0})),freqHz:Float64Array.from(freq),data:Float64Array.from({length:freq.length*ports*ports*2},(_,i)=>i/100),mask:new Uint8Array(freq.length*ports*ports).fill(1)});
 const dut=make('original',[1,2,3,4,5,6]),stds=[{role:'short',network:make('s',[1,2,4,6],1)},{role:'open',network:make('o',[1,2,4,5,6],1)},{role:'load',network:make('l',[1,2,4,6],1)},{role:'thru',network:make('t',[1,2,4+1e-9,6])}];
 const before=[...dut.data],q=planSoltExactCoverage(dut,stds);assert.deepEqual(q.indices,[0,1,5]);assert.equal(q.omitted,3);assert.deepEqual(q.roles.map(r=>r.missing),[2,1,2,3]);
 const c=copySoltCoverageDut(dut,stds);assert.deepEqual([...c.network.freqHz],[1,2,6]);assert.deepEqual([...c.network.data],[...before.slice(0,16),...before.slice(40)]);assert.deepEqual([...dut.data],before);
 dut.mask[4]=0;assert.deepEqual(planSoltExactCoverage(dut,stds).indices,[0,1,5]);assert.throws(()=>copySoltCoverageDut(dut,stds),/無效原始樣本/);dut.mask[4]=1;
 assert.throws(()=>copySoltCoverageDut(dut,stds.map(s=>({...s,network:make(s.network.sourceId,[1,2,3,4,5,6])}))),/部分涵蓋/);
 assert.throws(()=>planSoltExactCoverage(dut,[...stds.slice(0,3),{role:'thru',network:dut}]),/獨立/);
});
