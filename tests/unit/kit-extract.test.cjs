const test=require('node:test'),assert=require('node:assert/strict');
const {standardResponse}=require('../../build/packages/calibration/kit-fit'),{extractKit}=require('../../build/packages/calibration/kit-extract');
let seed=3;const u=()=>(seed=(seed*48271)%2147483647)/2147483647,gauss=()=>Math.sqrt(-2*Math.log(u()+1e-12))*Math.cos(2*Math.PI*u());
function standard(kind,p,offset,top,noise,N=200){
 const k=kind==='thru'?4:1,hz=Array.from({length:N},(_,i)=>(i+1)*top/N),data=new Float64Array(2*k*N);
 hz.forEach((f,i)=>standardResponse(kind,offset,p,f,50).forEach((c,j)=>{data[2*(i*k+j)]=c.re+noise*gauss();data[2*(i*k+j)+1]=c.im+noise*gauss()}));
 const n=kind==='thru'?2:1;return {ports:n,waveDef:'power',freqHz:Float64Array.from(hz),data,mask:new Uint8Array(k*N).fill(1),z0:Array.from({length:n},()=>({re:50,im:0})),sourceId:kind};
}
test('known open and short are recovered, with extra coefficients only when the data has them',()=>{
 const off={delayPs:30,lossGohmPerS:1.5,offsetZ0:50};
 for(const noise of [0,1e-4])for(const [kind,p,key] of [['open',{C0:50e-15},'C0'],['short',{L0:20e-12},'L0']]){
  const {fit,apart}=extractKit(standard(kind,p,off,40e9,noise),kind,0,40e9,.05);
  assert.ok(Math.abs(fit.parametersSI[key]/p[key]-1)<.02,JSON.stringify(fit.parametersSI));assert.ok(Math.abs(fit.offset.delayPs-30)<.1);assert.ok(Math.abs(fit.offset.lossGohmPerS-1.5)<.1);
  assert.equal(fit.parametersSI[key[0]+3],0,'no cubic term was invented');assert.ok(apart);
 }
 // A real cubic term is not dropped.
 const curved={C0:50e-15,C1:0,C2:4e-35,C3:0},{fit}=extractKit(standard('open',curved,off,40e9,1e-5),'open',0,40e9,.05);assert.ok(fit.rmsError<1.2e-4);assert.ok(Math.abs(fit.parametersSI.C2)>1e-36,JSON.stringify(fit.parametersSI));
});
test('load and thru',()=>{
 const load=extractKit(standard('load',{loadRealOhm:50.6,loadImagOhm:.8},{delayPs:0,lossGohmPerS:0,offsetZ0:50},20e9,1e-5),'load',0,20e9,.05).fit;assert.ok(Math.abs(load.parametersSI.loadRealOhm-50.6)<.1,JSON.stringify(load));
 const thru=extractKit(standard('thru',{},{delayPs:42,lossGohmPerS:1,offsetZ0:50},20e9,1e-5),'thru',0,20e9,.05).fit;assert.ok(Math.abs(thru.offset.delayPs-42)<.05,JSON.stringify(thru.offset));
 assert.throws(()=>extractKit(standard('open',{C0:5e-14},{delayPs:30,lossGohmPerS:0,offsetZ0:50},1e9,0,3),'open',0,1e9,.05),/4 個點/);
});
