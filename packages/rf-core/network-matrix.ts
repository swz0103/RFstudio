import {type NetworkView,index} from '../model/network';
import {type Complex,scale} from './complex';
import {solveComplexMatrix,type SolvePolicy,type SolveResult} from './matrix';

/** Single sampled matrix, common positive real Z0, power waves only.
 * S-to-Z and S-to-Y use solves, not an elementwise reflection transform.
 * No interpolation, renormalization, masking repair or implicit epsilon. */
export function sampleNetworkMatrix(n:NetworkView,k:number,kind:'z'|'y',policy:SolvePolicy={}):SolveResult{
 const p=n.ports;
 if(!Number.isSafeInteger(p)||p<1||p>16||!Number.isSafeInteger(k)||k<0||k>=n.freqHz.length||!Number.isFinite(n.freqHz.at(k)))throw Error('RF 矩陣取樣索引錯誤');
 if(kind!=='z'&&kind!=='y')throw Error('RF 矩陣轉換類型錯誤');
 const z=n.z0[0]?.re;
 if(n.waveDef!=='power'||!Number.isFinite(z)||z<=0||n.z0.length!==p||n.z0.some(v=>v.re!==z||v.im!==0))throw Error('僅支援共同正實數參考阻抗與 power wave');
 const minus:Complex[][]=[],plus:Complex[][]=[];
 for(let i=0;i<p;i++){
  const a:Complex[]=[],b:Complex[]=[];
  for(let j=0;j<p;j++){
   const k0=index(n,k,i,j),re=n.data.at(k0)!,im=n.data.at(k0+1)!,d=i===j?1:0;
   if(!n.mask.at(k0/2)||!Number.isFinite(re)||!Number.isFinite(im))throw Error('RF 矩陣含無效資料');
   a.push({re:d-re,im:-im});b.push({re:d+re,im});
  }
  minus.push(a);plus.push(b);
 }
 // (I-S) and (I+S) commute algebraically. Solve instead of explicit inverse.
 const result=kind==='z'?solveComplexMatrix(minus,plus,policy):solveComplexMatrix(plus,minus,policy);
 const value=result.value.map(row=>row.map(v=>kind==='z'?scale(v,z):({re:v.re/z,im:v.im/z})));
 if(value.some(row=>row.some(v=>!Number.isFinite(v.re)||!Number.isFinite(v.im))))throw Error('RF 矩陣超出可表示範圍');
 return {...result,value};
}
