import type {Plot} from '../../packages/model/plot';
import type {PlotView} from '../../packages/model/plot-view';
/** The application owns selection. This adapter only renders the navigation. */
export function renderPlotNavigation(root:HTMLElement,plots:readonly Plot[],active:PlotView,select:(id:PlotView)=>void,move:(direction:-1|1)=>void):void {
  const focused=document.activeElement instanceof HTMLElement&&root.contains(document.activeElement)?document.activeElement.dataset.navKey:undefined;
  const group=document.createElement('div');group.className='plot-tabs';group.setAttribute('role','group');group.setAttribute('aria-label','圖表檢視');
  function button(label:string,key:string,action:()=>void,pressed?:boolean){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.navKey=key;b.title=label;b.onclick=action;
    if(pressed!==undefined)b.setAttribute('aria-pressed',String(pressed));return b;
  }
  group.append(button(`全部圖表（${plots.length}）`,'all',()=>select(undefined),active===undefined));
  plots.forEach((p,i)=>group.append(button(`${i+1}. ${p.title||'未命名圖表'}`,`plot:${p.id}`,()=>select(p.id),active===p.id)));
  const tools=document.createElement('div');tools.className='plot-page-actions';
  const index=plots.findIndex(p=>p.id===active);
  const previous=button('往前移','previous',()=>move(-1)),next=button('往後移','next',()=>move(1));
  previous.disabled=index<=0;next.disabled=index<0||index>=plots.length-1;tools.append(previous,next);
  // Keep the single-chart tab reachable; overview and ordering only apply to multiple charts.
  if(plots.length<=1){group.querySelector('[data-nav-key="all"]')?.remove();root.replaceChildren(group);}
  else if(active===undefined){root.replaceChildren(group);}
  else{root.replaceChildren(group,tools);}
  const selected=group.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
  if(selected){const item=selected.getBoundingClientRect(),bounds=group.getBoundingClientRect();if(item.right>bounds.right)group.scrollLeft+=item.right-bounds.right+3;else if(item.left<bounds.left)group.scrollLeft-=bounds.left-item.left+3;}
  if(focused){const replacement=Array.from(root.querySelectorAll('button')).find(b=>b.dataset.navKey===focused&&!b.disabled);(replacement??group.querySelector<HTMLButtonElement>('[aria-pressed="true"]'))?.focus({preventScroll:true});}
}
