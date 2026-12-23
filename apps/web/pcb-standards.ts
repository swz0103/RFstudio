import type {ParsedView} from '../../packages/model/dataset';
import {type Source,sourceLabel} from '../../packages/model/source';
import {pairReflectStandards,terminatedReflection} from '../../packages/calibration/pcb-standards';
import {writeTouchstone} from '../../packages/project/touchstone-writer';
import {download} from './browser-export';
interface Access {sources:()=>readonly Source[];lookup:(id:string)=>ParsedView|undefined;run:(task:()=>Promise<void>)=>Promise<void>}
export function initPcbStandards(access:Access):()=>void{
 const el=<T extends HTMLElement>(id:string)=>{const e=document.getElementById(id);if(!e)throw Error('PCB Standards UI missing');return e as T;};
 const p1=el<HTMLSelectElement>('pcbPort1'),p2=el<HTMLSelectElement>('pcbPort2'),src=el<HTMLSelectElement>('pcbTwoPort'),port=el<HTMLSelectElement>('pcbExtractPort'),real=el<HTMLInputElement>('pcbGammaReal'),imag=el<HTMLInputElement>('pcbGammaImag');
 const pair=el<HTMLButtonElement>('pcbPairExport'),extract=el<HTMLButtonElement>('pcbExtractExport'),status=el('pcbStatus');
 const ready=()=>{pair.disabled=!p1.value||!p2.value;extract.disabled=!src.value;};
 for(const s of [p1,p2,src])s.onchange=ready;
 const net=(s:HTMLSelectElement)=>{const n=access.lookup(s.value)?.net;if(!n)throw Error('請選擇有效來源');return n;};
 const save=(name:string,text:string,meta:object)=>download(new Blob(['! PCB Standards provenance: '+JSON.stringify(meta)+'\n',text],{type:'text/plain'}),name);
 pair.onclick=async()=>{let file:{name:string;text:string;meta:object}|undefined;await access.run(async()=>{try{const a=net(p1),b=net(p2),n=pairReflectStandards(a,b);file={name:'paired-reflect.s2p',text:writeTouchstone(n),meta:{operation:'disconnected-reflect-model',port1:a.sourceId,port2:b.sourceId}};status.textContent='Paired Reflect S2P 已匯出；S12/S21=0 為模型假設，請重新匯入作為 Known Standard。';}catch(e){status.textContent=(e as Error).message;}});if(file)save(file.name,file.text,file.meta);};
 extract.onclick=()=>void access.run(async()=>{try{if(!real.value.trim()||!imag.value.trim())throw Error('請明示 Termination Γ');const gamma={re:Number(real.value),im:Number(imag.value)},p=Number(port.value);if(p!==1&&p!==2)throw Error('Port must be 1 or 2');const a=net(src),n=terminatedReflection(a,p,gamma);save('terminated-reflection-p'+p+'.s1p',writeTouchstone(n),{operation:'terminated-reflection',source:a.sourceId,port:p,terminationGamma:gamma});status.textContent='Terminated Reflection S1P 已匯出；未執行 De-embedding。';}catch(e){status.textContent=(e as Error).message;}});
 let signature='';
 return ()=>{const available=access.sources().map(s=>({s,ports:access.lookup(s.id)?.net?.ports})).filter(q=>q.ports===1||q.ports===2),next=JSON.stringify(available.map(q=>[q.s.id,sourceLabel(q.s),q.ports]));if(next!==signature){for(const [select,ports] of [[p1,1],[p2,1],[src,2]] as const){const prior=select.value;select.replaceChildren(new Option('請選擇',''));for(const q of available.filter(v=>v.ports===ports))select.append(new Option(sourceLabel(q.s),q.s.id));select.value=Array.from(select.options).some(o=>o.value===prior)?prior:'';}signature=next;ready();}};
}
