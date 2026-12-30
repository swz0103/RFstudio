const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{notesFor}=require('../../scripts/release-notes.cjs'),root=path.join(__dirname,'../..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
test('the notes of a version are its own part of the change log',()=>{
 const log='# 變更紀錄\n\n## 1.2.0（2026-01-02）\n\n- 第二\n\n### 細節\n- 更多\n\n## 1.2\n\n## 1.1.0\n- 第一\n';
 assert.equal(notesFor(log.replace('1.2.0（','1.2.0 （'),'1.2.0'),'- 第二\n\n### 細節\n- 更多');assert.equal(notesFor(log,'1.1.0'),'- 第一');assert.equal(notesFor(log,'1.2'),undefined);assert.equal(notesFor(log,'1.1'),undefined);
});
test('the version that is built is described, and is one version everywhere',()=>{
 const {version}=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'));assert.ok(notesFor(read('CHANGELOG.md'),version),'CHANGELOG.md says nothing about '+version);assert.equal(lock.version,version);assert.equal(lock.packages[''].version,version);
});
