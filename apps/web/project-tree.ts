import type {Source} from '../../packages/model/source';
import {sourceLabel} from '../../packages/model/source';
import type {Plot} from '../../packages/model/plot';
import type {PlotView} from '../../packages/model/plot-view';
type Item={key:string;label:string;selected:boolean;action:()=>void};
/** Presentation only: lists reflect committed snapshots, not a second model.
 * Details stay mounted so collapsed groups and keyboard focus survive refresh. */
function updateList(root:HTMLElement,items:Item[]){
 const signature=JSON.stringify(items.map(({key,label,selected})=>[key,label,selected]));
 if(root.dataset.signature===signature)return;
 const focused=root.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset.key:undefined;
 const fragment=document.createDocumentFragment();
 if(!items.length){const empty=document.createElement('p');empty.className='tree-empty';empty.textContent='尚無項目';fragment.append(empty);}
 for(const item of items){
  const button=document.createElement('button');button.type='button';button.className='tree-item';button.dataset.key=item.key;
  button.textContent=item.label;button.title=item.label;button.setAttribute('aria-pressed',String(item.selected));
  button.onclick=item.action;fragment.append(button);
 }
 root.replaceChildren(fragment);root.dataset.signature=signature;
 if(focused)Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.dataset.key===focused)?.focus({preventScroll:true});
}
export function renderProjectTree(model:{sources:readonly Source[];plots:readonly Plot[];active:string;plotView:PlotView},actions:{selectSource:(id:string)=>void;selectPlot:(id:PlotView)=>void}){
 const get=(id:string)=>{const el=document.getElementById(id);if(!el)throw Error('專案樹結構不完整');return el;};
 get('treeSourceCount').textContent=String(model.sources.length);
 get('treePlotCount').textContent=String(model.plots.length);
 updateList(get('treeSources'),model.sources.map(s=>({key:s.id,label:sourceLabel(s),selected:s.id===model.active,action:()=>actions.selectSource(s.id)})));
 updateList(get('treePlots'),model.plots.length?[{key:'overview',label:'所有圖表',selected:model.plotView===undefined,action:()=>actions.selectPlot(undefined)},...model.plots.map(p=>({key:'plot:'+p.id,label:p.title||'未命名圖表',selected:p.id===model.plotView,action:()=>actions.selectPlot(p.id)}))]:[]);
}
