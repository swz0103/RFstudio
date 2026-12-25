import {parseSource} from '../../../packages/parsers/dispatch';
const scope=globalThis as unknown as {onmessage:(e:MessageEvent)=>void;postMessage:(v:unknown,transfer?:Transferable[])=>void};
scope.onmessage=e=>{
 try{
  const {name,bytes}=e.data,result=parseSource(name,bytes),transfer:Transferable[]=[];
  // Only parser-owned output buffers leave this disposable worker. Avoid cloning
  // a complete matrix in the worker-to-main structured clone.
  if(result.net)for(const b of [result.net.freqHz.buffer,result.net.data.buffer,result.net.mask.buffer,...(result.net.quality?[result.net.quality.buffer]:[])])if(b instanceof ArrayBuffer)transfer.push(b);
  scope.postMessage({ok:true,result},transfer);
 }catch(err){scope.postMessage({ok:false,error:(err as Error).message});}
};
