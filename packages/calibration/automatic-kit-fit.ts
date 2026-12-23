import type {NetworkView} from '../model/network';
import {evaluateKitModel,fitThruKit,kitModelNetwork,type KitKind} from './kit-fit';
import {createDataBasedKit,dataKitSlots} from './data-based-kit';
import {searchReflectionOffset,refineReflectionCandidate,type OffsetSearchResult} from './offset-search';

/** Only a trial seed, not a physical offset-delay measurement. Reject weak
 * reflections and near-Nyquist increments rather than guessing a branch. */
export function phaseDelaySeed(n:NetworkView,kind:KitKind,min:number,max:number):number|null{
 const p=n.ports,j=kind==='thru'?2:0;
 if(p!==(kind==='thru'?2:1))return null;
 let count=0,meanX=0,meanY=0,cov=0,varX=0,prev=0,unwrapped=0;
 for(let i=0;i<n.freqHz.length;i++){
  const f=n.freqHz.at(i)!;if(f<=0||f<min||f>max)continue;
  const k=i*p*p+j,re=n.data.at(2*k)!,im=n.data.at(2*k+1)!;
  if(!n.mask.at(k)||!Number.isFinite(re)||!Number.isFinite(im)||Math.hypot(re,im)<.1)return null;
  const phase=Math.atan2(im,re);
  if(count===0)unwrapped=phase;
  else{const delta=Math.atan2(Math.sin(phase-prev),Math.cos(phase-prev));if(Math.abs(delta)>.9*Math.PI)return null;unwrapped+=delta;}
  prev=phase;count++;
  const x=f/1e9,dx=x-meanX,dy=unwrapped-meanY;meanX+=dx/count;meanY+=dy/count;
  varX+=dx*(x-meanX);cov+=dx*(unwrapped-meanY);
 }
 const delay=-(cov/varX)*1000/(kind==='thru'?2*Math.PI:4*Math.PI);
 return count>=4&&Number.isFinite(delay)&&delay>=0&&delay<=500?delay:null;
}
/** Direct complex-S maximum minimization for the same Thru line model.
 * Bounded training-only search, retaining the prior candidate on failure. */
function refineThruCandidate(n:NetworkView,initial:ReturnType<typeof fitThruKit>,z:number,min:number,max:number,limit:number){
 let best=initial,attempted=0,acceptedSteps=0;
 const baseline={offset:{...best.offset},maxError:best.maxError,rmsError:best.rmsError,accepted:best.accepted};
 const bounds=[[0,500],[0,20],[.7*z,1.5*z]],axes=['delayPs','lossGohmPerS','offsetZ0'] as const;
 const steps=[Math.max(.1,best.offset.delayPs*.005),Math.max(.01,best.offset.lossGohmPerS*.1),best.offset.offsetZ0*.01];
 const maxEvaluations=Math.min(180,Math.floor(1000000/best.points));
 if(axes.every((key,i)=>best.offset[key]>=bounds[i][0]&&best.offset[key]<=bounds[i][1])){
  for(let pass=0;pass<30&&attempted<maxEvaluations;pass++){
   let improved=false;
   for(let i=0;i<3&&attempted<maxEvaluations;i++){
    const key=axes[i],origin=best.offset[key];
    for(const direction of [-1,1]){
     if(attempted>=maxEvaluations)break;
     const offset={...best.offset,[key]:Math.max(bounds[i][0],Math.min(bounds[i][1],origin+direction*steps[i]))};
     attempted++;
     try{const q=evaluateKitModel(n,'thru',offset,{},min,max,limit);
      if(q.maxError<best.maxError){best=q;improved=true;acceptedSteps++;}
     }catch{/* invalid candidate cannot win */}
    }
   }
   if(!improved)for(let i=0;i<3;i++)steps[i]/=2;
  }
 }
 return {best,refinement:{baseline,attempted,acceptedSteps,maxEvaluations}};
}
/** Minimax refinement of terminal coefficients in normalized coordinates
 * at a fixed candidate offset. Polynomial order and physical model are
 * unchanged. Select solely by complex-S error on the training grid.
 * Centering/scaling avoids ill-conditioned Hz-sized coefficient steps. */
export function refineReflectionCoefficients(n:NetworkView,kind:'open'|'short'|'load',order:number,initial:ReturnType<typeof evaluateKitModel>,min:number,max:number,limit:number){
 let best=initial,attempted=0,acceptedSteps=0;
 const baseline={offset:{...best.offset},parametersSI:{...best.parametersSI},maxError:best.maxError,rmsError:best.rmsError,accepted:best.accepted};
 const center=(best.minHz+best.maxHz)/2,span=(best.maxHz-best.minHz)/2,z=best.referenceZ0,prefix=kind==='open'?'C':'L';
 const unit=kind==='open'?1/(2*Math.PI*best.maxHz*z):z/(2*Math.PI*best.maxHz),choose=[[1],[1,1],[1,2,1],[1,3,3,1]];
 const initialValues=kind==='load'?[best.parametersSI.loadRealOhm/z,best.parametersSI.loadImagOhm/z]:Array.from({length:order+1},(_,k)=>
  Array.from({length:order-k+1},(_,i)=>best.parametersSI[prefix+(i+k)]*choose[i+k][k]*center**i*span**k/unit).reduce((s,v)=>s+v,0));
 const convert=(a:number[]):Record<string,number>=>{
  if(kind==='load')return {loadRealOhm:a[0]*z,loadImagOhm:a[1]*z};
  const result=[0,0,0,0];for(let j=0;j<=order;j++)for(let k=0;k<=j;k++)result[k]+=a[j]*unit*choose[j][k]*(-center/span)**(j-k)/span**k;
  return Object.fromEntries(result.map((v,i)=>[prefix+i,v]));
 };
 const maxEvaluations=Math.min(280,Math.floor(1000000/best.points));
 let values=initialValues,step=Math.max(.0005,Math.min(.05,best.maxError/2));
 if(values.every(Number.isFinite)&&span>0&&unit>0&&Number.isFinite(unit)){
  for(let pass=0;pass<35&&attempted<maxEvaluations;pass++){
   let improved=false;
   for(let i=0;i<values.length&&attempted<maxEvaluations;i++){
    const origin=values[i];for(const dir of [-1,1]){
     if(attempted>=maxEvaluations)break;
     const next=[...values];next[i]=origin+dir*step;if(kind==='load'&&next[0]<0)continue;
     attempted++;
     try{const q=evaluateKitModel(n,kind,initial.offset,convert(next),min,max,limit);
      if(q.maxError<best.maxError){best=q;values=next;improved=true;acceptedSteps++;}
     }catch{/* nonfinite or inadmissible candidate cannot win */}
    }
   }
   if(!improved)step/=2;
  }
 }
 return {best,refinement:{baseline,attempted,acceptedSteps,maxEvaluations}};
}
/** Same established coefficient model and residual gate as the direct path.
 * Rank candidates using training maximum only; never select on held-out data. */
export function fitAutomaticKit(n:NetworkView,kind:KitKind,order:number,min:number,max:number,limit:number,minimax=false){
 const z=n.z0[0]?.re;
 if(!Number.isFinite(z)||z<=0||n.z0.some(v=>v.im!==0||v.re!==z))throw Error('需要一致的正實數參考阻抗');
 const seed={delayPs:0,lossGohmPerS:0,offsetZ0:z};
 const bounds={minDelayPs:0,maxDelayPs:500,minLoss:0,maxLoss:20,offsetZ0:z};
 const baseSearch=kind==='thru'?null:searchReflectionOffset(n,kind,seed,bounds,order,min,max,limit);
 const baseline=baseSearch?.best??fitThruKit(n,seed,min,max,limit);let chosenSearch:OffsetSearchResult|null=baseSearch;
 const hint=phaseDelaySeed(n,kind,min,max);
 let best=baseline,selected='baseline',alternativeError:number|null=null,alternativeDiagnostic:string|null=null;
 try{
  const center=hint??Math.min(500,baseline.offset.delayPs);
  const trial={delayPs:center,lossGohmPerS:baseline.offset.lossGohmPerS||.5,offsetZ0:z};
  const trialSearch=kind==='thru'?null:searchReflectionOffset(n,kind,trial,{...bounds,minDelayPs:Math.max(0,center-40),maxDelayPs:Math.min(500,center+40),minZ0:.7*z,maxZ0:1.5*z},order,min,max,limit);const q=trialSearch?.best??fitThruKit(n,trial,min,max,limit);
  alternativeError=q.maxError;
  if(q.maxError<best.maxError){best=q;selected='additional-seed';chosenSearch=trialSearch;}
 }catch(e){alternativeDiagnostic=String(e);}
 let refinement:ReturnType<typeof refineReflectionCandidate>['refinement']|null=null;
 if((minimax||!best.accepted)&&kind!=='thru'&&chosenSearch){const r=refineReflectionCandidate(n,kind,chosenSearch,order,min,max,limit,best.accepted?36:192);refinement=r.refinement;if(r.best.maxError<best.maxError||r.best.maxError===best.maxError&&r.best.rmsError<best.rmsError){best=r.best;selected='minimax-refined';}}
 if(kind==='thru'&&!best.accepted){const r=refineThruCandidate(n,best,z,min,max,limit);refinement=r.refinement;if(r.best.maxError<best.maxError){best=r.best;selected='minimax-refined';}}
 let coefficientRefinement:ReturnType<typeof refineReflectionCoefficients>['refinement']|null=null;
 if(kind!=='thru'&&!best.accepted){const r=refineReflectionCoefficients(n,kind,order,best,min,max,limit);coefficientRefinement=r.refinement;if(r.best.maxError<best.maxError){best=r.best;selected='minimax-refined';}}
 return {best,baseline,hintDelayPs:hint,selected,alternativeError,alternativeDiagnostic,refinement,coefficientRefinement};
}

/** Retain band endpoints in training and reserve every third interior original
 * frequency for a fixed, disjoint validation set. Never select the model using
 * these observations. This checks frequency generalization, not hardware truth. */
function splitHoldout(n:NetworkView,min:number,max:number){
 const selected=Array.from(n.freqHz).map((f,i)=>({f,i})).filter(({f})=>f>0&&f>=min&&f<=max);
 if(selected.length<12)throw Error('留出驗證至少需要 12 個原始正頻點');
 const training:number[]=[],held:number[]=[];
 selected.forEach(({i},k)=>(k>0&&k<selected.length-1&&k%3===1?held:training).push(i));
 const subset=(indices:number[]):NetworkView=>{
  const size=n.ports*n.ports;
  return {...n,freqHz:Float64Array.from(indices,i=>n.freqHz.at(i)!),
   data:Float64Array.from(indices.flatMap(i=>Array.from({length:2*size},(_,j)=>n.data.at(2*size*i+j)!))),
   mask:Uint8Array.from(indices.flatMap(i=>Array.from({length:size},(_,j)=>n.mask.at(size*i+j)!)))};
 };
 return {training,held,trainingNet:subset(training),heldNet:subset(held)};
}
function evaluateHoldout(n:NetworkView,kind:KitKind,min:number,max:number,limit:number,split:ReturnType<typeof splitHoldout>,trainingFit:ReturnType<typeof evaluateKitModel>){
 const {training,held,heldNet}=split;
 const evaluation=evaluateKitModel(heldNet,kind,trainingFit.offset,trainingFit.parametersSI,min,max,limit);
 const {rows:unusedRows,...model}=trainingFit;void unusedRows;
 return {trainingPoints:training.length,validationPoints:held.length,validationFrequenciesHz:held.map(i=>n.freqHz.at(i)!),
  trainingModel:model,validationMaxError:evaluation.maxError,validationRmsError:evaluation.rmsError,
  accepted:trainingFit.accepted&&evaluation.accepted,scope:'disjoint original frequency samples of the same characterized standard; not independent hardware'};
}

export function validateAutomaticKitHoldout(n:NetworkView,kind:KitKind,min:number,max:number,limit:number,minimax=false){
 const split=splitHoldout(n,min,max);
 return evaluateHoldout(n,kind,min,max,limit,split,fitAutomaticKit(split.trainingNet,kind,3,min,max,limit,minimax).best);
}

/** Nested model-order evaluation for the established polynomial reflection
 * model. The outer reserved original knots never enter the inner order
 * selection; the final all-point candidate remains a candidate only. */
export function fitAutomaticReflectionOrder(n:NetworkView,kind:'open'|'short',min:number,max:number,limit:number,minimax=false){
 if(kind!=='open'&&kind!=='short')throw Error('階數選擇僅適用 Open / Short');
 const outer=splitHoldout(n,min,max),inner=splitHoldout(outer.trainingNet,min,max);
 const candidates=Array.from({length:4},(_,order)=>{
  try{
   const training=fitAutomaticKit(inner.trainingNet,kind,order,min,max,limit,minimax).best;
   const validation=evaluateHoldout(outer.trainingNet,kind,min,max,limit,inner,training);
   if(!Number.isFinite(validation.validationMaxError))throw Error('無效選模誤差');
   return {order,validation,diagnostic:null};
  }catch(e){return {order,validation:null,diagnostic:String(e)};}
 });
 const ranked=candidates.filter(c=>c.validation!==null).sort((a,b)=>a.validation!.validationMaxError-b.validation!.validationMaxError||a.order-b.order);
 if(!ranked.length)throw Error('所有模型階數均無法求解');
 const selectedOrder=ranked[0].order;
 const holdout=evaluateHoldout(n,kind,min,max,limit,outer,fitAutomaticKit(outer.trainingNet,kind,selectedOrder,min,max,limit,minimax).best);
 const fit=fitAutomaticKit(n,kind,selectedOrder,min,max,limit,minimax);
 return {fit,holdout,selection:{selectedOrder,candidates,trainingFrequenciesHz:Array.from(inner.trainingNet.freqHz),selectionFrequenciesHz:Array.from(inner.heldNet.freqHz),outerHoldoutFrequenciesHz:Array.from(outer.heldNet.freqHz),scope:'nested empirical original-frequency model-order selection; not independent hardware or physical accuracy'}};
}

export type AutomaticKitInput={kind:KitKind;network:NetworkView};
/** One OSL or OSLT extraction transaction. Every fit uses its actual source
 * points within the common requested band. The exact common frequency count
 * is reported separately; it is never manufactured by interpolation. */
export function fitAutomaticKitBatch(inputs:readonly AutomaticKitInput[],requested?:{minHz:number;maxHz:number},minimax=false){
 const roles=new Set(inputs.map(v=>v.kind)),ids=new Set(inputs.map(v=>v.network.sourceId));
 if(inputs.length<3||inputs.length>4||roles.size!==inputs.length||ids.size!==inputs.length||!['open','short','load'].every(k=>roles.has(k as KitKind))||inputs.some(v=>!['open','short','load','thru'].includes(v.kind)))throw Error('需要不同的 Open、Short、Load 標準件；Thru 可選');
 let minHz=0,maxHz=Infinity,reference:number|undefined,common:Set<number>|undefined;
 for(const {kind,network:n} of inputs){
  const p=kind==='thru'?2:1,z=n.z0[0]?.re;
  if(n.ports!==p||!Number.isFinite(z)||z<=0||n.z0.length!==p||n.z0.some(v=>v.im!==0||v.re!==z)||(reference!==undefined&&z!==reference))throw Error('標準件埠數或參考阻抗不一致');
  reference=z;
  const a=n.freqHz.at(0),b=n.freqHz.at(-1);if(a===undefined||b===undefined||!Number.isFinite(a)||!Number.isFinite(b))throw Error('無原始頻帶');
  minHz=Math.max(minHz,a);maxHz=Math.min(maxHz,b);
 }
 if(requested){if(!Number.isFinite(requested.minHz)||!Number.isFinite(requested.maxHz)||requested.minHz<minHz||requested.maxHz>maxHz)throw Error('指定頻帶超過標準件共同範圍');minHz=requested.minHz;maxHz=requested.maxHz;}
 if(!(maxHz>minHz))throw Error('沒有共同頻帶');
 for(const {network:n} of inputs){
  const points=new Set(Array.from(n.freqHz).filter(f=>f>0&&f>=minHz&&f<=maxHz));
  if(points.size<12)throw Error('每件至少需要 12 個正頻率原始點');
  common=common===undefined?points:new Set([...common].filter(f=>points.has(f)));
 }
 if(!common||common.size<12)throw Error('至少需要 12 個完全相同的原始頻點，不允許插值');
 const results=inputs.map(({kind,network:n})=>{
  try{
   const fit=fitAutomaticKit(n,kind,3,minHz,maxHz,.01,minimax);
   try{return {kind,sourceId:n.sourceId,fit,holdout:validateAutomaticKitHoldout(n,kind,minHz,maxHz,.01,minimax),holdoutDiagnostic:null,diagnostic:null};}
   catch(e){return {kind,sourceId:n.sourceId,fit,holdout:null,holdoutDiagnostic:String(e),diagnostic:null};}
  }catch(e){return {kind,sourceId:n.sourceId,fit:null,holdout:null,holdoutDiagnostic:null,diagnostic:String(e)};}
 });
 return {minHz,maxHz,commonPoints:common.size,referenceZ0:reference!,tolerance:.01,minimax,accepted:results.every(r=>r.fit?.best.accepted===true),frequencyValidationAccepted:results.every(r=>r.holdout?.accepted===true),results};
}

/** Seven explicit characterized assignments in SOLT role order. A source may
 * be reused on the other port only for the same standard kind. No raw VNA
 * readings are generated or assigned by this path. */
export function prepareDualPortKit(networks:readonly NetworkView[],requested?:{minHz:number;maxHz:number}){
 const manifest=createDataBasedKit(networks,'exact-subset','Two-port explicit characterized assignments');
 const kindBySource=new Map<string,KitKind>();
 const kinds:readonly KitKind[]=['short','short','load','load','open','open','thru'];
 const inputs=networks.map((network,i)=>{
  const kind=kinds[i],prior=kindBySource.get(network.sourceId);
  if(prior&&prior!==kind)throw Error('同一來源不得指派不同標準件類型');
  kindBySource.set(network.sourceId,kind);return {kind,network,slot:dataKitSlots[i]};
 });
 const minHz=requested?.minHz??manifest.minHz,maxHz=requested?.maxHz??manifest.maxHz;
 if(![minHz,maxHz].every(Number.isFinite)||minHz<manifest.minHz||maxHz>manifest.maxHz||maxHz<=minHz)throw Error('指定頻帶超出七件共同精確頻率範圍');
 let common:Set<number>|undefined;
 for(const {network:n} of inputs){
  const frequencies=new Set(Array.from(n.freqHz).filter(f=>f>0&&f>=minHz&&f<=maxHz));
  common=common===undefined?frequencies:new Set([...common].filter(f=>frequencies.has(f)));
 }
 if(!common||common.size<12)throw Error('七個角色至少需要 12 個完全相同的正頻率原始點');
 return {inputs,minHz,maxHz,commonPoints:common.size,referenceZ0:manifest.referenceZ0};
}
/** Fit each distinct physical standard once, and retain the port-specific
 * assignment and both numerical gates. Same-role reuse is explicit. */
export function fitAutomaticDualPortKit(networks:readonly NetworkView[],requested?:{minHz:number;maxHz:number},minimax=false){
 const {inputs,minHz,maxHz,commonPoints,referenceZ0}=prepareDualPortKit(networks,requested),tolerance=.01;
 const cache=new Map<string,{fit:{best:ReturnType<typeof evaluateKitModel>}|null;holdout:ReturnType<typeof validateAutomaticKitHoldout>|null;diagnostic:string|null}>();
 const results=inputs.map(({kind,network,slot})=>{
  let candidate=cache.get(network.sourceId);
  if(!candidate){
   candidate={fit:null,holdout:null,diagnostic:null};
   try{candidate.fit=fitAutomaticKit(network,kind,3,minHz,maxHz,tolerance,minimax);candidate.holdout=validateAutomaticKitHoldout(network,kind,minHz,maxHz,tolerance,minimax);}
   catch(e){candidate.diagnostic=String(e);}
   cache.set(network.sourceId,candidate);
  }
  return {kind,slot,sourceId:network.sourceId,...candidate};
 });
 return {minHz,maxHz,commonPoints,referenceZ0,tolerance,distinctSources:cache.size,accepted:results.every(r=>r.fit?.best.accepted===true),frequencyValidationAccepted:results.every(r=>r.holdout?.accepted===true),results};
}


/** Choose each SOLT role explicitly: a coefficient candidate must pass
 * both gates on its original source; otherwise keep the characterized
 * source itself, never replace its observations with a rejected model.
 * At least one derived model bounds the exact common grid to the fitted
 * band. This plan is not independent physical qualification. */
export function planDualPortKitHybrid(q:ReturnType<typeof fitAutomaticDualPortKit>,networks:readonly NetworkView[]){
 const {inputs,minHz,maxHz,commonPoints,referenceZ0}=prepareDualPortKit(networks,{minHz:q.minHz,maxHz:q.maxHz});
 if(q.tolerance!==.01||q.commonPoints!==commonPoints||q.referenceZ0!==referenceZ0||q.results.length!==7)throw Error('混合套件來源頻帶不一致');
 const entries=inputs.map(({kind,slot,network},i)=>{
  const r=q.results[i];if(r.sourceId!==network.sourceId||r.kind!==kind||r.slot!==slot)throw Error('混合套件角色或原始來源不一致');
  if(!r.fit?.best.accepted||!r.holdout?.accepted||r.diagnostic)return {kind,slot,sourceId:network.sourceId,mode:'characterized' as const,fit:null,reason:r.diagnostic?'solver-refused':!r.fit?.best.accepted?'fit-rejected':'holdout-rejected'};
  // Recompute both claimed passing models on the exact original source.
  const f=r.fit.best,h=r.holdout,split=splitHoldout(network,minHz,maxHz);
  const fit=evaluateKitModel(network,kind,f.offset,f.parametersSI,minHz,maxHz,.01);
  const training=evaluateKitModel(split.trainingNet,kind,h.trainingModel.offset,h.trainingModel.parametersSI,minHz,maxHz,.01);
  const held=evaluateHoldout(network,kind,minHz,maxHz,.01,split,training);
  if(!fit.accepted||!held.accepted||Math.abs(fit.maxError-f.maxError)>1e-12||Math.abs(held.validationMaxError-h.validationMaxError)>1e-12||JSON.stringify(held.validationFrequenciesHz)!==JSON.stringify(h.validationFrequenciesHz))throw Error('通過候選與原始 SnP 重新驗證不一致');
  return {kind,slot,sourceId:network.sourceId,mode:'candidate' as const,fit,reason:'both-numerical-gates'};
 });
 const candidates=entries.filter(e=>e.mode==='candidate').length;
 if(candidates===0||candidates===entries.length)throw Error('混合模式需要至少一個通過候選及一個原始表徵角色；請選擇全原始或全模型模式');
 return {entries,candidates,characterized:entries.length-candidates,minHz,maxHz,commonPoints,physicalQualification:'NOT_ESTABLISHED' as const};
}

/** Versioned, source-bound candidate archive. It cannot preserve or assert
 * independent characterization evidence; all residuals are recomputed. */
export function exportDualPortKit(q:ReturnType<typeof fitAutomaticDualPortKit>){
 return {...q,format:'rfstudio-dual-port-kit',version:1,results:q.results.map(({fit,...r})=>({...r,fit:fit?{...fit.best,rows:undefined}:null})),physicalQualification:'NOT_ESTABLISHED'};
}
export function restoreDualPortKit(raw:unknown,lookup:(id:string)=>NetworkView|undefined):ReturnType<typeof fitAutomaticDualPortKit>{
 const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('雙埠候選模型格式無效');return v as Record<string,unknown>;};
 const number=(v:unknown):number=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('雙埠候選模型數值無效');return v;};
 const q=object(raw);
 if(q.format!=='rfstudio-dual-port-kit'||q.version!==1||q.physicalQualification!=='NOT_ESTABLISHED'||q.tolerance!==.01||!Array.isArray(q.results)||q.results.length!==7)throw Error('不支援的雙埠候選模型版本');
 const rows=q.results.map(object),networks=rows.map(r=>{
  if(typeof r.sourceId!=='string'||!(/^[a-f0-9]{64}$/).test(r.sourceId))throw Error('原始 SnP SHA-256 無效');
  const n=lookup(r.sourceId);if(!n||n.sourceId!==r.sourceId)throw Error('請先匯入相同 SHA-256 的原始 SnP');return n;
 });
 const {inputs,minHz,maxHz,commonPoints,referenceZ0}=prepareDualPortKit(networks,{minHz:number(q.minHz),maxHz:number(q.maxHz)}),tolerance=.01;
 const distinctSources=new Set(networks.map(n=>n.sourceId)).size;
 if(q.commonPoints!==commonPoints||q.referenceZ0!==referenceZ0||q.distinctSources!==distinctSources)throw Error('原始頻率或參考阻抗不一致');
 const verify=(actual:number,stored:unknown)=>{if(!Number.isFinite(actual)||Math.abs(actual-number(stored))>1e-12)throw Error('保存的誤差與原始 SnP 重新計算不一致');};
 const restoreFit=(n:NetworkView,kind:KitKind,v:unknown)=>{
  const m=object(v),o=object(m.offset),offset={delayPs:number(o.delayPs),lossGohmPerS:number(o.lossGohmPerS),offsetZ0:number(o.offsetZ0)},p=Object.fromEntries(Object.entries(object(m.parametersSI)).map(([k,v])=>[k,number(v)]));
  const fit=evaluateKitModel(n,kind,offset,p,minHz,maxHz,tolerance);
  if(m.kind!==kind||m.referenceZ0!==fit.referenceZ0||m.minHz!==fit.minHz||m.maxHz!==fit.maxHz||m.points!==fit.points||m.accepted!==fit.accepted||m.maxAllowedError!==tolerance)throw Error('保存模型的資料範圍或通過狀態不一致');
  verify(fit.maxError,m.maxError);verify(fit.rmsError,m.rmsError);return fit;
 };
 const seen=new Map<string,string>();
 const results=inputs.map(({kind,slot,network},i)=>{
  const r=rows[i];if(r.kind!==kind||r.slot!==slot||r.sourceId!==network.sourceId||r.diagnostic!==null)throw Error('七角色不一致或保存的模型未完整求解');
  const best=restoreFit(network,kind,r.fit),h=object(r.holdout),split=splitHoldout(network,minHz,maxHz),training=restoreFit(split.trainingNet,kind,h.trainingModel),holdout=evaluateHoldout(network,kind,minHz,maxHz,tolerance,split,training);
  if(h.trainingPoints!==holdout.trainingPoints||h.validationPoints!==holdout.validationPoints||JSON.stringify(h.validationFrequenciesHz)!==JSON.stringify(holdout.validationFrequenciesHz)||h.accepted!==holdout.accepted)throw Error('保存的留出分割不一致');
  verify(holdout.validationMaxError,h.validationMaxError);verify(holdout.validationRmsError,h.validationRmsError);
  const fingerprint=JSON.stringify([best.offset,best.parametersSI,training.offset,training.parametersSI]),prior=seen.get(network.sourceId);if(prior!==undefined&&prior!==fingerprint)throw Error('相同原始標準件保存了不同模型');seen.set(network.sourceId,fingerprint);
  return {kind,slot,sourceId:network.sourceId,fit:{best},holdout,diagnostic:null};
 });
 const accepted=results.every(r=>r.fit.best.accepted),frequencyValidationAccepted=results.every(r=>r.holdout.accepted);
 if(q.accepted!==accepted||q.frequencyValidationAccepted!==frequencyValidationAccepted)throw Error('保存的整組通過結果不一致');
 return {minHz,maxHz,commonPoints,referenceZ0,tolerance,distinctSources,accepted,frequencyValidationAccepted,results};
}


/** Explicit hybrid browser SOLT: only qualified numerical O/S/L candidates
 * are emitted as derived S1P files. The characterized Thru is reused by
 * identity with all four original terms, its original grid and its own hash.
 * This is not independent physical qualification. */
export function prepareMixedSoltKit(networks:readonly NetworkView[],q:Pick<ReturnType<typeof fitAutomaticKitBatch>,'minHz'|'maxHz'|'referenceZ0'|'tolerance'> & {
 results:readonly {kind:KitKind;sourceId:string;fit:{best:ReturnType<typeof evaluateKitModel>}|null;holdout:Pick<ReturnType<typeof validateAutomaticKitHoldout>,'accepted'|'validationMaxError'>|null}[]
}){
 if(networks.length!==4||new Set(networks.map(n=>n.sourceId)).size!==4||q.results.length!==4||q.tolerance!==.01)throw Error('需要完整 OSL 模型及原始 Thru');
 const [open,short,load,thru]=networks,ordered=[short,short,load,load,open,open,thru];
 const band={minHz:q.minHz,maxHz:q.maxHz},plan=prepareDualPortKit(ordered,band);
 if(q.referenceZ0!==plan.referenceZ0||q.results[3].kind!=='thru'||q.results[3].sourceId!==thru.sourceId)throw Error('原始 Thru 或參考阻抗已變更');
 const reflections=(['open','short','load'] as const).map((kind,i)=>{
  const sourceId=networks[i].sourceId,r=q.results[i],fit=r.fit?.best,h=r.holdout;
  if(r.kind!==kind||r.sourceId!==sourceId||fit?.kind!==kind||!fit.accepted||fit.maxAllowedError!==.01||!(fit.maxError>=0&&fit.maxError<=.01)||
   !h?.accepted||!(h.validationMaxError>=0&&h.validationMaxError<=.01)||fit.referenceZ0!==plan.referenceZ0)
   throw Error(kind+' 候選未通過數值與留出門檻，或來源已變更');
  const model=kitModelNetwork(fit),knots=Array.from(networks[i].freqHz).filter(f=>f>0&&f>=band.minHz&&f<=band.maxHz);
  if(knots.length!==model.freqHz.length||knots.some((f,j)=>f!==model.freqHz[j]))throw Error(kind+' model grid does not match the original exact knots');
  return {kind,sourceId,fit,model};
 });
 return {reflections,thru,commonPoints:plan.commonPoints,physicalQualification:'NOT_ESTABLISHED' as const};
}
