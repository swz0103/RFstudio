/** Optional stable display number. Unnumbered older projects retain their old ordering.
 * Explicit numbers are reserved before assigning implicit ones, so mixed files never
 * display two identical labels. Newly added markers get a number after the current max. */
export interface Marker {traceId:string;index:number;number?:number}
export function validateMarkerNumbers(markers:readonly Marker[]):void {
 const seen=new Set<number>();for(const m of markers){if(m.number===undefined)continue;if(!Number.isSafeInteger(m.number)||m.number<1||seen.has(m.number))throw Error('標記編號無效或重複');seen.add(m.number);}
}
export function markerNumbers(markers:readonly Marker[]):number[]{
 validateMarkerNumbers(markers);const used=new Set(markers.flatMap(m=>m.number===undefined?[]:[m.number]));let next=1;return markers.map(m=>{if(m.number!==undefined)return m.number;while(used.has(next))next++;const n=next++;used.add(n);return n;});
}
export function appendMarker(markers:Marker[],traceId:string,index:number):void{
 const numbers=markerNumbers(markers);let max=0;for(const n of numbers)max=Math.max(max,n);if(max>=Number.MAX_SAFE_INTEGER)throw Error('標記編號已達上限');
 // Freeze existing implicit labels when a new number is allocated.
 for(const [i,m] of markers.entries())if(m.number===undefined)m.number=numbers[i];
 markers.push({traceId,index,number:max+1});
}
export function legacyMarkerNumber(value:unknown):number|undefined{
 if(value===undefined)return undefined;if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1)throw Error('舊標記編號錯誤');return value;
}
