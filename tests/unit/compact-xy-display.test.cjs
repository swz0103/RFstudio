const {test}=require('node:test'),a=require('node:assert/strict');
const {renderPlot,legendName}=require('../../build/packages/chart/multi');
const {viewport}=require('../../build/packages/chart/viewport');
const {svgExport}=require('../../build/apps/web/browser-export');
const {defaults}=require('../../build/packages/chart/settings');
const {appearancePreset}=require('../../build/packages/model/appearance');
const base={id:'dual',title:'Data Plot',kind:'xy',grid:'z',traces:[],markers:[]};
const curves=[{id:'left',name:'left',color:'#123456',points:[{x:1,y:2},{x:2,y:3}]},{id:'right',name:'right',color:'#654321',axis:'right',points:[{x:1,y:200},{x:2,y:400}]}];
for(const preset of ['standard','origin'])test('compact dual-Y display keeps ranges and the published geometry: '+preset,()=>{
 const p={...base,settings:{...defaults(),appearance:appearancePreset(preset)}};
 const before=viewport(p,curves),phone=viewport(p,curves,true),compact=renderPlot(p,curves,true,true),full=renderPlot(p,curves);
 a.equal(phone.layout.width,480);a.equal(before.layout.width,900);
 for(const k of ['x','left','right'])a.deepEqual(phone[k],before[k]);
 a.match(compact,/viewBox="0 0 480 /);a.match(compact,/translate\(464 /);a.match(full,/viewBox="0 0 900 /);
 // Every drawn coordinate of the frame stays inside the narrower drawing.
 for(const m of compact.matchAll(/<text x="([\d.]+)"/g))a.ok(Number(m[1])<=480);
 a.equal(svgExport(p,curves),full.replace(/viewBox="0 0 (\d+) (\d+)"/,(_,w,h)=>`viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"`));
});
test('long legend names keep both the start and the parameter at the end',()=>{
 a.equal(legendName('short.s2p · S2,1'),'short.s2p · S2,1');
 const s=legendName('antenna_measurement_2026_rev3.s2p · S2,1');a.equal([...s].length,20);a.ok(s.startsWith('antenna_')&&s.endsWith('S2,1'));
 const cjk=legendName('mismatched_line.s2p · S2,1 展開相位 (°)');a.ok(cjk.endsWith('展開相位 (°)')&&cjk.startsWith('mism'));
 a.ok([...cjk].reduce((n,ch)=>n+(ch.charCodeAt(0)>0x2e7f?5/3:1),0)<=20);
});
