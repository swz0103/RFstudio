/** Layout-only component. It moves existing controls, never owns plot or draft data. */
const openFolds=new Set<string>();
/** A remembered disclosure: its open state survives re-renders (keyed by plot/trace id). */
export function disclosure(key:string,label:string,ariaLabel=label){
  const id='fold-'+key.replace(/[^\w-]/g,'_');
  const button=document.createElement('button');button.type='button';button.className='fold-toggle';button.textContent=label;button.setAttribute('aria-controls',id);if(ariaLabel!==label)button.setAttribute('aria-label',ariaLabel);
  const body=document.createElement('div');body.className='fold-body';body.id=id;
  const set=(open:boolean)=>{button.setAttribute('aria-expanded',String(open));body.hidden=!open;if(open)openFolds.add(key);else openFolds.delete(key)};
  set(openFolds.has(key));button.onclick=()=>set(!openFolds.has(key));
  return {button,body};
}
export function plotInspector(card:HTMLElement, single:boolean){
  card.classList.toggle('plot-single',single);
  const chart=document.createElement('div');chart.className='plot-canvas';
  const inspector=document.createElement('aside');inspector.className='plot-inspector';inspector.setAttribute('aria-label','圖表屬性設定');
  const title=document.createElement('h4');title.textContent='圖表屬性';inspector.append(title);
  const section=(label:string,...children:HTMLElement[])=>{
    const group=document.createElement('section');group.className='inspector-section';
    const heading=document.createElement('h4');heading.textContent=label;group.append(heading,...children);inspector.append(group);
    return group;
  };
  const fold=(key:string,label:string,...children:HTMLElement[])=>{
    const group=document.createElement('section');group.className='inspector-fold';const d=disclosure(key,label);d.body.append(...children);group.append(d.button,d.body);inspector.append(group);
    return group;
  };
  const divider=(label:string)=>{const h=document.createElement('p');h.className='inspector-divider';h.textContent=label;inspector.append(h)};
  card.append(chart,inspector);
  return {chart,inspector,section,fold,divider};
}
