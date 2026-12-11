export interface Network { readonly ports:number; readonly freqHz:Float64Array; readonly data:Float64Array; readonly z0:readonly {re:number;im:number}[]; readonly waveDef:'power'; readonly mask:Uint8Array; readonly sourceId:string; }
// Frequency-major, then row-major Sij (output i, input j), interleaved Re/Im.
export function index(n:Network,k:number,i:number,j:number):number {return 2*(k*n.ports*n.ports+i*n.ports+j)}
