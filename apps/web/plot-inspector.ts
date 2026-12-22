/** Layout-only component. It moves existing controls, never owns plot or draft data. */
export function plotInspector(card:HTMLElement, single:boolean){
  card.classList.toggle('plot-single',single);
  const chart=document.createElement('div');chart.className='plot-canvas';
  const inspector=document.createElement('aside');inspector.className='plot-inspector';inspector.setAttribute('aria-label','圖表屬性設定');
  const title=document.createElement('h4');title.textContent='圖表屬性';inspector.append(title);
  const section=(label:string,...children:HTMLElement[])=>{
    const group=document.createElement('details');group.className='inspector-section';
    const heading=document.createElement('summary');heading.textContent=label;group.append(heading,...children);inspector.append(group);
    group.addEventListener('focusin',e=>{if(e.target!==heading)group.open=true;});
    return group;
  };
  card.append(chart,inspector);
  return {chart,inspector,section};
}
