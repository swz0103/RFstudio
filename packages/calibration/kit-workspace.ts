import {calibrationPlan,pnaEntryFields,type KitKind,type fitThruKit} from './kit-fit';
type Fit=ReturnType<typeof fitThruKit>;
export interface KitSlot {id:string;kind:KitKind;label:string}
export interface KitAssignment {slot:KitSlot;sourceSha256:string;referenceZ0:number;minHz:number;maxHz:number;maxError:number;rmsError:number;maxAllowedError:number;points:number;fields:ReturnType<typeof pnaEntryFields>}
export function kitSlots(ports:2|4):KitSlot[]{
 const p=calibrationPlan(ports),out:KitSlot[]=[];
 for(const a of p.reflections)for(const kind of ['open','short','load'] as const)out.push({id:'p'+a.port+'-'+kind,kind,label:'Port '+a.port+' '+kind.toUpperCase()});
 for(const [a,b] of p.pairs)out.push({id:'p'+a+'-p'+b+'-thru',kind:'thru',label:'Port '+a+'–'+b+' Thru'});
 return out;
}
/** Transient collection of accepted model summaries; no large row arrays or
 * raw network retained. Full slot coverage does not certify calibration. */
export class KitWorkspace{
 #assignments=new Map<string,KitAssignment>();
 readonly slots:KitSlot[];
 constructor(readonly ports:2|4){this.slots=kitSlots(ports);}
 assign(id:string,sourceSha256:string,q:Fit){
  const slot=this.slots.find(s=>s.id===id);
  if(!slot||slot.kind!==q.kind||!q.accepted||!Number.isFinite(q.maxError)||q.maxError<0||!Number.isFinite(q.maxAllowedError)||q.maxAllowedError<=0||q.maxError>q.maxAllowedError||!Number.isFinite(q.rmsError)||q.rmsError<0||!Number.isFinite(q.minHz)||!Number.isFinite(q.maxHz)||q.minHz>=q.maxHz||!Number.isFinite(q.referenceZ0)||q.referenceZ0<=0||!Number.isSafeInteger(q.points)||q.points<4||!/^[a-f0-9]{64}$/.test(sourceSha256))throw Error('Accepted fit and matching slot required');
  const fields=pnaEntryFields(q);
  if(fields.some(v=>!Number.isFinite(v.value)||!Number.isFinite(v.si)))throw Error('Nonfinite parameter');
  for(const [key,a] of this.#assignments)if(key!==id&&a.referenceZ0!==q.referenceZ0)throw Error('Cal Kit Reference Z0 mismatch');
  this.#assignments.set(id,{slot:{...slot},sourceSha256,referenceZ0:q.referenceZ0,minHz:q.minHz,maxHz:q.maxHz,maxError:q.maxError,rmsError:q.rmsError,maxAllowedError:q.maxAllowedError,points:q.points,fields});
 }
 remove(id:string){this.#assignments.delete(id);}
 /** Coverage is a prerequisite, not a statement of physical calibration accuracy. */
 validateBand(minHz:number,maxHz:number){
  if(!Number.isFinite(minHz)||!Number.isFinite(maxHz)||minHz<0||minHz>=maxHz)throw Error('Finite increasing calibration band required');
  const issues=this.slots.flatMap<{slotId:string;reason:'missing-standard'|'outside-component-band'}>(slot=>{
   const a=this.#assignments.get(slot.id);
   if(!a)return [{slotId:slot.id,reason:'missing-standard' as const}];
   if(a.minHz>minHz||a.maxHz<maxHz)return [{slotId:slot.id,reason:'outside-component-band' as const}];
   return [];
  });
  return {minHz,maxHz,covered:issues.length===0,issues,physicalQualification:'NOT_ESTABLISHED' as const};
 }
 retain(ids:ReadonlySet<string>){let changed=false;for(const [id,a] of this.#assignments)if(!ids.has(a.sourceSha256)){this.#assignments.delete(id);changed=true;}return changed;}
 snapshot(){
  const assignments=this.slots.flatMap(s=>{const a=this.#assignments.get(s.id);return a?[{...a,slot:{...a.slot},fields:a.fields.map(v=>({...v}))}]:[];});
  const minHz=assignments.length?Math.max(...assignments.map(a=>a.minHz)):null,maxHz=assignments.length?Math.min(...assignments.map(a=>a.maxHz)):null;
  const overlap=minHz!==null&&maxHz!==null&&minHz<maxHz;
  const coverageComplete=assignments.length===this.slots.length;
  return {format:'RF Studio Cal Kit Assignment',version:1,ports:this.ports,expectedSlots:this.slots.length,assignedSlots:assignments.length,coverageComplete,commonBand:overlap?{minHz,maxHz}:null,referenceZ0:assignments[0]?.referenceZ0??null,completeAssignment:coverageComplete&&overlap,scope:'Parameter collection only; not instrument import, full multiport error correction or independent calibration verification',assignments};
 }
}
