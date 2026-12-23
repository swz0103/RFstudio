const {test}=require('node:test');const a=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'../..');
const html=fs.readFileSync(path.join(root,'release/RF_Studio_R2_M1_preview.html'),'utf8');
const template=fs.readFileSync(path.join(root,'apps/web/index.html'),'utf8');
const tokens=fs.readFileSync(path.join(root,'apps/web/design-tokens.css'),'utf8');
const css=['workspace.css','engineering.css'].map(name=>fs.readFileSync(path.join(root,'apps/web',name),'utf8')).join('\n');
test('standalone build embeds workspace stylesheet and resolves template tokens',()=>{
 a.ok(html.includes('<style>'+tokens+'\n'+css+'</style>'));
 const defined=new Set(Array.from((tokens+'\n'+css).matchAll(/(--[\w-]+)\s*:/g),m=>m[1]));
 for(const match of css.matchAll(/var\((--[\w-]+)\)/g))a.ok(defined.has(match[1]),'undefined design token '+match[1]);
 for(const token of ['__STYLES__','__VERSION_LABEL__','__LOGO__','__WORKER__','__BUNDLE__'])a.ok(!html.includes(token),token);
 const version=require('../../package.json').version.match(/^0\.50\.0-alpha\.(\d+)$/);a.ok(version);a.ok(html.includes('R2 · Alpha 0.'+version[1]));
});
test('workspace navigation targets and control IDs are unique',()=>{
 const ids=Array.from(template.matchAll(/\bid="([^"]+)"/g),m=>m[1]);
 a.equal(new Set(ids).size,ids.length);
 for(const match of template.matchAll(/\bhref="#([^"]+)"/g))a.ok(ids.includes(match[1]),match[1]);
 for(const id of ['workspace','navToggle','dataTools','previewPanel','plotWorkspace','status','file','current','plots','addPlot','saveProject','project','treeSources','treePlots','dataPaneToggle'])a.ok(ids.includes(id),id);
});
