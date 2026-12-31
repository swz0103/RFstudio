import {parseSource} from '../../../packages/parsers/dispatch';
import {parseXlsx} from '../../../packages/parsers/xlsx';
import type {ParsedSource} from '../../../packages/model/dataset';
import {copySourceBytes,type Source} from '../../../packages/model/source';
export type Parsed=ParsedSource;
class ParserInputError extends Error {}
/** A bad input is never retried. Only unavailable or failed worker infrastructure falls back. */
export class BrowserParser {
 constructor(private readonly workerCode:()=>string|undefined){}
 async parse(source:Source):Promise<{value:Parsed;fallback:boolean}>{
  if(/\.xlsx$/i.test(source.name)){const notes:string[]=[],sheets=await parseXlsx(source.bytes,notes);return {value:{net:undefined,table:sheets[0],sheets,...(notes.length?{note:notes.join('、')}:{})},fallback:false};}
  try {return {value:await this.runWorker(source),fallback:false};}
  catch(e){if(e instanceof ParserInputError)throw e;return {value:parseSource(source.name,source.bytes),fallback:true};}
 }
 private runWorker(source:Source):Promise<Parsed>{
  return new Promise((resolve,reject)=>{
   const code=this.workerCode();if(!code){reject(Error('Worker unavailable'));return;}
   let url:string|undefined,worker:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined,done=false;
   const finish=(error?:Error,value?:Parsed)=>{if(done)return;done=true;if(timer!==undefined)clearTimeout(timer);worker?.terminate();if(url)URL.revokeObjectURL(url);if(error)reject(error);else resolve(value!);};
   try{
    url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));worker=new Worker(url);
    timer=setTimeout(()=>finish(Error('Worker 逾時')),30000);
    worker.onmessage=e=>{if(e.data?.ok===true&&e.data.result)finish(undefined,e.data.result);else if(e.data?.ok===false)finish(new ParserInputError(String(e.data.error)));else finish(Error('Worker response invalid'));};
    worker.onerror=e=>finish(Error(e.message));worker.onmessageerror=()=>finish(Error('Worker message error'));
    // Transfer only an independent copy; worker cannot detach the workspace original.
    const bytes=copySourceBytes(source);worker.postMessage({name:source.name,bytes},[bytes]);
   }catch(e){finish(e instanceof Error?e:Error(String(e)));}
  });
 }
}
