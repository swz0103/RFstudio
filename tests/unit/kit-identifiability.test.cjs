const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateKitModel}=require('../../build/packages/calibration/kit-fit'),{phaseDelaySeed}=require('../../build/packages/calibration/automatic-kit-fit');
const {refineReflectionLeastSquares,kitIdentifiability}=require('../../build/packages/calibration/kit-identifiability');
const truth={open:{C0:49.43e-15,C1:0,C2:0,C3:0},short:{L0:20e-12,L1:0,L2:0,L3:0}},offset={delayPs:29.243,lossGohmPerS:2.2,offsetZ0:50};
let seed=1;const random=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;},gauss=()=>Math.sqrt(-2*Math.log(random()+1e-12))*Math.cos(2*Math.PI*random());
function standard(kind,top,noise,points=201){
 const n={ports:1,waveDef:'power',sourceId:kind,z0:[{re:50,im:0}],freqHz:Float64Array.from({length:points},(_,i)=>1e7+(top-1e7)*i/(points-1)),mask:new Uint8Array(points).fill(1),data:new Float64Array(2*points)};
 evaluateKitModel(n,kind,offset,truth[kind],0,1e12,.9).rows.forEach((q,i)=>{n.data[2*i]=q.modeled[0].re+noise*gauss();n.data[2*i+1]=q.modeled[0].im+noise*gauss();});return n;
}
test('either the extracted C0 / L0 is right, or the software says the band cannot tell',()=>{
 let separable=0;
 for(const kind of ['open','short'])for(const top of [6e9,20e9,50e9,110e9])for(const noise of [0,1e-4,1e-3,3e-3])for(const order of [0,3]){
  const n=standard(kind,top,noise),fit=refineReflectionLeastSquares(n,kind,order,phaseDelaySeed(n,kind,1e7,top),1e7,top,.01),q=kitIdentifiability(n,fit,order);
  if(!q.separable)continue;separable++;
  assert.ok(Math.abs(fit.parametersSI[q.leading.name]/truth[kind][q.leading.name]-1)<.1,JSON.stringify({kind,top,noise,order,fit:fit.parametersSI}));
  assert.ok(Math.abs(fit.offset.delayPs/offset.delayPs-1)<.1);
 }
 assert.ok(separable>=8,String(separable));
});
test('a 6 GHz open cannot separate delay from C0 even without noise',()=>{
 const n=standard('open',6e9,0),fit=refineReflectionLeastSquares(n,'open',0,phaseDelaySeed(n,'open',1e7,6e9),1e7,6e9,.01),q=kitIdentifiability(n,fit,0);
 assert.ok(fit.maxError<1e-9);assert.equal(q.separable,false);assert.ok(q.correlation<-.999);
});
test('not applicable to loads or a zero-length offset',()=>{
 const n=standard('open',20e9,0);assert.equal(kitIdentifiability(n,evaluateKitModel(n,'open',{delayPs:0,lossGohmPerS:0,offsetZ0:50},truth.open,0,2e10,.9)),null);
 assert.throws(()=>refineReflectionLeastSquares(n,'open',4,30,0,2e10,.01));
});
