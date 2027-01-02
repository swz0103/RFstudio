const test=require('node:test'),a=require('node:assert/strict');
const {axisMap,breakIn,BREAK_GAP}=require('../../build/packages/chart/axis-map'),{ticksOf,writeTick,renderScientificAxes}=require('../../build/packages/chart/axes');
const {viewport,changeView,zoomRange,selectRange}=require('../../build/packages/chart/viewport'),{renderPlot}=require('../../build/packages/chart/multi');
const {defaults,validateSettings,freeAxis}=require('../../build/packages/model/plot'),{appearancePreset}=require('../../build/packages/model/appearance');
const near=(x,y,e=1e-9)=>a.ok(Math.abs(x-y)<=e,`${x} is not ${y}`);
const curve=(points,more={})=>({id:'c',name:'c',color:'#123456',points,...more});
const chart=(settings,more={})=>({id:'p',title:'',kind:'xy',grid:'z',traces:[],markers:[],settings:{...defaults(),appearance:{...appearancePreset('standard'),frame:true},...settings},...more});
const line=Array.from({length:101},(_,i)=>({x:i,y:i}));
/** Pixel positions of the numbers under the X axis. */
const numbers=(svg,axis='middle')=>[...svg.matchAll(new RegExp(`<text x="([-\\d.]+)" y="([-\\d.]+)" text-anchor="${axis}">([^<]*)(?:<tspan[^>]*>([^<]*))?`,'g'))].map(m=>({x:+m[1],y:+m[2],text:m[3]+(m[4]?'^'+m[4]:'')}));

test('position and value are the inverse of each other, forwards, backwards and across a break',()=>{
 for(const reversed of [false,true])for(const cut of [undefined,{from:2,to:8}])for(const scale of ['linear','log']){
  const axis={scale,reversed,break:cut},range=scale==='log'?[0,1.5]:[0,10],m=axisMap(range,axis);let last=m.at(range[0]);
  near(last,reversed?1:0);near(m.at(range[1]),reversed?0:1);
  for(let i=1;i<=200;i++){const v=range[0]+(range[1]-range[0])*i/200,t=m.at(v);a.ok(reversed?t<last:t>last,'one direction only');last=t;near(m.from(t),v,1e-9)}
  near(m.parts.reduce((n,p)=>n+p.share,0)+(cut?BREAK_GAP:0),1);
 }
});
test('a break outside of what is shown changes nothing, and a short part stays readable',()=>{
 const axis={scale:'linear',break:{from:20,to:30}};a.equal(breakIn([0,10],axis),undefined);a.equal(axisMap([0,25],axis).gap,undefined);near(axisMap([0,10],axis).at(5),.5);
 const m=axisMap([0,1000],{scale:'linear',break:{from:1,to:2}});near(m.parts[0].share,.2*(1-BREAK_GAP));
});
test('ticks follow the wanted step; an absurd one falls back to a round step',()=>{
 a.deepEqual(ticksOf([0,10],{scale:'linear',step:2.5},0).major,[0,2.5,5,7.5,10]);
 a.deepEqual(ticksOf([1,10],{scale:'linear',step:4},1).major,[4,8]);
 a.ok(ticksOf([0,10],{scale:'linear',step:1e-5},0).major.length<20);
 const t=ticksOf([0,100],{scale:'linear',step:10,break:{from:25,to:75}},0);a.deepEqual(t.major,[0,10,20,80,90,100]);
 a.deepEqual(ticksOf([0,3],{scale:'log',step:undefined},0).labels,['1','3','10','30','100','300','10^3'],'nothing set: nearest to six labels');
});
test('numbers in a fixed or scientific form',()=>{
 a.equal(writeTick(2.5,{style:'fixed',digits:2}),'2.50');a.equal(writeTick(-1e-9,{style:'fixed',digits:1}),'0.0');a.equal(writeTick(-12000,{style:'sci',digits:1}),'-1.2×10^4');a.equal(writeTick(0,{style:'sci',digits:1}),'0');
 a.deepEqual(ticksOf([3,5],{scale:'log',format:{style:'sci',digits:0}},0).labels,['1×10^3','3×10^3','1×10^4','3×10^4','1×10^5']);
 const svg=renderPlot(chart({x:{scale:'linear',format:{style:'sci',digits:0},min:0,max:4000,step:1000}}),[curve(line)]);a.match(svg,/>1×10<tspan[^>]*>3<\/tspan>/);
});
test('settings are checked',()=>{
 const bad=x=>a.throws(()=>validateSettings({...defaults(),x:{scale:'linear',...x}}));
 bad({step:0});bad({step:NaN});bad({scale:'log',step:1});bad({reversed:1});bad({format:{style:'x',digits:1}});bad({format:{style:'fixed',digits:1.5}});bad({format:null});bad({break:{from:2,to:1}});bad({break:{from:1}});bad({scale:'log',break:{from:0,to:1}});
 validateSettings({...defaults(),x:{scale:'linear',step:2,reversed:true,format:{style:'sci',digits:2},break:{from:1,to:2}}});
 a.deepEqual(freeAxis({scale:'log',min:1,max:2,reversed:true}),{scale:'log',reversed:true});
});
test('a reversed axis turns numbers and curve alike',()=>{
 const x={scale:'linear',min:0,max:100},there=renderPlot(chart({x}),[curve(line)]),back=renderPlot(chart({x:{...x,reversed:true}}),[curve(line)]);
 const at=s=>numbers(s).filter(n=>/^\d+$/.test(n.text)),f=at(there),b=at(back);a.ok(f.length>3);a.ok(f[0].x<f.at(-1).x);a.equal(b.find(n=>n.text==='0').x>b.find(n=>n.text==='100').x,true);
 const path=s=>/<path d="M([\d.]+) ([\d.]+)L[^"]*L([\d.]+) ([\d.]+)" stroke="#123456"/.exec(s).slice(1).map(Number),p=path(there),q=path(back);near(p[0],q[2],1e-3);near(p[2],q[0],1e-3);near(p[1],q[1]);
});
test('nothing is drawn in the blank of a break, and the curve meets it on both sides',()=>{
 const svg=renderPlot(chart({x:{scale:'linear',min:0,max:100,break:{from:30,to:70}}}),[curve(line)]);
 const clip=[.../<clipPath id="plot-clip-p">(.*?)<\/clipPath>/.exec(svg)[1].matchAll(/x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)].map(m=>[+m[1],+m[1]+ +m[2]]);a.equal(clip.length,2);a.ok(clip[0][1]<clip[1][0]);
 a.match(svg,/data-axis-break="true"/);const n=numbers(svg).map(v=>v.text);for(const hidden of ['40','50','60'])a.ok(!n.includes(hidden));
 const pts=[.../<path d="(M[^"]*)" stroke="#123456"/.exec(svg)[1].matchAll(/([\d.]+) ([\d.]+)/g)].map(m=>+m[1]);near(pts[30],clip[0][1],1e-3);near(pts[70],clip[1][0],1e-3);
 const y=renderPlot(chart({left:{scale:'linear',min:0,max:100,break:{from:30,to:70},reversed:true}}),[curve(line)]);a.equal(/<clipPath id="plot-clip-p-left">(.*?)<\/clipPath>/.exec(y)[1].match(/<rect/g).length,2);
});
test('zooming keeps the look of the axis, and the value under the pointer stays put',()=>{
 for(const x of [{scale:'linear',reversed:true,step:10,format:{style:'fixed',digits:1}},{scale:'linear',break:{from:30,to:40}}]){
  const p=chart({x:{min:0,max:100,...x}}),c=[curve(line)],before=axisMap([0,100],p.settings.x).from(.25);
  const s=changeView(p,c,(r,k,along)=>zoomRange(r,along(.25),.5));for(const k of ['reversed','step','format','break'])a.deepEqual(s.x[k],x[k]);
  if(x.reversed)near(axisMap([s.x.min,s.x.max],s.x).from(.25),before,1e-9);a.ok(s.x.min<=before&&before<=s.x.max);
  const q=changeView(p,c,(r,k,along)=>selectRange(r,along(.1),along(.25)));near(x.reversed?q.x.min:q.x.max,before,1e-9);
 }
});
test('bars and error bands stand right on reversed axes',()=>{
 const pts=Array.from({length:3000},(_,i)=>({x:i,y:Math.sin(i/200)})),err=pts.map(()=>.5);
 const area=r=>{const svg=renderPlot(chart({left:{scale:'linear',min:-2,max:2,reversed:r}}),[curve(pts,{err,errorShow:'band'})]),d=/<path d="M([^"]*)Z" fill="#123456"/.exec(svg)[1].split('L').map(q=>q.split(' ').map(Number));let s=0;d.forEach((q,i)=>{const n=d[(i+1)%d.length];s+=q[0]*n[1]-n[0]*q[1]});return Math.abs(s/2)};near(area(true)/area(false),1,1e-2);
 const bars=renderPlot(chart({x:{scale:'linear',reversed:true}}),[curve([{x:1,y:2},{x:2,y:3}],{binWidth:1})]);for(const m of bars.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)"/g))a.ok(+m[1]>=1);
});
