import type {NetworkView} from '../model/network';
import {solveSolCoefficients,type SolCoefficients,type SolKnownGrid} from './sol-coefficients';
/** One transient entry, keyed by committed immutable network snapshots, not
 * filenames or an ID alone. The caller reconciles selected standards after
 * source-list changes; unrelated DUT imports and aliases need not invalidate.
 * No persistence and no retention of DUT results. */
export class SolCoefficientCache {
 private entry?:{inputs:readonly NetworkView[];coefficients:SolCoefficients;knownGrid:SolKnownGrid};
 clear(){this.entry=undefined;}
 /** Retain only if all six selected snapshots still match in role order. */
 retain(inputs:readonly (NetworkView|undefined)[]){
  if(this.entry&&(inputs.length!==6||!inputs.every((n,i)=>n===this.entry!.inputs[i])))this.clear();
 }
 resolve(known:readonly NetworkView[],measured:readonly NetworkView[],knownGrid:SolKnownGrid='exact'):{coefficients:SolCoefficients;reused:boolean}{
  const inputs=[...known,...measured];
  if(known.length!==3||measured.length!==3)throw Error('SOL 需要三組標準');
  const previous=this.entry;
  if(previous&&previous.knownGrid===knownGrid&&inputs.every((n,i)=>n===previous.inputs[i]))return {coefficients:previous.coefficients,reused:true};
  this.clear();
  const coefficients=solveSolCoefficients(known,measured,knownGrid);
  this.entry={inputs,coefficients,knownGrid};
  return {coefficients,reused:false};
 }
}
