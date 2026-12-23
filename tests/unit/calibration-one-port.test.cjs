'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {solveOnePort,embedOnePort,correctOnePort,calibrateOnePort}=require('../../build/packages/calibration/one-port');
const {standardReflection}=require('../../build/packages/calibration/standards');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {stabilityChart}=require('../../build/packages/chart/stability-chart');
const z=(re,im=0)=>({re,im}),near=(a,b)=>{assert.ok(Math.hypot(a.re-b.re,a.im-b.im)<1e-12,JSON.stringify([a,b]));};
test('SOL recovers known independent terms and withheld complex DUT',()=>{
 const e={directivity:z(.02,-.03),sourceMatch:z(.12,.08),reflectionTracking:z(.8,-.2)};
 const g=[z(.9,.1),z(-.95,.05),z(.04,-.03)],dut=z(.35,.47);
 const m=g.map(v=>embedOnePort(v,e)),q=solveOnePort(g,m);
 for(const k of Object.keys(e))near(q.terms[k],e[k]);
 near(correctOnePort(embedOnePort(dut,e),q.terms),dut);
 assert.throws(()=>solveOnePort([g[0],g[0],g[0]],m),/奇異|病態|矩陣/);
 assert.throws(()=>correctOnePort(z(-1),{directivity:z(0),sourceMatch:z(1),reflectionTracking:z(1)}),/分母/);
});
test('standard models: ideal SOL, passive complex load and one-way delay/loss',()=>{
 near(standardReflection({kind:'open',capacitanceF:0},1e9,50),z(1));
 near(standardReflection({kind:'short',inductanceH:0},1e9,50),z(-1));
 near(standardReflection({kind:'load',impedance:z(50)},1e9,50),z(0));
 near(standardReflection({kind:'load',impedance:z(75)},1e9,50),z(.2));
 near(standardReflection({kind:'open',capacitanceF:0},1e9,50,{delaySeconds:125e-12,oneWayLossDb:10}),z(0,-.1));
 near(standardReflection({kind:'open',capacitanceF:1/(2*Math.PI*1e9*50)},1e9,50),z(0,-1));
 near(standardReflection({kind:'short',inductanceH:50/(2*Math.PI*1e9)},1e9,50),z(0,1));
 assert.throws(()=>standardReflection({kind:'load',impedance:z(-50)},1e9,50),/被動/);
});
test('exact calibration sweep rejects grid/reference mismatch and preserves invalid sample',()=>{
 const n=(v,f=2,r=50)=>parseTouchstone('cal.s1p','# Hz S RI R '+r+'\n1 '+v+' 0\n'+f+' '+v+' 0');
 const standards=[n(1),n(-1),n(0)],dut=n(.25);
 const rows=[...calibrateOnePort(standards,standards,dut)];assert.equal(rows.length,2);near(rows[0].corrected,z(.25));
 dut.mask[1]=0;assert.equal([...calibrateOnePort(standards,standards,dut)][1].status,'invalid');
 assert.throws(()=>[...calibrateOnePort(standards,standards,n(.25,3))],/網格/);
 assert.throws(()=>[...calibrateOnePort(standards,standards,n(.25,2,75))],/參考阻抗/);
});
test('stability charts project actual complex circle center/radius, distinct plane clips, line and degenerate cases',()=>{
 const b={kind:'circle',center:z(.25,-.5),radius:.5,stableInside:true};
 const svg=stabilityChart(b,'source');
 assert.match(svg,/data-boundary="circle" cx="252.5" cy="295" r="85"/);
 assert.match(svg,/id="stability-source-clip"/);
 assert.match(stabilityChart({...b,stableInside:false},'load'),/fill-rule="evenodd"/);
 assert.match(stabilityChart({kind:'line',normal:z(1),offset:.5,stableLess:true},'source'),/data-boundary="line" x1="295"/);
 assert.doesNotMatch(stabilityChart({kind:'degenerate'},'load'),/data-boundary=/);
});
