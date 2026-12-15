/** Optional, explicit per-role downstream perturbation budgets. Values
 * are cleared when the corresponding characterization job is removed or
 * replaced; they never select models or substitute for independent DUT tests. */
export function createStandardImpactFields(parent:HTMLElement,prefix:string){
 const inputs=new Map<string,HTMLInputElement>();
 const add=(role:string,label:string)=>{
  const l=document.createElement('label'),q=document.createElement('input');q.type='number';q.step='any';q.id=prefix+role;q.placeholder='選填';
  l.textContent=label+' 個別校正最大 |ΔS| 預算';l.append(q);parent.append(l);q.disabled=true;inputs.set(role,q);
 };
 const reset=(role?:string)=>{for(const [k,q] of inputs)if(role===undefined||role===k){q.value='';q.disabled=true;}};
 const enable=(role:string)=>{const q=inputs.get(role);if(q)q.disabled=false;};
 const build=(fits:Record<string,unknown>)=>{
  const limits:Record<string,number>={};
  for(const [role,q] of inputs){if(!q.value.trim())continue;if(q.disabled||!(role in fits))throw Error('Impact budget requires an active coefficient job: '+role);
   const v=Number(q.value);if(!Number.isFinite(v)||v<=0)throw Error('Explicit positive impact budget required: '+role);limits[role]=v;}
  return Object.keys(limits).length?{diagnose_standard_impact:true,standard_impact_limits:limits}:{};
 };
 return {add,reset,enable,build};
}
