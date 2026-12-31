import {el} from './dom';
/** Where the eyes are: the last press or drop, unless the keyboard was used since; then the field in use. */
let spot:{x:number;y:number;at:number}|undefined,shown:HTMLElement|undefined,end=0;
const seen=(e:MouseEvent)=>{spot={x:e.clientX,y:e.clientY,at:performance.now()}};
addEventListener('pointerdown',e=>{hideNear();seen(e)},true);addEventListener('pointerup',seen,true);addEventListener('drop',seen,true);
addEventListener('keydown',e=>{if(!['Control','Shift','Alt','Meta'].includes(e.key)){spot=undefined;hideNear()}},true);
/** Only says that the step just taken was done: the last row is enough, nothing floats over the work for it. What has more to tell comes after a semicolon. */
const PLAIN=/^(已(?!復原|重做)[^；]*|(不再)?跟著原始數據更新|「[^；]*」已放進檔案清單|有 \d+ 個接點.*)$/;
export function hideNear(){clearTimeout(end);shown?.remove();shown=undefined}
/** On the chart everyone sees what came back; on the other pages the step may have been somewhere else. */
const onChart=(t:string)=>/^(已復原|已重做)/.test(t)&&document.getElementById('bench')?.dataset.page==='chart';
/** A message beside the thing that was done; at the top right of the page when that is long ago. It is never in the way of a press. */
export function sayNear(text:string,bad:boolean){
 const dialog=document.querySelector('dialog[open]');hideNear();
 // The last row lies behind an open window, so there everything is said beside the press.
 if(!text||!bad&&(PLAIN.test(text)&&!dialog||onChart(text)))return;const host=dialog??document.getElementById('bench'),sheet=document.querySelector('#bench .b-sheet')?.getBoundingClientRect();if(!host)return;
 const box=el('div','b-near'+(bad?' bad':''),text);box.setAttribute('aria-hidden','true');host.append(box);shown=box;
 const w=box.offsetWidth,h=box.offsetHeight,p=spot&&performance.now()-spot.at<2500?spot:undefined,f=document.activeElement?.getBoundingClientRect(),field=!p&&f&&f.width>0&&f.width<420&&f.height<90?f:undefined;
 const x=p?p.x-w/2:field?field.left:innerWidth-w-18,y=p?p.y+26:field?field.bottom+8:(sheet&&sheet.height?sheet.top:100)+14,up=p?p.y-h-22:field?field.top-h-8:y;
 box.style.left=Math.round(Math.max(8,Math.min(innerWidth-w-8,x)))+'px';box.style.top=Math.round(Math.max(8,y+h<innerHeight-8?y:up))+'px';end=window.setTimeout(hideNear,bad?7000:Math.min(6000,2600+text.length*70));
}
