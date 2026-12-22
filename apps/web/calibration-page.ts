/**
 * RF calibration page: options, file slots, one schematic, results. Engineering math lives in
 * packages/calibration; this module only wires inputs to it and hands the corrected Touchstone back to the
 * normal import path (#file) so it becomes an ordinary workspace source.
 */
import {calibrateSol,calibrateSolt,deembed,toTouchstone,formatFreq,type Method,type Named,type CalOptions} from '../../packages/calibration/engine';
import {IDEAL,type StandardDefs} from '../../packages/calibration/standards';
import {parseTouchstone} from '../../packages/parsers/touchstone';
import type {Network} from '../../packages/model/network';
import {resultChart} from './calibration-plot';
import {download} from './browser-export';
import {schematic,type SlotKey} from './calibration-diagram';

interface SlotDef {key:SlotKey;label:string;ports:number[];optional?:boolean;hint?:string}
const SLOTS:Record<Method,SlotDef[]>={
 sol:[{key:'short',label:'Short',ports:[1]},{key:'open',label:'Open',ports:[1]},{key:'load',label:'Load',ports:[1]},{key:'dut',label:'待測物',ports:[1]}],
 solt:[{key:'short',label:'Short',ports:[2],hint:'S11＝埠 1、S22＝埠 2'},{key:'open',label:'Open',ports:[2],hint:'S11＝埠 1、S22＝埠 2'},{key:'load',label:'Load',ports:[2],hint:'S11＝埠 1、S22＝埠 2'},{key:'thru',label:'Thru',ports:[2]},{key:'dut',label:'待測物',ports:[2]},{key:'isolation',label:'Isolation',ports:[2],optional:true}],
 deembed:[{key:'fixtureA',label:'夾具 A',ports:[2],hint:'埠 1＝VNA 側、埠 2＝DUT 側'},{key:'fixtureB',label:'夾具 B',ports:[2],optional:true,hint:'埠 1＝DUT 側、埠 2＝VNA 側；單埠量測可省略'},{key:'dut',label:'量測（含夾具）',ports:[1,2]}],
};
const METHODS:[Method,string][]=[['sol','SOL 單埠'],['solt','SOLT 雙埠'],['deembed','去嵌入']];
const SUFFIX:Record<Method,string>={sol:'SOL',solt:'SOLT',deembed:'deembed'};
type Loaded={name:string;net?:Network;error?:string};
interface Result {network:Network;text:string;name:string;method:Method}

const CUSTOM:[string,string,(d:StandardDefs)=>number,(d:StandardDefs,v:number)=>void,Method[]][]=[
 ['Open C0','fF',d=>d.open.c0,(d,v)=>d.open.c0=v,['sol','solt']],['Open C1','e-27 F/Hz',d=>d.open.c1,(d,v)=>d.open.c1=v,['sol','solt']],
 ['Open C2','e-36 F/Hz²',d=>d.open.c2,(d,v)=>d.open.c2=v,['sol','solt']],['Open C3','e-45 F/Hz³',d=>d.open.c3,(d,v)=>d.open.c3=v,['sol','solt']],
 ['Open 延遲','ps',d=>d.open.delayPs,(d,v)=>d.open.delayPs=v,['sol','solt']],
 ['Short L0','pH',d=>d.short.l0,(d,v)=>d.short.l0=v,['sol','solt']],['Short L1','e-24 H/Hz',d=>d.short.l1,(d,v)=>d.short.l1=v,['sol','solt']],
 ['Short L2','e-33 H/Hz²',d=>d.short.l2,(d,v)=>d.short.l2=v,['sol','solt']],['Short L3','e-42 H/Hz³',d=>d.short.l3,(d,v)=>d.short.l3=v,['sol','solt']],
 ['Short 延遲','ps',d=>d.short.delayPs,(d,v)=>d.short.delayPs=v,['sol','solt']],
 ['Thru 延遲','ps',d=>d.thruDelayPs,(d,v)=>d.thruDelayPs=v,['solt']],
];
const SVGNS='http://www.w3.org/2000/svg';
function el<K extends keyof HTMLElementTagNameMap>(tag:K,props:Record<string,unknown>={},...kids:(Node|string)[]):HTMLElementTagNameMap[K]{const e=document.createElement(tag);Object.assign(e,props);e.append(...kids);return e}
const iconSvg=(d:string)=>{const s=document.createElementNS(SVGNS,'svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.setAttribute('class','ui-icon');const p=document.createElementNS(SVGNS,'path');p.setAttribute('d',d);s.append(p);return s};
const ICON={upload:'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15',ok:'M5 12.5l4.5 4.5L19 7.5',bad:'M12 8v5M12 16.5h.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',download:'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',add:'M4 6h6l2 2h8v11H4zM12 11v6M9 14h6',clear:'M6 6l12 12M18 6 6 18'};

export function initCalibrationPage():void{
 const main=document.getElementById('workspace');if(!main)return;
 let method:Method='sol',custom=false,z0=50,result:Result|undefined;
 const defs:StandardDefs=structuredClone(IDEAL) as StandardDefs;
 const files:Record<Method,Partial<Record<SlotKey,Loaded>>>={sol:{},solt:{},deembed:{}};

 // ----- Layout -----
 const page=document.getElementById('calibrationPage');if(!page)return;
 const optCard=el('section',{className:'cal-card cal-options'});optCard.setAttribute('aria-label','校正選項');
 const fileCard=el('section',{className:'cal-card cal-files'});fileCard.setAttribute('aria-label','校正檔案');
 const left=el('div',{className:'cal-left'},optCard,fileCard);
 const diagram=el('figure',{className:'cal-card cal-diagram'});
 const res=el('section',{className:'cal-card cal-results'});res.setAttribute('aria-label','校正結果');
 page.replaceChildren(left,diagram,res);

 // Options: method (segmented), standards, Z0
 const seg=el('div',{className:'cal-seg',role:'radiogroup'});seg.setAttribute('aria-label','校正方法');
 for(const [m,label] of METHODS){const r=el('input',{type:'radio',name:'calMethod',value:m,checked:m===method});const l=el('label',{className:'cal-seg-item'},r,el('span',{},label));r.onchange=()=>{if(r.checked){method=m;renderAll()}};seg.append(l)}
 const defSel=el('select',{id:'calDefs'});defSel.setAttribute('aria-label','標準件定義');defSel.append(el('option',{value:'ideal'},'理想'),el('option',{value:'custom'},'自訂係數'));
 defSel.onchange=()=>{custom=defSel.value==='custom';renderAll()};
 const z0In=el('input',{id:'calZ0',type:'number',min:'0.001',step:'any',value:'50'});z0In.setAttribute('aria-label','Z0 (Ω)');
 z0In.onchange=()=>{z0=Number(z0In.value);run()};
 const defRow=el('div',{className:'cal-field'},el('span',{},'標準件'),defSel);
 const coef=el('div',{className:'cal-coef'});
 optCard.append(el('div',{className:'cal-field cal-field-method'},el('span',{},'方法'),seg),defRow,coef,el('div',{className:'cal-field'},el('span',{},'Z0'),el('span',{className:'cal-unit-input'},z0In,el('em',{},'Ω'))));
 const renderCoef=()=>{
  coef.replaceChildren();coef.hidden=!custom||method==='deembed';defRow.hidden=method==='deembed';
  for(const [label,unit,get,set,ms] of CUSTOM){if(!ms.includes(method))continue;
   const i=el('input',{type:'number',step:'any',value:String(get(defs))});i.setAttribute('aria-label',`${label} (${unit})`);
   i.onchange=()=>{const v=Number(i.value);if(i.value.trim()===''||!Number.isFinite(v)){i.setCustomValidity('需為數值');i.reportValidity();return}i.setCustomValidity('');set(defs,v);run()};
   coef.append(el('label',{className:'cal-coef-item',title:unit},el('span',{},label,' ',el('em',{},unit)),i));
  }
 };

 // File slots
 const slotList=el('div',{className:'cal-slots'});
 fileCard.append(slotList);
 const accept=(d:SlotDef)=>d.ports.map(n=>`.s${n}p`).join(',');
 async function take(d:SlotDef,file:File|undefined){
  if(!file)return;const m=method;
  let loaded:Loaded;
  try{const net=parseTouchstone(file.name,await file.text());loaded=d.ports.includes(net.ports)?{name:file.name,net}:{name:file.name,error:`需要 ${accept(d).replaceAll(',','／')}，此檔為 ${net.ports} 埠`}}
  catch(e){loaded={name:file.name,error:(e as Error).message}}
  files[m][d.key]=loaded;if(m===method){renderSlots();renderDiagram();run()}
 }
 const renderSlots=()=>{
  slotList.replaceChildren();
  for(const d of SLOTS[method]){
   const f=files[method][d.key],state=!f?'empty':f.error?'error':'ok';
   const input=el('input',{type:'file',accept:accept(d)});input.setAttribute('aria-label',`上傳 ${d.label}`);
   input.onchange=()=>{const file=input.files?.[0];input.value='';void take(d,file)};
   const mark=el('span',{className:'cal-slot-mark'},iconSvg(state==='ok'?ICON.ok:state==='error'?ICON.bad:ICON.upload));
   const text=el('span',{className:'cal-slot-text'},el('strong',{},d.label+(d.optional?'':'')),el('small',{},f?f.name:(d.optional?'選用 · ':'')+accept(d).replaceAll(',',' / ')));
   const slot=el('label',{className:'cal-slot',title:f?.error??d.hint??''},mark,text,input);
   slot.dataset.slot=d.key;slot.dataset.state=state;if(d.optional)slot.dataset.optional='';
   if(f?.error)slot.setAttribute('aria-description',f.error);
   const parts:HTMLElement[]=[slot];
   if(f){const clear=el('button',{type:'button',className:'cal-slot-clear',title:'移除'});clear.setAttribute('aria-label',`移除 ${d.label}`);clear.append(iconSvg(ICON.clear));clear.onclick=()=>{delete files[method][d.key];renderSlots();renderDiagram();run()};parts.push(clear)}
   const row=el('div',{className:'cal-slot-row'},...parts);row.dataset.slot=d.key;
   const hl=(on:boolean)=>diagram.querySelectorAll(`[data-slot="${d.key}"]`).forEach(n=>n.classList.toggle('active',on));
   row.addEventListener('pointerenter',()=>hl(true));row.addEventListener('pointerleave',()=>hl(false));
   input.addEventListener('focus',()=>hl(true));input.addEventListener('blur',()=>hl(false));
   slot.addEventListener('dragover',e=>{e.preventDefault();slot.classList.add('drop')});
   slot.addEventListener('dragleave',()=>slot.classList.remove('drop'));
   slot.addEventListener('drop',e=>{e.preventDefault();slot.classList.remove('drop');void take(d,e.dataTransfer?.files[0])});
   slotList.append(row);
  }
 };
 const renderDiagram=()=>{
  const done=new Set<SlotKey>();for(const [k,v] of Object.entries(files[method]))if(v&&!v.error)done.add(k as SlotKey);
  diagram.innerHTML=schematic(method,{done,custom:custom&&method!=='deembed'});
  diagram.querySelectorAll<SVGGElement>('.cal-std[data-slot]').forEach(g=>{
   const key=g.dataset.slot;const row=()=>slotList.querySelector<HTMLElement>(`.cal-slot-row[data-slot="${key}"]`);
   g.addEventListener('pointerenter',()=>{row()?.classList.add('active');diagram.querySelectorAll(`[data-slot="${key}"]`).forEach(n=>n.classList.add('active'))});
   g.addEventListener('pointerleave',()=>{row()?.classList.remove('active');diagram.querySelectorAll(`[data-slot="${key}"]`).forEach(n=>n.classList.remove('active'))});
   g.addEventListener('click',()=>row()?.querySelector('input')?.click());
  });
 };

 // Results
 const status=el('p',{id:'calStatus',className:'cal-status',role:'status'});status.setAttribute('aria-live','polite');
 const plot=el('div',{id:'calPlot',className:'cal-plot'});
 const summary=el('dl',{className:'cal-summary'});
 const dl=el('button',{type:'button',id:'calDownload',className:'primary',disabled:true},iconSvg(ICON.download),el('span',{},'下載 Touchstone'));
 const add=el('button',{type:'button',id:'calAddWorkspace',disabled:true},iconSvg(ICON.add),el('span',{},'加入工作區'));
 res.append(status,plot,summary,el('div',{className:'cal-actions'},dl,add));
 const setStatus=(state:'wait'|'ok'|'error',text:string)=>{status.dataset.state=state;status.textContent=text};
 dl.onclick=()=>{if(result)download(new Blob([result.text],{type:'application/octet-stream'}),result.name)};
 add.onclick=()=>{
  if(!result)return;const input=document.getElementById('file');
  if(!(input instanceof HTMLInputElement))return;
  const dt=new DataTransfer();dt.items.add(new File([result.text],result.name,{type:'application/octet-stream'}));input.files=dt.files;
  const global=document.getElementById('status'),name=result.name;
  if(global){const ob=new MutationObserver(()=>{const t=global.textContent??'';if(t.startsWith('已解析'))setStatus('ok',`已加入工作區：${name}`);else if(t.startsWith('匯入失敗'))setStatus('error',t);else return;ob.disconnect()});ob.observe(global,{childList:true,characterData:true,subtree:true})}
  input.dispatchEvent(new Event('change',{bubbles:true}));
 };
 const showResult=(r:Result|undefined)=>{
  result=r;dl.disabled=add.disabled=!r;plot.replaceChildren();summary.replaceChildren();
  if(!r)return;
  const n=r.network;plot.innerHTML=resultChart(n);
  const f=n.freqHz,row=(k:string,v:string)=>summary.append(el('dt',{},k),el('dd',{},v));
  row('輸出',r.name);row('頻率',`${formatFreq(f[0])} – ${formatFreq(f[f.length-1])}`);row('點數',String(f.length));
 };
 function run(){
  const m=method,slots=SLOTS[m],have=files[m];
  const bad=slots.filter(d=>have[d.key]?.error);
  if(bad.length){showResult(undefined);setStatus('error',`檔案無法使用：${bad.map(d=>`${d.label}（${have[d.key]!.error}）`).join('；')}`);return}
  const dutPorts=have.dut?.net?.ports;
  const missing=slots.filter(d=>!have[d.key]&&!(d.optional&&!(m==='deembed'&&d.key==='fixtureB'&&dutPorts===2)));
  if(missing.length){showResult(undefined);setStatus('wait',`尚缺 ${missing.map(d=>d.label).join('、')}`);return}
  if(!Number.isFinite(z0)||z0<=0){showResult(undefined);setStatus('error','Z0 須為正數');return}
  const N=(k:SlotKey):Named=>({name:have[k]!.name,net:have[k]!.net!});
  const opt:CalOptions={z0,defs:custom?defs:IDEAL};
  try{
   const network=m==='sol'?calibrateSol({short:N('short'),open:N('open'),load:N('load'),dut:N('dut')},opt).network
    :m==='solt'?calibrateSolt({short:N('short'),open:N('open'),load:N('load'),thru:N('thru'),dut:N('dut'),...(have.isolation?{isolation:N('isolation')}:{})},opt).network
    :deembed({fixtureA:N('fixtureA'),dut:N('dut'),...(have.fixtureB&&dutPorts===2?{fixtureB:N('fixtureB')}:{})},opt).network;
   const base=have.dut!.name.replace(/\.s\d+p$/i,'');const name=`${base}_${SUFFIX[m]}.s${network.ports}p`;
   const text=toTouchstone(network,[`RF Studio calibration: ${METHODS.find(x=>x[0]===m)![1]}`,`Standards: ${m==='deembed'?'n/a':custom?'custom coefficients':'ideal'}`,...slots.filter(d=>have[d.key]).map(d=>`${d.label}: ${have[d.key]!.name}`)]);
   showResult({network,text,name,method:m});setStatus('ok',`校正完成 · ${network.freqHz.length} 點`);
  }catch(e){showResult(undefined);setStatus('error',(e as Error).message)}
 }
 function renderAll(){renderCoef();renderSlots();renderDiagram();run()}
 renderAll();

 // ----- Page switching: the left rail, the ribbon, or a #calibrationPage deep link -----
 const setOpen=(open:boolean)=>{
  if(page.hidden!==open)return;
  page.hidden=!open;main.classList.toggle('cal-open',open);
  if(open)page.focus({preventScroll:true});
 };
 for(const a of Array.from(main.querySelectorAll<HTMLAnchorElement>('.work-nav a[href^="#"]')))a.addEventListener('click',()=>setOpen(a.hash==='#calibrationPage'));
 addEventListener('hashchange',()=>{if(location.hash==='#calibrationPage')setOpen(true)});
 if(location.hash==='#calibrationPage')setOpen(true);
 // Using a workspace command from the Home ribbon brings the workspace back.
 document.getElementById('ribbonHome')?.addEventListener('click',e=>{if((e.target as HTMLElement).closest('button,label.button,select')&&!page.hidden){setOpen(false);const link=main.querySelector<HTMLAnchorElement>('.work-nav a[href="#plotWorkspace"]');main.querySelectorAll('.work-nav a').forEach(a=>a.removeAttribute('aria-current'));link?.setAttribute('aria-current','location')}});
}
