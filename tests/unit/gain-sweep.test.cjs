'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {networkTrace}=require('../../build/packages/analysis/network-projection');
const {networkSweep}=require('../../build/packages/analysis/network-sweep');
const {validateAdvancedAxes}=require('../../build/packages/model/rf-axis-policy');
const n=()=>parseTouchstone('gain.s2p','# Hz S RI R 75\n1 .2 0 2 0 .05 0 .1 0\n2 1.1 0 2 0 .5 0 .1 0\n3 .2 0 2 0 .05 0 .1 0');
test('gain sweep and dB projections share values and preserve undefined MAG and mask',()=>{
 const a=n();a.mask[8]=0;
 const r=[...networkSweep(a,'gain')];assert.equal(r[0].status,'ok');assert.equal(r[1].gain.mag,null);assert.equal(r[2].status,'invalid');
 const p=networkTrace(a,0,0,'gain-mag',1,'engineering-v2');assert.equal(p[0].y,10*Math.log10(r[0].gain.mag));assert.ok(Number.isNaN(p[1].y)&&Number.isNaN(p[2].y));
 assert.equal(networkTrace(a,0,0,'gain-matched',1,'engineering-v2')[0].y,10*Math.log10(4));
 assert.throws(()=>networkTrace(a,1,0,'gain-mag',1,'engineering-v2'));
 assert.throws(()=>networkTrace(a,0,0,'gain-mag'));
});
test('gain quantities share axis only with each other',()=>{
 assert.doesNotThrow(()=>validateAdvancedAxes([{mode:'gain-mag'},{mode:'gain-msg'}]));
 assert.throws(()=>validateAdvancedAxes([{mode:'gain-mag'},{mode:'stability-k'}]),/Y 軸/);
});
