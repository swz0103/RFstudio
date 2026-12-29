const test=require('node:test'),a=require('node:assert/strict');
const D=require('../../build/packages/rf-visio/drawing'),{writeVsdx}=require('../../build/packages/rf-visio/vsdx-write'),{parseVsdx}=require('../../build/packages/rf-visio/vsdx'),{autoWire,newShape}=require('../../build/packages/rf-visio/join'),{catalog}=require('../../build/packages/rf-visio/symbols'),{layWire,refreshSmart,moveWirePiece}=require('../../build/packages/rf-visio/smart-route');
const {bookOf,parseDrawingBook,backdropOf,sheetsOf}=require('../../build/packages/rf-visio/book'),{titleBlock,titleValues,writeTitle}=require('../../build/packages/rf-visio/title-block'),{exportSvg,wireTextPlace}=require('../../build/packages/rf-visio/svg'),{parseDrawing}=require('../../build/packages/rf-visio/editor'),{readZip}=require('../../build/packages/format/zip-read'),{parseXml}=require('../../build/packages/format/xml'),{hitWire}=require('../../build/packages/rf-visio/interaction');
const style={stroke:'#1f5fa8',strokeWidth:2,lineType:'dash',fill:'#ffeecc',opacity:1,fontSize:14,textColor:'#aa0000',fontFamily:'arial',textAlign:'center'},near=(x,y,e=.06)=>a.ok(Math.abs(x-y)<=e,`${x} is not ${y}`),buffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length),read=b=>parseVsdx(buffer(b));
const two=(gap=300,drop=80)=>{let d=D.emptyDrawing();for(const [id,x,y] of [['a',100,100],['b',100+gap,100+drop]])d=D.addShape(d,{id,kind:'block',x,y,width:96,height:64,label:id.toUpperCase(),ports:[{id:'l',x:0,y:.5},{id:'r',x:1,y:.5}],style});return d};
const joined=(path,gap,drop)=>{const d=two(gap,drop);return D.connect(d,layWire(d,{id:'w',from:{shapeId:'a',portId:'r'},to:{shapeId:'b',portId:'l'},style:{stroke:'#008844',strokeWidth:2,lineType:'solid',opacity:1,startArrow:false,endArrow:true},label:'IF 70 MHz'},path))};

test('straight and curved wires run between their ports, follow the parts and are found by the pointer',()=>{
 let d=joined('straight'),w=d.connectors[0];a.deepEqual(D.wirePoints(d,w),[{x:196,y:132},{x:400,y:212}]);a.equal(hitWire(d,{x:298,y:172},2),'w');a.equal(w.bends,undefined);
 let e=refreshSmart(d,{...d,shapes:d.shapes.map(s=>s.id==='b'?{...s,y:s.y+50}:s)});a.deepEqual(D.wirePoints(e,e.connectors[0]).at(-1),{x:400,y:262});a.equal(e.connectors[0].path,'straight');a.throws(()=>moveWirePiece(d,'w',1,{x:0,y:5}));
 d=joined('curved');w=d.connectors[0];const p=D.wirePoints(d,w),c=D.wireCurve(d,w);a.equal(c.c[0].y,132,'it leaves its port level');a.equal(c.c[1].y,212);a.ok(p.length>10);a.equal(hitWire(d,p[12],1),'w');near(wireTextPlace(d,w).x,298,1);
 const bent={...d,connectors:[{...w,bends:[{x:250,y:20},{x:350,y:300}]}]};e=refreshSmart(bent,{...bent,shapes:bent.shapes.map(s=>s.id==='b'?{...s,x:s.x+30,y:s.y+10}:s)});a.deepEqual(e.connectors[0].bends,[{x:250,y:20},{x:380,y:310}],'a control point moves with its end');
 a.deepEqual(parseDrawing(JSON.stringify(e)),e);a.equal(layWire(e,e.connectors[0],'').path,undefined);a.ok(layWire(e,e.connectors[0],'').bends);a.match(exportSvg(e,{x:0,y:0,width:900,height:600}),/data-wire="w"[^>]*><path d="M196 132C/);
 for(const bad of [{path:'wavy'},{path:'straight',bends:[{x:1,y:1}]},{path:'curved',bends:[{x:1,y:1}]},{path:'curved',autoRouteClearance:10}])a.throws(()=>parseDrawing(JSON.stringify({...d,connectors:[{...w,bends:undefined,...bad}]})));
 const page=D.setPage(two(),{wires:'curved'});a.equal(autoWire(page,'w',{shapeId:'a',portId:'r'},{shapeId:'b',portId:'l'}).connectors[0].path,'curved','new wires take the kind of the page');a.throws(()=>D.setPage(page,{wires:'x'}));
});
test('a background is shared, fills in the page and is refused when damaged',()=>{
 const back={id:'g',name:'背景',drawing:titleBlock(undefined,{company:'ACME',date:'2026-01-02'})},pages=[{id:'1',name:'接收機',drawing:two(),background:'g'},{id:'2',name:'發射機',drawing:two(),background:'g'},back],b=bookOf(pages,'1');a.equal(b.version,3);a.deepEqual(parseDrawingBook(JSON.stringify(b)),b);
 a.deepEqual(sheetsOf(pages).map(p=>p.id),['1','2']);const text=i=>backdropOf(pages,pages[i]).shapes.map(s=>s.label);a.ok(text(0).includes('接收機')&&text(0).includes('1 / 2')&&text(0).includes('ACME'));a.ok(text(1).includes('發射機')&&text(1).includes('2 / 2'));a.equal(backdropOf(pages,pages[0]),backdropOf(pages,pages[0]));a.equal(backdropOf(pages,back),undefined);
 a.deepEqual(titleValues(back.drawing),{company:'ACME',title:'{頁名}',number:'',revision:'A',date:'2026-01-02'});a.equal(titleValues(writeTitle(back.drawing,'number','RF-001')).number,'RF-001');a.equal(titleValues(two()),undefined);a.throws(()=>writeTitle(two(),'title','x'));
 for(const bad of [p=>p.background='nowhere',p=>p.background='1',p=>p.background=5]){const v=JSON.parse(JSON.stringify(b));bad(v.pages[0]);a.throws(()=>parseDrawingBook(JSON.stringify(v)))}const chain=JSON.parse(JSON.stringify(b));chain.pages[2].background='1';a.throws(()=>parseDrawingBook(JSON.stringify(chain)));
 for(const paper of [undefined,{width:794,height:1123},{width:300,height:200}])for(const s of titleBlock(paper,{}).shapes)a.ok(s.x>=0&&s.x+s.width<=(paper?.width??1123)+1);
});
test('what is written for Visio reads back in the same place, wired as before',async()=>{
 for(const path of [undefined,'straight','curved'])for(const [gap,drop] of [[300,80],[300,0],[300,-90]]){
  const d=joined(path,gap,drop),{pages:[{drawing:r}]}=await read(writeVsdx([{id:'p',name:'頁',drawing:d}]).bytes);a.equal(r.shapes.length,2);
  for(const [i,s] of d.shapes.entries()){const q=r.shapes[i];for(const k of ['x','y','width','height'])near(q[k],s[k]);a.equal(q.label,s.label);a.equal(q.style.fill,'#ffeecc');a.equal(q.style.lineType,'dash');a.equal(q.style.textColor,'#aa0000');a.equal(q.style.fontFamily,'arial');near(q.style.fontSize,14)}
  a.equal(r.connectors.length,1);const w=r.connectors[0],p=D.wirePoints(d,d.connectors[0]),q=D.wirePoints(r,w);a.equal(w.label,'IF 70 MHz');a.ok(w.style.endArrow);if(path&&(path==='curved'||drop))a.equal(w.path,path);a.equal(p.length,q.length);p.forEach((v,i)=>{near(v.x,q[i].x);near(v.y,q[i].y)});
 }
});
test('every part of the library, groups, pictures and backgrounds go into a sound file',async()=>{
 let d=D.emptyDrawing(),n=0;for(const kind of Object.keys(catalog)){const s=newShape('k'+n,kind,{x:80+n%14*120,y:80+Math.floor(n/14)*130},style);d=D.addShape(d,kind==='image'?{...s,image:'data:image/png;base64,iVBORw0KGgo='}:{...s,label:'S_{21} & <'+n+'>',...(n%3?{}:{rotation:90}),...(n%4?{}:{flipX:true})});n++}
 d=D.groupShapes(d,['k0','k1'],'g1');d=D.groupShapes(d,['k0','k2'],'g2');const pages=[{id:'1',name:'同名',drawing:d,background:'b'},{id:'2',name:'同名',drawing:two(),background:'b'},{id:'b',name:'底',drawing:titleBlock(undefined,{company:'A'})}],{bytes,notes}=writeVsdx(pages);a.deepEqual(notes,[]);
 const files=await readZip(buffer(bytes),()=>true),text=f=>new TextDecoder().decode(files.get(f));for(const f of files.keys())if(/\.(xml|rels)$/.test(f))parseXml(text(f));a.ok(files.has('visio/media/image1.png'));
 const page=text('visio/pages/page1.xml'),ids=[...page.matchAll(/<Shape ID="(\d+)"/g)].map(m=>m[1]);a.equal(new Set(ids).size,ids.length);a.doesNotMatch(page,/NaN|Infinity|undefined/);const list=text('visio/pages/pages.xml');a.match(list,/Name="同名"/);a.match(list,/Name="同名 2"/);a.match(list,/ID="0"[^>]*BackPage="2"/);a.match(list,/ID="2"[^>]*Background="1"/);
 const back=await read(bytes);a.equal(back.pages.length,3);a.equal(back.pages[0].background,back.pages[2].id);a.ok(back.pages[2].drawing.shapes.some(s=>s.label==='{頁次} / {總頁數}'));a.deepEqual(back.notes,[]);
 const one=writeVsdx(pages,'2'),r=await read(one.bytes);a.equal(r.pages.length,2);a.throws(()=>writeVsdx([]));a.deepEqual(writeVsdx([{id:'1',name:'x',drawing:{...two(),shapes:[...two().shapes,{...newShape('i','image',{x:9,y:9},style),image:'data:image/webp;base64,AAAA'}]}}]).notes.length,1);
});

test('the letters inside a symbol can be changed, are kept in the project and go to Visio',async()=>{
 const {marksOf}=require('../../build/packages/rf-visio/svg'),lna=newShape('q','lna',{x:100,y:100},style),pa=newShape('g','ganpa',{x:300,y:100},style);let d=D.addShape(D.addShape(D.emptyDrawing(),lna),pa);
 a.deepEqual(marksOf(lna).map(m=>m.text),['LNA']);d=D.markShape(d,'q','LNA-12');const own=marksOf(lna)[0],now=marksOf(d.shapes[0])[0];a.equal(now.text,'LNA-12');a.ok(now.size<own.size&&now.x>own.x,'smaller, and it grows into the symbol');
 d=D.markShape(d,'g','PA2');a.deepEqual(marksOf(d.shapes[1]).map(m=>[m.text,m.y]),[['PA2',51.5]],'one line stands in the middle of two');a.deepEqual(marksOf(D.markShape(d,'g','A\nB\nC').shapes[1]).map(m=>m.text),['A','B C']);a.deepEqual(marksOf(D.markShape(d,'g','').shapes[1]),[]);
 a.deepEqual(parseDrawing(JSON.stringify(d)),d);a.throws(()=>parseDrawing(JSON.stringify({...d,shapes:[{...d.shapes[0],mark:7}]})));a.equal('mark' in D.markShape(d,'q','LNA').shapes[0],false,'nothing is kept for the usual letters');a.equal(D.replaceRfSymbol(d,'q','pa').shapes[0].mark,undefined);
 a.match(exportSvg(d,{x:0,y:0,width:900,height:600}),/>LNA-12</);a.match(JSON.stringify(await read(writeVsdx([{id:'p',name:'頁',drawing:d}]).bytes)),/LNA-12/);
});
