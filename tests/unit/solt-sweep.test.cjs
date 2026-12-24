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

test('SOLT reflect standards ignore unused transmission masks; an invalid sample of the device stays invalid',()=>{
 const {idealStandards}=require('../ideal-solt.cjs');
 const standards=[net('short',[[c(-1),z],[z,c(-1)]]),net('load',[[z,z],[z,z]]),net('open',[[o,z],[z,o]])];
 for(const n of standards){n.mask[1]=0;n.mask[2]=0;}
 const thru=net('thru',[[z,o],[o,z]]),dut=net('dut',[[c(.1,.2),c(.03,.04)],[c(.7,.1),c(.2,.3)]]);
 const s={...idealStandards(dut),measured:standards,measuredThru:thru,dut,isolation:{kind:'explicit-zero'}};
 const rows=[...calibrateSolt(s)];assert.ok(rows.every(q=>q.status==='ok'));
 assert.deepEqual(rows.flatMap(q=>q.corrected.flat().flatMap(v=>[v.re,v.im])),[...dut.data]);
 dut.mask[0]=0;assert.equal([...calibrateSolt(s)][0].status,'invalid');
 assert.throws(()=>[...calibrateSolt({...s,dut:thru})],/不同來源/);
});

test('full two-port accepts asymmetric known standards',()=>{
 const known=[net('ks',[[c(-.9),z],[z,c(-1)]]),net('kl',[[z,z],[z,c(.03)]]),net('ko',[[o,z],[z,c(.8)]])];
 const thru=net('kt',[[c(.1),c(.8)],[c(.7),c(.2)]]);
 const measured=known.map((n,i)=>({...n,sourceId:'m'+i}));
 const dut=net('dut',[[c(.1),c(.3)],[c(.7),c(.2)]]);
 const rows=[...calibrateSolt({known,knownThru:thru,measured,measuredThru:{...thru,sourceId:'mt'},dut,isolation:{kind:'explicit-zero'}})];
 assert.ok(rows.every(q=>q.status==='ok'));
});

test('paired characterized SOLT supports exact known-grid subsets only by explicit policy',()=>{
 const standards=[net('short',[[c(-1),z],[z,c(-1)]]),net('load',[[z,z],[z,z]]),net('open',[[o,z],[z,o]])],thru=net('thru',[[z,o],[o,z]]),dut=net('dut',[[c(.1),c(.3)],[c(.7),c(.2)]]);
 const dense=n=>({...n,sourceId:'known-'+n.sourceId,freqHz:Float64Array.of(1e9,1.5e9,2e9),data:Float64Array.from([...n.data.slice(0,8),...n.data]),mask:new Uint8Array(12).fill(1)});
 const input={known:standards.map(dense),knownThru:dense(thru),measured:standards,measuredThru:thru,dut,isolation:{kind:'explicit-zero'}};
 assert.throws(()=>[...calibrateSolt(input)],/尺寸/);
 const rows=[...calibrateSolt({...input,knownGrid:'exact-subset'})];assert.ok(rows.every(q=>q.status==='ok'));
 assert.deepEqual(rows.map(q=>q.corrected.flat().flatMap(v=>[v.re,v.im])).flat(),[...dut.data]);
 input.known[0].freqHz[2]=2.1e9;assert.throws(()=>[...calibrateSolt({...input,knownGrid:'exact-subset'})],/missing exact frequency/);
});
