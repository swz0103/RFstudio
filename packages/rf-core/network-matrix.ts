import {type NetworkView,index} from '../model/network';
import {type Complex,assertComplex,scale,add,sub} from './complex';
import {solveComplexMatrix,type ComplexMatrix,type SolvePolicy,type SolveResult} from './matrix';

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
 const value=result.value.map(row=>row.map(v=>{const out=kind==='z'?scale(v,z):{re:v.re/z,im:v.im/z};if((v.re!==0&&out.re===0)||(v.im!==0&&out.im===0))throw Error('RF 參考阻抗轉換會遺失非零分量');return out;}));
 if(value.some(row=>row.some(v=>!Number.isFinite(v.re)||!Number.isFinite(v.im))))throw Error('RF 矩陣超出可表示範圍');
 return {...result,value};
}

/** Z/Y matrix -> S, under the same common positive real Z0 power-wave contract.
 * Normalize the impedance/admittance first, then solve (I+M)S= M-I for Z,
 * or (I+M)S=I-M for Y. A zero denominator is an error, not an epsilon clamp. */
export function matrixToScattering(matrix:ComplexMatrix,kind:'z'|'y',z0:number,policy:SolvePolicy={}):SolveResult{
 const p=matrix.length;
 if(!Number.isSafeInteger(p)||p<1||p>16||matrix.some(row=>row.length!==p))throw Error('RF 矩陣尺寸錯誤');
 if(!Number.isFinite(z0)||z0<=0||!['z','y'].includes(kind))throw Error('參考阻抗或轉換類型錯誤');
 const a:Complex[][]=[],b:Complex[][]=[];
 for(let i=0;i<p;i++){
  const ar:Complex[]=[],br:Complex[]=[];
  for(let j=0;j<p;j++){
   const v=matrix[i][j];assertComplex(v);
   const m=kind==='z'?{re:v.re/z0,im:v.im/z0}:scale(v,z0);
   assertComplex(m);
   if((v.re!==0&&m.re===0)||(v.im!==0&&m.im===0))throw Error('RF 參考阻抗正規化會遺失非零分量');
   const d={re:i===j?1:0,im:0};
   ar.push(add(d,m));br.push(kind==='z'?sub(m,d):sub(d,m));
  }
  a.push(ar);b.push(br);
 }
 return solveComplexMatrix(a,b,policy);
}
