const test=require('node:test'),assert=require('node:assert/strict');
const {calibrateSolt,calibrateSoltBatch}=require('../../build/packages/calibration/solt-sweep');
const {idealSoltStandard}=require('../../build/packages/calibration/solt-session');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
test('SOLT batch shares standards, preserves exact outputs, isolates DUT failure',()=>{
 const make=(id,g)=>({...parseTouchstone(id+'.s2p','# Hz S RI R 50\n1000000000 .1 .02 '+g+' .01 .2 .01 .1 .02\n2000000000 .1 .02 '+g+' .01 .2 .01 .1 .02'),sourceId:id});
 const a=make('a',.6),b=make('b',.7),c=make('c',.8);c.mask[0]=0;
 const known=['short','load','open'].map(k=>idealSoltStandard(a,k)),measured=known.map((n,i)=>({...n,sourceId:'m'+i})),knownThru=idealSoltStandard(a,'thru'),s={known,measured,knownThru,measuredThru:{...knownThru,sourceId:'mt'},isolation:{kind:'explicit-zero'}};
 const rows=[...calibrateSoltBatch({...s,duts:[a,b,c]})];for(const [i,d] of [a,b,c].entries())assert.deepEqual(rows.map(q=>q.rows[i]),[...calibrateSolt({...s,dut:d})]);
 assert.deepEqual(rows.map(q=>q.rows.map(r=>r.status)),[['ok','ok','invalid'],['ok','ok','ok']]);
 rows[0].rows[0].terms.forward.directivity.re=999;assert.equal(rows[0].rows[1].terms.forward.directivity.re,0);
 assert.throws(()=>[...calibrateSoltBatch({...s,duts:[a,a]})],/不同來源/);
});

test('SOLT exact measured subset maps reflect, thru and isolation independently; rejects missing knots and unequal DUT grids (schema/logic only)',()=>{
 const make=(id,idx)=>({...parseTouchstone(id+'.s2p','# Hz S RI R 50\n'+idx.map(i=>i+' .1 .02 .6 .01 .2 .01 .1 .02').join('\n')),sourceId:id});
 const full=make('full',[1,2,3,4,5]),dut=make('dut',[2,4]),known=['short','load','open'].map(k=>idealSoltStandard(dut,k)),knownThru=idealSoltStandard(dut,'thru'),measured=['short','load','open'].map((k,i)=>({...idealSoltStandard(full,k),sourceId:'m'+i})),measuredThru={...idealSoltStandard(full,'thru'),sourceId:'mt'},iso={...idealSoltStandard(full,'load'),sourceId:'i'};
 const s={known,knownThru,measured,measuredThru,isolation:{kind:'measured',network:iso},dut};
 assert.throws(()=>[...calibrateSolt(s)],/尺寸/);
 const out=[...calibrateSolt({...s,measuredGrid:'exact-subset'})];assert.ok(out.every(q=>q.status==='ok'));
 const direct=[...calibrateSolt({...s,measured:known.map((n,i)=>({...n,sourceId:'m'+i})),measuredThru:{...knownThru,sourceId:'mt'},isolation:{kind:'measured',network:{...idealSoltStandard(dut,'load'),sourceId:'i'}}})];assert.deepEqual(out,direct);
 assert.throws(()=>[...calibrateSolt({...s,measuredGrid:'exact-subset',measuredThru:{...idealSoltStandard(make('x',[1,3,5]),'thru'),sourceId:'mt'}})],/missing exact frequency/);
 assert.throws(()=>[...calibrateSoltBatch({...s,measuredGrid:'exact-subset',duts:[dut,make('b',[2,3])]})],/頻率網格/);
});

test('batch comparison reports incomplete overlap and refuses all cross-DUT/calibration sources (logic only)',()=>{
 const {verifySoltBatch}=require('../../build/packages/calibration/solt-export');
 const make=(id,knots)=>({...parseTouchstone(id+'.s2p','# Hz S RI R 50\n'+knots.map(f=>f+' .1 .02 .6 .01 .2 .01 .1 .02').join('\n')),sourceId:id});
 const d1=make('a',[1,2,3]),d2=make('b',[1,2,3]),r1=make('ref-a',[1,2,3]),r2=make('ref-b',[2,3]);
 const {sampleScattering}=require('../../build/packages/rf-core/network-matrix'),rows=d=>Array.from(d.freqHz,(frequencyHz,index)=>({index,frequencyHz,status:'ok',corrected:sampleScattering(d,index).value}));
 const entries=[{dut:d1,rows:rows(d1),reference:r1,provenance:'test only'},{dut:d2,rows:rows(d2),reference:r2,provenance:'test only'}];
 const q=verifySoltBatch(entries,['cal'],1e-8,'exact-overlap','logic-only reference case');assert.deepEqual(q.results.map(r=>r.verdict),['PASS','PARTIAL']);assert.equal(q.accepted,false);assert.equal(q.passed,1);assert.ok(q.csv.includes('PARTIAL'));
 assert.deepEqual(verifySoltBatch(entries,['cal'],1e-8,'exact','logic only').results.map(r=>r.verdict),['PASS','ERROR']);
 assert.throws(()=>verifySoltBatch([{...entries[0],reference:d2},entries[1]],['cal'],1e-8,'exact','logic only'),/distinct/);assert.throws(()=>verifySoltBatch(entries,['ref-a'],1e-8,'exact','logic only'),/distinct/);assert.throws(()=>verifySoltBatch(entries,[],1e-8,'exact',''),/evidence/);
});
