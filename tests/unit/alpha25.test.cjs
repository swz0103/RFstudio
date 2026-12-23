const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {smithGrid}=require('../../build/packages/chart/smith');
const {markerNumbers,appendMarker}=require('../../build/packages/model/marker');
const {migrateLegacy}=require('../../build/packages/project/legacy');
const {packWorkspace,unpackWorkspace}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {renderPlot}=require('../../build/packages/chart/multi');
const {rfDisplayRange,zoomRfRadius}=require('../../build/packages/model/rf-radius');
const {appearancePreset}=require('../../build/packages/model/appearance');
const {defaults}=require('../../build/packages/model/plot');
const fixture=()=>JSON.parse(fs.readFileSync('tests/fixtures/alpha23-v49-rf.json','utf8'));
const migrate=v=>migrateLegacy(v,new TextEncoder().encode(JSON.stringify(v)).buffer);
const pattern=/<text class="smith-tick-label smith-axis-label" data-grid-value="([\d.]+)" data-grid-sign="(-?1)"[^>]+transform="translate\(([-\d.]+) ([-\d.]+)\) rotate\(0\.00\)"[^>]*>([\d.]+)<\/text>/g;
test('Smith real-axis labels at exact normalized r/g intersections in Z, Y and mixed modes across radii',()=>{
 for(const mode of ['z','y','zy'])for(const R of [350,202,101,40.4,20.2,2,.202]){
  const cx=450,cy=255,svg=smithGrid(mode,cx,cy,R),labels=[...svg.matchAll(pattern)];
  a.ok(!/NaN|Infinity|undefined/.test(svg));if(R>=20)a.ok(labels.some(m=>m[1]==='1'),'centre 1 label missing');
  const seen=new Set();for(const [,r,s,x,y,t] of labels){a.equal(+s,mode==='y'?-1:1);a.equal(t,r);a.ok(Math.abs(+x-(cx+(+s)*R*(+r-1)/(+r+1)))<.00051);a.ok(Math.abs(+y-cy)>0);a.ok(!seen.has(r));seen.add(r);a.ok(svg.includes(`class="smith-axis-tick" d="M${x} ${cy.toFixed(3)}V`));}
 }
});
test('explicit and older implicit marker numbers cannot collide; new and migrated IDs remain stable',()=>{
 const m=[{traceId:'c',index:0,number:8},{traceId:'c',index:1},{traceId:'c',index:2,number:1}];a.deepEqual(markerNumbers(m),[8,2,1]);appendMarker(m,'c',3);a.deepEqual(markerNumbers(m),[8,2,1,9]);m.splice(0,1);a.deepEqual(markerNumbers(m),[2,1,9]);for(const number of [0,-1,.1,'5',Infinity,NaN])a.throws(()=>markerNumbers([{traceId:'c',index:0,number}]));a.throws(()=>markerNumbers([{number:2},{number:2}]));const before=JSON.stringify(m);a.throws(()=>appendMarker([{number:Number.MAX_SAFE_INTEGER}],'c',0));a.equal(JSON.stringify(m),before);
});
test('legacy active page maps to its active chart and original marker numbers persist in both containers',async()=>{
 const raw=fixture();raw.stores.smith.markers[0].id=12;raw.stores.polar.markers[0].id=7;const multi={format:'RF Studio Multi Plot',version:2,data:raw.data,pages:[{name:'first',snapshot:raw},{name:'second',snapshot:{...raw,mode:'polar'}}],active:1,layout:2};const out=await migrate(multi);a.equal(out.plotView,'legacy-2');a.equal(out.plots.find(p=>p.id===out.plotView).kind,'polar');a.equal(out.plots[0].markers[0].number,12);a.equal(out.plots.find(p=>p.id===out.plotView).markers[0].number,7);for(const obj of [await unpackWorkspace(await packWorkspace(out.sources,out.plots,out.plotView,out.overviewColumns)),await unpackProject(await packBinary(out.sources,out.plots,null,out.plotView,out.overviewColumns))]){a.equal(obj.plotView,'legacy-2');a.deepEqual(obj.plots,out.plots)}
 multi.active=2;await a.rejects(migrate(multi));multi.active=0;raw.stores.smith.markers.push({...raw.stores.smith.markers[0]});await a.rejects(migrate(multi));
});
const p={id:'p',title:'RF',kind:'smith',grid:'z',traces:[],markers:[]};
test('RF appearance separate from XY; hides grid but preserves circle; combined colours remain distinct',()=>{
 const a1={...appearancePreset('paper'),background:'#f0f3f6',axisColor:'#112233',gridColor:'#445566',textColor:'#334455',grid:false,title:false};const q={...p,settings:{...defaults(),rfAppearance:a1}};const svg=renderPlot(q,[]);a.match(svg,/fill="#f0f3f6"/);a.match(svg,/stroke="#112233"/);a.doesNotMatch(svg,/smith-tick-label|>RF<\/text>/);a.match(renderPlot({...q,kind:'polar'},[]),/stroke="#112233"/);a.doesNotMatch(renderPlot({...q,kind:'polar'},[]),/>30°<\/text>/);a.match(renderPlot({...q,kind:'xy'},[]),/>RF<\/text>/);const mixed=renderPlot({...q,grid:'zy',settings:{...q.settings,rfAppearance:{...a1,grid:true}}},[]);a.match(mixed,/#6386b1/);a.match(mixed,/#b77e72/);a.match(mixed,/#334455/);a.throws(()=>smithGrid('z',450,255,202,{...a1,gridColor:'" bad'}));
});
test('centered RF zoom shares auto range, respects hidden/gap samples and bounds',()=>{const curves=[{points:[{x:1.04,y:0},{x:NaN,y:4}]},{hidden:true,points:[{x:8,y:0}]}];a.equal(rfDisplayRange(curves),1.1);a.equal(rfDisplayRange(curves,2),2);a.equal(zoomRfRadius(1,.8,'smith'),1);a.equal(zoomRfRadius(1,.8,'polar'),.8);a.equal(zoomRfRadius(900,1.25,'smith'),1000);a.equal(zoomRfRadius(.001,.8,'polar'),.001);a.throws(()=>zoomRfRadius(1001,.8,'polar'));});
const {smithAppearanceDefaults,validateSmithAppearance}=require('../../build/packages/model/smith-appearance');
test('Smith dedicated density, palette, font and label switch with validated persistent settings',async()=>{
 const s={...smithAppearanceDefaults(),density:'basic',labelSize:15,gridColor:'#223344',labelColor:'#334455',zColor:'#112233',yColor:'#556677',lineWidth:1.2};
 const q={...p,grid:'zy',settings:{...defaults(),smithAppearance:s}};
 const base=renderPlot(p,[]),svg=renderPlot(q,[]);a.ok((svg.match(/<path d="M/g)||[]).length<(base.match(/<path d="M/g)||[]).length);a.match(svg,/stroke="#112233"/);a.match(svg,/stroke="#556677"/);a.match(svg,/fill="#334455"/);a.match(svg,/font-size="15"/);
 a.doesNotMatch(renderPlot({...q,settings:{...q.settings,smithAppearance:{...s,labels:false}}},[]),/smith-tick-label/);
 for(const field of [{labelSize:19},{lineWidth:0},{density:'bad'},{zColor:'" bad'},{labels:1}])a.throws(()=>validateSmithAppearance({...s,...field}));
 for(const obj of [await unpackWorkspace(await packWorkspace([],[q])),await unpackProject(await packBinary([],[q],null))])a.deepEqual(obj.plots,[q]);
});
test('legacy Smith-specific appearance migration preserves valid fields, warns on invalid fields',async()=>{
 const raw=fixture();Object.assign(raw.settings,{smithDensity:'basic',smithLabels:false,smithLabelSize:11.5,smithLabelColor:'#111111',smithGridColor:'#a0a0a0',smithZColor:'#123456',smithYColor:'#654321',smithGridWidth:1.2});const out=await migrate(raw);const cfg=out.plots[0].settings;a.equal(cfg.smithAppearance.density,'basic');a.equal(cfg.smithAppearance.labelSize,11.5);a.equal(cfg.smithAppearance.labels,false);a.equal(cfg.smithAppearance.zColor,'#123456');a.equal(cfg.smithAppearance.lineWidth,1.2);a.equal(cfg.rfAppearance.background,raw.settings.bg);raw.settings.smithGridWidth=4;const bad=await migrate(raw);a.equal(bad.plots[0].settings.smithAppearance.lineWidth,.65);a.ok(bad.warnings.some(w=>w.includes('smithGridWidth')));
});
