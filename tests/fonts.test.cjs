// Fonts for user-written text: charts (title, axis titles, notes, legend) and vector diagrams.
const {test}=require('node:test'),a=require('node:assert/strict');
const {FONT_FAMILIES,isFontFamily,familyStack}=require('../build/packages/model/fonts');
const {appearancePreset,appearanceTemplate,validateAppearance,encodeAppearanceTemplate,decodeAppearanceTemplate}=require('../build/packages/model/appearance');
const {defaults}=require('../build/packages/model/plot');
const {renderPlot}=require('../build/packages/chart/multi');
const M=require('../build/packages/diagram/model'),R=require('../build/packages/diagram/render');
const curve={id:'t',name:'量測 A',color:'#315d89',points:[{x:1,y:1},{x:2,y:3}],xLabel:'頻率',yLabel:'幅度'};
const plot=(extra={},origin=false)=>{const s=defaults();s.appearance={...appearancePreset(origin?'origin':'standard'),...extra};s.notes=[{x:1.5,y:2,text:'共振點'}];return {id:'p',title:'我的標題',kind:'xy',grid:'z',traces:[],markers:[],settings:s}};
const texts=(svg,family)=>[...svg.matchAll(/<text([^>]*)>([^<]*)</g)].filter(m=>m[1].includes(`font-family="${family}"`)).map(m=>m[2]);

test('every offered family ends in a generic fallback and is safe inside an SVG attribute',()=>{
 for(const k of Object.keys(FONT_FAMILIES)){a.ok(isFontFamily(k));a.match(familyStack(k),/(serif|monospace)$/);a.doesNotMatch(familyStack(k),/["<>&]/)}
 for(const bad of ['toString','__proto__','',null,3,'Arial'])a.equal(isFontFamily(bad),false);
});
test('text font reaches exactly the user-written chart text, not the tick numbers',()=>{
 for(const origin of [false,true]){
  const styled=texts(renderPlot(plot({textFont:'kaiti',title:true},origin),[curve]),familyStack('kaiti'));
  for(const t of ['我的標題','頻率','幅度','共振點','量測 A'])a.ok(styled.includes(t),`${origin} ${t}`);
  a.equal(styled.length,5);
 }
});
test('without a text font the SVG carries only the chart family',()=>{
 const svg=renderPlot(plot(),[curve]);a.equal((svg.match(/font-family/g)??[]).length,1);a.match(svg,/font-family="Arial,sans-serif"/);
 a.match(renderPlot(plot({font:'times'}),[curve]),/font-family="Times New Roman,Times,serif"/);
});
test('chart fonts validate strictly and survive a template round trip',()=>{
 const v={...appearancePreset('standard'),font:'calibri',textFont:'mingliu'};
 a.deepEqual(decodeAppearanceTemplate(encodeAppearanceTemplate(v)),v);
 a.equal('textFont' in appearanceTemplate(appearancePreset('standard')),false);
 a.throws(()=>validateAppearance({...v,textFont:'x" onload="1'}));a.throws(()=>validateAppearance({...v,font:'constructor'}));
});
test('diagram fonts are optional, validated and rendered',()=>{
 const d=M.blankDiagram(),s=M.createShape(d,'rect',100,100);s.text='方塊';d.shapes.push(s);
 const before=R.shapeSvg(s,d);a.ok(before.includes(R.FONT));a.equal('fontFamily' in M.validateDiagram(d).shapes[0],false);
 s.fontFamily='times';a.equal(M.validateDiagram(d).shapes[0].fontFamily,'times');a.ok(R.shapeSvg(s,d).includes(familyStack('times')));
 s.fontFamily='evil';a.throws(()=>M.validateDiagram(d),/字型/);
});
test('connector labels use the chosen font',()=>{
 const d=M.blankDiagram(),p=M.createShape(d,'rect',100,100);d.shapes.push(p);const q=M.createShape(d,'rect',400,100);d.shapes.push(q);
 const c=M.createConnector(d,{shape:p.id,point:0},{shape:q.id,point:0});c.text='訊號';d.connectors.push(c);
 const before=R.connectorSvg(d,c);c.fontFamily='kaiti';M.validateDiagram(d);
 a.ok(R.connectorSvg(d,c).includes(familyStack('kaiti')));a.equal(before.includes(familyStack('kaiti')),false);
});
