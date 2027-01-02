// A long curve is drawn from few of its points. The picture has to be the one that all of them give, at any zoom.
const test=require('node:test'),assert=require('node:assert/strict');
const {thin}=require('../../build/packages/chart/xy'),{renderCurve}=require('../../build/packages/chart/curve-render'),{renderPlot}=require('../../build/packages/chart/multi'),{viewport}=require('../../build/packages/chart/viewport'),{defaults}=require('../../build/packages/model/plot');
const WIDE=800,COLUMN=.5;
/** The lowest and highest the line gets in every column of the frame, worked out from each of its segments. */
function covered(points,at){
 const n=WIDE/COLUMN,lo=new Float64Array(n).fill(Infinity),hi=new Float64Array(n).fill(-Infinity),put=(k,y)=>{if(k<0||k>=n)return;if(y<lo[k])lo[k]=y;if(y>hi[k])hi[k]=y};let last=null;
 for(const p of points){const x=at(p);if(!Number.isFinite(x)){last=null;continue}
  if(x>=0&&x<=WIDE)put(Math.min(n-1,Math.floor(x/COLUMN)),p.y);
  if(last){const [a,b]=last.x<=x?[last,{x,y:p.y}]:[{x,y:p.y},last],k0=Math.max(0,Math.floor(a.x/COLUMN)),k1=Math.min(n-1,Math.floor(b.x/COLUMN));for(let k=k0;k<k1;k++){const e=(k+1)*COLUMN;if(e<a.x||e>b.x)continue;const y=a.y+(b.y-a.y)*(e-a.x)/(b.x-a.x);put(k,y);put(k+1,y)}}
  last={x,y:p.y}}
 return {lo,hi};
}
const noise=i=>Math.sin(i*.013)+Math.cos(i*.4)+(i%997===5?40:0);
const shapes={steps:n=>Array.from({length:n},(_,i)=>({x:Math.floor(i/7)*7,y:noise(i)})),wave:n=>Array.from({length:n},(_,i)=>({x:i,y:noise(i)})),flat:n=>Array.from({length:n},(_,i)=>({x:i,y:1})),holes:n=>Array.from({length:n},(_,i)=>({x:i,y:i%2911<17?NaN:noise(i)})),back:n=>Array.from({length:n},(_,i)=>({x:n-i,y:noise(i)})),loop:n=>Array.from({length:n},(_,i)=>({x:n/2+n/2*Math.cos(i*20/n),y:Math.sin(i*31/n)}))};
for(const [name,make] of Object.entries(shapes))test(`the line covers the same columns as with every point: ${name}`,()=>{
 const n=100000,all=make(n);
 for(const [from,to] of [[0,n],[41000,42000],[70000,70090],[50000.2,50004.9]])for(const log of [false,true]){
  const T=v=>log?Math.log10(v+1):v,a=T(from),b=T(to),has=p=>Number.isFinite(p.y),across=x=>(T(x)-a)/(b-a)*WIDE,at=p=>has(p)?across(p.x):NaN,few=thin(all,across,has,0,WIDE,COLUMN),want=covered(all,at),got=covered(few,at);
  for(let k=0;k<want.lo.length;k++)for(const e of ['lo','hi'])assert.ok(want[e][k]===got[e][k]||Math.abs(want[e][k]-got[e][k])<1e-7,`${name} ${from} ${log} column ${k} ${want[e][k]} ${got[e][k]}`);
  if(name!=='loop')assert.ok(few.length<=4*(WIDE/COLUMN+2)+n/1000,`${few.length} points`);
  let i=-1;for(const p of few){const j=all.indexOf(p,i+1);assert.ok(j>i);i=j}
 }
});
test('a part of a long curve shows each of its own points',()=>{
 const points=shapes.wave(100000).map(p=>({x:1+p.x*1e-4,y:p.y})),plot={id:'p',title:'',kind:'xy',grid:'z',traces:[],markers:[],settings:{...defaults(),x:{scale:'linear',min:5,max:5.05}}},curve={id:'c',name:'c',color:'#112233',points},svg=renderPlot(plot,[curve]);
 const xs=[...svg.match(/<path d="(M[^"]*)" stroke="#112233"/)[1].matchAll(/[ML](-?[\d.]+) /g)].map(m=>+m[1]),{left,right,width}=viewport(plot,[curve]).layout;assert.ok(xs.filter(x=>x>=left-.01&&x<=width-right+.01).length>=500);
});
test('a long curve keeps what every pixel of the screen or the file can show, in a magnified part too',()=>{
 const points=shapes.wave(240000),plot={id:'p',title:'',kind:'xy',grid:'z',traces:[],markers:[],settings:defaults(),inset:{min:0,max:120000,position:'top-right'}},curve={id:'c',name:'c',color:'#112233',points},at=pixels=>[...renderPlot(plot,[curve],false,false,pixels).matchAll(/<path d="(M[^"]*)" stroke="#112233"/g)].map(m=>m[1].split(/[ML]/).length-1).filter(n=>n>100);
 const one=at(1),six=at(6);assert.equal(one.length,2);for(let i=0;i<2;i++)assert.ok(six[i]>4*one[i]&&six[i]<=6.1*one[i],`${one[i]} ${six[i]}`);assert.deepEqual(at(undefined),one);
});
test('short curves are untouched, a long hole breaks the line once',()=>{
 const short=shapes.wave(3200);assert.equal(thin(short,x=>x,p=>true,0,800),short);
 const long=Array.from({length:10000},(_,x)=>({x,y:x>100&&x<9000?NaN:x===9500?100:0})),few=thin(long,x=>x*.08,p=>Number.isFinite(p.y),0,800);assert.equal(few.filter(p=>!Number.isFinite(p.y)).length,1);assert.ok(few.some(p=>p.y===100));
 assert.equal((renderCurve(long,{},'#315d89',x=>x*.08,y=>y,{left:0,right:800}).match(/M/g)||[]).length,2);assert.throws(()=>thin(long,x=>x,()=>true,5,5),/寬度/);
});
test('how far a curve reaches is asked once per list, for each pair of scales',()=>{
 const points=[{x:-1,y:5},{x:10,y:-3},{x:100,y:7}],plot=(x,left)=>({settings:{...defaults(),x:{scale:x},left:{scale:left}}}),c=[{id:'a',points}];const near=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-9,`${a} ${b}`));
 for(let i=0;i<2;i++){near(viewport(plot('linear','linear'),c).x,[-6.05,105.05]);near(viewport(plot('log','linear'),c).x,[.95,2.05]);near(viewport(plot('log','linear'),c).left,[-3.5,7.5]);near(viewport(plot('linear','log'),c).x,[-6.05,105.05])}
 // A new list has its own reach, also when it stands in the same curve.
 near(viewport(plot('linear','linear'),[{id:'a',points:[{x:0,y:0},{x:1,y:1}]}]).x,[-.05,1.05]);
});
