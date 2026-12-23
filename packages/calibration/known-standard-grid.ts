import type {NumericVector} from '../model/network';
/** Map each target frequency to an EXACT original characterized-standard
 * observation. No tolerance, interpolation, extrapolation or rounding.
 * Validate the entire source grid, including unselected frequencies. */
export function exactKnownGrid(source:NumericVector,target:NumericVector):Int32Array{
 if(!source.length||source.length>200000||!target.length||target.length>50000)throw Error('Known standard grid capacity exceeded');
 let previous=-Infinity;
 for(let i=0;i<source.length;i++){const f=source.at(i)!;if(!Number.isFinite(f)||f<0||f<=previous)throw Error('Known standard frequency grid invalid');previous=f;}
 const indices=new Int32Array(target.length);let j=0;previous=-Infinity;
 for(let i=0;i<target.length;i++){
  const f=target.at(i)!;if(!Number.isFinite(f)||f<0||f<=previous)throw Error('Target frequency grid invalid');previous=f;
  while(j<source.length&&source.at(j)!<f)j++;
  if(j===source.length||source.at(j)!==f)throw Error('Known standard missing exact frequency: '+f+' Hz');
  indices[i]=j;
 }
 return indices;
}
