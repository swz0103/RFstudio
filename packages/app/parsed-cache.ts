import {ownSource,type Source} from '../model/source';
import type {ParsedSource,ParsedView} from '../model/dataset';
import {ownParsed} from '../model/parsed-ownership';
import {LIMITS} from '../model/source-policy';
/** Conservative accounting estimate, not a JS heap measurement. Shared sheet references count once. */
export function estimatedParsedBytes(value:ParsedView):number {
 if(value.net){const n=value.net;return n.freqHz.byteLength+n.data.byteLength+n.mask.byteLength+n.z0.length*48+256;}
 const sheets=new Set([value.table,...(value.sheets??[])]);let bytes=256+(value.instrument?8*(value.instrument.freqHz.length+value.instrument.terms.length+(value.instrument.thru?.length??0)):0);
 for(const s of sheets){bytes+=128+s.columns.reduce((sum,c)=>sum+32+2*c.length,0);for(const row of s.rows)bytes+=48+16*row.length;for(const x of s.texts??[])bytes+=x.values.reduce((sum,v)=>sum+16+2*(v?.length??0),0);}
 return bytes;
}
/** Active workspace data cannot be silently evicted: synchronous plot reads rely on it. */
export class ParsedCache {
  #entries=new Map<string,{value:ParsedView;bytes:number}>();
  #pending=new Map<string,Promise<ParsedView>>();
  #used=0;
 private key(s:Source){return JSON.stringify([s.id,s.name]);}
 constructor(private readonly parse:(s:Source)=>Promise<ParsedSource>,private readonly budget:number=LIMITS.parsedBytes){if(!Number.isSafeInteger(budget)||budget<=0)throw Error('快取容量設定錯誤');}
 get estimatedBytes(){return this.#used;}
 async load(s:Source):Promise<ParsedView>{
  const key=this.key(s),old=this.#entries.get(key);if(old)return old.value;
  const pending=this.#pending.get(key);if(pending)return pending;
  const input=ownSource(s);
  const task=Promise.resolve().then(()=>this.parse(input)).then(value=>{
   if(this.#pending.get(key)!==task)throw Error('解析工作已取消');
   const bytes=estimatedParsedBytes(value);
   if(!Number.isSafeInteger(bytes)||bytes>this.budget-this.#used)throw Error('解析資料超過工作區快取容量；請使用較小的專案');
   // The committed raw-byte identity is authoritative, not the parser's optional ID.
   const admitted=ownParsed(value.net?{...value,net:{...value.net,sourceId:input.id}}:value);
   this.#entries.set(key,{value:admitted,bytes});this.#used+=bytes;
   return admitted;
  });this.#pending.set(key,task);
  try{return await task;}finally{if(this.#pending.get(key)===task)this.#pending.delete(key);}
 }
 get(s:Source):ParsedView{const entry=this.#entries.get(this.key(s));if(!entry)throw Error('資料尚未解析');return entry.value;}
 retain(sources:readonly Source[]){const keys=new Set(sources.map(s=>this.key(s)));for(const [k,e] of this.#entries)if(!keys.has(k)){this.#entries.delete(k);this.#used-=e.bytes;}for(const k of this.#pending.keys())if(!keys.has(k))this.#pending.delete(k);}
}
