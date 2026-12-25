import type {NetworkView} from '../model/network';
import {type Complex,div,magnitude,sub} from '../rf-core/complex';
import type {ComplexMatrix} from '../rf-core/matrix';
import {sampleScattering} from '../rf-core/network-matrix';
import {unterminateMultiport} from './multiport';

/** Typical spread of S12/S21 between the thru and the other lines, for each way of using the switch terms. */
export interface SwitchSpread{readonly none:number;readonly given?:number;readonly swapped?:number}
/** `spread` is relative: 0.02 means the two directions of a line disagree by 2 %. */
export interface SwitchFinding{readonly verdict:'fine'|'missing'|'swapped'|'worse';readonly spread:number}
/** The error boxes set S12/S21 of a reading, whatever reciprocal line is between them: det T is their product.
 * So the ratio is equal for the thru and every line, unless the wave that comes back from the idle port was
 * left in or taken out the wrong way. `gammas` belong to the two ports of the files, in that order. */
export function switchSpread(lines:readonly NetworkView[],gammas?:readonly [NetworkView,NetworkView]):SwitchSpread{
 const at=(n:NetworkView,i:number)=>sampleScattering(n,i).value,ratio=(m:ComplexMatrix)=>div(m[0][1],m[1][0]),kept:{none:number[];given:number[];swapped:number[]}={none:[],given:[],swapped:[]};
 for(let i=0;i<lines[0].freqHz.length;i++)try{
  const read=lines.map(n=>at(n,i)),g=gammas?.map(n=>at(n,i)[0][0]);
  const spread=(clean:(m:ComplexMatrix)=>ComplexMatrix)=>{const [first,...rest]=read.map(m=>ratio(clean(m)));return Math.max(...rest.map(r=>magnitude(sub(div(r,first),{re:1,im:0}))))};
  const none=spread(m=>m),pair=(t:readonly Complex[])=>spread(m=>unterminateMultiport(m,t)),given=g&&pair(g),swapped=g&&pair([g[1],g[0]]);
  kept.none.push(none);if(given!==undefined&&swapped!==undefined){kept.given.push(given);kept.swapped.push(swapped)}
 }catch{/* A masked or singular point says nothing. */}
 const middle=(v:number[])=>v.length?v.sort((a,b)=>a-b)[v.length>>1]:NaN;
 return {none:middle(kept.none),...(gammas?{given:middle(kept.given),swapped:middle(kept.swapped)}:{})};
}
/** Swapped or unfitting files are called out only when another way explains the lines clearly better; missing ones
 * when the directions disagree by more than cables and connectors do (measured: 0.0001 to 0.005). */
export function switchVerdict(pairs:readonly SwitchSpread[]):SwitchFinding{
 const top=(of:(s:SwitchSpread)=>number|undefined)=>Math.max(...pairs.map(p=>of(p)??NaN)),none=top(p=>p.none);
 if(pairs[0].given===undefined)return {verdict:none>.006?'missing':'fine',spread:none};
 const given=top(p=>p.given),swapped=top(p=>p.swapped),verdict=!(given>.002)?'fine':swapped<.6*given&&swapped<=none?'swapped':none<.6*given?'worse':'fine';
 return {verdict,spread:given};
}
