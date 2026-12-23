const {test}=require('node:test'),a=require('node:assert/strict');
const {validateAspectRatio}=require('../../build/packages/model/plot-view');
const {chartGeometry}=require('../../build/packages/model/plot-geometry');
const {renderPlot}=require('../../build/packages/chart/multi');
const {viewport,changeView,zoomRange}=require('../../build/packages/chart/viewport');
const {defaults}=require('../../build/packages/model/plot');
const {packWorkspace,unpackWorkspace}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const {migrateLegacy}=require('../../build/packages/project/legacy');
const {svgExport}=require('../../build/apps/web/browser-export');
const {exportSize}=require('../../build/packages/chart/export');
const plot={id:'a',title:'S11',kind:'xy',grid:'zy',traces:[],markers:[]};
const curve={id:'t',name:'A',color:'#315d89',points:[{x:1,y:2},{x:2,y:4}]};
test('intrinsic ratio is bounded; automatic layout is unchanged',()=>{
 for(const x of [undefined,.8,1,1.5,2.5])validateAspectRatio(x);
 for(const x of [null,0,.79,2.51,'1',NaN,Infinity,{},-1])a.throws(()=>validateAspectRatio(x));
 a.equal(chartGeometry(plot,1,false).H,520);
 a.equal(chartGeometry({...plot,aspectRatio:2},1,false).H,450);
 a.equal(chartGeometry({...plot,aspectRatio:.8},1,false).H,1125);
 const settings=defaults();settings.legendStyle={background:'#ffffff',opacity:1,border:true,columns:1};
 const g=chartGeometry({...plot,aspectRatio:1,settings},10,false);a.equal(g.H,900);a.equal(g.layout.height,690);a.equal(g.legendY+g.lh,g.H-8);a.ok(g.legendY>g.layout.height-26);a.throws(()=>chartGeometry({...plot,aspectRatio:2.5,settings},10,false));
});
test('XY ratio shares pointer geometry and leaves engineering domains unchanged',()=>{
 const p={...plot,aspectRatio:2};const before=viewport(plot,[curve]),after=viewport(p,[curve]);a.deepEqual(before.x,after.x);a.deepEqual(before.left,after.left);a.equal(after.layout.height,420);a.match(renderPlot(p,[curve]),/viewBox="0 0 900 450"/);a.match(renderPlot(p,[curve]),/height="310"/);
 a.deepEqual(changeView(plot,[curve],r=>zoomRange(r,.5,.5)),changeView(p,[curve],r=>zoomRange(r,.5,.5)));
});
test('Smith and polar custom geometry uses equal radius, default geometry is preserved',()=>{
 for(const kind of ['smith','polar']){const p={...plot,kind,aspectRatio:2};const g=chartGeometry(p,1,false);a.equal(g.cx,450);a.equal(g.cy,205);a.equal(g.radius,152);const svg=renderPlot(p,[{...curve,points:[{x:0,y:0},{x:1,y:0}]}]);a.match(svg,/viewBox="0 0 900 450"/);a.doesNotMatch(svg,/NaN|Infinity|scale\([^)]*[, ]/);a.match(svg,/M450\.0000 205\.0000L602\.0000 205\.0000/);}
});
test('SVG explicit dimensions and PNG target use the same intrinsic geometry',()=>{
 const p={...plot,aspectRatio:1.5};const svg=svgExport(p,[curve]);a.match(svg,/viewBox="0 0 900 600" width="900" height="600"/);a.deepEqual(exportSize(900,600,1200,300),{width:1200,height:800,dpi:300});
});
test('aspect ratio roundtrip both formats, invalid ratio rejects',async()=>{
 const plots=[{...plot,aspectRatio:1.5}];a.deepEqual((await unpackWorkspace(await packWorkspace([],plots))).plots,plots);a.deepEqual((await unpackProject(await packBinary([],plots,null))).plots,plots);
 const j=await packWorkspace([],plots);j.plots[0].aspectRatio=0;await a.rejects(unpackWorkspace(j));
});
test('legacy ratio is preserved or explicitly rejected, no silent dropping',async()=>{
 const snapshot={format:'RF Studio Plot',version:1,mode:'xy',settings:{kind:'line'},stores:{xy:{curves:[],markers:[]},smith:{curves:[],markers:[]},polar:{curves:[],markers:[]}}};
 const raw={format:'RF Studio Multi Plot',version:2,layout:1,active:0,data:[],pages:[{name:'a',snapshot,extras:{ratio:1.25,lines:[],notes:[]}},{name:'b',snapshot,extras:{ratio:0,lines:[],notes:[]}}]};
 const bytes=new TextEncoder().encode(JSON.stringify(raw)).buffer;const out=await migrateLegacy(raw,bytes);a.equal(out.plots[0].aspectRatio,1.25);a.equal(out.plots[1].aspectRatio,undefined);raw.pages[0].extras.ratio=5;await a.rejects(migrateLegacy(raw,bytes));
});
