// Vector diagram (向量圖) engine: model, geometry, connector routing, editing, rendering, project persistence.
const {test}=require('node:test'),a=require('node:assert/strict');
const M=require('../build/packages/diagram/model');
const G=require('../build/packages/diagram/geometry');
const {routeOrthogonal,crosses,simplify}=require('../build/packages/diagram/route');
const E=require('../build/packages/diagram/edit');
const R=require('../build/packages/diagram/render');
const {SHAPES,SHAPE_TYPES}=require('../build/packages/diagram/shapes');
const {packBinary,unpackProject}=require('../build/packages/project/binary');
const {packWorkspace,packJsonProject,unpackWorkspace}=require('../build/packages/project/workspace');
const {snapshotManifest,restoreSnapshot}=require('../build/packages/project/snapshot');

function sample(){
 const d=M.blankDiagram('d1','RF 前端');
 const amp=M.createShape(d,'amplifier',200,200);d.shapes.push(amp);
 const mix=M.createShape(d,'mixer',400,300);d.shapes.push(mix);
 d.connectors.push(M.createConnector(d,{shape:amp.id,point:1},{shape:mix.id,point:3}));
 return d;
}
const orthogonal=p=>p.slice(1).every((q,i)=>q.x===p[i].x||q.y===p[i].y);

test('catalog: every stencil shape has a valid size, drawing and connection points',()=>{
 a.ok(SHAPE_TYPES.length>=16);
 for(const t of SHAPE_TYPES){const s=SHAPES[t];a.ok(s.w>0&&s.h>0,t);a.ok(s.points.length>=1,t);for(const p of s.points){a.ok(p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1,t);a.ok(['up','down','left','right'].includes(p.dir))}
  a.match(s.draw(s.w,s.h,{fill:'#ffffff',stroke:'#000000',strokeWidth:1}),/^<(rect|path|ellipse)/,t)}
 for(const t of ['amplifier','filter','mixer','attenuator','antenna','switch','coupler','splitter','oscillator','port','ground','rect','rounded','ellipse','text','arrow'])a.ok(SHAPE_TYPES.includes(t),t);
});
test('ids: nextId picks the smallest free id across shapes and connectors',()=>{
 const d=sample();a.equal(d.shapes[0].id,'s1');a.equal(d.shapes[1].id,'s2');a.equal(d.connectors[0].id,'c1');
 d.shapes[0].id='s3';a.equal(M.nextId(d,'s'),'s1');
});
test('geometry: rotation keeps the centre, swaps bounds and rotates connection points and directions',()=>{
 const d=M.blankDiagram(),s={...M.createShape(d,'amplifier',100,100),w:60,h:40};s.x=70;s.y=80;
 a.deepEqual(G.bounds(s),{x:70,y:80,w:60,h:40});
 a.deepEqual(G.anchor(s,1),{x:130,y:100,dir:'right'});
 s.rotation=90;a.deepEqual(G.bounds(s),{x:80,y:70,w:40,h:60});
 a.deepEqual(G.anchor(s,1),{x:100,y:130,dir:'down'});
 a.deepEqual(G.anchor(s,0),{x:100,y:70,dir:'up'});
 s.rotation=180;a.deepEqual(G.anchor(s,1),{x:70,y:100,dir:'left'});
 s.rotation=270;a.deepEqual(G.anchor(s,1),{x:100,y:70,dir:'up'});
 s.rotation=90;G.setBounds(s,{x:0,y:0,w:20,h:100});a.deepEqual(G.bounds(s),{x:0,y:0,w:20,h:100});a.equal(s.w,100);a.equal(s.h,20);
 a.equal(G.rotateDir('left',90),'up');a.equal(G.rotateDir('up',-90),'left');
});
test('geometry: resize handles keep the opposite edge, enforce a minimum, and snap',()=>{
 const r={x:10,y:10,w:100,h:50};
 a.deepEqual(G.resizeRect(r,'se',20,10),{x:10,y:10,w:120,h:60});
 a.deepEqual(G.resizeRect(r,'nw',-10,-10),{x:0,y:0,w:110,h:60});
 a.deepEqual(G.resizeRect(r,'w',500,0,4),{x:106,y:10,w:4,h:50});
 a.deepEqual(G.resizeRect(r,'e',13,0,4,10),{x:10,y:10,w:110,h:50});
 a.deepEqual(G.resizeRect(r,'n',0,3),{x:10,y:13,w:100,h:47});
 a.equal(G.snap(14,10),10);a.equal(G.snap(15,10),20);a.equal(G.snap(7.3,0),7.3);
});
test('geometry: hit tests for shapes, connection points and connectors',()=>{
 const d=sample(),[amp,mix]=d.shapes;
 a.equal(G.shapeAt(d,{x:200,y:200}).id,amp.id);a.equal(G.shapeAt(d,{x:5,y:5}),undefined);
 const near=G.nearestAnchor(d,{x:232,y:201},5);a.deepEqual(near.end,{shape:amp.id,point:1});
 a.equal(G.nearestAnchor(d,{x:232,y:201},5,mix.id),undefined);
 const path=G.connectorPath(d,d.connectors[0]),m=G.midpoint(path);
 a.equal(G.connectorAt(d,m,3).id,'c1');
 a.deepEqual(G.normalizeRect({x:5,y:9},{x:1,y:2}),{x:1,y:2,w:4,h:7});
 a.ok(G.contains({x:0,y:0,w:10,h:10},{x:1,y:1,w:2,h:2}));
});
test('routing: orthogonal, starts and ends on the connection points, leaves along each direction',()=>{
 const cases=[
  [{x:100,y:100,dir:'right'},{x:300,y:200,dir:'left'}],
  [{x:100,y:100,dir:'right'},{x:50,y:300,dir:'left'}],
  [{x:100,y:100,dir:'down'},{x:300,y:300,dir:'up'}],
  [{x:100,y:100,dir:'up'},{x:300,y:300,dir:'up'}],
  [{x:100,y:100,dir:'right'},{x:300,y:100,dir:'left'}],
 ];
 for(const [s,e] of cases){
  const ra={x:s.x-40,y:s.y-20,w:40,h:40},rb={x:e.x,y:e.y-20,w:40,h:40};
  const p=routeOrthogonal(s,e,ra,rb);
  a.ok(orthogonal(p),JSON.stringify(p));
  a.deepEqual(p[0],{x:s.x,y:s.y});a.deepEqual(p[p.length-1],{x:e.x,y:e.y});
  const v=G.DIR_VECTOR[s.dir];a.ok((p[1].x-p[0].x)*v.x+(p[1].y-p[0].y)*v.y>0,'leaves along its direction');
  const w=G.DIR_VECTOR[e.dir];a.ok((p[p.length-2].x-e.x)*w.x+(p[p.length-2].y-e.y)*w.y>0,'arrives along its direction');
 }
 // Facing ports on the same row become one straight segment.
 a.deepEqual(routeOrthogonal({x:100,y:100,dir:'right'},{x:300,y:100,dir:'left'},{x:60,y:80,w:40,h:40},{x:300,y:80,w:40,h:40}),[{x:100,y:100},{x:300,y:100}]);
});
test('routing: the middle of the route goes around both shapes',()=>{
 const ra={x:0,y:0,w:100,h:100},rb={x:300,y:0,w:100,h:100};
 // Output on the left side of A to the right side of B: must wrap around, not cut through.
 const p=routeOrthogonal({x:0,y:50,dir:'left'},{x:400,y:50,dir:'right'},ra,rb);
 a.ok(orthogonal(p));
 for(let i=2;i<p.length-1;i++)for(const r of [ra,rb])a.equal(crosses(p[i-1],p[i],r),false,JSON.stringify(p));
 a.deepEqual(simplify([{x:0,y:0},{x:0,y:0},{x:5,y:0},{x:9,y:0},{x:9,y:4}]),[{x:0,y:0},{x:9,y:0},{x:9,y:4}]);
});
test('connector follows its shapes when they move or rotate',()=>{
 const d=sample(),before=G.connectorPath(d,d.connectors[0]);
 E.moveShapes(d,new Set(['s2']),40,-60);
 const after=G.connectorPath(d,d.connectors[0]);
 a.deepEqual(after[after.length-1],{x:G.anchor(d.shapes[1],3).x,y:G.anchor(d.shapes[1],3).y});
 a.notDeepEqual(after,before);a.ok(orthogonal(after));
 E.rotateShapes(d,new Set(['s1']),90);a.equal(d.shapes[0].rotation,90);
 const rotated=G.connectorPath(d,d.connectors[0]);a.deepEqual(rotated[0],{x:200,y:230});a.ok(orthogonal(rotated));
 E.rotateShapes(d,new Set(['s1']),-180);a.equal(d.shapes[0].rotation,270);
});
test('editing: delete cascades to glued connectors; copy/paste remaps ids and keeps internal connectors',()=>{
 const d=sample();
 const clip=E.copyItems(d,new Set(['s1','s2']));
 const ids=E.pasteItems(d,clip,20,20);a.deepEqual(ids,['s3','s4','c2']);
 a.deepEqual(d.connectors[1].from,{shape:'s3',point:1});a.equal(d.shapes[2].x,d.shapes[0].x+20);
 const partial=E.copyItems(d,new Set(['s1']));a.equal(partial.connectors.length,0);
 a.equal(E.deleteItems(d,new Set(['s1'])),2);a.deepEqual(d.connectors.map(c=>c.id),['c2']);
 a.equal(E.deleteItems(d,new Set(['c2'])),1);a.equal(d.shapes.length,3);
 clip.shapes[0].text='changed';a.notEqual(d.shapes[1].text,'changed');
});
test('editing: z-order, align and distribute',()=>{
 const d=M.blankDiagram();for(const [x,y] of [[100,100],[300,160],[200,400]])d.shapes.push(M.createShape(d,'rect',x,y));
 E.reorder(d,new Set(['s1']),'front');a.deepEqual(d.shapes.map(s=>s.id),['s2','s3','s1']);
 E.reorder(d,new Set(['s1']),'back');a.deepEqual(d.shapes.map(s=>s.id),['s1','s2','s3']);
 const all=new Set(['s1','s2','s3']);
 E.alignShapes(d,all,'top');a.ok(d.shapes.every(s=>s.y===65));
 E.distributeShapes(d,all,'x');const xs=d.shapes.map(s=>s.x).sort((p,q)=>p-q);a.equal(xs[1]-xs[0],xs[2]-xs[1]);
 E.alignShapes(d,all,'center');a.equal(new Set(d.shapes.map(s=>s.x+s.w/2)).size,1);
});
test('render: SVG export is standalone, escapes text and draws every shape and connector',()=>{
 const d=sample();d.shapes[0].text='<LNA & "1">\n第二行';d.connectors[0].text='RF';d.connectors[0].arrow='both';d.connectors[0].dashed=true;
 const svg=R.diagramSvg(d);
 a.match(svg,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1123 794" width="1123" height="794">/);
 a.match(svg,/&lt;LNA &amp; &quot;1&quot;&gt;/);a.doesNotMatch(svg,/<LNA/);a.match(svg,/第二行/);
 a.equal((svg.match(/data-shape=/g)||[]).length,2);a.equal((svg.match(/data-connector=/g)||[]).length,1);
 a.match(svg,/stroke-dasharray/);
 for(const t of SHAPE_TYPES)a.match(R.stencilIcon(t),/^<svg viewBox="0 0 34 34"/);
});
test('validation: strict, with clear errors; blank default saves nothing',()=>{
 const good=[sample()];a.deepEqual(M.validateDiagrams(good),good);
 a.deepEqual(M.diagramsField([M.blankDiagram()]),{});a.deepEqual(M.diagramsField(undefined),{});
 a.deepEqual(M.diagramsField(good),{diagrams:good});
 a.deepEqual(M.readDiagramsField({plots:[]}),{});
 const bad=(mutate,re)=>{const v=structuredClone(good);mutate(v);a.throws(()=>M.validateDiagrams(v),re)};
 bad(v=>{v[0].shapes[0].type='laser'},/不支援的圖形類型/);
 bad(v=>{v[0].shapes[0].x=NaN},/X 座標數值無效/);
 bad(v=>{v[0].shapes[0].rotation=45},/旋轉/);
 bad(v=>{v[0].shapes[0].fill='red'},/顏色/);
 bad(v=>{v[0].shapes[0].extra=1},/未知欄位「extra」/);
 bad(v=>{delete v[0].shapes[0].text},/缺少欄位「text」/);
 bad(v=>{v[0].shapes[1].id='s1'},/識別碼重複/);
 bad(v=>{v[0].connectors[0].id='s1'},/識別碼重複/);
 bad(v=>{v[0].connectors[0].to.shape='nope'},/不存在的圖形/);
 bad(v=>{v[0].connectors[0].from.point=9},/連接點無效/);
 bad(v=>{v[0].connectors[0].arrow='left'},/箭頭/);
 bad(v=>{v[0].name=''},/頁面名稱/);
 bad(v=>{v[0].shapes[0].text='a\u0000b'},/文字無效/);
 bad(v=>{v.push(structuredClone(v[0]))},/頁面識別碼重複/);
 a.throws(()=>M.validateDiagrams({}),/頁面清單無效/);
 a.throws(()=>M.readDiagramsField({diagrams:'x'}),/向量圖格式錯誤/);
 // Multi-line text is allowed, other control characters are not.
 const ok=structuredClone(good);ok[0].shapes[0].text='a\nb';a.doesNotThrow(()=>M.validateDiagrams(ok));
});
test('project: binary, JSON and autosave snapshot round-trip diagrams exactly; old projects unchanged',async()=>{
 const diagrams=[sample(),{...M.blankDiagram('p2','頁面-2'),width:794,height:1123}];
 const b=await packBinary([],[],null,undefined,undefined,diagrams);
 a.deepEqual(await unpackProject(b),{sources:[],view:null,plots:[],diagrams});
 const json=await packJsonProject([],[],null,undefined,undefined,diagrams);
 a.deepEqual(await unpackProject(json),{sources:[],view:null,plots:[],diagrams});
 const manifest=snapshotManifest([],[],null,undefined,undefined,diagrams);
 a.deepEqual(manifest.diagrams,diagrams);
 a.deepEqual(await restoreSnapshot(JSON.parse(JSON.stringify(manifest)),()=>undefined),{sources:[],view:null,plots:[],diagrams});
 // Without diagrams (or only the untouched default page) the files are identical to before.
 const plain=await packBinary([],[],null),blank=await packBinary([],[],null,undefined,undefined,[M.blankDiagram()]);
 a.deepEqual(new Uint8Array(await blank.arrayBuffer()),new Uint8Array(await plain.arrayBuffer()));
 a.deepEqual(await unpackProject(plain),{sources:[],view:null,plots:[]});
 a.equal('diagrams' in snapshotManifest([],[],null),false);
 a.equal('diagrams' in await packWorkspace([],[]),false);
 // Invalid diagram data is rejected with a clear error everywhere.
 const broken={...await packWorkspace([],[]),view:null,diagrams:[{...sample(),grid:-1}]};
 await a.rejects(unpackWorkspace(broken),/向量圖格式錯誤：格線間距數值無效/);
 await a.rejects(unpackProject(new Blob([JSON.stringify(broken)])),/向量圖格式錯誤/);
 await a.rejects(restoreSnapshot({...JSON.parse(JSON.stringify(manifest)),diagrams:[{bad:1}]},()=>undefined),/向量圖格式錯誤/);
 await a.rejects(packBinary([],[],null,undefined,undefined,[{...sample(),shapes:[{}]}]),/向量圖格式錯誤/);
});
test('render: schematic labels move beside the symbol when a lead leaves from the bottom',()=>{
 const d=sample(),mix=d.shapes[1];
 const under=R.labelBox(mix,d);a.equal(under.side,false);a.ok(under.y>=G.bounds(mix).y+G.bounds(mix).h);
 const lo=M.createShape(d,'oscillator',400,450);d.shapes.push(lo);d.connectors.push(M.createConnector(d,{shape:lo.id,point:0},{shape:mix.id,point:2}));
 const side=R.labelBox(mix,d);a.equal(side.side,true);a.ok(side.x>=G.bounds(mix).x+G.bounds(mix).w);
 a.match(R.diagramSvg(d),/text-anchor="start"/);
 a.equal(R.labelBox(d.shapes[0]).below,true);a.equal(R.labelBox(M.createShape(d,'rect',0,0)).below,false);
});
