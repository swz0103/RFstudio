const test=require('node:test'),assert=require('node:assert/strict');
const {prepareReflectionKit,fitReflectionKit}=require('../../build/packages/calibration/kit-fit');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
test('prepared reflection fits preserve isolated input and output for repeated offsets',()=>{
 const make=()=>parseTouchstone('reflection.s1p','# Hz S RI R 50\n'+Array.from({length:201},(_,i)=>{const f=1e8+i*2e7,t=f*2*Math.PI*40e-12;return [f,.8*Math.cos(t),-.8*Math.sin(t)].join(' ');}).join('\n'));
 for(const kind of ['open','short','load'])for(const order of [0,1,2,3]){
  const n=make(),p=prepareReflectionKit(n,kind,order,0,6e9,.05);n.data.fill(0);
  for(const z of [45,50,55]){
   const o={delayPs:20,lossGohmPerS:.5,offsetZ0:z},expected=fitReflectionKit(make(),kind,o,order,0,6e9,.05),actual=p(o);assert.deepEqual(actual,expected);
   actual.rows[0].observed[0].re=999;actual.rows[0].modeled[0].re=999;assert.deepEqual(p(o),expected);
   const compact=p(o,false);assert.equal(compact.rows.length,0);assert.equal(compact.maxError,expected.maxError);assert.equal(compact.rmsError,expected.rmsError);
  }
 }
});
