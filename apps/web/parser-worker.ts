import {parseSource} from '../../packages/parsers/dispatch';
const scope=globalThis as unknown as {onmessage:(e:MessageEvent)=>void;postMessage:(v:unknown)=>void};scope.onmessage=e=>{try{const {name,bytes}=e.data;scope.postMessage({ok:true,result:parseSource(name,bytes)})}catch(err){scope.postMessage({ok:false,error:(err as Error).message})}};
