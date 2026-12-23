import type {Point} from '../model/point';
/** A local unwrap run has an independent phase origin after every gap. */
export function validateUnwrappedDelta(a:readonly Point[],ai:number,b:readonly Point[],bi:number,sameTrace:boolean){
 if(!sameTrace)throw Error('不同展相曲線的相位基準可能不同');
 if(!Number.isSafeInteger(ai)||!Number.isSafeInteger(bi)||ai<0||bi<0||ai>=a.length||bi>=b.length)throw Error('標記索引錯誤');
 for(let k=Math.min(ai,bi);k<=Math.max(ai,bi);k++)if(!Number.isFinite(a[k].x)||!Number.isFinite(a[k].y))throw Error('展相標記不可跨越缺值區段');
}
