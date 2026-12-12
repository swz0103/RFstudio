import type {NetworkView} from '../model/network';
import {isOwnedNetwork} from '../model/parsed-ownership';
import type {SoltInputs} from './solt-session';
import type {SoltRow} from './solt-sweep';
/** One bounded result cache for repeated exports of the SAME immutable input
 * snapshots. No cross-DUT coefficient reuse, and no caching mutable inputs.
 * The 10k-row cap avoids retaining the largest object-heavy sweeps. */
function identity(s:SoltInputs):{mode:string;isolation:string;networks:NetworkView[]}|undefined{
 if(s.measured.length!==3||!['ideal','known'].includes(s.standardMode)||!['explicit-zero','measured'].includes(s.isolation.kind))return;
 if(s.standardMode==='known'&&(!s.known||s.known.length!==3||!s.knownThru))return;
 const networks=[...s.measured,s.measuredThru,s.dut,...(s.standardMode==='known'?[...s.known!,s.knownThru!]:[]),...(s.isolation.kind==='measured'?[s.isolation.network]:[])];
 if(networks.some(n=>!isOwnedNetwork(n)))return;
 return {mode:s.standardMode,isolation:s.isolation.kind,networks};
}
type Key=NonNullable<ReturnType<typeof identity>>;
function freezeRow(row:SoltRow){
 if(row.status==='ok'){
  for(const direction of [row.terms.forward,row.terms.reverse]){
   for(const v of Object.values(direction))Object.freeze(v);
   Object.freeze(direction);
  }
  Object.freeze(row.terms);
  for(const a of row.corrected){for(const v of a)Object.freeze(v);Object.freeze(a);}
  Object.freeze(row.corrected);
 }
 return Object.freeze(row);
}
export class SoltResultCache{
 #entry:{key:Key;rows:readonly SoltRow[]}|undefined;
 constructor(readonly maxRows=10000){if(!Number.isSafeInteger(maxRows)||maxRows<0||maxRows>50000)throw Error('Invalid SOLT cache budget');}
 clear(){this.#entry=undefined;}
 lookup(s:SoltInputs):readonly SoltRow[]|undefined{
  const k=identity(s),old=this.#entry;
  if(!k||!old||k.mode!==old.key.mode||k.isolation!==old.key.isolation||k.networks.length!==old.key.networks.length||k.networks.some((n,i)=>n!==old.key.networks[i]))return;
  return old.rows;
 }
 remember(s:SoltInputs,rows:SoltRow[]):readonly SoltRow[]{
  const k=identity(s);this.clear();
  if(!k||rows.length>this.maxRows||!rows.length)return rows;
  if(rows.length!==s.dut.freqHz.length||rows.some((q,i)=>q.index!==i||q.frequencyHz!==s.dut.freqHz.at(i)))throw Error('Invalid SOLT cache result grid');
  for(const row of rows)freezeRow(row);
  Object.freeze(rows);this.#entry={key:k,rows};return rows;
 }
 retain(ids:ReadonlySet<string>){if(this.#entry?.key.networks.some(n=>!ids.has(n.sourceId)))this.clear();}
}
