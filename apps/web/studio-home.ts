import {initAnalysisTools} from "./analysis-tools";
/** Workspace chrome only. The existing data, project and solver handlers
 * remain the single owners of their respective actions. */
export function initStudioHome(root:HTMLElement){
 const get=(id:string)=>document.getElementById(id)!;
 const button=(text:string,action:()=>void)=>{
  const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;return b;
 };
 const paths={
  plot:'M3 3v18h18M4 15c4 0 5-9 8-9s3 10 6 10q2 0 3-4',
  kit:'M4 4h16v16H4zM8 1v6m8-6v6M8 17v6m8-6v6M1 9h6m10 0h6M1 15h6m10 0h6',
  cal:'M2 7h7m6 0h7M2 17h12m6 0h2M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0'
 };
 function icon(key:keyof typeof paths){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  svg.innerHTML='<path d="'+paths[key]+'"/>';svg.classList.add('studio-icon');return svg;
 }
 const nav=root.querySelector('.work-nav')!;
 nav.querySelector('.tree-heading')!.textContent='目前專案';
 const tasks=document.createElement('div');tasks.className='start-tasks';tasks.setAttribute('aria-label','常用工作');get('startPanel').append(tasks);
 const go=(target:string)=>nav.querySelector<HTMLAnchorElement>('a[href="#'+target+'"]')!.click();
 const current=get('current') as HTMLSelectElement,choose=initAnalysisTools(root);
 function task(key:keyof typeof paths,name:string,sub:string,fn:()=>void){
  const b=button('',fn),label=document.createElement('strong'),caption=document.createElement('span');
  label.textContent=name;caption.textContent=sub;b.append(icon(key),label,caption);tasks.append(b);
 }
 task('plot','快速看圖','載入示範資料',()=>get('demo').click());
 task('cal','網路校正','SOLT、TRL、多線 TRL',()=>{choose(1);go('rfAnalysisPanel');});
 task('kit','校正件設計','規劃傳輸線長度',()=>{choose(6);go('rfAnalysisPanel');});
 const sync=()=>{root.classList.toggle('studio-start',!current.options.length&&!get('plots').querySelector('.plot-card'))};
 const watch=new MutationObserver(sync);
 for(const node of [current,get('plots')])watch.observe(node,{childList:true});
 sync();
}
