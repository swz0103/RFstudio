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
 const {matchBandSummary}=require('../../build/packages/rf-core/l-match.js');
 const m=matchBandSummary([{hz:1,reflection:0},{hz:2,reflection:.1},{hz:3,reflection:NaN},{hz:4,reflection:.5},{hz:5,reflection:1}],1,4,-10);
 assert.deepEqual(m,{total:4,valid:3,pass:2,worstDb:20*Math.log10(.5)});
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

test('a Q belongs to the design frequency: the resistance of a coil grows with the square root of the frequency, that of a capacitor stays',()=>{
 const {partImpedance,finiteQMatchPower,finiteQTwoSectionReflection,synthesizeTwoSectionMatch}=require('../../build/packages/rf-core/l-match.js'),{matchWithParts}=require('../../build/packages/rf-tools/measured-part.js');
 const f=1e9,w=2*Math.PI*f,coil={kind:'L',value:10/w},cap={kind:'C',value:1/(20*w)};
 for(const [hz,l,c] of [[f,.1,.4],[4*f,.2,.4],[f/4,.05,.4]]){const a=partImpedance(coil,hz,f,100),b=partImpedance(cap,hz,f,50);assert.ok(Math.abs(a.re-l)<1e-12&&Math.abs(a.im-10*hz/f)<1e-10);assert.ok(Math.abs(b.re-c)<1e-12&&Math.abs(b.im+20*f/hz)<1e-10)}
 assert.deepEqual(partImpedance({kind:'none',value:0},f,f,10),{re:0,im:0});assert.throws(()=>partImpedance({kind:'L',value:0},f,f,10));
 const load={re:200,im:-40},q=synthesizeTwoSectionMatch(50,load,f,100)[1];for(const hz of [.6*f,f,1.7*f]){const p=finiteQMatchPower([q.first,q.second],load,hz,50,30,80),m=matchWithParts(q,[],load,hz,50,30,80);assert.ok(Math.abs(p.reflection-finiteQTwoSectionReflection(q,load,hz,50,30,80))<1e-12);assert.ok(Math.abs(m.reflection-p.reflection)<1e-12&&Math.abs(m.toLoad-p.transducerGain)<1e-12)}
});

test('finite Q power budget agrees with closed-form series ESR circuit and conserves power',()=>{const {finiteQMatchPower,synthesizeTwoSectionMatch}=require('../../build/packages/rf-core/l-match.js');const f=1e9,w=2*Math.PI*f,load={re:50,im:0},q={order:'series-shunt',frequencyHz:f,series:{kind:'L',value:10/w},shunt:{kind:'none',value:0}},p=finiteQMatchPower([q],load,f,50,10,20);assert.ok(Math.abs(p.transducerGain-10000/10301)<1e-12);assert.ok(Math.abs(p.dissipatedFraction-200/10301)<1e-12);assert.ok(Math.abs(p.reflection**2+p.transducerGain+p.dissipatedFraction-1)<1e-12);const n=synthesizeTwoSectionMatch(50,{re:200,im:0},f,100)[0],r=finiteQMatchPower([n.first,n.second],{re:200,im:0},f,50,Infinity,Infinity);assert.ok(Math.abs(r.transducerGain-1)<1e-12);assert.equal(r.dissipatedFraction,0);});

test('direct search reaches the known minima of Rosenbrock and of a flat-bottomed maximum',()=>{
 const {nelderMead}=require('../../build/packages/rf-core/nelder-mead.js');
 const r=nelderMead(([x,y])=>100*(y-x*x)**2+(1-x)**2,[-1.2,1],.5,1000);assert.ok(Math.hypot(r.x[0]-1,r.x[1]-1)<1e-5,String(r.x));
 const m=nelderMead(([x,y])=>Math.max(Math.abs(x-3),Math.abs(y+1)*2,Math.abs(x+y-2)),[0,0],1,2000);assert.ok(m.value<1e-6);let asked=0;nelderMead(x=>{asked++;return x[0]**2},[5],1,20);assert.ok(asked<=22);assert.equal(nelderMead(()=>NaN,[1],1,10).value,Infinity);
});

test('the four values of two sections are set for the whole band: never worse, far better in the middle of many loads, and never beyond what is possible',()=>{
 const {scanTwoSectionMatch,refineTwoSection,twoSectionReflection,losslessLimit}=require('../../build/packages/rf-core/l-match.js');
 let seed=5;const u=()=>(seed=seed*16807%2147483647)/2147483647,f0=1e9,gains=[];
 for(let k=0;k<40;k++){const r=10**(.6+2.1*u()),q=10**(-.7+1.3*u()),coil=k%2===0,z=f=>({re:r,im:coil?q*r*f/f0:-q*r*f0/f}),s=Array.from({length:41},(_,i)=>{const hz=f0*(.85+.3*i/40);return {hz,z:z(hz)}}),a=Math.min(50,r),b=Math.max(50,r),p=scanTwoSectionMatch(50,z(f0),f0,s,s[0].hz,s[40].hz,-10,a,Math.max(b,a*1.01)).candidate,before=JSON.stringify(p);
  const worst=q=>Math.max(...s.map(t=>twoSectionReflection(q,t.z,t.hz,50))),n=refineTwoSection(p,[...s,{hz:f0},{hz:5e9,z:{re:1,im:900}}],50,s[0].hz,s[40].hz);assert.equal(JSON.stringify(p),before);assert.ok(worst(n)<=worst(p));gains.push(20*Math.log10(worst(p)/worst(n)));
  assert.ok(worst(n)>=losslessLimit(r,z(f0).im,f0,s[0].hz,s[40].hz)*(1-1e-9),'no circuit beats the limit');
  const all=q=>[q.first.series,q.first.shunt,q.second.series,q.second.shunt];all(n).forEach((e,i)=>{assert.equal(e.kind,all(p)[i].kind);if(e.kind!=='none')assert.ok(e.value/all(p)[i].value<5.0001&&e.value/all(p)[i].value>.1999)});
 }
 gains.sort((a,b)=>a-b);assert.ok(gains[20]>6,`median gain ${gains[20]} dB`);
 { const z=f=>({re:200,im:-300*2.4e9/f}),s=Array.from({length:61},(_,i)=>{const hz=2.1e9+i*1e7;return {hz,z:z(hz)}}),q=scanTwoSectionMatch(50,z(2.4e9),2.4e9,s,2.1e9,2.7e9,-10,50,200).candidate;for(const e of [q.first.series,q.first.shunt,q.second.series,q.second.shunt])assert.ok(e.kind==='none'||e.value>1e-15,'no part of next to nothing'); }
 const p=scanTwoSectionMatch(50,{re:200,im:0},1e9,[{hz:1e9,z:{re:200,im:0}}],1e9,1e9,-10,50,200).candidate;assert.equal(refineTwoSection(p,[],50,1,2),p,'nothing to judge by');
});

test('the limit of every lossless circuit, as written by Fano for one reactance beside a resistance',()=>{
 const {losslessLimit}=require('../../build/packages/rf-core/l-match.js'),w=2*Math.PI,db=v=>20*Math.log10(v);
 // 10 ohm with Q 8 over 30 %: pi/(Q b) nepers. A capacitor gives the same times f1 f2/f0^2.
 assert.ok(Math.abs(db(losslessLimit(10,80,1e9,.85e9,1.15e9))+20*Math.PI/2.4/Math.LN10)<1e-9);assert.ok(Math.abs(db(losslessLimit(10,-80,1e9,.85e9,1.15e9))+20*Math.PI/2.4*.85*1.15/Math.LN10)<1e-9);
 const C=1/(w*1e9*80);assert.ok(Math.abs(Math.log(losslessLimit(10,-80,1e9,.85e9,1.15e9))+Math.PI*10*C*w*.85e9*1.15e9/.3e9)<1e-9);assert.equal(losslessLimit(50,0,1e9,1e9,2e9),0);for(const a of [[0,1,1e9,1e9,2e9],[1,1,1e9,2e9,1e9],[1,NaN,1e9,1e9,2e9]])assert.throws(()=>losslessLimit(...a));
});
