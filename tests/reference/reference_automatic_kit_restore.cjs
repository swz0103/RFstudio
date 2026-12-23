const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {restoreMatureKitFit}=require('../../build/packages/calibration/kit-fit');
const {path,report}=JSON.parse(fs.readFileSync(0,'utf8'));
const bytes=fs.readFileSync(path),sha=crypto.createHash('sha256').update(bytes).digest('hex');
const net=parseTouchstone(path,bytes.toString('utf8'),sha);
const restored=restoreMatureKitFit(net,report);
assert.equal(restored.report.accepted,false);
assert.equal(restored.evidence.automaticCandidate,true);
assert.equal(restored.evidence.candidateFitAccepted,report.candidate_fit_accepted);
assert.equal(restored.evidence.partitionPolicy,'interleaved-three-way');
for(const change of [{selection_max:report.selection_max+1},{train_points:report.train_points+1},{accepted:true},{source_sha256:'0'.repeat(64)}]){
 assert.throws(()=>restoreMatureKitFit(net,{...report,...change}));
}
console.log(JSON.stringify({points:restored.report.points,trainMax:restored.evidence.trainMax,selectionMax:restored.evidence.selectionMax,holdoutMax:restored.evidence.holdoutMax,maxModelDelta:restored.evidence.maxModelDelta,accepted:false}));
