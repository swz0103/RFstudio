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
}
/** Parser-owned mutable buffers, never returned as the cache's committed view. */
export interface Network extends NetworkView {
 readonly freqHz:Float64Array;
 readonly data:Float64Array;
 readonly mask:Uint8Array;
}
// Frequency-major, then row-major Sij (output i, input j), interleaved Re/Im.
export function index(n:Pick<NetworkView,'ports'>,k:number,i:number,j:number):number {return 2*(k*n.ports*n.ports+i*n.ports+j)}
