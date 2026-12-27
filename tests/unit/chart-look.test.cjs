const test=require('node:test'),at=require('node:assert/strict');
const {defaults,validateSettings}=require('../../build/packages/model/plot.js'),{appearancePreset,validateAppearance,partFont,appearanceTemplate}=require('../../build/packages/model/appearance.js'),{renderPlot}=require('../../build/packages/chart/multi.js');
const curve={id:'a',name:'S21',color:'#123456',xLabel:'頻率 (GHz)',yLabel:'幅度 (dB)',points:[0,1,2,3,4].map(x=>({x,y:-x}))};
const plot=(change=()=>{},more={})=>{const settings=defaults();settings.appearance=appearancePreset('standard');change(settings);return {id:'p',title:'T',kind:'xy',grid:'z',traces:[{id:'a',sourceId:'s',param:'1,0',mode:'db',name:'S21',color:'#123456'}],markers:[],settings,...more}};
const draw=(...a)=>renderPlot(plot(...a),[curve],false);
test('letters of one part have a font, size and colour of their own and other parts stay',()=>{
 const same=draw(),big=draw(s=>{s.appearance.parts={names:{scale:2,color:'#aa0000',italic:true}}});at.notEqual(same,big);const name=big.match(/<text[^>]*>頻率 \(GHz\)/)?.[0]??'';at.match(name,/font-style="italic"/);at.match(name,/#aa0000/);at.equal(partFont(appearancePreset('standard'),'names'),'');
 at.equal(draw(s=>{s.appearance.parts={names:{}}}).length,same.length,'nothing set, nothing changed')});
test('a reference line keeps the old look until it has one of its own',()=>{
 at.match(draw(s=>{s.references=[{axis:'left',value:-2}]}),/stroke="#9b7866" stroke-dasharray="5 4"/);const own=draw(s=>{s.references=[{axis:'left',value:-2,color:'#00aa00',width:2,dash:'9 2',text:'Limit & <x>'}]});at.match(own,/stroke="#00aa00" stroke-width="2" stroke-dasharray="9 2"/);at.match(own,/Limit &amp; &lt;x&gt;/)});
test('markers write their value when asked',()=>{
 const marks=[{traceId:'a',index:2}],look=show=>s=>{s.appearance.marks={shape:'square',size:5,show}};at.match(draw(undefined,{markers:marks}),/>M1</);at.match(draw(look('y'),{markers:marks}),/>M1　−2 dB</);at.match(draw(look('xy'),{markers:marks}),/>M1　2 GHz, −2 dB</)});
test('a magnified part stands where it was put',()=>{
 const box=svg=>{const m=svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none" stroke="[^"]+"\/><\/g>/);return m.slice(1).map(Number)},inset={position:'top-right',min:1,max:2},a=box(draw(undefined,{insets:[{...inset,box:{x:0,y:0,w:.5,h:.5}}]})),b=box(draw(undefined,{insets:[{...inset,box:{x:.5,y:.5,w:.25,h:.5}}]}));at.ok(b[0]>a[0]&&b[1]>a[1]);at.ok(Math.abs(b[2]*2-a[2])<.01);at.equal(b[3],a[3])});
test('looks that cannot be are refused, and a saved style carries the rest',()=>{
 const bad=f=>at.throws(()=>validateSettings(plot(f).settings));bad(s=>{s.appearance.parts={names:{scale:9}}});bad(s=>{s.appearance.marks={shape:'moon',size:4,show:'name'}});bad(s=>{s.references=[{axis:'x',value:1,dash:'5'}]});bad(s=>{s.references=[{axis:'x',value:1,width:99}]});
 const a={...appearancePreset('standard'),parts:{title:{bold:true}},marks:{shape:'star',size:5,show:'y'}};validateAppearance(a);const t=appearanceTemplate(a);at.deepEqual([t.parts,t.marks],[a.parts,a.marks])});
