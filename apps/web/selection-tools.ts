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
/** Reuse the selection and the style handlers in the drawing editor. */
export function drawingSelection(panel:HTMLElement){
 const bar=document.createElement('div');bar.className='selection-tools drawing-selection';
 const canvas=panel.querySelector<HTMLElement>('[data-canvas]')!;
 const stage=document.createElement('div');stage.className='drawing-stage';
 const tools=document.createElement('aside');tools.className='drawing-stage-tools';tools.setAttribute('aria-label','選取物件工具');
 canvas.before(stage);stage.append(canvas,tools);tools.append(bar);
 const inspector=document.createElement('details');inspector.className='drawing-context-inspector';inspector.hidden=true;
 const summary=document.createElement('summary');summary.textContent='選取物件詳細屬性';inspector.append(summary);
 tools.append(inspector);
 const info=panel.querySelector<HTMLElement>('[data-styleinfo]')!;
 const wire=panel.querySelector<HTMLSelectElement>('[data-wirepick]')!;
 const control=(key:string)=>panel.querySelector<HTMLInputElement>('[data-'+(wire.value?'wireprop':'prop')+'="'+key+'"]')!;
 const edit=(key:string,v:string)=>{
  const target=control(key);if(target.matches(':disabled'))return;
  target.value=v;target.dispatchEvent(new Event('change',{bubbles:true}));
  refresh();
 };
 const click=(key:string)=>panel.querySelector<HTMLButtonElement>('[data-'+key+']')!.click();
 const refresh=()=>{
  bar.replaceChildren();
  const none=!wire.value&&panel.querySelector<HTMLFieldSetElement>('[data-style]')!.disabled;
  bar.hidden=none;inspector.hidden=none;tools.hidden=none;
  if(none){inspector.open=false;inspector.replaceChildren(summary);return;}
  const keys=wire.value?['opacity','cornerRadius']:['opacity'];
  const mode=wire.value?'wire':'shape';
  if(inspector.dataset.mode!==mode||inspector.children.length===1){
   inspector.dataset.mode=mode;inspector.open=false;inspector.replaceChildren(summary);
   for(const key of keys){const original=control(key);const label=document.createElement('label');label.textContent=({strokeWidth:'線寬',stroke:'線色',lineType:'線型',opacity:'不透明度',cornerRadius:'轉角半徑'} as Record<string,string>)[key];const field=original.cloneNode(true) as HTMLInputElement;field.removeAttribute('data-prop');field.removeAttribute('data-wireprop');field.dataset.contextProp=key;field.onchange=()=>{if(field.checkValidity())edit(key,field.value);};label.append(field);inspector.append(label);}
  }
  for(const field of Array.from(inspector.querySelectorAll<HTMLInputElement>('[data-context-prop]'))){const original=control(field.dataset.contextProp!);field.value=original.value;field.disabled=original.matches(':disabled');}
  const title=document.createElement('strong');title.textContent=wire.value?'連接線':info.textContent;
  bar.append(title);
  thickness(bar,control('strokeWidth').value,v=>edit('strokeWidth',v),.25,20);
  swatches(bar,control('stroke').value,v=>edit('stroke',v));
  styles(bar,control('lineType').value,v=>edit('lineType',v),['solid','dash','dot']);
  if(!wire.value){
   if(panel.querySelector<HTMLFieldSetElement>('[data-geometry]')!.disabled){
    for(const [key,name] of [['left','靠左'],['center','水平置中'],['right','靠右'],['top','靠上'],['middle','垂直置中'],['bottom','靠下']])
     bar.append(button(name,()=>click(key)));
   }else bar.append(button('複製',()=>click('duplicate')),button('左轉90°',()=>click('rotateleft')),button('右轉90°',()=>click('rotateright')));
  }
  if(wire.value){
   const source=panel.querySelector<HTMLTextAreaElement>('[data-bends]')!;
   const group=document.createElement('details');group.className='context-bends';
   const heading=document.createElement('summary');heading.textContent='折點編輯';group.append(heading);
   const field=document.createElement('textarea');field.rows=2;field.value=source.value;
   field.setAttribute('aria-label','快速折點座標');field.placeholder='X,Y（每行一點）';
   group.append(field,button('套用折點',()=>{source.value=field.value;click('applybends');refresh();}),
    button('自動路徑',()=>{click('autobends');refresh();}));
   const hint=document.createElement('small');hint.textContent='雙擊線段新增折點，拖曳折點調整位置。';group.append(hint);
   bar.append(group);
  }
  // Open the existing full editor without clearing the selected connection.
  // Routing, bend and lock commands retain their original validation/history.
  if(wire.value)bar.append(button('路徑與折點工具',()=>{
   const toggle=panel.querySelector<HTMLButtonElement>('.drawing-tools');
   if(!panel.classList.contains('show-all'))toggle?.click();
   wire.scrollIntoView({block:'nearest'});wire.focus({preventScroll:true});
  }));
  bar.append(button('取消選取',()=>click('clear')));
  bar.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();click('clear');}};
 };
 new MutationObserver(refresh).observe(info,{childList:true});
 refresh();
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
