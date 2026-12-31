'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {engineeringDisplayBounds}=require('../../build/packages/chart/settings');
const {viewport}=require('../../build/packages/chart/viewport');

test('RF near-flat range floor does not amplify decimal/ULP noise or change ordinary extents',()=>{
 const lo=1-2e-13,hi=1+3e-13,[a,b]=engineeringDisplayBounds(lo,hi);
 assert.ok(b-a>=9.99999e-9);assert.ok(a<lo&&b>hi);
 assert.deepEqual(engineeringDisplayBounds(-10,4),[-10,4]);
 assert.deepEqual(engineeringDisplayBounds(1,1),[1,1]);
 assert.deepEqual(engineeringDisplayBounds(Infinity,-Infinity),[Infinity,-Infinity]);
 const traces=[{id:'a',mode:'mag',projectionVersion:2}],curves=[{id:'a',points:[{x:1,y:lo},{x:2,y:hi}]}];
 const p={traces};
 assert.ok(viewport(p,curves).left[1]-viewport(p,curves).left[0]>1e-8);
 assert.deepEqual(viewport({...p,settings:{x:{scale:'linear'},left:{scale:'linear',min:.9,max:1.1},right:{scale:'linear'},legend:'bottom',references:[],notes:[]}},curves).left,[.9,1.1]);
});
