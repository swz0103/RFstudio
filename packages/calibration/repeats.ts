import {commonGrid} from '../analysis/two-port-workspace';
import {index,type Network,type NetworkView} from '../model/network';
/** Readings of one piece that was taken off and put on again, as one reading. */
export interface Repeats{/** Files. */readonly count:number;/** Variance of a single reading around the mean, |x - mean|² over one less than the files, where the reading is. */readonly spread:Float64Array}
const KNOWN=new WeakMap<NetworkView,Repeats>();
/** What the mean was made of, for a network that is one. */
export const repeatsOf=(n:NetworkView):Repeats|undefined=>KNOWN.get(n);
/** The mean of raw readings of the same piece, and how far apart they are: JCGM 100:2008, eqs. 3 and 4, for complex values. The contact that is
 * made anew each time is what differs, and it changes an open and a short unlike each other (J. R. Juroshek, IEEE Trans. Microw. Theory Techn.
 * 35(4), 1987, pp. 457-460, 10.1109/TMTT.1987.1133672, eqs. 8-10), so every piece has a scatter of its own. Readings are averaged before the
 * calibration, because that is where the contact acts. Frequencies have to be those of the first file: nothing is filled in. */
export function averaged(nets:readonly NetworkView[]):NetworkView{
 const [first,...rest]=nets;if(!rest.length)return first;const {ports}=first,size=ports*ports,count=first.freqHz.length;
 if(rest.some(n=>n.ports!==ports))throw Error('同一件重複量測的檔案，埠數要相同');
 if(rest.some(n=>n.z0.some((z,k)=>z.re!==first.z0[k].re||z.im!==first.z0[k].im)))throw Error('同一件重複量測的檔案，參考阻抗要相同');
 const {hz,at}=commonGrid(nets);if(hz.length!==count||rest.some(n=>n.freqHz.length!==count))throw Error('同一件重複量測的檔案，頻率要相同');
 const data=new Float64Array(2*size*count),mask=new Uint8Array(size*count),spread=new Float64Array(size*count);
 for(let k=0;k<count;k++)for(let a=0;a<ports;a++)for(let b=0;b<ports;b++){
  const q=index(first,k,a,b),from=nets.map((n,i)=>index(n,at[i][k],a,b));if(!nets.every((n,i)=>n.mask.at(from[i]/2)))continue;
  const re=nets.map((n,i)=>n.data.at(from[i])!),im=nets.map((n,i)=>n.data.at(from[i]+1)!),mean=(v:readonly number[])=>v.reduce((s,x)=>s+x,0)/v.length,u=mean(re),v=mean(im);
  data[q]=u;data[q+1]=v;mask[q/2]=1;spread[q/2]=re.reduce((s,x,i)=>s+(x-u)**2+(im[i]-v)**2,0)/(nets.length-1);
 }
 const out:Network={ports,z0:first.z0,waveDef:first.waveDef,sourceId:first.sourceId,freqHz:Float64Array.from({length:count},(_,k)=>first.freqHz.at(k)!),data,mask};
 KNOWN.set(out,{count:nets.length,spread});return out;
}
/** The rms scatter of one reading over all frequencies of the given ports, for the reader. */
export function scatter(n:NetworkView,ports:readonly number[]):number|undefined{
 const r=KNOWN.get(n);if(!r)return undefined;let sum=0,count=0;for(let k=0;k<n.freqHz.length;k++)for(const a of ports){const q=index(n,k,a,a)/2;if(n.mask.at(q)){sum+=r.spread[q];count++}}
 return count?Math.sqrt(sum/count):undefined;
}
