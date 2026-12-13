const test=require('node:test'),assert=require('node:assert/strict');
const {calibrateSolt,calibrateSoltBatch}=require('../build/packages/calibration/solt-sweep');
const {idealSoltStandard}=require('../build/packages/calibration/solt-session');
const {parseTouchstone}=require('../build/packages/parsers/touchstone');
test('SOLT batch shares standards, preserves exact outputs, isolates DUT failure',()=>{
 const make=(id,g)=>({...parseTouchstone(id+'.s2p','# Hz S RI R 50\n1000000000 .1 .02 '+g+' .01 .2 .01 .1 .02\n2000000000 .1 .02 '+g+' .01 .2 .01 .1 .02'),sourceId:id});
 const a=make('a',.6),b=make('b',.7),c=make('c',.8);c.mask[0]=0;
 const known=['short','load','open'].map(k=>idealSoltStandard(a,k)),measured=known.map((n,i)=>({...n,sourceId:'m'+i})),knownThru=idealSoltStandard(a,'thru'),s={known,measured,knownThru,measuredThru:{...knownThru,sourceId:'mt'},isolation:{kind:'explicit-zero'}};
 const rows=[...calibrateSoltBatch({...s,duts:[a,b,c]})];for(const [i,d] of [a,b,c].entries())assert.deepEqual(rows.map(q=>q.rows[i]),[...calibrateSolt({...s,dut:d})]);
 assert.deepEqual(rows.map(q=>q.rows.map(r=>r.status)),[['ok','ok','invalid'],['ok','ok','ok']]);
 rows[0].rows[0].terms.forward.directivity.re=999;assert.equal(rows[0].rows[1].terms.forward.directivity.re,0);
 assert.throws(()=>[...calibrateSoltBatch({...s,duts:[a,a]})],/不同來源/);
});
