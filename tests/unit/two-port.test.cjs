'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {scatteringToAbcd,reversibleAbcd,abcdToScattering,cascadeScattering}=require('../../build/packages/rf-core/two-port'),{removeFixtures}=require('../../build/packages/rf-core/network-matrix');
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
 const result=removeFixtures(measured,b,b);
 near(result.value,a);assert.ok(result.reembedResidual<1e-9);assert.deepEqual([a,b],before);
});
test('direct cascade handles isolation and explicitly rejects feedback singularity',()=>{
 const isolated=[[z(.2),z(0)],[z(0),z(.3)]];
 near(cascadeScattering(isolated,thru),isolated);
 assert.throws(()=>scatteringToAbcd(isolated,50),/S21/);
 assert.throws(()=>cascadeScattering([[z(0),z(0)],[z(0),z(1)]],[[z(1),z(0)],[z(0),z(0)]]),/分母/);
 // A fixture that lets nothing through hides the part; a part that lets nothing through is a part like any other.
 assert.throws(()=>removeFixtures(thru,isolated,thru),/治具沒有穿透/);assert.throws(()=>removeFixtures(thru,thru,isolated),/治具沒有穿透/);
 assert.throws(()=>removeFixtures(thru,[[z(0),z(0)],[z(.5),z(0)]],thru),/治具沒有穿透/);assert.throws(()=>removeFixtures(thru,[[z(0)]],thru),/二埠或四埠/);
 const l=[[z(.1,.05),z(.6,-.3)],[z(.5,-.4),z(-.2,.1)]],r=[[z(-.1),z(.2,.7)],[z(.3,.6),z(.05,.1)]];for(const part of [isolated,[[z(.2),z(0)],[z(4),z(.3)]],[[z(-1),z(0)],[z(0),z(1)]]])near(removeFixtures(cascadeScattering(cascadeScattering(l,part),r),l,r).value,part);
 assert.throws(()=>abcdToScattering([[z(1),z(0)],[z(0),z(-1)]],50),/分母/);
});

test('small reverse transmission cannot silently disappear under a global ABCD residual',()=>{
 const s=[[z(.2),z(1e-25)],[z(1),z(.3)]];
 assert.throws(()=>reversibleAbcd(s,50),/傳輸分量相對殘差/);
 // Taken off in one step it is still there, to the last digits.
 const l=[[z(.1),z(.6)],[z(.5),z(-.2)]],kept=removeFixtures(cascadeScattering(cascadeScattering(l,s),l),l,l).value;assert.ok(Math.abs(kept[0][1].re/1e-25-1)<1e-12);
 // The four numbers of the chain matrix themselves are right, and are those of a part that works in one direction only.
 near(scatteringToAbcd(s,50),scatteringToAbcd([[z(.2),z(0)],[z(1),z(.3)]],50));const deep=scatteringToAbcd([[z(.5),z(1e-9)],[z(1e-9),z(.5)]],50);assert.ok(Math.abs(deep[0][0].re/(.75/2e-9)-1)<1e-12);
 const ordinary=[[z(.2),z(1e-6)],[z(1),z(.3)]];
 near(abcdToScattering(scatteringToAbcd(ordinary,50),50),ordinary);
});
