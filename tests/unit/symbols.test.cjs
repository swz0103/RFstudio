const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {selectedSymbols,renderCurve}=require('../../build/packages/chart/curve-render');
const {validateTraceStyle}=require('../../build/packages/model/trace-style');
const {migrateLegacyPointStyle}=require('../../build/packages/project/legacy-style');
const {migrateLegacy}=require('../../build/packages/project/legacy');
const {resolveCurves}=require('../../build/packages/app/resolve-plot');
const {parseSource}=require('../../build/packages/parsers/dispatch');
const {renderPlot}=require('../../build/packages/chart/multi');
const {polarAppearanceDefaults,validatePolarAppearance,encodePolarAppearanceTemplate,decodePolarAppearanceTemplate}=require('../../build/packages/model/polar-appearance');
const {polarGrid}=require('../../build/packages/chart/polar');
const {defaults}=require('../../build/packages/model/plot');
const {packWorkspace,unpackWorkspace}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const valid=p=>Number.isFinite(p.x)&&Number.isFinite(p.y),id=x=>x;
const p=Array.from({length:31},(_,i)=>({x:i-10,y:i%4===0?NaN:i}));
test('explicit symbols match actual V0.49 samplePoints for valid samples and many counts',()=>{
 const html=fs.readFileSync('baseline/RF_Studio_DataPlot_v49.html','utf8');const fn=html.match(/function samplePoints\(pts,count\)\{[^\n]+/)[0];const legacy=require('node:vm').runInNewContext('('+fn+')');
 for(const accept of [valid,q=>valid(q)&&q.x>0,()=>false])for(const count of [1,2,3,7,30,10000])a.equal(JSON.stringify([...selectedSymbols(p,count,accept)]),JSON.stringify(legacy(p.filter(accept),count)));
});
test('explicit scatter cap, missing/log-ineligible samples and complete line unaffected',()=>{
 const pts=Array.from({length:10003},(_,i)=>({x:i-2,y:i}));const style={display:'both',pointCount:4};const svg=renderCurve(pts,style,'#123456',x=>x>0?Math.log(x):NaN,id,false);a.match(svg,/data-point-symbols="4"/);a.equal((svg.match(/<circle /g)||[]).length,4);a.equal(svg.match(/<path d="([^"]+)"/)[1],renderCurve(pts,{display:'line'},'#123456',x=>x>0?Math.log(x):NaN,id,false).match(/<path d="([^"]+)"/)[1]);a.equal(pts.length,10003);for(const n of [0,1.5,10001,NaN,null,'3'])a.throws(()=>validateTraceStyle({pointCount:n}));
});
test('legacy count is per trace with global fallback, RF retains lines; unsupported limits rejected',()=>{
 a.deepEqual(migrateLegacyPointStyle({pointCount:3},{pointMode:'count',pointCount:7},true,()=>{}),{display:'points',symbol:'circle',pointSize:3,pointCount:3});a.equal(migrateLegacyPointStyle({},{pointMode:'count'},false,()=>{}).pointCount,20);a.equal(migrateLegacyPointStyle({},{pointMode:'count',pointCount:5},false,()=>{}).display,'both');a.throws(()=>migrateLegacyPointStyle({},{pointMode:'count',pointCount:10001},true,()=>{}));
});
test('actual V0.49 RF/XY fixture migrates count without changing samples and markers',async()=>{const raw=JSON.parse(fs.readFileSync('tests/fixtures/alpha23-v49-rf.json','utf8'));raw.settings.kind='scatter';raw.settings.pointMode='count';raw.settings.pointCount=1;const m=await migrateLegacy(raw,new TextEncoder().encode(JSON.stringify(raw)).buffer);const lookup=new Map(m.sources.map(s=>[s.id,parseSource(s.name,s.bytes)]));for(const q of m.plots){a.ok(q.traces.every(t=>t.pointCount===1));const curves=resolveCurves(q,id=>lookup.get(id));a.ok(curves.every(c=>c.points.length>=2));a.match(renderPlot(q,curves),/data-point-symbols="1"/);}});
test('Polar rings and angular geometry independent of data, label and grid switches',()=>{const s={...polarAppearanceDefaults(),rings:8,angleStep:45,gridColor:'#123456',axisColor:'#654321'};const svg=polarGrid(100,100,80,2,s,true);a.equal((svg.match(/data-polar-ring=/g)||[]).length,8);a.equal((svg.match(/data-polar-angle=/g)||[]).length,8);a.match(svg,/r="80" fill="none" stroke="#654321"/);a.match(svg,/>2<\/text>/);a.match(svg,/data-polar-angle="90" d="M100 100L100 20"/);a.doesNotMatch(polarGrid(100,100,80,2,{...s,labels:false},true),/<text/);a.equal((polarGrid(100,100,80,2,s,false).match(/data-polar-ring=/g)||[]).length,1);});
test('Polar template validates and strips unrelated settings; both project formats preserve style',async()=>{const s={...polarAppearanceDefaults(),rings:7,angleStep:60};a.deepEqual(decodePolarAppearanceTemplate(encodePolarAppearanceTemplate({...s,rfRadius:9})),s);for(const bad of [{rings:11},{angleStep:22},{labelColor:'bad'},{lineWidth:0},{labels:1}])a.throws(()=>validatePolarAppearance({...s,...bad}));a.throws(()=>decodePolarAppearanceTemplate(' '.repeat(16385)));const plot={id:'p',title:'Polar',kind:'polar',grid:'z',traces:[],markers:[],settings:{...defaults(),polarAppearance:s}};a.deepEqual((await unpackWorkspace(await packWorkspace([],[plot]))).plots,[plot]);a.deepEqual((await unpackProject(await packBinary([],[plot],null))).plots,[plot]);const c={id:'c',name:'S11',color:'#123456',points:[{x:.2,y:.3}]};const smith={...plot,kind:'smith'};a.equal(renderPlot(smith,[c]),renderPlot({...smith,settings:defaults()},[c]));});

test('every symbol draws, hollow and crossed ones are strokes, and an unknown one is refused',()=>{const {renderCurve:draw}=require('../../build/packages/chart/curve-render.js'),{POINT_SYMBOLS,validateTraceStyle}=require('../../build/packages/model/trace-style.js');const at=require('node:assert/strict'),pts=[{x:1,y:2},{x:3,y:4}],same=v=>v,seen=new Set();
 for(const symbol of POINT_SYMBOLS){const svg=draw(pts,{display:'points',symbol,pointSize:4},'#123456',same,same,false);at.match(svg,/data-point-symbols="2"/);at.doesNotMatch(svg,/NaN|undefined/);seen.add(svg);at.match(svg,symbol==='cross'||symbol==='plus'?/fill="none" stroke="#123456"/:/fill="#123456"/)}
 at.equal(seen.size,POINT_SYMBOLS.length);at.match(draw(pts,{display:'points',symbol:'down',hollow:true},'#123456',same,same,false),/fill="#ffffff" stroke="#123456"/);at.throws(()=>validateTraceStyle({symbol:'star'}));at.throws(()=>validateTraceStyle({hollow:1}))});
