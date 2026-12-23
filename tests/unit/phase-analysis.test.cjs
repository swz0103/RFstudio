'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {wrappedPhaseDelta,unwrapDegrees,groupDelaySeconds}=require('../../build/packages/rf-core/phase');
const {curveMath,intersections}=require('../../build/packages/analysis/curve-operations');
const near=(a,b,t=1e-12)=>assert.ok(Math.abs(a-b)<=t*Math.max(Math.abs(b),1e-15),a+' != '+b);
test('shortest phase difference and half-turn direction are explicit',()=>{
 assert.equal(wrappedPhaseDelta(179,-179),2);assert.equal(wrappedPhaseDelta(-179,179),-2);
 assert.equal(wrappedPhaseDelta(0,180),180);assert.equal(wrappedPhaseDelta(0,-180),-180);
 assert.equal(wrappedPhaseDelta(720,900),180);assert.ok(Number.isNaN(wrappedPhaseDelta(0,NaN)));
 assert.ok(Number.isFinite(wrappedPhaseDelta(-1e308,1e308)));
});
test('unwrap preserves independently anchored valid runs and never bridges missing phase',()=>{
 assert.deepEqual(unwrapDegrees([170,-170,-150,NaN,-170,170,150]),[170,190,210,NaN,-170,-190,-210]);
 assert.deepEqual(unwrapDegrees([180,0,180]),[-180,-360,-180]);
});
test('known pure delay on nonuniform frequency grid including wrapping',()=>{
 const f=[1e9,1.1e9,1.25e9,1.4e9],tau=2e-9;
 const p=f.map(x=>((-360*x*tau+180)%360+360)%360-180);
 for(const d of groupDelaySeconds(f,p))near(d,tau);
});
test('nonuniform three-point derivative matches quadratic analytic phase; gaps isolate runs',()=>{
 const f=[0,1e6,3e6,4e6],p=f.map(x=>-1e-12*x*x);
 const v=groupDelaySeconds(f,p);near(v[1],2e-6/360);near(v[2],6e-6/360);
 const g=groupDelaySeconds([0,1,2,3,4,5],[0,-36,NaN,0,NaN,90]);
 near(g[0],.1);near(g[1],.1);for(const i of [2,3,4,5])assert.ok(Number.isNaN(g[i]));
 for(const f of [[0,0],[1,0],[0,Infinity],[-1,0]])assert.throws(()=>groupDelaySeconds(f,[0,1]));
 assert.throws(()=>groupDelaySeconds([0],[0,1]));
});
test('extreme finite opposing denominators insert the interior gap',()=>{
 assert.deepEqual(curveMath([{x:0,y:1},{x:2,y:1}],[{x:0,y:-1e308},{x:2,y:1e308}],'div'),[{x:0,y:-1e-308},{x:1,y:NaN},{x:2,y:1e-308}]);
});
test('extreme opposing curve differences and X spans retain correct crossing and alignment',()=>{
 const a=[{x:-1e308,y:-1e308},{x:1e308,y:1e308}],b=[{x:-1e308,y:1e308},{x:1e308,y:-1e308}];
 assert.deepEqual(intersections(a,b),{points:[{x:0,y:0}],coincident:[]});
 assert.deepEqual(curveMath(a,[{x:0,y:1}],'add'),[{x:0,y:1}]);
});
