import type {Source} from '../../../packages/model/source';
import type {NetworkView} from '../../../packages/model/network';
import {decodeText} from '../../../packages/parsers/text';
import {parseTouchstone,readNoise} from '../../../packages/parsers/touchstone';
import {clearComplex,pastedTouchstone,saysUnits,typedTouchstone,typedWarning,type PasteForm,type TypedNetwork} from '../../../packages/rf-tools/own-network';
import {act,choice,el,entry,iconAct,refill} from '../dom';
import type {BenchHost} from '../host';
import {sign} from '../picture-rows';
import {remembered,type NetFile} from './remembered';
/** Numbers given to a tool without a file of the project: typed for one frequency, or pasted. They stay in this browser. */
interface Own{id:string;name:string;typed?:TypedNetwork;text?:string}
const store=remembered<Own[]>('own-data',[]);
/** A transistor that is stable at its frequency, so that a tool shows an answer before anything was typed. */
const example=(ports:1|2):TypedNetwork=>ports===1?{ports,ghz:'2',z0:'50',cells:['0.6 ∠ −60']}:{ports,ghz:'2',z0:'50',cells:['0.6 ∠ −60','0.05 ∠ 60','3.5 ∠ 110','0.5 ∠ −40'],noise:['0.8','0.4 ∠ 50','12']};
const made=new Map<string,{text:string;file:NetFile|string}>();
let turn=0;const save=()=>{turn++;store.save()};
/** Changes with every change of the numbers, for answers that are kept by the name of their file. */
export const ownTurn=()=>turn;
function read(o:Own):NetFile|string{
 let text:string;try{text=o.typed?typedTouchstone(o.typed):o.text??''}catch(e){return (e as Error).message}
 const old=made.get(o.id);if(old?.text===text&&(typeof old.file==='string'||old.file.source.name.startsWith(o.name)))return old.file;
 let file:NetFile|string;
 try{const ports=o.typed?.ports??Number(/^! (\d+) ports/.exec(text)?.[1]??2),name=`${o.name}.s${ports}p`,bytes=new TextEncoder().encode(text).buffer as ArrayBuffer,source:Source={id:o.id,name,bytes},net:NetworkView=parseTouchstone(name,decodeText(bytes).text);if(ports===2)readNoise(name,text);file={source,net}}
 catch(e){file=(e as Error).message}
 made.set(o.id,{text,file});return file;
}
export const isOwn=(id:string)=>id.startsWith('own-');
/** Those that can be read; one that is being typed keeps its last good numbers out of the lists. */
const good=new Map<string,NetFile>();
export const ownFiles=():NetFile[]=>store.value.flatMap(o=>{const f=read(o);if(typeof f!=='string')good.set(o.id,f);const last=good.get(o.id);return last?[last]:[]});
const fresh=(host:BenchHost,name:string,o:Omit<Own,'id'|'name'>):string=>{const used=new Set(store.value.map(q=>q.name));let n=name,k=2;while(used.has(n))n=`${name} ${k++}`;const id='own-'+host.newId();store.value.push({id,name:n,...o});save();return id};
export const typeIn=(host:BenchHost,ports:1|2=2)=>fresh(host,'輸入的數值',{typed:example(ports)});
/** Asks for text and keeps asking until it can be read. */
export function openPaste(title:string,hint:string,use:(text:string,how:PasteForm)=>void,o:{text?:string;how?:boolean}={}){
 if(document.querySelector('dialog[open]'))return;
 const box=el('dialog','b-paste'),area=el('textarea','b-input'),said=el('p','b-note'),how:PasteForm={unit:'GHz',form:'DB',z0:'50'},ask=el('div','b-paste-how');area.value=o.text??'';area.placeholder=hint;area.spellcheck=false;area.setAttribute('aria-label',title);said.setAttribute('role','status');
 const go=act('使用',()=>{try{use(area.value,how);box.close()}catch(e){said.textContent=(e as Error).message;said.classList.add('bad')}},'b-primary'),look=()=>{ask.hidden=!o.how||!area.value.trim()||saysUnits(area.value);go.disabled=!area.value.trim();said.textContent='';said.classList.remove('bad')};
 refill(ask,el('span','','檔案沒寫單位，當作'),choice('頻率單位',[['GHz','GHz'],['MHz','MHz'],['Hz','Hz']] as const,how.unit,v=>{how.unit=v}),choice('數值格式',[['DB','dB 與角度'],['MA','幅度與角度'],['RI','實部與虛部']] as const,how.form,v=>{how.form=v}),entry('參考阻抗',how.z0,v=>{how.z0=v},true),el('span','','Ω'));
 box.setAttribute('aria-label',title);box.append(el('div','b-pv-head',el('b','',title),iconAct('close','關閉',()=>box.close())),area,ask,el('div','b-paste-foot',said,act('取消',()=>box.close()),go));
 area.oninput=look;box.onclick=e=>{if(e.target===box)box.close()};box.onclose=()=>box.remove();document.getElementById('bench')!.append(box);box.showModal();look();area.focus();
}
const NETWORK='貼上 S1P、S2P、S4P 的內容，或從試算表複製：頻率，再來每個參數兩個數字';
/** The pasted text as a file, after saying how much of it was read. */
function taken(host:BenchHost,t:string,how:PasteForm):string{const p=pastedTouchstone(t,how),all=`! ${p.ports} ports\n${p.text}`,n=parseTouchstone(`paste.s${p.ports}p`,all).freqHz.length;host.report(`讀到 ${n} 個頻率${p.left?`，略過 ${p.left} 行文字`:''}`,true);return all}
export const pasteIn=(host:BenchHost,done:(id:string)=>void,text='')=>openPaste('貼上 S 參數',NETWORK,(t,how)=>done(fresh(host,'貼上的資料',{text:taken(host,t,how)})),{text,how:true});
/** What belongs below the file field while own numbers are chosen: the numbers themselves, or a way to change them. */
export function ownRows(host:BenchHost,id:string,noisy:boolean,again:(id:string)=>void):HTMLElement[]{
 const o=store.value.find(q=>q.id===id);if(!o)return [];const t=o.typed,set=(run:()=>void)=>{run();save();again(id)};
 const drop=sign('bin','移除這組數值',()=>{store.value.splice(store.value.indexOf(o),1);made.delete(id);save();again('')}),keep=sign('file','放進專案',()=>void(async()=>{const f=read(o);if(typeof f==='string'){host.report(f);return}const got=await host.addFile(f.source.name,decodeText(f.source.bytes).text);if(got){host.report(`「${o.name}」已放進檔案清單`);again(got)}})());
 if(!t)return [el('div','b-own-foot',sign('pen','修改內容',()=>openPaste('修改 S 參數',NETWORK,(x,how)=>{o.text=taken(host,x,how);save();again(id)},{text:(o.text??'').replace(/^! \d+ ports\n/,''),how:true})),keep,drop)];
 const cell=(name:string,value:string,put:(v:string)=>void,unit='',number=true)=>el('label','b-own-cell',el('span','',name),el('span','b-own-in',entry(name,value,v=>set(()=>put(v)),number),unit?el('i','',unit):null)),names=t.ports===1?['S11']:['S11','S12','S21','S22'],why=read(o),odd=typeof why==='string'?undefined:typedWarning(why.net);
 const ports=el('div','b-seg',...([1,2] as const).map(n=>{const b=act(`${n} 埠`,()=>set(()=>{const e=example(n);t.ports=n;t.cells=[t.cells[0],...e.cells.slice(1)];if(e.noise)t.noise??=e.noise}),'b-seg-item');b.setAttribute('aria-pressed',String(n===t.ports));return b}));
 return [el('div','b-own-grid',cell('頻率',t.ghz,v=>{t.ghz=v},'GHz'),cell('參考阻抗',t.z0,v=>{t.z0=v},'Ω'),...names.map((n,k)=>cell(n,t.cells[k]??'',v=>{t.cells[k]=clearComplex(v)},'',false)),...(noisy&&t.ports===2?[cell('最低雜訊',t.noise?.[0]??'',v=>{(t.noise??=['','',''])[0]=v},'dB'),cell('Rn',t.noise?.[2]??'',v=>{(t.noise??=['','',''])[2]=v},'Ω'),cell('Γopt',t.noise?.[1]??'',v=>{(t.noise??=['','',''])[1]=clearComplex(v)},'',false)]:[])),
  el('div','b-own-foot',typeof why==='string'?el('p','b-note bad',why):ports,typeof why==='string'?ports:null,keep,drop),...(odd?[el('p','b-note',odd)]:[])];
}
