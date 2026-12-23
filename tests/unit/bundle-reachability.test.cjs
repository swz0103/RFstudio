const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('standalone worker contains parser graph, not UI or calibration modules',()=>{
 const html=fs.readFileSync('release/RF_Studio_R2_M1_preview.html','utf8');
 const worker=JSON.parse(html.match(/<script>window\.rfParserWorker=(.*?);<\/script>/s)[1]);
 assert.ok(worker.includes('"apps/web/parser-worker.js":function'));
 assert.ok(worker.includes('"packages/parsers/touchstone.js":function'));
 assert.ok(!worker.includes('"apps/web/main.js":function'));
 assert.ok(!worker.includes('"packages/calibration/session.js":function'));
 assert.ok(html.includes('"apps/web/main.js":function'));
 assert.ok(html.includes('"packages/calibration/session.js":function'));
});
