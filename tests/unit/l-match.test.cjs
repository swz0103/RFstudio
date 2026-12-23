const assert=require('node:assert/strict');const {test}=require('node:test');
const {synthesizeLMatch,lMatchInput}=require('../../build/packages/rf-core/l-match.js');
test('QuickSmith published 500-to-50 ohm at 100 MHz example',()=>{
 const load={re:500,im:0},q=synthesizeLMatch(50,load,1e8),lp=q.find(v=>v.series.kind==='L'&&v.shunt.kind==='C');
 assert.ok(Math.abs(lp.series.value*1e9-240)<2);assert.ok(Math.abs(lp.shunt.value*1e12-9.5)<.1);
 assert.equal(q.length,2);for(const v of q){const z=lMatchInput(v,load,1e8);assert.ok(Math.hypot(z.re-50,z.im)<1e-9);}
});
test('complex load topology and exact matched boundary',()=>{
 for(const z of [{re:15.7,im:5.3},{re:200,im:-100},{re:50,im:0}])for(const q of synthesizeLMatch(50,z,1.5e9)){const v=lMatchInput(q,z,1.5e9);assert.ok(Math.hypot(v.re-50,v.im)<1e-8);}
 assert.throws(()=>synthesizeLMatch(50,{re:0,im:1},1e9));
});

test('band summary counts exact zero and refuses to count missing samples as passing',()=>{
 const {matchBandSummary,lMatchReflection}=require('../../build/packages/rf-core/l-match.js');
 const m=matchBandSummary([{hz:1,reflection:0},{hz:2,reflection:.1},{hz:3,reflection:NaN},{hz:4,reflection:.5},{hz:5,reflection:1}],1,4,-10);
 assert.deepEqual(m,{total:4,valid:3,pass:2,worstDb:20*Math.log10(.5)});
 const q=synthesizeLMatch(50,{re:50,im:0},1e9)[0];
 assert.equal(lMatchReflection(q,{re:50,im:0},1e9,50),0);
 assert.equal(matchBandSummary([{hz:1,reflection:0}],1,1,-10).worstDb,-Infinity);
});

test('two-section matching cascades both synthesized sections in physical order',()=>{
 const {synthesizeTwoSectionMatch,twoSectionInput,twoSectionReflection}=require('../../build/packages/rf-core/l-match.js');
 const load={re:200,im:0},f=1e9,qs=synthesizeTwoSectionMatch(50,load,f,100);assert.equal(qs.length,4);
 for(const q of qs){const z=twoSectionInput(q,load,f);assert.ok(Math.hypot(z.re-50,z.im)<1e-8);assert.ok(twoSectionReflection(q,load,f,50)<1e-10);}
 assert.throws(()=>synthesizeTwoSectionMatch(50,load,f,-1));
});

test('two-section tuning preserves original synthesis and topology, rejects invalid values',()=>{
 const {synthesizeTwoSectionMatch,tuneTwoSection,twoSectionReflection}=require('../../build/packages/rf-core/l-match.js');
 const q=synthesizeTwoSectionMatch(50,{re:200,im:0},1e9,100)[0],before=JSON.stringify(q),values=[q.first.series.value,q.first.shunt.value,q.second.series.value,q.second.shunt.value];
 assert.deepEqual(tuneTwoSection(q,values),q);const adjusted=tuneTwoSection(q,[values[0]*1.2,...values.slice(1)]);
 assert.equal(adjusted.first.order,q.first.order);assert.ok(twoSectionReflection(adjusted,{re:200,im:0},1e9,50)>1e-4);
 assert.equal(JSON.stringify(q),before);assert.throws(()=>tuneTwoSection(q,[0,...values.slice(1)]));
});

test('intermediate impedance grid search evaluates observed band, retains exact-zero and missing samples',()=>{
 const {scanTwoSectionMatch,twoSectionReflection}=require('../../build/packages/rf-core/l-match.js');
 const z={re:200,im:0},samples=[{hz:8e8,z},{hz:1e9,z},{hz:1.2e9,z},{hz:1.1e9}];
 const q=scanTwoSectionMatch(50,z,1e9,samples,8e8,1.2e9,-10,50,200);
 assert.equal(q.gridPoints,17);assert.equal(q.band.total,4);assert.equal(q.band.valid,3);assert.ok(q.band.pass<=3);
 assert.ok(q.mid>=50&&q.mid<=200.00000000001);assert.ok(twoSectionReflection(q.candidate,z,1e9,50)<1e-8);
 assert.throws(()=>scanTwoSectionMatch(50,z,1e9,samples,2e9,3e9,-10,50,200));
});

test('two-section tolerance enumerates every independent corner, preserves invalid samples',()=>{
 const {twoSectionTolerance,synthesizeTwoSectionMatch,twoSectionReflection}=require('../../build/packages/rf-core/l-match.js');
 const z={re:200,im:0},q=synthesizeTwoSectionMatch(50,z,1e9,100)[0],before=JSON.stringify(q),samples=[{hz:1e9,z},{hz:1.2e9,z},{hz:1.1e9}];
 const t=twoSectionTolerance(q,samples,50,5);assert.equal(t.scenarios,17);
 assert.equal(t.rows[0].nominal,twoSectionReflection(q,z,1e9,50));
 for(const r of t.rows.slice(0,2)){assert.ok(r.best<=r.nominal&&r.nominal<=r.worst);}
 assert.ok(Number.isNaN(t.rows[2].worst));assert.equal(JSON.stringify(q),before);
 assert.equal(twoSectionTolerance(q,samples,50,0).scenarios,1);assert.throws(()=>twoSectionTolerance(q,samples,50,100));
});

test('finite Q equivalent ESR agrees with series and parallel impedance identities',()=>{
 const {finiteQLMatchInput,finiteQTwoSectionReflection,synthesizeTwoSectionMatch,twoSectionReflection}=require('../../build/packages/rf-core/l-match.js');
 const f=1e9,w=2*Math.PI*f,load={re:50,im:0},q={order:'series-shunt',frequencyHz:f,series:{kind:'L',value:10/w},shunt:{kind:'none',value:0}};
 const v=finiteQLMatchInput(q,load,f,10,20);assert.ok(Math.hypot(v.re-51,v.im-10)<1e-12);
 const p={...q,series:{kind:'none',value:0},shunt:{kind:'C',value:1/(w*50)}};
 const a=finiteQLMatchInput(p,load,f,10,10);
 // Parallel combination of 50 ohm with 5-j50 ohm.
 assert.ok(Math.hypot(a.re-50*(5*55+2500)/(55*55+2500),a.im+125000/(55*55+2500))<1e-10);
 const n=synthesizeTwoSectionMatch(50,{re:200,im:0},f,100)[0];
 assert.ok(Math.abs(finiteQTwoSectionReflection(n,{re:200,im:0},f,50,Infinity,Infinity)-twoSectionReflection(n,{re:200,im:0},f,50))<1e-12);
 assert.ok(Number.isNaN(finiteQTwoSectionReflection(n,load,f,50,0,20)));
});

test('finite Q power budget agrees with closed-form series ESR circuit and conserves power',()=>{const {finiteQMatchPower,synthesizeTwoSectionMatch}=require('../../build/packages/rf-core/l-match.js');const f=1e9,w=2*Math.PI*f,load={re:50,im:0},q={order:'series-shunt',frequencyHz:f,series:{kind:'L',value:10/w},shunt:{kind:'none',value:0}},p=finiteQMatchPower([q],load,f,50,10,20);assert.ok(Math.abs(p.transducerGain-10000/10301)<1e-12);assert.ok(Math.abs(p.dissipatedFraction-200/10301)<1e-12);assert.ok(Math.abs(p.reflection**2+p.transducerGain+p.dissipatedFraction-1)<1e-12);const n=synthesizeTwoSectionMatch(50,{re:200,im:0},f,100)[0],r=finiteQMatchPower([n.first,n.second],{re:200,im:0},f,50,Infinity,Infinity);assert.ok(Math.abs(r.transducerGain-1)<1e-12);assert.equal(r.dissipatedFraction,0);});

test('finite Q sweep retains original sample grid and power balance including missing load',()=>{const {finiteQPowerSweep}=require('../../build/packages/rf-core/l-match.js');const f=1e9,q={order:'series-shunt',frequencyHz:f,series:{kind:'L',value:10/(2*Math.PI*f)},shunt:{kind:'none',value:0}},z={re:50,im:0};const rows=finiteQPowerSweep([q],[{hz:f,z},{hz:1.2*f,z},{hz:1.3*f}],50,10,20);assert.equal(rows.length,3);assert.ok(Math.abs(rows[0].delivered-10000/10301)<1e-12);for(const r of rows.slice(0,2))assert.ok(Math.abs(r.reflected+r.delivered+r.dissipated-1)<1e-12);assert.ok(Number.isNaN(rows[2].delivered));assert.throws(()=>finiteQPowerSweep([q],[],50,0,20));});
