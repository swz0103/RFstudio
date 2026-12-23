// Fonts for user-written text: charts (title, axis titles, notes, legend) and vector diagrams.
const {test}=require('node:test'),a=require('node:assert/strict');
const {FONT_FAMILIES,isFontFamily,familyStack}=require('../../build/packages/model/fonts');
const {appearancePreset,appearanceTemplate,validateAppearance,encodeAppearanceTemplate,decodeAppearanceTemplate}=require('../../build/packages/model/appearance');
const {defaults}=require('../../build/packages/model/plot');
const {renderPlot}=require('../../build/packages/chart/multi');
const D=require('../../build/packages/rf-visio/drawing'),{renderSvg}=require('../../build/packages/rf-visio/svg');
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
test('drawing text accepts the shared families, keeps the generic ones unchanged, and rejects anything else',()=>{
 const style=D.defaultStyle;
 for(const k of ['sans-serif','serif','monospace']){a.equal(D.validateStyle({...style,fontFamily:k}).fontFamily,k);a.equal(D.drawingFontStack(k),k)}
 for(const k of Object.keys(FONT_FAMILIES)){a.equal(D.validateStyle({...style,fontFamily:k}).fontFamily,k);a.equal(D.drawingFontStack(k),familyStack(k))}
 a.throws(()=>D.validateStyle({...style,fontFamily:'evil"onload'}),/font family/);
 const drawing=D.addShape(D.emptyDrawing(),{id:'a',kind:'amplifier',x:10,y:10,width:80,height:60,label:'放大器'});
 const svg=renderSvg({...drawing,shapes:drawing.shapes.map(s=>({...s,style:{...style,fontFamily:'kaiti'}}))});
 a.ok(svg.includes(`font-family="${familyStack('kaiti')}"`));
});
