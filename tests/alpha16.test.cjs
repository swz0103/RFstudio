const {test}=require('node:test');const a=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'release/RF_Studio_R2_M1_preview.html'),'utf8');
const template=fs.readFileSync(path.join(root,'apps/web/index.html'),'utf8');
const css=fs.readFileSync(path.join(root,'apps/web/workspace.css'),'utf8').replace('__FONT_INTER__',fs.readFileSync(path.join(root,'apps/web/fonts/inter-latin-wght-normal.woff2')).toString('base64'));
test('standalone build embeds workspace stylesheet and resolves template tokens',()=>{
 a.ok(html.includes('<style>'+css+'</style>'));
 for(const token of ['__STYLES__','__FONT_INTER__','__VERSION_LABEL__','__LOGO__','__WORKER__','__BUNDLE__'])a.ok(!html.includes(token),token);
 const version=require('../package.json').version.match(/^0\.50\.0-alpha\.(\d+)$/);a.ok(version);a.ok(html.includes('R2 · Alpha 0.'+version[1]));
});
test('workspace navigation targets and control IDs are unique',()=>{
 const ids=Array.from(template.matchAll(/\bid="([^"]+)"/g),m=>m[1]);
 a.equal(new Set(ids).size,ids.length);
 for(const match of template.matchAll(/\bhref="#([^"]+)"/g))a.ok(ids.includes(match[1]),match[1]);
 for(const id of ['workspace','navToggle','dataTools','previewPanel','plotWorkspace','status','file','current','plots','addPlot','saveProject','project'])a.ok(ids.includes(id),id);
});
