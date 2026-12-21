const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {niceStep,linearTicks,logTicks,formatTick,renderScientificAxes}=require('../build/packages/chart/axes');
const {appearancePreset,appearanceTemplate,validateAppearance,scientificAxes,encodeAppearanceTemplate,decodeAppearanceTemplate}=require('../build/packages/model/appearance');
const {defaults,validateSettings}=require('../build/packages/model/plot');
const {originPlotSettings,nextTraceColor,originPalette}=require('../build/packages/model/origin-style');
const {renderPlot}=require('../build/packages/chart/multi');
const {packBinary,unpackProject}=require('../build/packages/project/binary');
const {sha256}=require('../build/packages/model/source');
const {captureStyle,applyStyle}=require('../build/packages/model/style-library');

const near=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<1e-9);
const pts=Array.from({length:40},(_,i)=>({x:1+i*0.25,y:Math.round(Math.sin(i/5)*1000)/100}));
const curve=(extra={})=>({id:'a',name:'A',color:'#315d89',points:pts,xLabel:'頻率 (GHz)',yLabel:'dB',...extra});
const plot=(settings)=>({id:'p',title:'T',kind:'xy',grid:'z',markers:[],traces:[],...(settings?{settings}:{})});

test('nice 1-2-5 steps',()=>{
  assert.equal(niceStep(10,5),2);assert.equal(niceStep(1,6),0.2);assert.equal(niceStep(70,6),10);assert.equal(niceStep(0.03,6),0.005);
  assert.throws(()=>niceStep(0),/刻度範圍錯誤/);
});
test('linear ticks: majors on step multiples, minors split every interval and the ends',()=>{
  const t=linearTicks(-0.3,10.4,1);
  assert.deepEqual(t.major,[0,2,4,6,8,10]);assert.deepEqual(t.labels,['0','2','4','6','8','10']);
  assert.ok(near(t.minor,[1,3,5,7,9]));
  const t4=linearTicks(0,1,4);assert.ok(near(t4.major,[0,.2,.4,.6,.8,1]));assert.equal(t4.minor.length,20);
  assert.deepEqual(linearTicks(0.1,0.7,0).minor,[]);
  assert.deepEqual(linearTicks(0.1,0.3,0).labels,['0.1','0.15','0.2','0.25','0.3'],'no floating-point noise');
  assert.throws(()=>linearTicks(0,1,10),/次刻度數錯誤/);
});
test('log ticks: decades with 2..9 minors; narrow ranges use 1-2-5 values',()=>{
  const t=logTicks(0,3,1);
  assert.deepEqual(t.major,[0,1,2,3]);assert.deepEqual(t.labels,['1','10','100','1000']);assert.equal(t.minor.length,24);
  assert.ok(Math.abs(t.minor[0]-Math.log10(2))<1e-12);
  assert.deepEqual(logTicks(0,3,0).minor,[]);
  const wide=logTicks(-12,12,1);assert.ok(wide.major.length<=9&&wide.major.every(d=>Number.isInteger(d)));
  const narrow=logTicks(Math.log10(2),Math.log10(6),1);
  assert.deepEqual(narrow.labels,['2','3','4','5','6']);assert.ok(narrow.minor.length>0);
});
test('tick labels are compact',()=>{
  assert.equal(formatTick(0),'0');assert.equal(formatTick(-0),'0');assert.equal(formatTick(1e9),'1E9');assert.equal(formatTick(2.5e-6),'2.5E-6');assert.equal(formatTick(0.1+0.2),'0.3');
});
test('Origin template: framed axes, inward minor ticks, no grid, bold titles',()=>{
  const a=appearancePreset('origin');
  assert.deepEqual({grid:a.grid,frame:a.frame,tickDirection:a.tickDirection,minorTicks:a.minorTicks,titleBold:a.titleBold,font:a.font},{grid:false,frame:true,tickDirection:'in',minorTicks:1,titleBold:true,font:'sans'});
  assert.ok(scientificAxes(a));assert.ok(!scientificAxes(appearancePreset('standard')));
  for(const bad of [{tickDirection:'up'},{minorTicks:10},{minorTicks:1.5},{frame:'yes'},{titleBold:1}])assert.throws(()=>validateAppearance({...a,...bad}),/座標軸刻度設定錯誤/);
  assert.deepEqual(decodeAppearanceTemplate(encodeAppearanceTemplate(a)),a,'template file keeps scientific fields');
  assert.deepEqual(Object.keys(appearanceTemplate(appearancePreset('paper'))).sort(),['axisColor','background','font','fontSize','grid','gridColor','textColor','title'],'classic templates gain no fields');
});
test('classic XY rendering is byte-identical to alpha 35 for plots without the new fields',()=>{
  const svg=renderPlot(plot(),[curve()]);
  assert.equal(crypto.createHash('sha256').update(svg).digest('hex'),'420a07219bced5188c38d0f3430131acda26dd821355665139a19fa75648dfdf');
  assert.ok(!svg.includes('data-axes'));
});
test('scientific XY rendering: frame, ticks on four sides, bold titles, overrides, framed legend',()=>{
  const s={...originPlotSettings(),axisTitles:{x:'Frequency (GHz)',left:'|S21| (dB)'}};
  const svg=renderPlot(plot(s),[curve()]);
  assert.match(svg,/data-axes="scientific"/);
  assert.match(svg,/<rect x="76" y="45" width="802" height="410" fill="none" stroke="#000000"/);
  assert.ok(!svg.includes('stroke="#d9d9d9"'),'no background grid by default');
  assert.match(svg,/font-weight="bold" font-size="15" data-axis-title="x">Frequency \(GHz\)</);
  assert.match(svg,/data-axis-title="left">\|S21\| \(dB\)</);
  assert.match(svg,/<g data-legend="true" data-lw="(\d+)"/);const lw=Number(svg.match(/data-lw="(\d+)"/)[1]);assert.ok(lw<185,'compact legend');
  assert.match(svg,new RegExp(`translate\\(${900-22-lw-10} 55\\)`),'legend inside the frame at top right');
  assert.match(svg,/stroke="#000000" stroke-width=".8"/);
  // Tick direction changes only the tick marks.
  const ticks=d=>renderScientificAxes({left:0,right:100,top:0,bottom:100},{domain:[0,10],scale:'linear'},{domain:[0,10],scale:'linear'},null,{...appearancePreset('origin'),tickDirection:d});
  assert.match(ticks('in'),/M0 94V100/);assert.match(ticks('out'),/M0 100V106/);assert.match(ticks('both'),/M0 94V106/);
  const noFrame=renderScientificAxes({left:0,right:100,top:0,bottom:100},{domain:[0,10],scale:'linear'},{domain:[0,10],scale:'linear'},null,{...appearancePreset('origin'),frame:false});
  assert.ok(!noFrame.includes('<rect')&&!noFrame.includes('M0 0V6'),'no frame, no mirrored ticks');
  const grid=renderScientificAxes({left:0,right:100,top:0,bottom:100},{domain:[0,10],scale:'log'},{domain:[0,10],scale:'linear'},null,{...appearancePreset('origin'),grid:true});
  assert.match(grid,/stroke="#d9d9d9"/);assert.match(grid,/10<tspan/);
});
test('axis-title overrides also work on classic plots and are validated',()=>{
  const s={...defaults(),axisTitles:{right:'Phase (deg)',x:'f'}};validateSettings(s);
  const svg=renderPlot(plot(s),[curve(),curve({id:'b',axis:'right'})]);
  assert.match(svg,/rotate\(90\)" text-anchor="middle">Phase \(deg\)</);assert.match(svg,/>f<\/text>/);
  for(const bad of [{z:'a'},{x:3},{x:'a\nb'},{x:'x'.repeat(121)},[]])assert.throws(()=>validateSettings({...defaults(),axisTitles:bad}),/座標軸標題設定錯誤/);
});
test('new XY plots use the Origin palette; classic plots keep the classic cycle',()=>{
  const p={kind:'xy',settings:originPlotSettings(),traces:[]};
  assert.equal(nextTraceColor(p),'#000000');p.traces.push({color:'#000000'});assert.equal(nextTraceColor(p),'#e00000');
  p.traces=[{color:'#e00000'}];assert.equal(nextTraceColor(p),'#000000','fills the first unused colour');
  assert.equal(nextTraceColor({kind:'xy',traces:[{color:'#000000'}]}),'#b46d60');
  assert.equal(originPalette.slice(0,3).join(),'#000000,#e00000,#0033cc');
  validateSettings(originPlotSettings());
});
test('style library carries the scientific fields',()=>{
  const p=plot(originPlotSettings());const e=captureStyle(p,'Origin');assert.equal(e.common.tickDirection,'in');
  const next=applyStyle(plot(),e);assert.equal(next.appearance.minorTicks,1);
});
test('project round-trip keeps new settings; older plots load unchanged',async()=>{
  const bytes=new TextEncoder().encode('# GHz S MA R 50\n1 1 10\n2 1 20\n').buffer;const src={name:'a.s1p',bytes,id:await sha256(bytes)};
  const trace={id:'t1',sourceId:src.id,param:'0,0',mode:'db',name:'A',color:'#000000'};
  const modern={id:'p1',kind:'xy',grid:'z',title:'新',markers:[],traces:[trace],settings:{...originPlotSettings(),axisTitles:{x:'Freq'}}};
  const legacy={id:'p2',kind:'xy',grid:'z',title:'舊',markers:[],traces:[{...trace,id:'t2'}],settings:{...defaults(),appearance:appearancePreset('paper')}};
  const bare={id:'p3',kind:'xy',grid:'z',title:'無設定',markers:[],traces:[{...trace,id:'t3'}]};
  const back=await unpackProject(await packBinary([src],[modern,legacy,bare],null));
  assert.deepEqual(back.plots,[modern,legacy,bare]);
  assert.ok(!('tickDirection' in back.plots[1].settings.appearance)&&!('settings' in back.plots[2]));
  const broken={...modern,settings:{...modern.settings,appearance:{...modern.settings.appearance,minorTicks:42}}};
  await assert.rejects(packBinary([src],[broken],null),/座標軸刻度設定錯誤/);
});
