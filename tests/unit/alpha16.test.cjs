const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const html=read('release/RF_Studio.html'),shared=['design-tokens','workspace','engineering'].map(name=>read('apps/web/'+name+'.css')).join('\n');
test('the product carries its styles, and every colour and size they name exists',()=>{
 a.ok(html.includes('<style>'+shared+'</style>'));
 const defined=new Set(Array.from(shared.matchAll(/(--[\w-]+)\s*:/g),m=>m[1]));
 for(const match of shared.matchAll(/var\((--[\w-]+)\)/g))a.ok(defined.has(match[1]),'undefined design token '+match[1]);
});
test('control IDs are unique',()=>{
 const ids=Array.from((read('apps/web/bench/index.html')+read('apps/web/bench/panels.html')).matchAll(/\bid="([^"]+)"/g),m=>m[1]);
 a.ok(ids.length>50);a.equal(new Set(ids).size,ids.length);
});
