'use strict';
// Same runner, same deterministic fixtures, isolated subprocess per feature,
// independently built parent/current. Timing alarms are diagnostic until noise
// is characterized; digest mismatch is a hard failure for unchanged contracts.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process'),{performance}=require('node:perf_hooks'),{createHash}=require('node:crypto'),assert=require('node:assert/strict');
const sizes=[10000,100000],features=['complex-div','parse','trace-db','trace-phase','trace-delay','xy','smith','polar','curve-add','curve-sub','curve-mul','curve-div','curve-phase','intersection','marker','csv','s1p','sweep-s','sweep-z','sweep-y','sweep-abcd','sweep-gain','sweep-stability','sol','twelve-term','known-thru','solt-sweep','solt-repeat-dut','kit-reflection-fit','kit-thru-fit','kit-model-export','resolve-repeat','cascade-network','deembed-network','verify-network','kit-offset-search','kit-offset-z0-search','kit-offset-polynomial','line-single','line-two','trl-unknown','trl-repeat-dut','trl-multiline'];
// Outputs that were changed on purpose: the exact text before and after, each looked at. Anything else that differs still fails.
// smith, 2026-12: the grid thins toward high impedance; the path of the data curve is the same, character by character.
// xy, 2026-12: a long line keeps the points of each half unit of the frame instead of each 1/800 of the list. Against the picture with every point,
// pixels that differ by more than 32/255: 278 before and 28 now at 10,000 points, 92,640 and 11,795 at 100,000.
// trl-multiline, trl-unknown, trl-repeat-dut, 2027-01: the propagation is followed from point to point, and the transmission comes from all lines. On
// these lines without errors the calibrated devices differ by at most 9e-16 and the propagation by 4e-14; the multiline diagnostics hold the phases too.
// line-single, line-two, 2027-01: the rows have other fields, for the line that all frequencies give together. The propagation differs by at most 1e-10 of itself.
// sweep-stability, 2027-01: K, |Delta| and both mu are the same; the verdict follows from mu alone, and the safe mismatch and the largest power ratio are new.
// deembed-network, 2027-01: both fixtures come off in one step, and a row has one more field. The values differ by at most 1.4e-15.
const reviewed={
 'aed0017260235064f229ce37cd5cbaf1a64992aff46b727c4b63ddffef45a3f1':'1c5a14cc38c944e914a7f3442f60cf775f77ed6e4c805e83b6cf205d74d1b741',
 '45d9ebb8b06825ccffa64a1f25f48c703ef1c5ac367ded14e34fca2d270e2c1b':'6bf18a676205004a095d1dedc662c6db55ff493975569b62c672c0f2449ed8e2',
 '52ed12d53015154eca0d1bc4cbd9877a11dafd2038d9f1d2f07c45d0d4f59f51':'a2fcc0d8a0e01ea295b62d5b80e16e5125c8b2c5029d1b73b9693406ef904d40',
 'e7d8e9d77a1b63f310fc77d2850574feabe3e022833cacb7d6530d47685d3095':'cbc27ae6ef097957597a31edaa75b6dab1bc6c65416b6cdd78cc81a9bb994d78',
 'af986aae2fb91ace819970455e8455f8b729c2fbafc5dc3b05acf87141ef169e':'39aa7a02c0ad29d0278105f2f13f1f11353e015e635dfd813e7c292f3eea9fb7',
 '64ade4821daa1447971384e5a825f957ac2c6828ff5d77d5c552bbac295337cc':'dc6fec41dc8a67e7dd69fe5ec6a3e3d8d8970da208ef329966fecfa94b74b460',
 'b488931f1eb50966c6d81c4b04ebbf2eda2ff4cae796d49797add844f73df87f':'13b4426a051048ba41181232b5c6f22099c0d1839d95ad4447c83101a127db6b',
 '9228381a12a4771da3010de6be5ee13f791e2129bcb38bdd3f0377db93463a95':'e5f521981e3d11f60290b353ef8d8030021099d2c93a8990428022230ddbf5a8',
 'efe8ad609bd0ded959507fe054d6b9e406c09fc7a7131a12ca8be2973cf6cae8':'67f645e25b31d32211f27704fb5c7c6b1c6507e62fd546e0db88e731b9828aa7',
 '1241701b6e8e86afef7c238cfdb0de52d3a6477b973751f0f1dcd59f08c040df':'4585988118b3a088615549f4281311dd8bfddce11463f8f49b67b30d6443a2e8',
 '355a38e8ff5324369c74fc0ebcf44a2d06a4e1bae7bcd5d040ff4ca418010d92':'447349ea2d297d4d242fa9a0585ac4ef7360d98297c093c762b3120383a07849',
 '1444dc6c1af4543602c76943de00aea0adddbd4f4679e3c4be9e30aee9c41a3e':'2cd3320756aa8fea5138609926b7dffc5be12a060ab78c71dd0ad49e20c15e26',
 'df5948e17a436762eb0639897877b0250669a0b142c6c5c0d7fb58dc2ea1d501':'71b5a4734b25ae412c32f6231b638a6b34f98b39d0729684ab6bca2ed0b9c3fb',
 '0c4ba9b494436ab7fc31cd93a81afef6b0ba846cdb4283e0827e2f679f67cd00':'47831cf29da6ae775dcc21830ba767dc2052b39fa163450777d71b1580e384c8',
 '4105fb24af6a30a69aa9acec915b9d21780951b003671f01dcdb198e2cd282b5':'55bf812070abd3102867fabe1d187a3516268ef95a4cde7078164393bc1cf7ff',
};
const same=(now,before,why)=>{if(reviewed[before]!==now)assert.equal(now,before,why)};
const cap=(k,n)=>k==='kit-offset-polynomial'?Math.min(n,10000):k==='solt-repeat-dut'?Math.min(n,10000):['trl-multiline'].includes(k)?Math.min(n,1000):['trl-unknown','trl-repeat-dut'].includes(k)?Math.min(n,10000):k.startsWith('line-')?Math.min(n,50000):k.startsWith('sweep-')?Math.min(n,50000):['sol','twelve-term','known-thru','solt-sweep','kit-reflection-fit','kit-thru-fit','kit-model-export','cascade-network','deembed-network','verify-network','kit-offset-search','kit-offset-z0-search'].includes(k)?Math.min(n,50000):n;
const priority=['trl-multiline','complex-div','trl-repeat-dut','trl-unknown','deembed-network','solt-repeat-dut','solt-sweep','kit-offset-polynomial','xy'];
const rank=k=>priority.includes(k)?priority.indexOf(k):priority.length;
const cases=features.flatMap(k=>[...new Set(sizes.map(n=>cap(k,n)))].map(n=>[k,n])).sort((a,b)=>rank(a[0])-rank(b[0]));
const digest=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v,(_k,x)=>typeof x==='number'&&!Number.isFinite(x)?String(x):x)).digest('hex');
function runChild(root,kind,count){
 const get=p=>require(path.join(root,'packages',p));
 const {parseTouchstone}=get('parsers/touchstone'),{trace}=get('chart/xy'),{renderPlot}=get('chart/multi'),{curveMath,phaseCurveMath,intersections,curveCsv}=get('chart/operations');
 const {nearestRfFrequency}=get('app/rf-marker'),{networkSweep}=get('analysis/network-sweep'),{solRows}=get('calibration/session'),{writeTouchstone}=get('project/touchstone-writer');
 const text='# Hz S RI R 50\n'+Array.from({length:count},(_,i)=>(1e6+i*1000)+' .1 .02 .8 .01 .02 .01 .2 .01').join('\n')+'\n';
 const n=parseTouchstone('x.s2p',text),one=(id,v)=>({...parseTouchstone('x.s1p','# Hz S RI R 50\n'+Array.from({length:count},(_,i)=>(1e6+i*1000)+' '+v+' 0').join('\n')+'\n'),sourceId:id});
 const a=Array.from({length:count},(_,i)=>({x:i*2+1,y:i%997===0?NaN:Math.sin(i*.01)})),b=Array.from({length:count},(_,i)=>({x:i*2+2,y:Math.cos(i*.01)}));
 const c=[{id:'a',name:'S11',color:'#315d89',points:a}];
 let fixture;
 if(['sol','s1p'].includes(kind)){const dut=one('dut',.25),known=[one('short',-1),one('load',0),one('open',1)];fixture={dut,known,measured:known};}
 let fn;
 if(kind==='complex-div'){const {div}=get('rf-core/complex'),data=Array.from({length:count},(_,i)=>[{re:Math.sin(i*.17),im:Math.cos(i*.13)},{re:.5+Math.sin(i*.11)*.4,im:.3+Math.cos(i*.19)*.2}]);fn=()=>data.map(([a,b])=>div(a,b));}
 else if(kind==='parse')fn=()=>{const v=parseTouchstone('x.s2p',text);return [Array.from(v.freqHz),Array.from(v.data),Array.from(v.mask)]};
 else if(kind.startsWith('trace-'))fn=()=>trace(n,0,0,({db:'db',phase:'phase-unwrapped',delay:'group-delay'})[kind.slice(6)],1e9,'engineering-v2');
 else if(['xy','smith','polar'].includes(kind))fn=()=>renderPlot({id:'p',title:'bench',kind,grid:'z',traces:[],markers:[]},kind==='xy'?c:[{...c[0],points:a.map(p=>({x:Number.isFinite(p.y)?p.y:NaN,y:Number.isFinite(p.y)?p.y*.5:NaN}))}]);
 else if(kind==='curve-phase')fn=()=>phaseCurveMath(a,b,'sub');
 else if(kind.startsWith('curve-'))fn=()=>curveMath(a,b,kind.slice(6));
 else if(kind==='intersection')fn=()=>intersections(a,b);
 else if(kind==='marker')fn=()=>nearestRfFrequency(n,0,0,1e6+(count-2)*1000);
 else if(kind==='csv')fn=()=>curveCsv('S11','Hz','ratio',a);
 else if(kind==='s1p')fn=()=>writeTouchstone(fixture.dut);
 else if(kind.startsWith('sweep-'))fn=()=>[...networkSweep(n,kind.slice(6))];
 else if(kind==='sol')fn=()=>[...solRows(fixture)];
 else if(kind==='twelve-term'||kind==='known-thru'){const file=path.join(root,'packages/calibration/twelve-term.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file),c=(re,im=0)=>({re,im}),f={directivity:c(.03,.01),sourceMatch:c(.12,-.07),reflectionTracking:c(.88,.04),loadMatch:c(.11,.03),transmissionTracking:c(.75,-.1),isolation:c(.002,.003)},r={...f,loadMatch:c(.04,-.09),sourceMatch:c(-.08,.06)},e={forward:f,reverse:r},m=api.embedTwelveTerm([[c(.25,.1),c(.015,-.03)],[c(1.7,-.4),c(-.13,.08)]],e);if(kind==='known-thru'){if(!api.solveKnownThru)return {status:'not-available'};const known=[[c(.07,.04),c(.61,-.3)],[c(.72,-.21),c(-.05,.08)]],measured=api.embedTwelveTerm(known,e),iso={forward:f.isolation,reverse:r.isolation};fn=()=>Array.from({length:count},()=>api.solveKnownThru(f,r,known,measured,iso));}else fn=()=>Array.from({length:count},()=>api.correctTwelveTerm(m,e));}
 else if(kind==='solt-sweep'||kind==='solt-repeat-dut'){
  const {calibrateSeparateSoltBatch}=get('calibration/solt-sweep'),pair=(id,g)=>[one(id+'1',g),one(id+'2',g)];
  const thru=id=>{const data=new Float64Array(count*8);for(let i=0;i<count;i++)data[i*8+2]=data[i*8+4]=1;return {...n,sourceId:id,data,mask:new Uint8Array(count*4).fill(1)};};
  const s={known:[pair('ks',-1),pair('ko',1),pair('kl',0)],measured:[pair('ms',-1),pair('mo',1),pair('ml',0)],knownThru:thru('kt'),measuredThru:thru('mt'),isolation:{kind:'explicit-zero'}};
  const duts=Array.from({length:kind==='solt-sweep'?1:5},(_,i)=>{const data=n.data.slice();for(let j=0;j<count;j++)data[j*8]=.1+i*.01;return {...n,sourceId:'dut'+i,data};});
  fn=()=>{const rows=[...calibrateSeparateSoltBatch({...s,duts})];assert.ok(rows.every(q=>q.rows.every(r=>r.status==='ok')));return rows;};
 }
 else if(kind==='kit-reflection-fit'){const file=path.join(root,'packages/calibration/kit-fit.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file),standard=one('short',-1);fn=()=>api.fitReflectionKit(standard,'short',{delayPs:0,lossGohmPerS:0,offsetZ0:50},3,0,1e12,1e-8);}
 else if(kind==='kit-thru-fit'){const file=path.join(root,'packages/calibration/kit-fit.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file);const o={delayPs:42,lossGohmPerS:.5,offsetZ0:50},data=new Float64Array(count*8);for(let i=0;i<count;i++){const s=api.kitLine(n.freqHz[i],o,50);data.set(s.flatMap(v=>[v.re,v.im]),i*8);}const model={...n,data};fn=()=>{const q=api.fitThruKit(model,{delayPs:40,lossGohmPerS:.6,offsetZ0:50},0,1e12,1e-5);assert.ok(q.accepted,JSON.stringify({offset:q.offset,maxError:q.maxError}));return q;};}
 else if(kind==='kit-model-export'){const file=path.join(root,'packages/calibration/kit-fit.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file);if(!api.kitModelNetwork)return {status:'not-available'};const q=api.fitReflectionKit(one('short',-1),'short',{delayPs:0,lossGohmPerS:0,offsetZ0:50},0,0,1e12,1e-8);assert.ok(q.accepted);fn=()=>writeTouchstone(api.kitModelNetwork(q));}
 else if(kind==='resolve-repeat'){const {ownParsed}=get('model/parsed-ownership'),{resolveCurves}=get('app/resolve-plot'),v=ownParsed({net:n,table:undefined}),plot={id:'p',title:'bench',kind:'xy',grid:'z',traces:[{id:'a',sourceId:'x',param:'0,0',mode:'db',name:'S11',color:'#315d89',projectionVersion:2}],markers:[]};const file=path.join(root,'packages/app/projection-cache.js'),cache=fs.existsSync(file)?new (require(file).ProjectionCache)():undefined;resolveCurves(plot,()=>v,cache);fn=()=>resolveCurves(plot,()=>v,cache);}
 else if(['cascade-network','deembed-network','verify-network'].includes(kind)){const file=path.join(root,'packages/analysis/two-port-workspace.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file),mode=kind.split('-')[0],a={...n,sourceId:'a'},b={...n,sourceId:'b'},nets=mode==='deembed'?[a,b,{...n,sourceId:'c'}]:[a,b];fn=()=>[...api.connectionRows(mode,nets)];}
 else if(kind==='kit-offset-search'||kind==='kit-offset-z0-search'||kind==='kit-offset-polynomial'){const file=path.join(root,'packages/calibration/offset-search.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file);const standard=one('short',-1);if(kind==='kit-offset-polynomial'){for(let i=0;i<count;i++){const f=standard.freqHz[i],x=2*Math.PI*f*(30e-12+1e-22*f)/50;standard.data[2*i]=(x*x-1)/(1+x*x);standard.data[2*i+1]=2*x/(1+x*x);}}fn=()=>api.searchReflectionOffset(standard,'short',{delayPs:0,lossGohmPerS:0,offsetZ0:50},{minDelayPs:0,maxDelayPs:80,minLoss:0,maxLoss:2,offsetZ0:50,...(kind==='kit-offset-z0-search'||kind==='kit-offset-polynomial'?{minZ0:35,maxZ0:75}:{})},kind==='kit-offset-polynomial'?3:0,0,1e12,1e-8);}
 else if(kind==='trl-multiline'){
  const file=path.join(root,'packages/calibration/trl-multiline.js');if(!fs.existsSync(file))return {status:'not-available'};
  const {prepareMultilineTrl}=require(file),v=2e8,c=(re,im=0)=>({re,im});
  // Synthetic timing workload only; independent physical accuracy evidence lives in measured-reference CI.
  const inputs=Array.from({length:count},(_,i)=>{const frequencyHz=1e9+i*10000;return {frequencyHz,referenceOhms:50,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,expectedPerM:c(0,2*Math.PI*frequencyHz/v),measurementState:'common-error-boxes-switch-terms-resolved',isolation:'explicit-zero-assumption',measuredPort1Reflect:c(-.9,.02),measuredPort2Reflect:c(-.9,.02),reflectOffsetM:0,expectedReflectPhaseRad:Math.PI,outputPlane:'thru-ends',lines:Array.from({length:8},(_,j)=>{const lengthM=j*.003,a=-2*Math.PI*frequencyHz*lengthM/v,t=c(Math.exp(-.3*lengthM)*Math.cos(a),Math.exp(-.3*lengthM)*Math.sin(a));return {lengthM,measured:[[c(0),t],[t,c(0)]]};})};});
  const dut=[[c(.2,.1),c(.3,-.1)],[c(.7,.1),c(-.1,.05)]];
  fn=()=>inputs.map(q=>{const r=prepareMultilineTrl(q);return {diagnostics:r.diagnostics,calibrated:r.apply(dut)};});
 }
 else if(kind==='trl-unknown'||kind==='trl-repeat-dut'){
  const file=path.join(root,'packages/calibration/trl-known-reflect.js');if(!fs.existsSync(file))return {status:'not-available'};
  const {prepareUnknownReflectTrl}=require(file),c=(re,im=0)=>({re,im}),v=2e8,d=.02;
  const cases=Array.from({length:count},(_,i)=>{const frequencyHz=1e9+i*10000,a=-2*Math.PI*frequencyHz*d/v,p=c(Math.exp(-.3*d)*Math.cos(a),Math.exp(-.3*d)*Math.sin(a));return {thru:[[c(0),c(1)],[c(1),c(0)]],line:[[c(0),p],[p,c(0)]],dut:[[c(.2,.1),c(.3,-.1)],[c(.7,.1),c(-.1,.05)]],referenceOhms:50,deltaLengthM:d,frequencyHz,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,expectedPerM:c(0,2*Math.PI*frequencyHz/v),measurementState:'common-error-boxes-switch-terms-resolved',thruLengthM:0,measuredPort1Reflect:c(-.9,.02),measuredPort2Reflect:c(-.9,.02),expectedReflectPhaseRad:Math.PI};});
  fn=()=>cases.map(q=>{if(kind==='trl-repeat-dut'){const p=prepareUnknownReflectTrl(q);return Array.from({length:5},(_,i)=>{const dut=[[c(.2+i*.01,.1),q.dut[0][1]],q.dut[1]],r=p.apply(dut);assert.ok(Math.abs(r.calibrated[1][0].re-.7)<1e-8);return r;});}const r=prepareUnknownReflectTrl(q).apply(q.dut);assert.ok(Math.abs(r.calibrated[1][0].re-.7)<1e-8);return r;});
 }
 else if(kind==='line-single'||kind==='line-two'){
  const file=path.join(root,'packages/analysis/line-sweep.js');if(!fs.existsSync(file))return {status:'not-available'};
  const {characterizeLineSweep,characterizeLine}=require(file),v=2e8,make=(length,sourceId)=>{const data=new Float64Array(count*8);for(let i=0;i<count;i++){const p=-2*Math.PI*n.freqHz[i]*length/v;for(const k of [2,4]){data[i*8+k]=Math.cos(p);data[i*8+k+1]=Math.sin(p);}}return {...n,data,sourceId,mask:new Uint8Array(count*4).fill(1)};};
  const input={longer:make(.04,'long'),lengthM:.04,referencePlane:'calibrated-line-ends',phaseVelocityMin:1.99e8,phaseVelocityMax:2.01e8,calibratedEnds:true,permittivity:(299792458/v)**2,...(kind==='line-two'?{shorter:{network:make(.01,'short'),lengthM:.01}}:{})};
  fn=()=>{const rows=characterizeLine?characterizeLine(input).rows:[...characterizeLineSweep(input)];assert.equal(rows.length,count);assert.ok(rows.every(q=>q.status==='ok'));return rows;};
 }
 const times=[];let hash,bytes;
 for(let i=0;i<8;i++){global.gc?.();const t=performance.now(),v=fn(),elapsed=performance.now()-t;const h=digest(v);if(hash!==undefined)assert.equal(h,hash,kind+' repeat changed');hash=h;bytes=typeof v==='string'?Buffer.byteLength(v):null;if(i>=1)times.push(elapsed);}
 const sorted=[...times].sort((a,b)=>a-b);
 return {status:'ok',medianMs:sorted[3],p95Ms:sorted[6],samplesMs:times,peakRssKiB:process.resourceUsage().maxRSS,outputBytes:bytes,digest:hash};
}
if(process.argv[2]==='--child'){console.log(JSON.stringify(runChild(process.argv[3],process.argv[4],Number(process.argv[5]))));}
else{
 const base=process.env.RF_PERF_BASELINE_BUILD;if(!base)throw Error('RF_PERF_BASELINE_BUILD required');
 const current=path.resolve('build'),out=[];
 const child=(root,k,n)=>{const p=spawnSync(process.execPath,['--expose-gc',__filename,'--child',path.resolve(root),k,String(n)],{encoding:'utf8',timeout:120000});if(p.status!==0)throw Error(p.stderr||p.stdout||String(p.error));return JSON.parse(p.stdout)};
 for(const [k,n] of cases){
  const first=out.length%2===0,old=first?child(base,k,n):null,now=child(current,k,n),before=old??child(base,k,n);
  assert.equal(now.status,'ok');let assessment='new-baseline',delta=null;
  if(before.status==='ok'){
   same(now.digest,before.digest,k+' output changed; explicitly review contract before changing benchmark');
   delta={medianMs:now.medianMs-before.medianMs,p95Ms:now.p95Ms-before.p95Ms,peakRssKiB:now.peakRssKiB-before.peakRssKiB};
   delta.percent=Object.fromEntries(['medianMs','p95Ms','peakRssKiB'].map(key=>[key,before[key]>0?100*delta[key]/before[key]:null]));
   assessment=delta.medianMs>Math.max(2,before.medianMs*.2)||delta.p95Ms>Math.max(5,before.p95Ms*.35)||delta.peakRssKiB>Math.max(16384,before.peakRssKiB*.2)?'investigate':delta.medianMs< -Math.max(2,before.medianMs*.2)?'improved-candidate':'within-diagnostic-band';
  }
  const item={feature:k,points:n,baseline:before,current:now,delta,assessment};
  if(assessment==='investigate'){
   const retryCurrent=first?child(current,k,n):null,retryBaseline=child(base,k,n),retryNow=retryCurrent??child(current,k,n);
   same(retryNow.digest,retryBaseline.digest,k+' retry output changed');
   const d={medianMs:retryNow.medianMs-retryBaseline.medianMs,p95Ms:retryNow.p95Ms-retryBaseline.p95Ms,peakRssKiB:retryNow.peakRssKiB-retryBaseline.peakRssKiB};
   const repeated=d.medianMs>Math.max(2,retryBaseline.medianMs*.2)||d.p95Ms>Math.max(5,retryBaseline.p95Ms*.35)||d.peakRssKiB>Math.max(16384,retryBaseline.peakRssKiB*.2);
   item.retry={baseline:retryBaseline,current:retryNow,delta:d,assessment:repeated?'investigate-repeated':'not-reproduced'};
  }
  out.push(item);console.log(JSON.stringify(item));
  fs.mkdirSync('release/performance',{recursive:true});fs.writeFileSync('release/performance/partial-cases.json',JSON.stringify({complete:false,expected:cases.length,completed:out.length,cases:out}));
 }
 // Existing workspace stage benchmark uses identical fixture and harness in
 // both revisions; retain raw stage samples rather than average unlike cases.
 const workspaceRun=root=>{
  // root is a build folder. Revisions from before the test folders were grouped keep this script in tests/.
  const script=['../tests/benchmark/benchmark-workspace.cjs','../tests/benchmark-workspace.cjs'].map(p=>path.resolve(root,p)).find(p=>fs.existsSync(p));
  assert.ok(script,'no workspace benchmark beside '+root);
  const result=spawnSync(process.execPath,['--expose-gc',script],{encoding:'utf8',timeout:240000});
  if(result.status!==0)throw Error(result.stderr||result.stdout||String(result.error));
  return result.stdout.trim().split('\n').map(l=>JSON.parse(l)).filter(x=>x.kind==='rf-workspace-benchmark');
 };
 const oldWorkspace=workspaceRun(base),newWorkspace=workspaceRun(current),workspace=[];
 assert.equal(oldWorkspace.length,newWorkspace.length);
 for(let i=0;i<newWorkspace.length;i++){
  const before=oldWorkspace[i],now=newWorkspace[i];assert.equal(before.points,now.points);assert.equal(before.ports,now.ports);assert.equal(before.rawBytes,now.rawBytes);
  for(const [key,v] of Object.entries(now.phases)){
   const old=before.phases[key],delta=v.medianMs-old.medianMs;
   workspace.push({feature:'workspace-'+key,ports:now.ports,points:now.points,baseline:old,current:v,assessment:delta>Math.max(2,old.medianMs*.2)||v.p95Ms-old.p95Ms>Math.max(5,old.p95Ms*.35)?'investigate':delta< -Math.max(2,old.medianMs*.2)?'improved-candidate':'within-diagnostic-band'});
  }
  workspace.push({feature:'workspace-resources',ports:now.ports,points:now.points,baseline:{peakRssKiB:before.peakProcessRssKiB,svgBytes:before.svgBytes,archiveBytes:before.archiveBytes,estimatedParsedBytes:before.estimatedParsedBytes},current:{peakRssKiB:now.peakProcessRssKiB,svgBytes:now.svgBytes,archiveBytes:now.archiveBytes,estimatedParsedBytes:now.estimatedParsedBytes},assessment:now.peakProcessRssKiB-before.peakProcessRssKiB>Math.max(16384,before.peakProcessRssKiB*.2)?'investigate':'within-diagnostic-band'});
 }
 // Re-run the same workspace harness in reverse order when any stage alarms.
 if(workspace.some(q=>q.assessment==='investigate')){
  const retryCurrent=workspaceRun(current),retryBaseline=workspaceRun(base);
  for(const item of workspace.filter(q=>q.assessment==='investigate')){
   const old=retryBaseline.find(q=>q.ports===item.ports&&q.points===item.points),now=retryCurrent.find(q=>q.ports===item.ports&&q.points===item.points);
   assert.ok(old&&now);const key=item.feature.slice('workspace-'.length);
   if(key==='resources'){const diff=now.peakProcessRssKiB-old.peakProcessRssKiB;item.retry={baseline:old.peakProcessRssKiB,current:now.peakProcessRssKiB,assessment:diff>Math.max(16384,old.peakProcessRssKiB*.2)?'investigate-repeated':'not-reproduced'};}
   else{const a=old.phases[key],b=now.phases[key];item.retry={baseline:a,current:b,assessment:b.medianMs-a.medianMs>Math.max(2,a.medianMs*.2)||b.p95Ms-a.p95Ms>Math.max(5,a.p95Ms*.35)?'investigate-repeated':'not-reproduced'};}
  }
 }
 for(const item of workspace)console.log(JSON.stringify(item));
 const dir='release/performance';fs.mkdirSync(dir,{recursive:true});
 // Dedicated raw snapshot/Blob microbenchmark (same harness, exact bytes).
 const rawStage=spawnSync(process.execPath,['--expose-gc',path.resolve('tests/benchmark/benchmark-raw-blob.cjs'),base,current],{encoding:'utf8',timeout:180000});
 if(rawStage.status!==0)throw Error(rawStage.stderr||rawStage.stdout||String(rawStage.error));
 fs.writeFileSync(dir+'/raw-blob-comparison.json',rawStage.stdout);
 console.log('RAW_BLOB_STAGE '+rawStage.stdout.trim());
 fs.writeFileSync(dir+'/core-comparison.json',JSON.stringify({environment:{node:process.version,platform:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model,baseline:process.env.RF_PERF_BASELINE_SHA,current:process.env.GITHUB_SHA},cases:out,workspace,coverageGaps:['browser import/paint/input latency','PNG encoder','real browser project storage','XLSX/CSV/TSV parser','undo/redo','stability circle','deembedding','desktop','unsupported future functions']},null,2));
 fs.unlinkSync(dir+'/partial-cases.json');
 console.log('PERF cases='+out.length+' investigate='+out.filter(q=>q.assessment==='investigate').length);
}
