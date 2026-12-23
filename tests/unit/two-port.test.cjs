'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {scatteringToAbcd,abcdToScattering,cascadeScattering,deembedScattering,cascadeSamples,deembedSamples}=require('../../build/packages/rf-core/two-port');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const z=(re,im=0)=>({re,im}),I=[[z(1),z(0)],[z(0),z(1)]],thru=[[z(0),z(1)],[z(1),z(0)]];
function near(a,b){assert.equal(a.length,b.length);a.forEach((r,i)=>r.forEach((v,j)=>{const w=b[i][j];assert.ok(Math.hypot(v.re-w.re,v.im-w.im)<=1e-11+1e-9*Math.hypot(w.re,w.im),JSON.stringify({v,w}));}));}
test('ABCD convention and dimensions for thru, series impedance and shunt admittance',()=>{
 for(const z0 of [50,75]){
  near(scatteringToAbcd(thru,z0),I);
  const series=[[z(1),z(20)],[z(0),z(1)]],s=20/(2*z0+20),g=2*z0/(2*z0+20);
  near(abcdToScattering(series,z0),[[z(s),z(g)],[z(g),z(s)]]);
  near(scatteringToAbcd([[z(s),z(g)],[z(g),z(s)]],z0),series);
  const y=.01,d=2+y*z0;
  near(abcdToScattering([[z(1),z(0)],[z(y),z(1)]],z0),[[z(-y*z0/d),z(2/d)],[z(2/d),z(-y*z0/d)]]);
 }
});
test('nonreciprocal complex roundtrip and cascade order',()=>{
 const a=[[z(.1,.2),z(.04,-.01)],[z(2,.3),z(-.2,.1)]],b=[[z(.2,.1),z(.7)],[z(.5,-.1),z(.1)]];
 near(abcdToScattering(scatteringToAbcd(a,75),75),a);
 near(cascadeScattering(a,thru),a);near(cascadeScattering(thru,a),a);
 const ab=cascadeScattering(a,b),ba=cascadeScattering(b,a);assert.notDeepEqual(ab,ba);
 const before=structuredClone([a,b]);
 const measured=cascadeScattering(cascadeScattering(b,a),b);
 const result=deembedScattering(measured,b,b);
 near(result.value,a);assert.ok(result.reembedResidual<1e-9);assert.deepEqual([a,b],before);
});
test('direct cascade handles isolation and explicitly rejects feedback singularity',()=>{
 const isolated=[[z(.2),z(0)],[z(0),z(.3)]];
 near(cascadeScattering(isolated,thru),isolated);
 assert.throws(()=>scatteringToAbcd(isolated,50),/S21/);
 assert.throws(()=>cascadeScattering([[z(0),z(0)],[z(0),z(1)]],[[z(1),z(0)],[z(0),z(0)]]),/分母/);
 assert.throws(()=>deembedScattering(thru,isolated,thru),/S21/);
 assert.throws(()=>deembedScattering(thru,[[z(0),z(0)],[z(.5),z(0)]],thru));
 assert.throws(()=>abcdToScattering([[z(1),z(0)],[z(0),z(-1)]],50),/分母/);
});
test('sample operations require exact matching Hz, Z0 and valid masks',()=>{
 const n=(f,r)=>parseTouchstone('thru.s2p','# Hz S RI R '+r+'\n'+f+' 0 0 1 0 1 0 0 0');
 const a=n(1,75),b=n(1,75);
 near(cascadeSamples(a,b,0).value,thru);near(deembedSamples(a,b,b,0).value,thru);
 assert.throws(()=>cascadeSamples(a,n(2,75),0),/相同/);
 assert.throws(()=>deembedSamples(a,b,n(1,50),0),/相同/);
 b.mask[1]=0;assert.throws(()=>cascadeSamples(a,b,0),/無效/);
});

test('small reverse transmission cannot silently disappear under a global ABCD residual',()=>{
 const s=[[z(.2),z(1e-25)],[z(1),z(.3)]];
 assert.throws(()=>scatteringToAbcd(s,50),/傳輸分量相對殘差/);
 assert.throws(()=>deembedScattering(s,thru,thru),/傳輸分量相對殘差/);
 const ordinary=[[z(.2),z(1e-6)],[z(1),z(.3)]];
 near(abcdToScattering(scatteringToAbcd(ordinary,50),50),ordinary);
});
