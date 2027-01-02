/** Points drawn pale and dashed, and the indices before which the line is broken. */
export interface CurveDoubt{readonly pale:Uint8Array;readonly breaks:readonly number[]}
/** Read access exposes scalars/iteration, not a mutable typed-array buffer. Native
 * parser arrays also satisfy this contract, keeping parser and codec APIs intact. */
export interface NumericVector extends Iterable<number> {
 readonly length:number;
 readonly byteLength:number;
 at(index:number):number|undefined;
}
export interface NetworkView {
 readonly ports:number;
 readonly freqHz:NumericVector;
 readonly data:NumericVector;
 readonly z0:readonly Readonly<{re:number;im:number}>[];
 readonly waveDef:'power';
 readonly mask:NumericVector;
 readonly sourceId:string;
 /** Per frequency, when a calibration said so: FINE, WEAK (larger error) or DOUBTFUL (one-port pads that magnify the errors too much; files of older versions: the standards disagree). */
 readonly quality?:NumericVector|undefined;
 /** Stretches [from, to] in Hz where the calibration had no result; those frequencies are not in the file. */
 readonly gaps?:readonly (readonly [number,number])[]|undefined;
}
export const FINE=0,WEAK=1,DOUBTFUL=2;
/** Parser-owned mutable buffers, never returned as the cache's committed view. */
export interface Network extends NetworkView {
 readonly freqHz:Float64Array;
 readonly data:Float64Array;
 readonly mask:Uint8Array;
 readonly quality?:Uint8Array|undefined;
}
// Frequency-major, then row-major Sij (output i, input j), interleaved Re/Im.
export function index(n:Pick<NetworkView,'ports'>,k:number,i:number,j:number):number {return 2*(k*n.ports*n.ports+i*n.ports+j)}
/** A value that may be used in a decision: present, finite, and not called doubtful by its calibration. */
export function usable(n:NetworkView,k:number,i:number,j:number):boolean{
 const a=index(n,k,i,j);return !!n.mask.at(a/2)&&Number.isFinite(n.data.at(a))&&Number.isFinite(n.data.at(a+1))&&n.quality?.at(k)!==DOUBTFUL;
}
/** Is there a stretch without a result between two neighbouring frequencies of the file? */
export const gapBetween=(n:Pick<NetworkView,'gaps'>,a:number,b:number):boolean=>!!n.gaps?.some(([from,to])=>from>a&&to<b);
/** How a curve over the frequencies of this file has to be drawn; nothing when every point is as good as the next. */
export function doubts(n:NetworkView):CurveDoubt|undefined{
 const count=n.freqHz.length,pale=new Uint8Array(count),breaks:number[]=[];let any=false;
 for(let k=0;k<count;k++){if(n.quality?.at(k)===DOUBTFUL){pale[k]=1;any=true}if(k&&n.gaps?.length&&gapBetween(n,n.freqHz.at(k-1)!,n.freqHz.at(k)!)){breaks.push(k);any=true}}
 return any?{pale,breaks}:undefined;
}
