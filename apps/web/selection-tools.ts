import type {Plot} from '../../packages/model/plot';
import type {TracePatch} from '../../packages/app/plot-commands';

function button(text:string,apply:()=>void,active?:boolean){
 const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=apply;
 if(active!==undefined)b.setAttribute('aria-pressed',String(active));
 return b;
}
function swatches(bar:HTMLElement,value:string,apply:(v:string)=>void){
 for(const [name,hex] of [['深藍','#203954'],['藍色','#2766cf'],['青綠','#008477'],['橘色','#ce5c18'],['紫色','#8045ac']]){
  const b=button('',()=>apply(hex),value.toLowerCase()===hex);
  b.title=name;b.setAttribute('aria-label',name);b.dataset.ink=hex;b.style.setProperty('--ink-dot',hex);bar.append(b);
 }
}
function thickness(bar:HTMLElement,value:string,apply:(v:string)=>void,min:number,max:number){
 const label=document.createElement('label');label.textContent='線寬';
 const input=document.createElement('input');input.type='number';input.value=value;
 input.min=String(min);input.max=String(max);input.step='any';input.setAttribute('aria-label','快速調整線寬');
 input.onchange=()=>{if(input.value&&input.checkValidity())apply(input.value);else{input.value=value;input.focus();}};
 label.append(input);bar.append(label);
}
function styles(bar:HTMLElement,current:string,apply:(v:string)=>void,values:string[]){
 for(const [i,title] of ['實線','虛線','點線'].entries()){
  const b=button(title,()=>apply(values[i]),values[i]===current);b.dataset.pattern=String(i);bar.append(b);
 }
}
/** Quick edits use the same undoable TracePatch command as the inspector. */
let quick:{plot:string;trace:string}|undefined;
export function traceSelection(card:HTMLElement,chart:HTMLElement,plot:Plot,visibleIds:string[],
 select:(id:string)=>void,edit:(id:string,patch:TracePatch)=>boolean,details:(id:string)=>void){
 const bar=document.createElement('div');bar.className='selection-tools trace-selection';bar.hidden=true;
 chart.before(bar);
 function close(clear:boolean){
  if(quick?.plot===plot.id)quick=undefined;
  bar.hidden=true;card.classList.remove('quick-style');
  if(clear)select('');
 }
 function open(id:string){
  const t=plot.traces.find(line=>line.id===id);
  if(!t||t.hidden)return;
  quick={plot:plot.id,trace:id};select(id);
  card.classList.add('quick-style');bar.hidden=false;bar.replaceChildren();
  const name=document.createElement('strong');name.textContent=t.name;name.title=t.name;bar.append(name);
  thickness(bar,String(t.width??1.8),value=>{if(!edit(id,{width:Number(value)}))open(id);},.2,10);
  swatches(bar,t.color,value=>edit(id,{color:value}));
  styles(bar,t.dash??'',dash=>edit(id,{dash}),['','5 3','1 3']);
  bar.append(button('資料點',()=>edit(id,{display:t.display==='both'?'line':'both'}),t.display==='both'));
  bar.append(button('完整屬性',()=>{close(false);const inspector=card.querySelector<HTMLElement>('[aria-label="選取曲線屬性"]');inspector?.focus();}),
   button('完成',()=>close(true)));
 }
 if(quick?.plot===plot.id)open(quick.trace);
 for(const g of Array.from(chart.querySelectorAll<SVGGElement>('[data-plot-curve]'))){
  const id=visibleIds[Number(g.dataset.plotCurve)];if(!id)continue;
  const show=()=>{open(id);bar.scrollIntoView({block:'nearest'});};
  g.addEventListener('click',show);
 }
 // A thin line is hard to hit exactly, above all with a finger: accept a point within 9 screen pixels of it.
 const curveNear=(x:number,y:number)=>{
  for(const g of Array.from(chart.querySelectorAll<SVGGElement>('[data-plot-curve]')).reverse())for(const path of Array.from(g.querySelectorAll<SVGPathElement>('path[fill=none]'))){
   const m=path.getScreenCTM();if(!m)continue;
   const p=new DOMPoint(x,y).matrixTransform(m.inverse()),prior=path.getAttribute('stroke-width');
   path.setAttribute('stroke-width',String(18/Math.hypot(m.a,m.b)));const hit=path.isPointInStroke(p);if(prior===null)path.removeAttribute('stroke-width');else path.setAttribute('stroke-width',prior);
   if(hit)return visibleIds[Number(g.dataset.plotCurve)];
  }
  return undefined;
 };
 let opened:{id:string;at:number}|undefined,down={x:0,y:0};
 chart.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};},true);
 chart.addEventListener('click',e=>{
  const target=e.target instanceof Element?e.target:null;if(!target?.closest('svg')||e.defaultPrevented||target.closest('[data-plot-edit],[data-legend]'))return;
  const own=target.closest<SVGGElement>('[data-plot-curve]'),id=own?visibleIds[Number(own.dataset.plotCurve)]:curveNear(e.clientX,e.clientY);if(!id)return;
  if(!own&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>4)return; // end of a pan, not a pick
  if(!own){open(id);bar.scrollIntoView({block:'nearest'});}
  opened={id,at:performance.now()};
 });
 // The quick bar moves the chart, so the second click of a double-click can land elsewhere: remember the curve.
 card.addEventListener('dblclick',e=>{
  if(!opened||performance.now()-opened.at>600){if(e.target instanceof Node&&chart.contains(e.target))close(false);return;}
  const id=opened.id;opened=undefined;e.stopPropagation();close(false);select(id);details(id);
 },true);
 bar.addEventListener('keydown',e=>{if(e.key==='Escape')close(true);});
}
