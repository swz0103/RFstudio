// The whole path from chosen files to a corrected device, on public measurements and against scikit-rf.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const B='../../build/packages/',{parseTouchstone}=require(B+'parsers/touchstone');
const {runCalibration,outcomeNetwork,commonGrid,bands}=require(B+'calibration/workflow'),{estimatePermittivity}=require(B+'calibration/line-delay');
const {calibrateSeparateSoltBatch}=require(B+'calibration/solt-sweep');
const {starTerms,correctMultiport,unterminateMultiport}=require(B+'calibration/multiport');
const {solveComplexMatrix}=require(B+'rf-core/matrix'),mul=(a,b)=>({re:a.re*b.re-a.im*b.im,im:a.re*b.im+a.im*b.re}),add=(a,b)=>({re:a.re+b.re,im:a.im+b.im});
const root=path.join(__dirname,'../fixtures');let id=0;
const read=f=>parseTouchstone(path.basename(f),fs.readFileSync(path.join(root,'measured',f),'utf8'),f+'#'+(++id));
const pcb=n=>read('pcb-sma-multiline/'+n),board=n=>read('pcb-15mm-trl/'+n);
const all=n=>({network:n,ports:Array.from({length:n.ports},(_,i)=>i)}),port=(n,p)=>({network:n,ports:[p]});
const good=o=>o.rows.filter(r=>r.s),median=v=>[...v].sort((a,b)=>a-b)[v.length>>1],abs=z=>Math.hypot(z.re,z.im);
const ideal={short:{kind:'ideal'},open:{kind:'ideal'},load:{kind:'ideal'},thru:{kind:'ideal'}};
const fx=JSON.parse(fs.readFileSync(path.join(root,'multiport-skrf/four-port.json'),'utf8'));
const net=(rows,ports)=>({ports,waveDef:'power',freqHz:Float64Array.from(fx.hz),data:Float64Array.from(rows.flat()),mask:new Uint8Array(ports*ports*fx.hz.length).fill(1),z0:Array.from({length:ports},()=>({re:50,im:0})),sourceId:'fx'+(++id)});
const worst=(o,rows)=>Math.max(...o.rows.flatMap((r,k)=>r.s.flatMap((q,i)=>q.map((c,j)=>Math.hypot(c.re-rows[k][2*(i*q.length+j)],c.im-rows[k][2*(i*q.length+j)+1])))));

test('four-port SOLT gives the same device as scikit-rf',async()=>{
 const measured=Object.fromEntries(['short','open','load'].map(k=>[k,fx.reflect[k].map(r=>all(net(r,1)))]));
 const o=await runCalibration({method:'solt',dut:all(net(fx.measured,4)),measured,thru:fx.line['0'].map(r=>all(net(r,2))),definitions:ideal});
 assert.equal(good(o).length,fx.hz.length);assert.ok(worst(o,fx.corrected)<1e-11,String(worst(o,fx.corrected)));assert.ok(worst(o,fx.dut)<1e-11);
});
test('two-port SOLT through the workflow equals the established solver',async()=>{
 const m=k=>[net(fx.reflect[k][0],1),net(fx.reflect[k][1],1)],thru=net(fx.line['0'][0],2),dut=net(fx.line['4'][0],2);
 const o=await runCalibration({method:'solt',dut:all(dut),measured:{short:m('short').map(all),open:m('open').map(all),load:m('load').map(all)},thru:[all(thru)],definitions:ideal});
 const g=v=>net(fx.hz.map(()=>[v,0]),1),unit=net(fx.hz.map(()=>[0,0,1,0,1,0,0,0]),2);
 const rows=[...calibrateSeparateSoltBatch({known:[[g(-1),g(-1)],[g(0),g(0)],[g(1),g(1)]],measured:[m('short'),m('load'),m('open')],knownThru:unit,measuredThru:thru,isolation:{kind:'explicit-zero'},duts:[dut]})];
 assert.deepEqual(o.rows.map(r=>r.s),rows.map(r=>r.rows[0].corrected));
});
test('four-port line calibrations recover the device, with and without a finite thru',async()=>{
 const sw=fx.switch.map(r=>all(net(r,1))),dut=()=>all(net(fx.measured,4)),reflect=fx.reflectPair.map(r=>{const n=net(r,2);return [port(n,0),port(n,1)]});
 // A reflect read on its own port alone has no receiver on the other side.
 const single=[1,2,3].map(p=>[all(net(fx.reflect.short[0],1)),all(net(fx.reflect.short[p],1))]);
 const lines=ls=>ls.map(mm=>({lengthM:mm*1e-3,picks:fx.line[mm].map(r=>all(net(r,2)))})),eps=(299792458/1.55e8)**2;
 for(const r of [single,reflect])for(const [method,ls] of [['trl',[0,4]],['mtrl',[0,4,11]]]){
  const o=await runCalibration({method,dut:dut(),lines:lines(ls),reflect:r,reflectKind:'short',plane:'thru-midpoint',permittivity:eps,switches:sw});
  assert.equal(good(o).length,fx.hz.length,JSON.stringify(o.rows.find(q=>!q.s)));assert.ok(worst(o,fx.dut)<1e-8,method+' '+worst(o,fx.dut));
  // And with lengths that come from the files instead: 4 and 11 mm at the speed of these lines.
  const {delaysOf,timedLines}=require(B+'calibration/workflow'),late=delaysOf(lines(ls).map(l=>l.picks[0]),sw.slice(0,2));late.forEach((t,k)=>assert.ok(Math.abs(t*1.55e8*1e3-ls[k])<1e-6,String(late)));const t=timedLines(late),q=await runCalibration({method,dut:dut(),lines:lines(ls).map((l,k)=>({...l,lengthM:t.lengths[k]})),reflect:r,reflectKind:'short',plane:'thru-midpoint',permittivity:t.permittivity,timed:t.timed,switches:sw});assert.equal(good(q).length,fx.hz.length);assert.ok(worst(q,fx.dut)<1e-8);
 }
 // The same four-port device seen from the ends of a 4 mm thru: S21 turns by that length.
 const [mid,ends]=await Promise.all(['thru-midpoint','thru-ends'].map(plane=>runCalibration({method:'trl',dut:dut(),lines:lines([4,11]),reflect:single,reflectKind:'short',plane,permittivity:eps,switches:sw})));
 for(let k=0;k<fx.hz.length;k++)for(let i=0;i<4;i++)for(let j=0;j<4;j++){const a=mid.rows[k].s[i][j],b=ends.rows[k].s[i][j];const turn=Math.atan2(b.im*a.re-b.re*a.im,b.re*a.re+b.im*a.im),want=-2*Math.PI*fx.hz[k]*4e-3/1.55e8;assert.ok(Math.abs(Math.sin((turn-want)/2))<1e-6);}
});
test('SOLR: a reciprocal thru of unknown length gives the device back, in two and four ports',async()=>{
 const sw=fx.switch.map(r=>all(net(r,1))),reflect=n=>Object.fromEntries(['short','open','load'].map(k=>[k,fx.reflect[k].slice(0,n).map(r=>all(net(r,1)))])),job=(n,mm,dut,more={})=>({method:'solt',dut:all(dut),measured:reflect(n),thru:fx.line[mm].slice(0,n-1).map(r=>all(net(r,2))),definitions:{...ideal,thru:{kind:'unknown',...more}},switches:sw.slice(0,n)});
 for(const mm of ['0','4','11'])for(const delay of [undefined,Number(mm)*1e-3/1.55e8*1e12+5]){
  const o=await runCalibration(job(4,mm,net(fx.measured,4),{delayPs:delay}));assert.equal(good(o).length,fx.hz.length,mm+' '+delay);assert.ok(worst(o,fx.dut)<1e-9,mm+' '+delay+' '+worst(o,fx.dut));
 }
 // A line as the device: nothing reflected, and the phase of its length with the right sign.
 const o=await runCalibration(job(2,'4',net(fx.line['11'][0],2)));
 o.rows.forEach((r,k)=>{assert.ok(abs(r.s[0][0])<1e-9);const want=-2*Math.PI*fx.hz[k]*11e-3/1.55e8,got=Math.atan2(r.s[1][0].im,r.s[1][0].re);assert.ok(Math.abs(Math.sin((got-want)/2))<1e-6,k+' '+got+' '+want)});
 // Without switch terms the two directions disagree on this analyser, so the answer must differ.
 assert.ok(worst(await runCalibration({...job(4,'4',net(fx.measured,4)),switches:undefined}),fx.dut)>1e-4);
});
test('lines that are not 50 ohm: the result is brought back to the impedance of the files',async()=>{
 const reflect=net(fx.reflectPair[0],2),lines=[0,11].map(mm=>({lengthM:mm*1e-3,picks:[all(net(fx.line[mm][0],2))]})),job={method:'trl',dut:all(net(fx.line['4'][0],2)),lines,reflect:[[port(reflect,0),port(reflect,1)]],reflectKind:'short',plane:'thru-midpoint',permittivity:(299792458/1.55e8)**2,switches:fx.switch.slice(0,2).map(r=>all(net(r,1)))};
 const plain=await runCalibration(job),o=await runCalibration({...job,lineOhms:75}),g=(75-50)/(75+50);let seen=0;
 o.rows.forEach((r,k)=>{if(!r.s||!plain.rows[k].s)return;seen++;const t=plain.rows[k].s[1][0],t2={re:t.re*t.re-t.im*t.im,im:2*t.re*t.im},d={re:1-g*g*t2.re,im:-g*g*t2.im},a={re:g*(1-t2.re),im:-g*t2.im},m=d.re**2+d.im**2,want={re:(a.re*d.re+a.im*d.im)/m,im:(a.im*d.re-a.re*d.im)/m};assert.ok(Math.hypot(r.s[0][0].re-want.re,r.s[0][0].im-want.im)<1e-7,String(k))});
 assert.ok(seen>=8,String(seen));await assert.rejects(runCalibration({...job,lineOhms:-1}));
});
/** What an analyser with these errors reads for a device S: with port j driven, b = S a and a = G b + e_j. */
const embedMultiport=(s,t)=>{
 const out=s.map(()=>[]),zero={re:0,im:0},sub=(p,q)=>({re:p.re-q.re,im:p.im-q.im});
 for(let j=0;j<s.length;j++){
  const g=i=>i===j?t.ports[i].sourceMatch:t.ports[i].loadMatch,b=solveComplexMatrix(s.map((r,i)=>r.map((v,k)=>sub(i===k?{re:1,im:0}:zero,mul(v,g(k))))),s.map(r=>[r[j]])).value;
  for(let i=0;i<s.length;i++)out[i][j]=i===j?add(t.ports[i].directivity,mul(t.ports[i].reflectionTracking,b[i][0])):mul(t.tracking[i][j],b[i][0]);
 }
 return out;
};
test('paths without a thru follow from the others, and an error of a thru does not enter them twice',()=>{
 let seed=11;const u=()=>(seed=(seed*16807)%2147483647)/2147483647-.5,c=(re,im,a)=>({re:re+a*u(),im:im+a*u()}),div=(a,b)=>{const m=b.re**2+b.im**2;return {re:(a.re*b.re+a.im*b.im)/m,im:(a.im*b.re-a.re*b.im)/m}},sub=(p,q)=>({re:p.re-q.re,im:p.im-q.im});
 for(let run=0;run<50;run++){
  const ports=Array.from({length:4},()=>({directivity:c(.05,0,.1),sourceMatch:c(.1,0,.1),loadMatch:c(.1,0,.1)})),receive=ports.map(()=>c(.3,.7,1)),send=ports.map(()=>c(-.6,.4,.8));ports.forEach((p,i)=>{p.reflectionTracking=sub(mul(receive[i],send[i]),mul(p.directivity,sub(p.loadMatch,p.sourceMatch)))});
  // The thru of pair k is taken for what it is not: both directions are off by the same factor.
  for(const off of [[1,0],[.97,-.1]]){const e=[1,2,3].map(k=>k===2?{re:1,im:0}:{re:off[0],im:off[1]*k}),T=(i,k)=>mul(receive[i],send[k]),side=(p,t)=>({...ports[p],transmissionTracking:t,isolation:{re:0,im:0}});
   const got=starTerms([1,2,3].map((k,q)=>({forward:{...side(0,mul(T(k,0),e[q])),loadMatch:ports[k].loadMatch},reverse:{...side(k,mul(T(0,k),e[q])),loadMatch:ports[0].loadMatch}})));
   for(let i=1;i<4;i++)for(let k=1;k<4;k++)if(i!==k)assert.ok(abs(sub(got.tracking[i][k],T(i,k)))<1e-12*abs(T(i,k))*10,`${i+1} from ${k+1}`);
   for(let k=1;k<4;k++)assert.ok(abs(sub(got.tracking[k][0],mul(T(k,0),e[k-1])))<1e-12);}
 }
});
test('star terms describe every path of a random analyser',()=>{
 let seed=7;const u=()=>(seed=(seed*16807)%2147483647)/2147483647-.5,c=(re,im,a)=>({re:re+a*u(),im:im+a*u()});
 const ports=Array.from({length:4},()=>({directivity:c(.05,0,.1),sourceMatch:c(.1,0,.1),reflectionTracking:c(.8,.2,.2),loadMatch:c(.1,0,.1)}));
 const s=Array.from({length:4},()=>Array.from({length:4},()=>c(0,0,.8))),t={ports,tracking:Array.from({length:4},()=>Array.from({length:4},()=>c(.7,-.3,.3)))};
 const back=correctMultiport(embedMultiport(s,t),t);for(let i=0;i<4;i++)for(let j=0;j<4;j++)assert.ok(abs({re:back[i][j].re-s[i][j].re,im:back[i][j].im-s[i][j].im})<1e-12);
 assert.throws(()=>starTerms([]));assert.throws(()=>unterminateMultiport(s,[]));
});
test('measured PCB lines: permittivity is read from the files and a held-out line is corrected',async()=>{
 const reflect=pcb('short_0_0mm.s2p'),sw=[all(pcb('Gamma_12.s1p')),all(pcb('Gamma_21.s1p'))],line=(n,mm)=>({lengthM:mm*1e-3,picks:[all(pcb('line_'+n+'mm.s2p'))]});
 const base={reflect:[[port(reflect,0),port(reflect,1)]],reflectKind:'short',plane:'thru-midpoint',switches:sw};
 const lines=[line('0_0',0),line('2_5',2.5),line('10_0',10),line('15_0',15)],e=estimatePermittivity(lines.map(l=>({lengthM:l.lengthM,network:l.picks[0].network})));
 // The multiline solver itself finds 3.59 near 2 GHz rising to 4.00 near 18 GHz on this board.
 assert.ok(e.value>3.59&&e.value<4&&e.fit>.95,JSON.stringify(e));
 const multi=await runCalibration({...base,method:'mtrl',lines,dut:all(pcb('line_50_0mm.s2p'))}),ok=good(multi);
 assert.ok(ok.length>=.95*multi.rows.length,String(ok.length));assert.ok(median(ok.filter(r=>r.hz>=1e9&&r.hz<=15e9).map(r=>abs(r.s[0][0])))<.08);
 // Above 17 GHz the connectors of this board no longer repeat. The misfit of the standards that is reported shows where; nothing is judged by it.
 const apart=r=>r.residual>.3;assert.ok(ok.every(r=>apart(r)===r.hz>=17e9||r.hz>16.5e9),'only the top band is apart');assert.ok(ok.filter(r=>r.hz>17.2e9&&apart(r)).length>.7*ok.filter(r=>r.hz>17.2e9).length);
 assert.ok(ok.every(r=>Number.isFinite(r.residual)&&!('suspect' in r)));assert.ok(!(outcomeNetwork(multi).quality??[]).includes(2),'no point is called unreliable');
 const one=await runCalibration({...base,method:'trl',lines:lines.slice(0,2),dut:all(pcb('line_10_0mm.s2p'))});
 assert.ok(good(one).length>=344,String(good(one).length));
 // Weak points are the low end, where 2.5 mm is a small part of a wavelength.
 const weak=bands(one.rows,r=>!!r.weak);assert.ok(weak.length>=1&&weak[0].from<5e8&&weak[0].to>2e9&&weak[0].to<4.5e9,JSON.stringify(weak));
 assert.equal(outcomeNetwork(one).freqHz.length,good(one).length);
 const second=await runCalibration({method:'trl',plane:'thru-midpoint',reflectKind:'open',lines:[{lengthM:0,picks:[all(board('thru.s2p'))]},{lengthM:15e-3,picks:[all(board('line_15mm.s2p'))]}],reflect:[[all(board('open_A.s1p')),all(board('open_B.s1p'))]],switches:[all(board('sw_reverse.s1p')),all(board('sw_forward.s1p'))],dut:all(board('line_15mm.s2p'))});
 assert.ok(good(second).length>=447,String(good(second).length));
});
test('files with different points use only what every file measured',async()=>{
 const n=net(fx.line['4'][0],2),pickRows=k=>({...n,freqHz:Float64Array.from(k,i=>n.freqHz[i]),data:Float64Array.from(k.flatMap(i=>[...n.data.slice(8*i,8*i+8)])),mask:new Uint8Array(4*k.length).fill(1),sourceId:'part'+k.join()});
 const g=commonGrid([n,pickRows([1,2,4,7])]);assert.deepEqual([...g.hz],[1,2,4,7].map(i=>fx.hz[i]));assert.deepEqual([...g.at[1]],[0,1,2,3]);
 assert.equal(commonGrid([n,{...n,freqHz:n.freqHz.map(f=>f+5e6)}]).hz.length,0);
 // Unit conversion leaves a last-digit difference; that is still the same frequency.
 assert.equal(commonGrid([n,{...n,freqHz:n.freqHz.map(f=>f*(1+2e-16)+1e-7)}]).hz.length,fx.hz.length);
 const o=await runCalibration({method:'deembed',dut:all(pickRows([1,2,4,7])),left:all(net(fx.hz.map(()=>[0,0,1,0,1,0,0,0]),2)),right:all(net(fx.hz.map(()=>[0,0,1,0,1,0,0,0]),2))});
 assert.equal(good(o).length,4);
 // Known fixtures may have been measured with another reference than the device: they are converted to that of the device.
 const {referredTo}=require('../../build/packages/calibration/workflow'),seventyFive=referredTo(n,75),same=await runCalibration({method:'deembed',dut:all(n),left:all(n),right:all(n)}),mixed=await runCalibration({method:'deembed',dut:all(n),left:all(seventyFive),right:all(n)});
 assert.equal(mixed.z0,50);assert.ok(good(mixed).length>0);good(mixed).forEach((r,k)=>r.s.forEach((row,a)=>row.forEach((v,b)=>{const w=good(same)[k].s[a][b];assert.ok(Math.hypot(v.re-w.re,v.im-w.im)<1e-11)})));
 const other=await runCalibration({method:'deembed',dut:all(seventyFive),left:all(n),right:all(n)});assert.equal(other.z0,75);
 // The standards of a calibration may not: the error boxes are in the numbers.
 await assert.rejects(runCalibration({method:'split',dut:all(n),thru:all({...n,z0:[{re:75,im:0},{re:75,im:0}],sourceId:'other'}),symmetryTolerance:.05}),/參考阻抗/);
});
test('fixture removal: two fixture files, one 2x-thru board, and a clear refusal',async()=>{
 const {cascadeScattering}=require(B+'rf-core/two-port'),z=(re,im=0)=>({re,im}),N=200,hz=Array.from({length:N},(_,i)=>(i+1)*5e7);
 const make=f=>{const rows=hz.map(f);return {ports:2,waveDef:'power',freqHz:Float64Array.from(hz),data:Float64Array.from(rows.flat(2).flatMap(c=>[c.re,c.im])),mask:new Uint8Array(4*N).fill(1),z0:[z(50),z(50)],sourceId:'m'+(++id)}};
 // Half a fixture: a small mismatch in front of a lossy line, the same from both ends.
 const line=(f,ps)=>{const a=Math.exp(-f/1e11),p=-2*Math.PI*f*ps*1e-12,t=z(a*Math.cos(p),a*Math.sin(p));return [[z(0),t],[t,z(0)]]},step=(r,s)=>[[z(r),z(s)],[z(s),z(-r)]],bump=r=>step(r,Math.sqrt(1-r*r));
 const half=f=>cascadeScattering(cascadeScattering(line(f,40),bump(.05)),cascadeScattering(line(f,30),bump(-.05))),flip=m=>[[m[1][1],m[1][0]],[m[0][1],m[0][0]]];
 const device=f=>[[z(.2,.1),z(.3,-.1)],[z(1.5,.4),z(-.1,.2)]],whole=f=>cascadeScattering(cascadeScattering(half(f),device(f)),flip(half(f))),measured=()=>make(whole);
 const far=o=>Math.max(...good(o).flatMap(r=>{const d=device();return r.s.flatMap((q,i)=>q.map((c,j)=>Math.hypot(c.re-d[i][j].re,c.im-d[i][j].im)))}));
 const two=await runCalibration({method:'deembed',dut:all(measured()),left:all(make(half)),right:all(make(f=>flip(half(f))))});assert.equal(good(two).length,N);assert.ok(far(two)<1e-10,String(far(two)));
 const halfOnly=await runCalibration({method:'split',dut:all(make(f=>{const h=line(f,70);return cascadeScattering(cascadeScattering(h,device(f)),h)})),thru:all(make(f=>line(f,140).map(r=>r.map(c=>{const g=Math.exp(-f/1e11);return z(c.re*g,c.im*g)})))),symmetryTolerance:.05});
 assert.equal(good(halfOnly).length,N,JSON.stringify(halfOnly.rows.find(r=>r.reason)));assert.ok(far(halfOnly)<1e-9,String(far(halfOnly)));
 const crooked=await runCalibration({method:'split',dut:all(measured()),thru:all(make(f=>cascadeScattering(bump(.4),line(f,140)))),symmetryTolerance:.05});
 // Its two reflections differ in phase, so they agree only at the odd frequency where the phase turns round.
 assert.ok(good(crooked).length<.05*N);assert.match(crooked.rows[0].reason,/不對稱/);
});
test('a file at another impedance is brought to that of the result, and missing values stay missing',()=>{
 const {referredTo}=require('../../build/packages/calibration/workflow');
 // A 100 ohm resistor to ground is 0 at 100 ohm, 1/3 at 50 ohm.
 const one={ports:1,z0:[{re:100,im:0}],sourceId:'r',waveDef:'power',freqHz:Float64Array.of(1e9,2e9),data:Float64Array.of(0,0,0,0),mask:Uint8Array.of(1,0)},to=referredTo(one,50);
 assert.ok(Math.abs(to.data[0]-1/3)<1e-15);assert.deepEqual([...to.mask],[1,0]);assert.equal(to.z0[0].re,50);assert.equal(referredTo(one,100),one);assert.equal(referredTo(one,1),one);const plain={...one,z0:[{re:1,im:0}]};assert.equal(referredTo(plain,50),plain);assert.equal(referredTo({...one,z0:[{re:50,im:1}]},50),undefined);
 // A matched thru between 50 and 75 ohm ports seen at 50 ohm on both sides, by hand: series nothing, so S21 is 1.
 const step=.2,t=Math.sqrt(1-step*step),two={ports:2,z0:[{re:50,im:0},{re:75,im:0}],sourceId:'t',waveDef:'power',freqHz:Float64Array.of(1e9),data:Float64Array.of(step,0,t,0,t,0,-step,0),mask:Uint8Array.of(1,1,1,1)},at50=referredTo(two,50);
 [0,0,1,0,1,0,0,0].forEach((v,k)=>assert.ok(Math.abs(at50.data[k]-v)<1e-12));
});
test('planes at the ends of a long thru multiply what the lines differ by',()=>{
 const {lossGrowth}=require('../../build/packages/calibration/workflow'),job=(plane,...mm)=>({method:'trl',plane,lines:mm.map(l=>({lengthM:l/1e3,picks:[]}))});
 assert.ok(Math.abs(lossGrowth(job('thru-ends',25,33))-25/8)<1e-9);assert.equal(lossGrowth(job('thru-midpoint',25,33)),0);assert.equal(lossGrowth(job('thru-ends',0,8)),0);assert.ok(Math.abs(lossGrowth(job('thru-ends',25,33,75))-.5)<1e-12);
});
test('a load file in the place of the short or the open is found at every port, and nothing else is claimed',async()=>{
 const one={re:1,im:0},zero={re:0,im:0},div=(a,b)=>{const m=b.re**2+b.im**2;return {re:(a.re*b.re+a.im*b.im)/m,im:(a.im*b.re-a.re*b.im)/m}},sub=(a,b)=>({re:a.re-b.re,im:a.im-b.im});
 const hz=Array.from({length:60},(_,k)=>(k+1)*1e8),box=k=>{const t=-2*Math.PI*hz[k]*1e-10;return {d:{re:.05*Math.cos(t),im:.05*Math.sin(t)},s:{re:.1*Math.cos(3*t),im:.1*Math.sin(3*t)},t:{re:.9*Math.cos(2*t),im:.9*Math.sin(2*t)}}};
 const reading=(g,id)=>parseTouchstone(id+'.s1p','# Hz S RI R 50\n'+hz.map((f,k)=>{const b=box(k),m=add(b.d,div(mul(b.t,g),sub(one,mul(b.s,g))));return [f,m.re,m.im].join(' ')}).join('\n'),id),file=(g,id)=>all(reading(g,id));
 const short=file({re:-1,im:0},'s'),load=file(zero,'l'),open=file(one,'o'),dut=file({re:.3,im:.4},'d'),definitions={short:{kind:'ideal'},open:{kind:'ideal'},load:{kind:'ideal'},thru:{kind:'ideal'}},run=measured=>runCalibration({method:'sol',dut,measured,definitions});
 assert.equal((await run({short,load,open})).misplaced,undefined);assert.equal((await run({short:open,load,open:short})).misplaced,undefined,'a short and an open that changed places cannot be told');
 for(const [m,at] of [[{short:load,load:short,open},0],[{short,load:open,open:load},2]]){const [q]=(await run(m)).misplaced;assert.equal(q.port,0);assert.equal(q.load,at);assert.ok(Math.abs(q.match-3)<.5,String(q.match))}
});
