import type {NetworkView} from '../model/network';
import {evaluateKitModel} from './kit-fit';
import {KitWorkspace} from './kit-workspace';
import {validateKitBand} from './kit-band';
function obj(x:unknown):Record<string,unknown>{if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid Cal Kit JSON object');return x as Record<string,unknown>;}
function number(x:unknown):number{if(typeof x!=='number'||!Number.isFinite(x))throw Error('Invalid Cal Kit numeric field');return x;}
function text(x:unknown):string{if(typeof x!=='string')throw Error('Invalid Cal Kit text field');return x;}
/** Transactional portable restoration. Recompute complex residuals from
 * source snapshots; never trust saved accepted, units, labels, or metrics.
 * Original source files must be present in the current workspace. */
export function restoreKitAssignments(input:unknown,lookup:(sha:string)=>NetworkView|undefined):KitWorkspace{
 const q=obj(input),ports=number(q.ports);
 if(q.format!=='RF Studio Cal Kit Assignment'||q.version!==1||(ports!==2&&ports!==4)||!Array.isArray(q.assignments))throw Error('Unsupported Cal Kit Assignment format');
 const w=new KitWorkspace(ports),seen=new Set<string>();
 if(q.assignments.length>w.slots.length)throw Error('Too many Cal Kit assignments');
 for(const item of q.assignments){
  const a=obj(item),slotId=text(obj(a.slot).id),slot=w.slots.find(s=>s.id===slotId),sha=text(a.sourceSha256);
  if(!slot||seen.has(slotId)||!/^[a-f0-9]{64}$/.test(sha))throw Error('Invalid or duplicate Cal Kit slot/source');seen.add(slotId);
  const n=lookup(sha);if(!n||n.sourceId!==sha)throw Error('Original standard source required: '+sha);
  if(!Array.isArray(a.fields)||a.fields.length>9)throw Error('Invalid Cal Kit fields');
  const fields=new Map<string,number>();for(const entry of a.fields){const field=obj(entry),name=text(field.field);if(fields.has(name))throw Error('Duplicate Cal Kit field');fields.set(name,number(field.si));}
  const get=(name:string)=>number(fields.get(name)),names=slot.kind==='open'?['C0','C1','C2','C3']:slot.kind==='short'?['L0','L1','L2','L3']:slot.kind==='load'?['loadRealOhm','loadImagOhm']:[];
  if(fields.size!==names.length+5)throw Error('Unexpected Cal Kit field');
  const min=get('Min Frequency'),max=get('Max Frequency'),reference=number(a.referenceZ0),limit=number(a.maxAllowedError);
  if(min!==number(a.minHz)||max!==number(a.maxHz))throw Error('Inconsistent saved frequency band');
  validateKitBand(n,min,max);
  const fit=evaluateKitModel(n,slot.kind,{delayPs:get('Offset Delay')/1e-12,lossGohmPerS:get('Offset Loss')/1e9,offsetZ0:get('Offset Z0')},Object.fromEntries(names.map(k=>[k,get(k)])),min,max,limit);
  if(fit.referenceZ0!==reference||fit.points!==number(a.points)||fit.minHz!==min||fit.maxHz!==max||!fit.accepted)throw Error('Saved Cal Kit no longer satisfies original source/grid/tolerance');
  w.assign(slotId,sha,fit);
 }
 return w;
}
