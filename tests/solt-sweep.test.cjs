const {test}=require('node:test');
const assert=require('node:assert/strict');
const {calibrateSolt}=require('../build/packages/calibration/solt-sweep');
const {embedTwelveTerm}=require('../build/packages/calibration/twelve-term');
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
 for(const q of rows){assert.equal(q.status,'ok');for(let i=0;i<2;i++)for(let j=0;j<2;j++)assert.ok(Math.hypot(q.corrected[i][j].re-dut[i][j].re,q.corrected[i][j].im-dut[i][j].im)<1e-12);}
 const changed={...s.dut,freqHz:new Float64Array([1e9,3e9])};
 assert.throws(()=>[...calibrateSolt({...s,dut:changed})],/網格/);
 assert.throws(()=>[...calibrateSolt({...s,dut:s.measuredThru})],/不同來源/);
 s.dut.mask[4]=0;assert.equal([...calibrateSolt(s)][1].status,'invalid');
});
