const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {rfMarkerDetails,nearestRfFrequency}=require('../../build/packages/app/rf-marker');
const {validateRfRadius}=require('../../build/packages/model/rf-radius');
const {renderPlot}=require('../../build/packages/chart/multi');
const {defaults}=require('../../build/packages/model/plot');
const {packWorkspace,unpackWorkspace}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {migrateLegacy}=require('../../build/packages/project/legacy');
const {decodeLegacyAppearanceTemplate}=require('../../build/packages/model/appearance');
const {resolveCurves}=require('../../build/packages/app/resolve-plot');
const {parseSource}=require('../../build/packages/parsers/dispatch');
const {migrateLegacyPointStyle}=require('../../build/packages/project/legacy-style');
const fixture=()=>JSON.parse(fs.readFileSync('tests/fixtures/alpha23-v49-rf.json','utf8'));
const migrate=v=>migrateLegacy(v,new TextEncoder().encode(JSON.stringify(v)).buffer);
const near=(x,y)=>a.ok(Math.abs(x-y)<1e-10*Math.max(1,Math.abs(y)),`${x} != ${y}`);
test('RF marker: independent complex impedance formula, sample frequency and port identity',()=>{
 const n=parseTouchstone('a.s2p','# Hz S RI R 75\n1000000000 .2 .3 .7 -.4 .05 .02 -.3 .1\n2000000000 0 0 .1 .2 .3 .4 1 0');
 for(const [i,j] of [[0,0],[1,1],[1,0],[0,1]]){const d=rfMarkerDetails(n,i,j,0);a.equal(d.frequencyHz,1e9);near(d.magnitude,Math.sqrt(d.re*d.re+d.im*d.im));near(d.db,10*Math.log10(d.re*d.re+d.im*d.im));near(d.phaseDeg,Math.atan2(d.im,d.re)*180/Math.PI);if(i===j){const den=(1-d.re)**2+d.im**2;near(d.impedance.re,75*(1-d.re*d.re-d.im*d.im)/den);near(d.impedance.im,150*d.im/den);a.equal(d.z0,75)}else{a.equal(d.impedanceStatus,'not-reflection');a.equal(d.impedance,null);a.equal(d.z0,null)}}
 a.equal(rfMarkerDetails(n,1,0,0).re,.7);a.equal(rfMarkerDetails(n,0,1,0).re,.05);
});
test('RF marker singularities, matched and active reflection, masked points and bounds',()=>{
 const n=parseTouchstone('a.s1p','# Hz S RI R 50\n1 1 0\n2 -1 0\n3 0 0\n4 2 0\n5 .999999999999 0\n6 1e308 1e308');
 a.equal(rfMarkerDetails(n,0,0,0).impedanceStatus,'open');a.deepEqual(rfMarkerDetails(n,0,0,1).impedance,{re:0,im:0});const matched=rfMarkerDetails(n,0,0,2);a.equal(matched.db,null);a.equal(matched.phaseDeg,null);a.equal(matched.impedance.re,50);near(rfMarkerDetails(n,0,0,3).impedance.re,-150);a.ok(rfMarkerDetails(n,0,0,4).impedance.re>1e13);a.ok(Number.isFinite(rfMarkerDetails(n,0,0,5).db));n.mask[1]=0;a.throws(()=>rfMarkerDetails(n,0,0,1));for(const k of [-1,.5,6])a.throws(()=>rfMarkerDetails(n,0,0,k));
});
test('nearest valid RF frequency: deterministic tie, missing sample and actual frequency',()=>{const n=parseTouchstone('a.s1p','# Hz S RI\n1 .2 0\n2 .3 0\n3 .4 0');a.equal(nearestRfFrequency(n,0,0,1.5),0);n.mask[0]=0;a.equal(nearestRfFrequency(n,0,0,1.5),1);n.mask.fill(0);a.equal(nearestRfFrequency(n,0,0,2),-1);a.throws(()=>nearestRfFrequency(n,0,0,NaN));a.throws(()=>nearestRfFrequency(n,1,0,1))});
const plot={id:'p',title:'RF',kind:'smith',grid:'zy',traces:[],markers:[]};
const curve={id:'c',name:'S11',color:'#123456',points:[{x:0,y:0},{x:1,y:0},{x:3,y:0}]};
test('manual radius scales S-plane, clips the curve and suppresses only out-of-view marker drawing',()=>{const p={...plot,settings:{...defaults(),rfRadius:2},markers:[{traceId:'c',index:0},{traceId:'c',index:2}]};const before=JSON.stringify(curve);const svg=renderPlot(p,[curve]);a.match(svg,/id="rf-limit-p"/);a.match(svg,/clip-path="url\(#rf-limit-p\)"/);a.match(svg,/M450\.0000 255\.0000L551\.0000 255\.0000L753\.0000 255\.0000/);a.match(svg,/>M1<\/text>/);a.doesNotMatch(svg,/>M2<\/text>/);a.equal(p.markers.length,2);a.equal(JSON.stringify(curve),before);a.doesNotMatch(renderPlot({...plot,kind:'polar',settings:{...defaults(),rfRadius:.5}},[curve]),/NaN|Infinity/)});
test('radius bounds and persistence in both containers',async()=>{for(const r of [0,-1,Infinity,NaN,1001,'2',null])a.throws(()=>validateRfRadius(r));a.throws(()=>validateRfRadius(.5,'smith'));validateRfRadius(.5,'polar');const p={...plot,settings:{...defaults(),rfRadius:2}};a.deepEqual((await unpackWorkspace(await packWorkspace([],[p]))).plots,[p]);a.deepEqual((await unpackProject(await packBinary([],[p],null))).plots,[p]);await a.rejects(packWorkspace([],[{...p,settings:{...p.settings,rfRadius:.5}}]));});
test('legacy radius, XY appearance, legend and supported scatter conversion',async()=>{const raw=fixture();raw.settings.rfRadius=.5;raw.settings.kind='scatter';raw.settings.pointMode='all';raw.settings.pointShape='diamond';raw.settings.pointSize=5;raw.settings.legendColumns=2;const m=await migrate(raw);a.equal(m.plots[0].settings.rfRadius,1);a.equal(m.plots[2].settings.rfRadius,.5);a.equal(m.plots[1].settings.appearance.textColor,raw.settings.textColor);a.equal(m.plots[1].settings.legendStyle.columns,2);a.equal(m.plots[1].traces[0].display,'points');a.equal(m.plots[0].traces[0].display,'both');const lookup=new Map(m.sources.map(s=>[s.id,parseSource(s.name,s.bytes)]));a.match(renderPlot(m.plots[1],resolveCurves(m.plots[1],id=>lookup.get(id))),/data-point-symbols="2"/);raw.settings.pointMode='count';raw.settings.pointCount=10001;await a.rejects(migrate(raw));});
test('legacy appearance template allowlist, partial conversion and unsafe values',()=>{const raw={format:'RF Studio Style',settings:fixture().settings};const s=decodeLegacyAppearanceTemplate(JSON.stringify(raw));a.equal(s.font,'sans');a.equal(s.fontSize,12);a.equal(s.background,'#ffffff');a.equal(s.grid,true);a.equal(s.title,true);raw.settings.fontFamily='Times New Roman';a.equal(decodeLegacyAppearanceTemplate(JSON.stringify(raw)).font,'serif');raw.settings.bg='" onload="x';a.throws(()=>decodeLegacyAppearanceTemplate(JSON.stringify(raw)));a.throws(()=>decodeLegacyAppearanceTemplate(JSON.stringify({format:'RF Studio Style',settings:{}})));});
test('unsupported legacy line symbol settings produce a warning, scatter refuses lossy conversion',()=>{const warnings=[];a.deepEqual(migrateLegacyPointStyle({}, {pointMode:'count',pointCount:10001},false,v=>warnings.push(v)),{});a.equal(warnings.length,1);a.throws(()=>migrateLegacyPointStyle({}, {pointMode:'count',pointCount:10001},true,()=>{}));a.throws(()=>migrateLegacyPointStyle({}, {pointMode:'all',pointShape:'triangle'},true,()=>{}));});

test('legacy scatter forces symbols on RF line plots as in V0.49 visibleSymbols',()=>{a.deepEqual(migrateLegacyPointStyle({}, {kind:'scatter',pointMode:'off',pointSize:4,pointShape:'square'},false,()=>{}),{display:'both',symbol:'square',pointSize:4})});
test('RF marker chooses the reflected port reference and not a different port',()=>{const n=parseTouchstone('a.s2p','# Hz S RI R 50\n1 0 0 .4 .2 .3 -.1 0 0');const mixed={...n,z0:[{re:50,im:0},{re:75,im:0}]};a.equal(rfMarkerDetails(mixed,0,0,0).impedance.re,50);a.equal(rfMarkerDetails(mixed,1,1,0).impedance.re,75);a.equal(rfMarkerDetails(mixed,1,0,0).impedanceStatus,'not-reflection');});
