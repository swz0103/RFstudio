'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {projectComponent,reflectionImpedance}=require('../../build/packages/rf-core/projection');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {trace}=require('../../build/packages/chart/xy');
const {rfMarkerDetails}=require('../../build/packages/app/rf-marker');
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-12+1e-10*Math.abs(b),a+' != '+b);
test('engineering projection matches independent ordinary RI reference formulas',()=>{
 for(const [re,im] of [[.3,.4],[-.3,.4],[-.3,-.4],[.3,-.4],[0,-1],[1,0]]){
  near(projectComponent(re,im,'mag'),Math.sqrt(re*re+im*im));
  near(projectComponent(re,im,'db'),10*Math.log10(re*re+im*im));
  near(projectComponent(re,im,'phase'),Math.atan2(im,re)*180/Math.PI);
  assert.equal(projectComponent(re,im,'re'),re);assert.equal(projectComponent(re,im,'im'),im);
 }
});
test('engineering projection distinguishes zero, unrepresentable magnitude and invalid inputs',()=>{
 assert.equal(projectComponent(0,0,'mag'),0);assert.equal(projectComponent(0,0,'db'),-Infinity);
 assert.ok(Number.isNaN(projectComponent(0,0,'phase')));
 const m=Number.MAX_VALUE;assert.ok(Number.isNaN(projectComponent(m,m,'mag')));
 near(projectComponent(m,m,'db'),20*Math.log10(m)+10*Math.log10(2));
 assert.equal(projectComponent(m,m,'phase'),45);
 assert.ok(Number.isFinite(projectComponent(Number.MIN_VALUE,Number.MIN_VALUE,'db')));
 for(const mode of ['db','mag','phase','re','im'])assert.ok(Number.isNaN(projectComponent(Infinity,0,mode)));
});
test('reflection transform handles matched, open, short and active cases with actual reference',()=>{
 for(const z of [50,75]){
  assert.deepEqual(reflectionImpedance(0,0,z),{status:'finite',value:{re:z,im:0}});
  assert.deepEqual(reflectionImpedance(1,0,z),{status:'open',value:null});
  assert.equal(reflectionImpedance(-1,0,z).value.re,0);
  assert.equal(reflectionImpedance(2,0,z).value.re,-3*z);
  const a=.2,b=.3,d=(1-a)**2+b*b,v=reflectionImpedance(a,b,z).value;
  near(v.re,z*(1-a*a-b*b)/d);near(v.im,2*z*b/d);
 }
 assert.deepEqual(reflectionImpedance(0,0,0),{status:'out-of-range',value:null});
});
test('strict trace and RF marker share engineering projection; masks stay gaps',()=>{
 const n=parseTouchstone('a.s1p','# Hz S RI R 75\n1 0 0\n2 .3 .4\n3 1.7976931348623157e308 1.7976931348623157e308');
 for(const [mode,key] of [['mag','magnitude'],['db','db'],['phase','phaseDeg']]){
  const values=trace(n,0,0,mode,1,'engineering-v2');
  for(let k=0;k<3;k++){
   const marker=rfMarkerDetails(n,0,0,k)[key],value=values[k].y;
   if(Number.isFinite(value))assert.equal(value,marker);else assert.equal(marker,null);
  }
  n.mask[1]=0;assert.ok(Number.isNaN(trace(n,0,0,mode,1,'engineering-v2')[1].y));n.mask[1]=1;
 }
});
test('legacy projection preserves all saved chart expressions including zero and signed-zero phase',()=>{
 const n=parseTouchstone('a.s1p','# Hz S RI R 50\n1 0 0\n2 -0 -0\n3 .3 .4\n4 1.7976931348623157e308 1.7976931348623157e308');
 for(const mode of ['db','mag','phase','re','im']){
  const expected=Array.from(n.freqHz,(x,k)=>{const a=n.data[2*k],b=n.data[2*k+1],m=Math.hypot(a,b);return {x,y:mode==='db'?20*Math.log10(m):mode==='mag'?m:mode==='phase'?Math.atan2(b,a)*180/Math.PI:mode==='re'?a:b}});
  assert.deepEqual(trace(n,0,0,mode),expected);assert.deepEqual(trace(n,0,0,mode,1,'legacy-v1'),expected);
 }
});
