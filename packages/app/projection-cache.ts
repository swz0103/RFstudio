import type {ParsedView} from '../model/dataset';
import type {Point} from '../model/point';
import {isOwnedParsed} from '../model/parsed-ownership';
export interface ProjectedCurve{points:Point[];xLabel:string;yLabel:string;phase?:true}
/** Bounded LRU of immutable scalar projections. Snapshot IDs are weak keys;
 * entries never retain the much larger parsed network. Only admitted views
 * are cacheable. No source SHA aliasing or reuse across projection policies.
 * Point budget is an accounting limit, not a measured JS heap size. */
export class ProjectionCache{
 #ids=new WeakMap<ParsedView,number>();#sequence=0;
 #entries=new Map<string,ProjectedCurve>();#points=0;
 constructor(readonly maxPoints=500000,readonly maxEntries=128){if(!Number.isSafeInteger(maxPoints)||maxPoints<0||!Number.isSafeInteger(maxEntries)||maxEntries<1)throw Error('Invalid projection cache budget');}
 get points(){return this.#points;}
 get entries(){return this.#entries.size;}
 clear(){this.#entries.clear();this.#points=0;}
 resolve(view:ParsedView,key:string,build:()=>ProjectedCurve):ProjectedCurve{
  if(!isOwnedParsed(view)||!this.maxPoints)return build();
  let id=this.#ids.get(view);if(id===undefined){id=++this.#sequence;this.#ids.set(view,id);}
  const k=JSON.stringify([id,key]),prior=this.#entries.get(k);
  if(prior){this.#entries.delete(k);this.#entries.set(k,prior);return prior;}
  const value=build(),n=value.points.length;
  if(n>this.maxPoints)return value;
  while(this.#entries.size&&(this.#points+n>this.maxPoints||this.#entries.size>=this.maxEntries)){
   const first=this.#entries.keys().next().value!;this.#points-=this.#entries.get(first)!.points.length;this.#entries.delete(first);
  }
  // Existing Curve consumers treat points as read-only; freeze protects
  // cached identity from accidental edits without copying on every hit.
  for(const p of value.points)Object.freeze(p);
  Object.freeze(value.points);Object.freeze(value);
  this.#entries.set(k,value);this.#points+=n;return value;
 }
}
