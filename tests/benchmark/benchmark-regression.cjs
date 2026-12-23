'use strict';
// Same runner, same deterministic fixtures, isolated subprocess per feature,
// independently built parent/current. Timing alarms are diagnostic until noise
// is characterized; digest mismatch is a hard failure for unchanged contracts.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process'),{performance}=require('node:perf_hooks'),{createHash}=require('node:crypto'),assert=require('node:assert/strict');
const sizes=[10000,100000],features=['complex-div','parse','trace-db','trace-phase','trace-delay','xy','smith','polar','curve-add','curve-sub','curve-mul','curve-div','curve-phase','intersection','marker','csv','s1p','sweep-s','sweep-z','sweep-y','sweep-abcd','sweep-gain','sweep-stability','sol','model','comparison','sol-solve','sol-apply','sol-cache-hit','twelve-term','known-thru','solt-sweep','solt-repeat-dut','solt-export','pcb-pair','pcb-termination','kit-reflection-fit','kit-thru-fit','kit-model-export','kit-fit-plot','resolve-repeat','kit-assignment','solt-result-repeat','cascade-network','deembed-network','verify-network','kit-offset-search','kit-offset-z0-search','kit-offset-polynomial','line-single','line-two','trl-unknown','trl-repeat-dut','trl-multiline-pairs','trl-joint-shortest','trl-joint-all-pair'];
const cap=(k,n)=>k==='kit-offset-polynomial'?Math.min(n,10000):k==='solt-repeat-dut'?Math.min(n,10000):['trl-multiline-pairs','trl-joint-shortest','trl-joint-all-pair'].includes(k)?Math.min(n,1000):['trl-unknown','trl-repeat-dut'].includes(k)?Math.min(n,10000):k.startsWith('line-')?Math.min(n,50000):k.startsWith('sweep-')?Math.min(n,50000):['sol','model','comparison','sol-solve','sol-apply','sol-cache-hit','twelve-term','known-thru','solt-sweep','solt-export','pcb-pair','pcb-termination','kit-reflection-fit','kit-thru-fit','kit-model-export','kit-fit-plot','kit-assignment','solt-result-repeat','cascade-network','deembed-network','verify-network','kit-offset-search','kit-offset-z0-search'].includes(k)?Math.min(n,50000):n;
const priority=['trl-joint-shortest','trl-joint-all-pair','trl-multiline-pairs','complex-div','trl-repeat-dut','trl-unknown','deembed-network','solt-repeat-dut','solt-sweep','kit-offset-polynomial','xy'];
const rank=k=>priority.includes(k)?priority.indexOf(k):priority.length;
const cases=features.flatMap(k=>[...new Set(sizes.map(n=>cap(k,n)))].map(n=>[k,n])).sort((a,b)=>rank(a[0])-rank(b[0]));
const digest=v=>createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v,(_k,x)=>typeof x==='number'&&!Number.isFinite(x)?String(x):x)).digest('hex');
function runChild(root,kind,count){
 const get=p=>require(path.join(root,'packages',p));
 const {parseTouchstone}=get('parsers/touchstone'),{trace}=get('chart/xy'),{renderPlot}=get('chart/multi'),{curveMath,phaseCurveMath,intersections,curveCsv}=get('chart/operations');
 const {nearestRfFrequency}=get('app/rf-marker'),{networkSweep}=get('analysis/network-sweep'),{solRows}=get('calibration/session'),{modeledStandard}=get('calibration/standard-network'),{writeTouchstone}=get('project/touchstone-writer');
 const text='# Hz S RI R 50\n'+Array.from({length:count},(_,i)=>(1e6+i*1000)+' .1 .02 .8 .01 .02 .01 .2 .01').join('\n')+'\n';
 const n=parseTouchstone('x.s2p',text),one=(id,v)=>({...parseTouchstone('x.s1p','# Hz S RI R 50\n'+Array.from({length:count},(_,i)=>(1e6+i*1000)+' '+v+' 0').join('\n')+'\n'),sourceId:id});
 const a=Array.from({length:count},(_,i)=>({x:i*2+1,y:i%997===0?NaN:Math.sin(i*.01)})),b=Array.from({length:count},(_,i)=>({x:i*2+2,y:Math.cos(i*.01)}));
 const c=[{id:'a',name:'S11',color:'#315d89',points:a}];
 let fixture,rows;
 if(['sol','model','comparison','s1p','sol-solve','sol-apply','sol-cache-hit'].includes(kind)){const dut=one('dut',.25),known=[one('short',-1),one('load',0),one('open',1)];fixture={dut,known,measured:known};if(kind==='comparison')rows=[...solRows(fixture)];}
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
 else if(kind==='model')fn=()=>writeTouchstone(modeledStandard(fixture.dut,{kind:'open',capacitanceF:1.5e-13},{delaySeconds:25e-12,oneWayLossDb:.2}));
 else if(kind==='sol-solve'||kind==='sol-apply'){const file=path.join(root,'packages/calibration/sol-coefficients.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file);if(kind==='sol-solve')fn=()=>api.solveSolCoefficients(fixture.known,fixture.measured);else{const coeff=api.solveSolCoefficients(fixture.known,fixture.measured);fn=()=>[...api.applySolCoefficients(coeff,fixture.dut)];}}
 else if(kind==='sol-cache-hit'){const file=path.join(root,'packages/calibration/coefficient-cache.js');if(!fs.existsSync(file))return {status:'not-available'};const {SolCoefficientCache}=require(file);const cache=new SolCoefficientCache();cache.resolve(fixture.known,fixture.measured);fn=()=>{const q=cache.resolve(fixture.known,fixture.measured);assert.ok(q.reused);return q.reused;};}
 else if(kind==='twelve-term'||kind==='known-thru'){const file=path.join(root,'packages/calibration/twelve-term.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file),c=(re,im=0)=>({re,im}),f={directivity:c(.03,.01),sourceMatch:c(.12,-.07),reflectionTracking:c(.88,.04),loadMatch:c(.11,.03),transmissionTracking:c(.75,-.1),isolation:c(.002,.003)},r={...f,loadMatch:c(.04,-.09),sourceMatch:c(-.08,.06)},e={forward:f,reverse:r},m=api.embedTwelveTerm([[c(.25,.1),c(.015,-.03)],[c(1.7,-.4),c(-.13,.08)]],e);if(kind==='known-thru'){if(!api.solveKnownThru)return {status:'not-available'};const known=[[c(.07,.04),c(.61,-.3)],[c(.72,-.21),c(-.05,.08)]],measured=api.embedTwelveTerm(known,e),iso={forward:f.isolation,reverse:r.isolation};fn=()=>Array.from({length:count},()=>api.solveKnownThru(f,r,known,measured,iso));}else fn=()=>Array.from({length:count},()=>api.correctTwelveTerm(m,e));}
 else if(kind==='solt-sweep'||kind==='solt-export'||kind==='solt-repeat-dut'){const file=path.join(root,'packages/calibration/solt-sweep.js');if(!fs.existsSync(file))return {status:'not-available'};const {calibrateSolt,calibrateSoltBatch}=require(file),net=(id,g,through=false)=>{const data=new Float64Array(count*8);for(let i=0;i<count;i++){data[i*8]=data[i*8+6]=g;if(through)data[i*8+2]=data[i*8+4]=1;}return {...n,sourceId:id,data,mask:new Uint8Array(count*4).fill(1)};},known=[net('ks',-1),net('ko',1),net('kl',0)],measured=[net('ms',-1),net('mo',1),net('ml',0)],s={known,measured,knownThru:net('kt',0,true),measuredThru:net('mt',0,true),dut:{...n,sourceId:'dut'},isolation:{kind:'explicit-zero'}};if(kind==='solt-repeat-dut'){const duts=Array.from({length:5},(_,i)=>{const data=s.dut.data.slice();for(let j=0;j<count;j++)data[j*8]=.1+i*.01;return {...s.dut,sourceId:'dut'+i,data};});fn=()=>{if(calibrateSoltBatch)return [...calibrateSoltBatch({...s,duts})];const rows=duts.map(dut=>[...calibrateSolt({...s,dut})]);return rows[0].map((r,i)=>({index:r.index,frequencyHz:r.frequencyHz,rows:rows.map(q=>q[i])}));};}else if(kind==='solt-export'){const exp=path.join(root,'packages/calibration/solt-export.js');if(!fs.existsSync(exp))return {status:'not-available'};const api=require(exp),rows=[...calibrateSolt(s)];assert.ok(rows.every(q=>q.status==='ok'));fn=()=>api.soltComparisonCsv(s.dut,rows);}else fn=()=>{const rows=[...calibrateSolt(s)];assert.ok(rows.every(q=>q.status==='ok'));return rows;};}
 else if(kind==='pcb-pair'||kind==='pcb-termination'){const file=path.join(root,'packages/calibration/pcb-standards.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file);if(kind==='pcb-pair'){const a=one('a',-.7),b=one('b',.4);fn=()=>writeTouchstone(api.pairReflectStandards(a,b));}else fn=()=>writeTouchstone(api.terminatedReflection(n,1,{re:.3,im:.2}));}
 else if(kind==='kit-reflection-fit'){const file=path.join(root,'packages/calibration/kit-fit.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file),standard=one('short',-1);fn=()=>api.fitReflectionKit(standard,'short',{delayPs:0,lossGohmPerS:0,offsetZ0:50},3,0,1e12,1e-8);}
 else if(kind==='kit-thru-fit'){const file=path.join(root,'packages/calibration/kit-fit.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file);if(api.KIT_THRU_FIT_VERSION!==2)return {status:'not-available',reason:'unvalidated previous optimizer; v2 baseline required'};const o={delayPs:42,lossGohmPerS:.5,offsetZ0:50},data=new Float64Array(count*8);for(let i=0;i<count;i++){const s=api.kitLine(n.freqHz[i],o,50);data.set(s.flatMap(v=>[v.re,v.im]),i*8);}const model={...n,data};fn=()=>{const q=api.fitThruKit(model,{delayPs:40,lossGohmPerS:.6,offsetZ0:50},0,1e12,1e-5);assert.ok(q.accepted,JSON.stringify({offset:q.offset,maxError:q.maxError}));return q;};}
 else if(kind==='kit-model-export'){const file=path.join(root,'packages/calibration/kit-fit.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file);if(!api.kitModelNetwork)return {status:'not-available'};const q=api.fitReflectionKit(one('short',-1),'short',{delayPs:0,lossGohmPerS:0,offsetZ0:50},0,0,1e12,1e-8);assert.ok(q.accepted);fn=()=>writeTouchstone(api.kitModelNetwork(q));}
 else if(kind==='kit-fit-plot'){const file=path.join(root,'packages/chart/kit-fit-plot.js');if(!fs.existsSync(file))return {status:'not-available'};const {kitFitPlot}=require(file),rows=Array.from({length:count},(_,i)=>({frequencyHz:1e6+i*1000,observed:[{re:.5,im:Math.sin(i*.001)*.3}],modeled:[{re:.49,im:Math.sin(i*.001)*.3}]}));fn=()=>kitFitPlot(rows,0,'S11','db');}
 else if(kind==='resolve-repeat'){const {ownParsed}=get('model/parsed-ownership'),{resolveCurves}=get('app/resolve-plot'),v=ownParsed({net:n,table:undefined}),plot={id:'p',title:'bench',kind:'xy',grid:'z',traces:[{id:'a',sourceId:'x',param:'0,0',mode:'db',name:'S11',color:'#315d89',projectionVersion:2}],markers:[]};const file=path.join(root,'packages/app/projection-cache.js'),cache=fs.existsSync(file)?new (require(file).ProjectionCache)():undefined;resolveCurves(plot,()=>v,cache);fn=()=>resolveCurves(plot,()=>v,cache);}
 else if(kind==='kit-assignment'){const file=path.join(root,'packages/calibration/kit-workspace.js');if(!fs.existsSync(file))return {status:'not-available'};const {KitWorkspace}=require(file),api=get('calibration/kit-fit'),q=api.fitReflectionKit(one('short',-1),'short',{delayPs:0,lossGohmPerS:0,offsetZ0:50},0,0,1e12,1e-8),w=new KitWorkspace(4);fn=()=>{w.assign('p1-short','a'.repeat(64),q);return w.snapshot();};}
 else if(kind==='solt-result-repeat'){const {ownParsed}=get('model/parsed-ownership'),{prepareSolt,idealSoltStandard}=get('calibration/solt-session'),{calibrateSolt}=get('calibration/solt-sweep'),own=x=>ownParsed({net:x,table:undefined}).net,dut=own({...n,sourceId:'dut'}),s={standardMode:'ideal',dut,measured:['short','load','open'].map(k=>own({...idealSoltStandard(dut,k),sourceId:k})),measuredThru:own({...idealSoltStandard(dut,'thru'),sourceId:'thru'}),isolation:{kind:'explicit-zero'}};const file=path.join(root,'packages/calibration/solt-result-cache.js'),cache=fs.existsSync(file)?new (require(file).SoltResultCache)():undefined;const fresh=()=>[...calibrateSolt(prepareSolt(s))];if(cache&&count<=cache.maxRows)cache.remember(s,fresh());fn=()=>cache?.lookup(s)??fresh();}
 else if(['cascade-network','deembed-network','verify-network'].includes(kind)){const file=path.join(root,'packages/analysis/two-port-workspace.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file),mode=kind.split('-')[0],a={...n,sourceId:'a'},b={...n,sourceId:'b'},nets=mode==='deembed'?[a,b,{...n,sourceId:'c'}]:[a,b];fn=()=>[...api.connectionRows(mode,nets)];}
 else if(kind==='kit-offset-search'||kind==='kit-offset-z0-search'||kind==='kit-offset-polynomial'){const file=path.join(root,'packages/calibration/offset-search.js');if(!fs.existsSync(file))return {status:'not-available'};const api=require(file);if(api.OFFSET_SEARCH_VERSION!==2)return {status:'not-available',reason:'v2 adds fixed baseline and minimax candidate evidence; changed result contract'};const standard=one('short',-1);if(kind==='kit-offset-polynomial'){for(let i=0;i<count;i++){const f=standard.freqHz[i],x=2*Math.PI*f*(30e-12+1e-22*f)/50;standard.data[2*i]=(x*x-1)/(1+x*x);standard.data[2*i+1]=2*x/(1+x*x);}}fn=()=>api.searchReflectionOffset(standard,'short',{delayPs:0,lossGohmPerS:0,offsetZ0:50},{minDelayPs:0,maxDelayPs:80,minLoss:0,maxLoss:2,offsetZ0:50,...(kind==='kit-offset-z0-search'||kind==='kit-offset-polynomial'?{minZ0:35,maxZ0:75}:{})},kind==='kit-offset-polynomial'?3:0,0,1e12,1e-8);}
 else if(kind==='trl-joint-shortest'||kind==='trl-joint-all-pair'){
  const file=path.join(root,'packages/calibration/trl-multiline-research.js');if(!fs.existsSync(file))return {status:'not-available'};
  const {prepareMultilineResearchTrl}=require(file),v=2e8,c=(re,im=0)=>({re,im});
  // Synthetic timing workload only; independent physical accuracy evidence lives in measured-reference CI.
  const inputs=Array.from({length:count},(_,i)=>{const frequencyHz=1e9+i*10000;return {frequencyHz,referenceOhms:50,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved',method:kind==='trl-joint-all-pair'?'all-pair-trace':'shortest-anchor',isolation:'explicit-zero-assumption',measuredPort1Reflect:c(-.9,.02),measuredPort2Reflect:c(-.9,.02),reflectOffsetM:0,expectedReflectPhaseRad:Math.PI,outputPlane:'thru-ends',lines:Array.from({length:8},(_,j)=>{const lengthM=j*.003,a=-2*Math.PI*frequencyHz*lengthM/v,t=c(Math.exp(-.3*lengthM)*Math.cos(a),Math.exp(-.3*lengthM)*Math.sin(a));return {lengthM,measured:[[c(0),t],[t,c(0)]]};})};});
  const dut=[[c(.2,.1),c(.3,-.1)],[c(.7,.1),c(-.1,.05)]];
  fn=()=>inputs.map(q=>{const r=prepareMultilineResearchTrl(q);return {diagnostics:r.diagnostics,calibrated:r.apply(dut)};});
 }
 else if(kind==='trl-multiline-pairs'){
  const file=path.join(root,'packages/calibration/trl-multiline-propagation.js');if(!fs.existsSync(file))return {status:'not-available'};
  const {estimateMultilinePropagation}=require(file),v=2e8,c=(re,im=0)=>({re,im});
  const inputs=Array.from({length:count},(_,i)=>{const frequencyHz=1e9+i*10000;return {frequencyHz,referenceOhms:50,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved',lines:Array.from({length:8},(_,j)=>{const lengthM=j*.003,a=-2*Math.PI*frequencyHz*lengthM/v,t=c(Math.exp(-.3*lengthM)*Math.cos(a),Math.exp(-.3*lengthM)*Math.sin(a));return {lengthM,measured:[[c(0),t],[t,c(0)]]};})};});
  fn=()=>inputs.map(q=>{const r=estimateMultilinePropagation(q);assert.equal(r.status,'estimated');return r;});
 }
 else if(kind==='trl-unknown'||kind==='trl-repeat-dut'){
  const file=path.join(root,'packages/calibration/trl-known-reflect.js');if(!fs.existsSync(file))return {status:'not-available'};
  const {calibrateUnknownReflectTrl,prepareUnknownReflectTrl}=require(file),c=(re,im=0)=>({re,im}),v=2e8,d=.02;
  const cases=Array.from({length:count},(_,i)=>{const frequencyHz=1e9+i*10000,a=-2*Math.PI*frequencyHz*d/v,p=c(Math.exp(-.3*d)*Math.cos(a),Math.exp(-.3*d)*Math.sin(a));return {thru:[[c(0),c(1)],[c(1),c(0)]],line:[[c(0),p],[p,c(0)]],dut:[[c(.2,.1),c(.3,-.1)],[c(.7,.1),c(-.1,.05)]],referenceOhms:50,deltaLengthM:d,frequencyHz,phaseVelocityMin:v*.999,phaseVelocityMax:v*1.001,measurementState:'common-error-boxes-switch-terms-resolved',thruLengthM:0,measuredPort1Reflect:c(-.9,.02),measuredPort2Reflect:c(-.9,.02),expectedReflectPhaseRad:Math.PI};});
  fn=()=>cases.map(q=>{if(kind==='trl-repeat-dut'){const p=prepareUnknownReflectTrl?.(q);return Array.from({length:5},(_,i)=>{const dut=[[c(.2+i*.01,.1),q.dut[0][1]],q.dut[1]],r=p?p.apply(dut):calibrateUnknownReflectTrl({...q,dut});assert.ok(Math.abs(r.calibrated[1][0].re-.7)<1e-8);return r;});}const r=calibrateUnknownReflectTrl(q);assert.ok(Math.abs(r.calibrated[1][0].re-.7)<1e-8);return r;});
 }
 else if(kind==='line-single'||kind==='line-two'){
  const file=path.join(root,'packages/analysis/line-sweep.js');if(!fs.existsSync(file))return {status:'not-available'};
  const {characterizeLineSweep}=require(file),v=2e8,make=(length,sourceId)=>{const data=new Float64Array(count*8);for(let i=0;i<count;i++){const p=-2*Math.PI*n.freqHz[i]*length/v;for(const k of [2,4]){data[i*8+k]=Math.cos(p);data[i*8+k+1]=Math.sin(p);}}return {...n,data,sourceId,mask:new Uint8Array(count*4).fill(1)};};
  const input={longer:make(.04,'long'),lengthM:.04,referencePlane:'calibrated-line-ends',phaseVelocityMin:1.99e8,phaseVelocityMax:2.01e8,...(kind==='line-two'?{shorter:{network:make(.01,'short'),lengthM:.01}}:{})};
  fn=()=>{const rows=[...characterizeLineSweep(input)];assert.equal(rows.length,count);assert.ok(rows.every(q=>q.status==='ok'));return rows;};
 }
 else if(kind==='comparison'){const file=path.join(root,'packages/calibration/comparison.js');if(!fs.existsSync(file))return {status:'not-available'};fn=()=>require(file).comparisonCsv(fixture.dut,rows);}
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
   assert.equal(now.digest,before.digest,k+' output changed; explicitly review contract before changing benchmark');
   delta={medianMs:now.medianMs-before.medianMs,p95Ms:now.p95Ms-before.p95Ms,peakRssKiB:now.peakRssKiB-before.peakRssKiB};
   delta.percent=Object.fromEntries(['medianMs','p95Ms','peakRssKiB'].map(key=>[key,before[key]>0?100*delta[key]/before[key]:null]));
   assessment=delta.medianMs>Math.max(2,before.medianMs*.2)||delta.p95Ms>Math.max(5,before.p95Ms*.35)||delta.peakRssKiB>Math.max(16384,before.peakRssKiB*.2)?'investigate':delta.medianMs< -Math.max(2,before.medianMs*.2)?'improved-candidate':'within-diagnostic-band';
  }
  const item={feature:k,points:n,baseline:before,current:now,delta,assessment};
  if(assessment==='investigate'){
   const retryCurrent=first?child(current,k,n):null,retryBaseline=child(base,k,n),retryNow=retryCurrent??child(current,k,n);
   assert.equal(retryNow.digest,retryBaseline.digest,k+' retry output changed');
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
