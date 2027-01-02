// Fixtures split in time, error reach, complex references and measured terminations, against scikit-rf.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B='../../build/packages/',{splitFixture,splitFixturePair}=require(B+'calibration/fixture-split'),{largestPower,passivityLoss,passivityPercent}=require(B+'rf-core/passivity'),{runCalibration}=require(B+'calibration/workflow'),{errorRange}=require(B+'calibration/error-range');
const {renormalizeToComplex,renormalizeRealScattering}=require(B+'rf-core/network-matrix'),{measuredTermination,inputReflection}=require(B+'analysis/termination'),{transducerGain}=require(B+'rf-core/gain'),{dft}=require(B+'rf-core/fourier');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures/multiport-skrf/references.json'),'utf8')),c=([re,im])=>({re,im}),m=s=>s.map(r=>r.map(c));let id=0;
const net=(hz,s,z0=50)=>({ports:s[0].length,waveDef:'power',freqHz:Float64Array.from(hz),data:Float64Array.from(s.flat(3)),mask:new Uint8Array(hz.length*s[0].length**2).fill(1),z0:s[0].map(()=>({re:z0,im:0})),sourceId:'n'+ ++id});
const away=(a,b)=>Math.max(...a.flatMap((r,i)=>r.map((v,j)=>Math.hypot(v.re-b[i][j][0],v.im-b[i][j][1])))),worst=(a,b)=>Math.max(...a.map((q,k)=>away(q,b[k])));
const all=n=>({network:n,ports:Array.from({length:n.ports},(_,i)=>i)}),turned=s=>s.map(q=>{const o=q.length===2?[1,0]:[2,3,0,1];return o.map(i=>o.map(j=>q[i][j]))});

test('a DFT of any length equals the sum it stands for',()=>{
 for(const n of [1,2,3,7,12,16,30]){const x=Float64Array.from({length:n},(_,i)=>Math.sin(3*i+1)),y=Float64Array.from({length:n},(_,i)=>Math.cos(5*i)),q=dft(x,y);for(let k=0;k<n;k++){let re=0,im=0;for(let i=0;i<n;i++){const a=-2*Math.PI*k*i/n;re+=x[i]*Math.cos(a)-y[i]*Math.sin(a);im+=x[i]*Math.sin(a)+y[i]*Math.cos(a)}assert.ok(Math.hypot(q.re[k]-re,q.im[k]-im)<1e-12*n)}}
});
test('unlike fixture halves and a coupled pair come out as in scikit-rf from a band continued by Burg\'s predictor',()=>{
 // Without noise next to nothing is left to predict, and the last digits of the file are magnified to 2e-10.
 for(const [name,q] of Object.entries(fx.split)){const r=(name==='pair'?splitFixturePair:splitFixture)(q.hz,q.thru.map(m),50);assert.ok(worst(r.left,q.left)<1e-9,name+worst(r.left,q.left));assert.ok(worst(r.right,q.right)<1e-9,name);assert.equal(r.resampled,name==='uneven')}
 assert.throws(()=>splitFixture(fx.split.even.hz.slice(0,9),fx.split.even.thru.slice(0,9).map(m),50),/頻率點太少/);
});
test('a half that gives out more than it takes in counts as in IEEE 370, and a board that fits the method passes',()=>{
 const one=(a,b,c=b,d=a)=>passivityLoss(largestPower(m([[[a,0],[b,0]],[[c,0],[d,0]]])));assert.equal(one(0,1),0);assert.equal(one(.3,.7),0);assert.ok(Math.abs(one(0,1.05)-.4999)<1e-12);assert.ok(one(0,1.2)>1);
 // Two waves at once can come out larger than either column tells.
 assert.ok(Math.abs(largestPower(m([[[.8,0],[.5,0]],[[.5,0],[.8,0]]]))-1.69)<1e-12);assert.equal(passivityPercent([0,0,.5,.5]),75);assert.equal(passivityPercent([3,0]),0);
 for(const [name,q] of Object.entries(fx.split)){const r=(name==='pair'?splitFixturePair:splitFixture)(q.hz,q.thru.map(m),50),thru=q.thru.map(m);assert.ok(r.losses.every(v=>v<.05),name);assert.ok(r.quality.passive>99.9,name+r.quality.passive);assert.deepEqual(r.quality.loud,[]);
  if(name==='pair'){assert.ok(r.quality.conversion<1e-12);const s=thru.map(x=>x.map((row,i)=>row.map((v,j)=>i===2&&j===0?{re:v.re+.04,im:v.im}:v)));assert.ok(Math.abs(splitFixturePair(q.hz,s,50).quality.conversion-.02)<1e-12)}
  else{assert.equal(r.quality.conversion,undefined);assert.ok(Math.abs(r.quality.growth-Math.max(...thru.map(s=>1/Math.hypot(s[1][0].re,s[1][0].im))))<1e-12)}}
});
test('the halves leave nothing of the thru board, and the workflow says where it was cut',async()=>{
 for(const name of ['even','pair']){const q=fx.split[name],o=await runCalibration({method:'split',inTime:true,symmetryTolerance:.05,dut:all(net(q.hz,q.thru)),thru:all(net(q.hz,q.thru))});
  const p=q.thru[0].length,h=p/2;for(const r of o.rows)for(let i=0;i<p;i++)for(let j=0;j<p;j++){const want=Math.abs(i-j)===h?1:0;assert.ok(Math.hypot(r.s[i][j].re-want,r.s[i][j].im)<(name==='pair'?1e-6:1e-10),`${name} ${r.hz} ${i}${j} ${r.s[i][j].re} ${r.s[i][j].im}`)}
  assert.ok(o.cut.ohms>40&&o.cut.ohms<60&&o.cut.delaySeconds>4e-10&&o.cut.waves>3);}
});
test('the error reach follows the readings: exact for a one-port, right 19 times out of 20 for a whole calibration',async()=>{
 const hz=[1e9,2e9],refl=v=>net(hz,hz.map(()=>[[[v,0]]])),ideal={short:{kind:'ideal'},open:{kind:'ideal'},load:{kind:'ideal'},thru:{kind:'ideal'}};
 const job={method:'sol',dut:all(refl(0)),measured:{short:all(refl(-1)),open:all(refl(1)),load:all(refl(0))},definitions:ideal},base=await runCalibration(job),e=await errorRange(job,base,1e-3);
 // A match read through a perfect analyser: device and load count once each, short and open not at all.
 assert.equal(e.readings,4);assert.ok(Math.abs(e.radius(1e-3)[0][0][0]-Math.sqrt(Math.log(20)*2)*1e-3)<1e-7,String(e.radius(1e-3)[0][0][0]));
 let seed=5;const uniform=()=>(seed=seed*48271%2147483647)/2147483647,normal=()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
 const q=fx.split.even,thru=net(q.hz,q.thru),dut=net(q.hz,turned(q.thru)),noisy=n=>({...n,data:n.data.map((v,q)=>{const c=q>>1,own=c%4===0||c%4===3;return v+1e-3/Math.SQRT2*normal()*(own?1:Math.hypot(n.data[2*c],n.data[2*c+1]))})}),split=(t,d)=>({method:'split',inTime:true,symmetryTolerance:.05,thru:all(t),dut:all(d)});
 const o=await runCalibration(split(thru,dut)),reach={radius:(await errorRange(split(thru,dut),o,1e-3)).radius(1e-3)};let hit=0,n=0;
 for(let k=0;k<40;k++){const r=await runCalibration(split(noisy(thru),noisy(dut)));r.rows.forEach((row,i)=>row.s.forEach((w,x)=>w.forEach((v,y)=>{const b=o.rows[i].s[x][y];n++;hit+=Math.hypot(v.re-b.re,v.im-b.im)<=reach.radius[i][x][y]})))}
 assert.ok(hit/n>.92&&hit/n<.98,String(hit/n));assert.equal(await errorRange(job,base,1e-3,{},undefined,()=>false),undefined);await assert.rejects(errorRange(job,base,1),/重複性/);
});
test('complex reference impedances are power waves, as in scikit-rf',()=>{
 for(const q of fx.cases)q.s.forEach((s,k)=>assert.ok(away(renormalizeToComplex(m(s),50,c(q.z)).value,q.want[k])<1e-12,q.ports+' '+q.z));
 const s=m(fx.cases[4].s[0]);assert.ok(away(renormalizeToComplex(s,50,{re:30,im:0}).value,renormalizeRealScattering(s,50,30).value.map(r=>r.map(v=>[v.re,v.im])))<1e-13);assert.throws(()=>renormalizeToComplex(s,50,{re:0,im:5}),/實部/);
});
test('gain and input reflection with terminations that were measured',()=>{
 const q=fx.load,load=net(fx.hz,q.load75,75),source=net(fx.hz,q.source);
 fx.hz.forEach((hz,k)=>{const s=m(q.amp[k]),l=measuredTermination(load,hz,50),g=measuredTermination(source,hz,50),r=inputReflection(s,l);assert.ok(Math.abs(transducerGain(s,g,l)/q.gain[k]-1)<1e-12);assert.ok(Math.hypot(r.re-q.gammaIn[k][0],r.im-q.gammaIn[k][1])<1e-13)});
 const mid=measuredTermination(source,1.5e9,50),[a,b]=[q.source[0][0][0],q.source[1][0][0]];assert.ok(Math.hypot(mid.re-(a[0]+b[0])/2,mid.im-(a[1]+b[1])/2)<1e-15);assert.throws(()=>measuredTermination(source,6e9,50),/沒有量到/);
});
