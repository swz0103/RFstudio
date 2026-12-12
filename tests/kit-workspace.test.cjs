'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {KitWorkspace}=require('../build/packages/calibration/kit-workspace');
const q=(kind,min=1e8,max=6e9,z=50)=>({kind,offset:{delayPs:0,lossGohmPerS:0,offsetZ0:50},referenceZ0:z,minHz:min,maxHz:max,points:10,parametersSI:kind==='open'?{C0:1e-14,C1:0,C2:0,C3:0}:kind==='short'?{L0:1e-12,L1:0,L2:0,L3:0}:kind==='load'?{loadRealOhm:50,loadImagOhm:0}:{},maxError:.001,rmsError:.0005,maxAllowedError:.01,accepted:true,rows:[]});
test('2/4-port assignments enforce type, acceptance, common reference and band',()=>{
 const w=new KitWorkspace(2),id='a'.repeat(64);assert.equal(w.slots.length,7);assert.equal(new KitWorkspace(4).slots.length,18);
 for(const slot of w.slots)w.assign(slot.id,id,q(slot.kind,slot.kind==='load'?2e8:1e8));
 const snap=w.snapshot();assert.equal(snap.completeAssignment,true);assert.deepEqual(snap.commonBand,{minHz:2e8,maxHz:6e9});
 assert.throws(()=>w.assign('p1-open',id,q('short')),/matching slot/);
 assert.throws(()=>w.assign('p1-open',id,{...q('open'),accepted:false}),/Accepted/);
 assert.throws(()=>w.assign('p1-open',id,q('open',1e8,6e9,75)),/Z0/);
 w.assign('p1-open',id,q('open',7e9,8e9));assert.equal(w.snapshot().completeAssignment,false);assert.equal(w.snapshot().commonBand,null);
 snap.assignments[0].fields[0].value=999;assert.notEqual(w.snapshot().assignments[0].fields[0].value,999);
 w.retain(new Set());assert.equal(w.snapshot().assignedSlots,0);
});

test('manual PNA entry CSV keeps slot, provenance, fit error and SI/display units',()=>{
 const {kitAssignmentCsv}=require('../build/packages/project/kit-assignment-export');
 const w=new KitWorkspace(2);w.assign('p1-open','a'.repeat(64),q('open'));const csv=kitAssignmentCsv(w.snapshot());
 assert.match(csv,/"draft",2,"p1-open"/);assert.match(csv,/"C0",10,/);assert.match(csv,/"entry_value","display_unit","si_value"/);
 assert.equal(csv.trim().split('\r\n').length,10);
});
