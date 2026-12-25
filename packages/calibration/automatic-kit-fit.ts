import type {NetworkView} from '../model/network';
import {evaluateKitModel,fitThruKit,type KitKind} from './kit-fit';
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
