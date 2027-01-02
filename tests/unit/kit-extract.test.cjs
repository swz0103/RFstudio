const test=require('node:test'),assert=require('node:assert/strict');
const {standardResponse}=require('../../build/packages/calibration/kit-fit'),{extractKit,loadPort,misfitCost}=require('../../build/packages/calibration/kit-extract'),{akaike,closestReflects,closestThru}=require('../../build/packages/calibration/kit-closest');
let seed=3;const u=()=>(seed=(seed*48271)%2147483647)/2147483647,gauss=()=>Math.sqrt(-2*Math.log(u()+1e-12))*Math.cos(2*Math.PI*u());
function standard(kind,p,offset,top,noise,N=200){
 const k=kind==='thru'?4:1,hz=Array.from({length:N},(_,i)=>(i+1)*top/N),data=new Float64Array(2*k*N);
 hz.forEach((f,i)=>standardResponse(kind,offset,p,f,50).forEach((c,j)=>{data[2*(i*k+j)]=c.re+noise*gauss();data[2*(i*k+j)+1]=c.im+noise*gauss()}));
 const n=kind==='thru'?2:1;return {ports:n,waveDef:'power',freqHz:Float64Array.from(hz),data,mask:new Uint8Array(k*N).fill(1),z0:Array.from({length:n},()=>({re:50,im:0})),sourceId:kind};
}
test('known open and short are recovered, with extra coefficients only when the data has them',()=>{
 const off={delayPs:30,lossGohmPerS:1.5,offsetZ0:50};
 for(const noise of [0,1e-4])for(const [kind,p,key] of [['open',{C0:50e-15},'C0'],['short',{L0:20e-12},'L0']]){
  const {fit,together}=extractKit(standard(kind,p,off,40e9,noise),kind,0,40e9,.01);assert.equal(fit.offset.offsetZ0,50);
  assert.ok(Math.abs(fit.parametersSI[key]/p[key]-1)<.02,JSON.stringify(fit.parametersSI));assert.ok(Math.abs(fit.offset.delayPs-30)<.1);assert.ok(Math.abs(fit.offset.lossGohmPerS-1.5)<.1);
  for(const i of [1,2,3])assert.equal(fit.parametersSI[key[0]+i],0,'no higher term was invented');assert.ok(Math.abs(together-30-p[key]*(kind==='open'?5e13:2e10))<.02,String(together));
 }
 // A real cubic term is not dropped.
 const curved={C0:50e-15,C1:0,C2:4e-35,C3:0},{fit}=extractKit(standard('open',curved,off,40e9,1e-5),'open',0,40e9,.001);assert.ok(fit.rmsError<1.2e-4);assert.ok(Math.abs(fit.parametersSI.C2)>1e-36,JSON.stringify(fit.parametersSI));
});
test('opens and shorts may have a line of another impedance in front; their sum at low frequencies holds it too',()=>{
 const w=2*Math.PI;for(const [kind,p] of [['open',{C0:60e-15}],['short',{L0:20e-12}]]){
  const q=extractKit(standard(kind,p,{delayPs:40,lossGohmPerS:2,offsetZ0:53},40e9,3e-4),kind,0,40e9,.01);assert.ok(q.fit.accepted&&Math.abs(q.fit.offset.offsetZ0-53)<.3&&Math.abs(q.fit.offset.delayPs-40)<.2,JSON.stringify(q.fit.offset));
  // What the phase of the lossless standard says at 1 MHz.
  const hz=1e6,[s]=standardResponse(kind,{...q.fit.offset,lossGohmPerS:0},q.fit.parametersSI,hz,50),angle=Math.atan2(kind==='open'?s.im:-s.im,kind==='open'?s.re:-s.re);assert.ok(Math.abs(-angle/(2*w*hz)*1e12-q.together)<.01,String(q.together));
 }
 // An order more is never farther away, and where the differences are small enough none follows.
 const n=standard('open',{C0:50e-15,C1:0,C2:4e-35},{delayPs:30,lossGohmPerS:1.5,offsetZ0:50},40e9,1e-3),all=closestReflects(n,'open',0,40e9,.01);assert.deepEqual(all.map(q=>q.free),[3,4,4,5,5,6,6,7]);
 for(let i=2;i<8;i++)assert.ok(all[i].fit.rmsError<=all[i-2].fit.rmsError*(1+1e-6),String(i));for(let i=1;i<8;i+=2)assert.ok(all[i].fit.rmsError<=all[i-1].fit.rmsError*(1+1e-6),String(i));
 assert.equal(closestReflects(n,'open',0,40e9,.01,1).length,2);
});
test('load and thru',()=>{
 const load=extractKit(standard('load',{loadRealOhm:50.6,loadImagOhm:.8},{delayPs:0,lossGohmPerS:0,offsetZ0:50},20e9,1e-5),'load',0,20e9,.05).fit;assert.ok(Math.abs(load.parametersSI.loadRealOhm-50.6)<.1,JSON.stringify(load));
 const thru=extractKit(standard('thru',{},{delayPs:42,lossGohmPerS:1,offsetZ0:50},20e9,1e-5),'thru',0,20e9,.05).fit;assert.ok(Math.abs(thru.offset.delayPs-42)<.05,JSON.stringify(thru.offset));
 assert.throws(()=>extractKit(standard('open',{C0:5e-14},{delayPs:30,lossGohmPerS:0,offsetZ0:50},1e9,0,3),'open',0,1e9,.05),/4 個點/);
});
test('a standard that does not fit still gives the closest parameters, and says how far off they are',()=>{
 const off={delayPs:30,lossGohmPerS:1.5,offsetZ0:50},poor=extractKit(standard('open',{C0:50e-15},off,20e9,.05),'open',0,20e9,.05).fit;
 assert.ok(!poor.accepted&&poor.maxError>.05);assert.ok(Object.values(poor.parametersSI).every(Number.isFinite));
 // Delay and capacitance trade against each other; what they do together is what the reading shows.
 const lag=fit=>fit.offset.delayPs+fit.parametersSI.C0*50*1e12;assert.ok(Math.abs(lag(poor)-32.5)<1.5,String(lag(poor)));
});
test('a load is near the reference impedance; what reflects nearly everything is not one',()=>{
 const at=(kind,g,N=101)=>({...standard(kind,{},{delayPs:0,lossGohmPerS:0,offsetZ0:50},10e9,0,N),data:Float64Array.from(Array.from({length:N},(_,i)=>g(i)).flat())}),turn=(r,a)=>[r*Math.cos(a),r*Math.sin(a)],file=(g)=>({...at('thru',i=>[0,0,0,0,0,0,0,0]),ports:1,z0:[{re:50,im:0}],mask:new Uint8Array(101).fill(1),data:Float64Array.from(Array.from({length:101},(_,i)=>g(i)).flat())}),fit=g=>extractKit(file(g),'load',0,10e9,.05).fit;
 // These used to be 50 kΩ and 5 kΩ that "fit", and about 50 Ω for an open with noise.
 for(const g of [()=>[.998,0],i=>turn(.98,-i/9),i=>[1+(i%2?.004:-.004),.003]])assert.throws(()=>fit(g),/反射平均 (1\.00|0\.98)，匹配應該接近 0/);
 // A few points near an open do not end in thousands of ohms behind kilometres of cable.
 const spikes=fit(i=>i<3?[.9999,0]:[.02,.01]);assert.ok(!spikes.accepted);assert.ok(spikes.parametersSI.loadRealOhm>35&&spikes.parametersSI.loadRealOhm<70&&spikes.offset.delayPs<100,JSON.stringify(spikes));
 // One of them does not ask for a line: the constant that is closest to the reflections, worked out here.
 const one=fit(i=>i===50?[.9,.1]:[.02,.01]),re=(.9+100*.02)/101,im=(.1+100*.01)/101,d=(1-re)**2+im**2;assert.equal(one.offset.delayPs,0);assert.ok(Math.abs(one.parametersSI.loadRealOhm-50*(1-re*re-im*im)/d)<1e-6,JSON.stringify(one.parametersSI));assert.ok(Math.abs(one.parametersSI.loadImagOhm-50*2*im/d)<1e-6);
 // In a two-port reading only the port with the load on it counts.
 const both=(a,b)=>at('thru',()=>[...a,0,0,0,0,...b]);assert.equal(loadPort(both([.99,0],[.02,0])),1);assert.equal(loadPort(both([.02,0],[.99,0])),0);assert.equal(loadPort(both([.01,0],[.02,0])),0);assert.equal(loadPort(both([.99,0],[.98,0])),0);
});
test('a line measured through long cables gives a delay, not an impedance no line has',()=>{
 const fs=require('node:fs'),path=require('node:path'),{parseTouchstone}=require('../../build/packages/parsers/touchstone');
 const read=f=>{const n=parseTouchstone(f,fs.readFileSync(path.join(__dirname,'../fixtures/measured/pcb-sma-multiline',f),'utf8'));return extractKit(n,'thru',n.freqHz.at(0),n.freqHz.at(n.freqHz.length-1),.05).fit};
 const short=read('line_0_0mm.s2p'),long=read('line_50_0mm.s2p');for(const q of [short,long]){assert.ok(!q.accepted);assert.ok(q.offset.offsetZ0>.5&&q.offset.offsetZ0<2,JSON.stringify(q.offset));assert.ok(q.offset.lossGohmPerS<20);assert.equal(q.maxHz,20e9)}
 // 50 mm of board at an effective permittivity between 2.5 and 4.5.
 const more=long.offset.delayPs-short.offset.delayPs;assert.ok(more>50e-3*Math.sqrt(2.5)/299792458e-12&&more<50e-3*Math.sqrt(4.5)/299792458e-12,String(more));
});
test('a delay is not a whole turn per step too long where the points are far apart',()=>{
 // 21 points up to 50 GHz: 210 ps more turns a reflection by one turn from each point to the next, and looks the same. What a calibration left over used to choose between them.
 const f=Array.from({length:21},(_,i)=>5e10*(i+1)/21),o={delayPs:22,lossGohmPerS:3.5,offsetZ0:50};
 for(const [kind,p,a,ps] of [['open',{C0:3e-14},.01,110],['short',{L0:2e-12},.01,110],['open',{C0:3e-14},.02,170],['short',{L0:2e-12},.02,290]]){
  const data=Float64Array.from(f.flatMap(x=>{const [g]=standardResponse(kind,o,p,x,50),t=-2*Math.PI*x*ps*1e-12;return [g.re+a*Math.cos(t),g.im+a*Math.sin(t)]}));
  const q=extractKit({ports:1,waveDef:'power',freqHz:Float64Array.from(f),data,mask:new Uint8Array(21).fill(1),z0:[{re:50,im:0}],sourceId:'x'},kind,0,5e10,.01);
  assert.ok(q.fit.offset.delayPs<60,kind+' '+q.fit.offset.delayPs+' ps');assert.ok(Math.abs(q.together-(kind==='open'?23.5:22.04))<3,kind+' '+q.together);
 }
 // A load behind a short line of its own: 41 points, 410 ps too long.
 const g=Array.from({length:41},(_,i)=>5e10*(i+1)/41),l={delayPs:20,lossGohmPerS:3,offsetZ0:47},load={loadRealOhm:51,loadImagOhm:0,loadHenries:5e-12};
 const data=Float64Array.from(g.flatMap(x=>{const [v]=standardResponse('load',l,load,x,50),t=-2*Math.PI*x*110e-12;return [v.re+.005*Math.cos(t),v.im+.005*Math.sin(t)]}));
 const q=extractKit({ports:1,waveDef:'power',freqHz:Float64Array.from(g),data,mask:new Uint8Array(41).fill(1),z0:[{re:50,im:0}],sourceId:'x'},'load',0,5e10,.01);assert.ok(q.fit.offset.delayPs<60&&q.fit.rmsError<.0055,`load ${q.fit.offset.delayPs} ps, ${q.fit.rmsError}`);
});
test('a load with an inductance behind a short line of low impedance, and one with a constant reactance',()=>{
 const line={delayPs:3.9,lossGohmPerS:0,offsetZ0:24},coil=extractKit(standard('load',{loadRealOhm:48.6,loadImagOhm:0,loadHenries:2e-10},line,50e9,1e-4),'load',0,50e9,.01).fit;
 assert.ok(coil.accepted&&Math.abs(coil.parametersSI.loadHenries-2e-10)<2e-12&&Math.abs(coil.parametersSI.loadRealOhm-48.6)<.1&&Math.abs(coil.offset.offsetZ0-24)<.3&&Math.abs(coil.offset.delayPs-3.9)<.05,JSON.stringify([coil.parametersSI,coil.offset]));
 const still=extractKit(standard('load',{loadRealOhm:60,loadImagOhm:-4},{delayPs:35,lossGohmPerS:3,offsetZ0:50},40e9,1e-4),'load',0,40e9,.01).fit;
 assert.ok(still.accepted&&!('loadHenries' in still.parametersSI)&&Math.abs(still.parametersSI.loadRealOhm-60)<.1&&Math.abs(still.parametersSI.loadImagOhm+4)<.1&&Math.abs(still.offset.delayPs-35)<.1,JSON.stringify([still.parametersSI,still.offset]));
 // The chain matrix of the search and the published line give the same: what the search leaves over is the noise alone.
 for(const q of [coil,still])assert.ok(Math.abs(q.rmsError/Math.SQRT2/1e-4-1)<.15,String(q.rmsError));
});
test('a thru is found by least squares, also where the phase turns many times or a wafer line has much loss',()=>{
 for(const o of [{delayPs:2.8,lossGohmPerS:65,offsetZ0:48},{delayPs:77,lossGohmPerS:2,offsetZ0:50.5},{delayPs:900,lossGohmPerS:5,offsetZ0:53}]){const q=closestThru(standard('thru',{},o,40e9,1e-4),0,40e9,.01);
  assert.ok(q.accepted&&Math.abs(q.offset.delayPs-o.delayPs)<.01&&Math.abs(q.offset.offsetZ0-o.offsetZ0)<.3&&Math.abs(q.offset.lossGohmPerS/o.lossGohmPerS-1)<.05,JSON.stringify(q.offset));assert.ok(Math.abs(q.rmsError/Math.SQRT2/1e-4-1)<.1)}
});
test('the number of coefficients follows the corrected AIC of the published formula',()=>{
 // Hurvich and Tsai: n ln(s2) + 2k n / (n - k - 1), with k = the free numbers and the variance.
 assert.ok(Math.abs(akaike(.002,40,3)-(40*Math.log(.002**2/2)+2*4*40/35))<1e-9);assert.equal(akaike(.1,8,6),Infinity);
 // What is close enough ends the search: a load that a resistance behind a line describes gets no inductance, which no table of an instrument holds.
 const turned=standard('load',{loadRealOhm:52,loadImagOhm:0},{delayPs:5,lossGohmPerS:0,offsetZ0:50},12e9,1e-6),q=extractKit(turned,'load',0,12e9,.01).fit;assert.ok(!('loadHenries' in q.parametersSI)&&q.rmsError<1e-4&&Math.abs(q.offset.delayPs-5)<.05,JSON.stringify([q.parametersSI,q.offset]));
});
test('what a difference between a standard and its model does to the result',()=>{
 // One-port correction from three standards, solved here; the model of one of them is off by e.
 const C=(re,im=0)=>({re,im}),sub=(a,b)=>C(a.re-b.re,a.im-b.im),mul=(a,b)=>C(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re),div=(a,b)=>{const d=b.re**2+b.im**2;return C((a.re*b.re+a.im*b.im)/d,(a.im*b.re-a.re*b.im)/d)},size=a=>Math.hypot(a.re,a.im),ideal={short:C(-1),open:C(1),load:C(0)},e=1e-5;
 // The cross ratio with the three standards is the same before and after a bilinear change (a device of exactly 0 would divide by 0): G from w = (G-a)(b-c)/((G-c)(b-a)).
 const back=(w,a,b,c)=>{const k=div(sub(b,a),sub(b,c)),m=mul(w,k);return div(sub(a,mul(m,c)),sub(C(1),m))},ratio=(g,a,b,c)=>div(mul(sub(g,a),sub(b,c)),mul(sub(g,c),sub(b,a)));
 for(const kind of ['short','open','load']){let matched=0,reflecting=0;for(let i=0;i<72;i++)for(const r of [1e-4,1]){const t=i*Math.PI/36+.01,g=C(r*Math.cos(t),r*Math.sin(t)),w=ratio(g,ideal.short,ideal.open,ideal.load),off={...ideal,[kind]:C(ideal[kind].re+e*Math.cos(1),ideal[kind].im+e*Math.sin(1))},d=size(sub(back(w,off.short,off.open,off.load),g))/e;if(r===1)reflecting=Math.max(reflecting,d);else matched=Math.max(matched,d)}
  const q=misfitCost(kind,1);assert.ok(Math.abs(q.matched-matched)<1e-3&&Math.abs(q.reflecting-reflecting)<5e-3,JSON.stringify({kind,matched,reflecting,q}))}
 assert.equal(misfitCost('thru',1),null);
});
