const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('standalone worker contains parser graph, not UI or calibration modules',()=>{
 const html=fs.readFileSync('release/RF_Studio.html','utf8');
 const worker=JSON.parse(html.match(/<script>window\.rfParserWorker=(.*?);<\/script>/s)[1]);
 assert.ok(worker.includes('"apps/web/browser/parser-worker.js":function'));
 assert.ok(worker.includes('"packages/parsers/touchstone.js":function'));
 assert.ok(!worker.includes('"apps/web/main.js":function'));
 assert.ok(!worker.includes('"packages/calibration/session.js":function'));
 assert.ok(html.includes('"apps/web/main.js":function'));
 assert.ok(html.includes('"packages/calibration/session.js":function'));
});
test('the delivered file has no calculation page; the file for its tests has it',()=>{
 const ids=file=>new Set([...fs.readFileSync(file,'utf8').matchAll(/"((?:apps|packages)\/[\w/.-]+\.js)":function/g)].map(m=>m[1])),delivered=ids('release/RF_Studio.html'),full=ids('build/RF_Studio_analysis.html'),only=[...full].filter(id=>!delivered.has(id));
 for(const id of ['apps/web/tools-page.js','apps/web/main-analysis.js','apps/web/rf/filter.js','apps/web/rf/component.js','apps/web/data/curve-tool.js','apps/web/data/fit-tool.js','packages/rf-tools/filter-metrics.js','packages/analysis/time-domain.js'])assert.ok(only.includes(id),id);
 assert.deepEqual([...delivered].filter(id=>!full.has(id)),['apps/web/main.js'],'everything else is the same program');
});
