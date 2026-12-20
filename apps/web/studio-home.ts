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
  cal:'M2 7h7m6 0h7M2 17h12m6 0h2M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  draw:'M2 4h7v6H2zM15 14h7v6h-7zM9 7h6v10M3 17h6m-3-3v6',
  up:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6'
 };
 function icon(key:keyof typeof paths){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  svg.innerHTML='<path d="'+paths[key]+'"/>';svg.classList.add('studio-icon');return svg;
 }
 const nav=root.querySelector('.work-nav')!,drawing=nav.querySelector<HTMLAnchorElement>('a[href="#rfVisioPanel"]')!;
 drawing.setAttribute('aria-label','RF Visio');drawing.title='RF Visio';
 const title=document.createElement('span');title.textContent='RF Visio';drawing.replaceChildren(icon('draw'),title);
 nav.querySelector('.project-tree')!.before(drawing);
 nav.querySelector('.tree-heading')!.textContent='目前專案';
 const bar=get('dataTools'),group=bar.querySelector<HTMLElement>('.tool-group')!,file=get('file') as HTMLInputElement;
 const open=get('project').parentElement!,primary=file.parentElement!;
 primary.prepend(icon('up'));
 const intro=document.createElement('div');intro.className='start-intro';
 intro.innerHTML='<h2>匯入量測資料</h2><p>將檔案拖到這裡，或從電腦選取。</p>';
 const art=document.createElement('div');art.className='signal-art';art.setAttribute('aria-hidden','true');
 const circles=[.2,.5,1,2,5].map(n=>'<circle cx="'+(185+132*n/(1+n))+'" cy="150" r="'+132/(1+n)+'"/>').join('');
 const arcs=[.2,.5,1,2,5].flatMap(n=>[-1,1].map(s=>'<circle cx="317" cy="'+(150+s*132/n)+'" r="'+132/n+'"/>')).join('');
 art.innerHTML='<svg viewBox="0 0 390 300"><defs><clipPath id="smith-disc"><circle cx="185" cy="150" r="132"/></clipPath></defs><g fill="none" stroke="#75d5e4" stroke-width="1"><circle cx="185" cy="150" r="132" opacity=".65"/><g clip-path="url(#smith-disc)" opacity=".31">'+circles+arcs+'<path d="M53 150H317"/></g><circle cx="185" cy="150" r="144" stroke-dasharray="1 7" stroke-width="5" opacity=".5"/><path d="M78 158C73 67 209 30 248 96S242 223 172 214S107 134 154 116S214 139 192 159" stroke="#58efd8" stroke-width="3.6" stroke-linecap="round"/><g stroke="#10354d" fill="#86f7e5" stroke-width="3"><circle cx="78" cy="158" r="6"/><circle cx="248" cy="96" r="6"/><circle cx="192" cy="159" r="7"/></g></g></svg>';
 const formats=document.createElement('p');formats.className='start-formats';formats.textContent='Touchstone  /  CSV  /  XLSX  /  TXT';
 const openQuick=button('開啟專案',()=>get('project').click());openQuick.className='open-quick';
 primary.after(openQuick);group.prepend(art,intro);group.append(formats);
 const tasks=document.createElement('div');tasks.className='start-tasks';group.after(tasks);
 const go=(target:string)=>nav.querySelector<HTMLAnchorElement>('a[href="#'+target+'"]')!.click();
 const analysis=get('rfAnalysisPanel');
 const launch=document.createElement('div');launch.className='analysis-launch';
 const notice=document.createElement('div');notice.className='analysis-hint';
 const toolName=document.createElement('strong'),explain=document.createElement('span');
 notice.append(toolName,explain,button('選擇檔案',()=>file.click()));
 const tools=[
  ['網路參數','analysisMatrix','匯入 S 參數檔，檢視矩陣、阻抗與穩定度。'],
  ['SOLT','soltDut','匯入開路、短路、負載、直通與待測件資料。'],
  ['TRL','trlDut','匯入直通、反射、傳輸線及待測件的量測資料。'],
  ['多線 TRL','mtrlLines','匯入多條傳輸線、反射與待測件資料。'],
  ['SOL','solKnownShort','匯入短路、開路、負載與待測件的單埠檔案。'],
  ['校正件萃取','kitResult','匯入校正件表徵檔，選擇要萃取的模型。'],
  ['TRL 設計','trlDesignTable',''],['PCB 標準','PCB Calibration Standards',''],
  ['傳輸線','linePlot','匯入雙埠傳輸線量測資料。'],['網路運算','Two-port Network Operations','選擇雙埠量測檔。'],
  ['去嵌入','Equal fixture 2xThru research','匯入 2xThru 與待測件檔案。']
 ];
 const panels=Array.from(analysis.children).filter(el=>!el.classList.contains('panel-head'));
 const target=(id:string)=>panels.find(el=>el.getAttribute('aria-label')===id||el.contains(document.getElementById(id)));
 const current=get('current') as HTMLSelectElement,net=get('analysisSource') as HTMLSelectElement;
 let selected=-1;
 const choose=(index:number)=>{
  selected=index;
  const def=tools[index],empty=!net.options.length,focus=def&&target(def[1]);
  const hint=empty&&(!def||!!def[2]);
  notice.hidden=!hint;toolName.textContent=def?.[0]??'選擇分析工具';explain.textContent=def?.[2]??'匯入量測檔開始分析，或直接設計 TRL 與 PCB 校正件。';
  panels.forEach(el=>{
   const network=index===0&&(el===focus||el.matches('.analysis-fields,#analysisMeta,.analysis-card:first-of-type'));
   el.classList.toggle('studio-off',hint||!!def&&!network&&el!==focus);
  });
  for(const el of Array.from(launch.querySelectorAll('button')))el.setAttribute('aria-pressed',String(Number(el.dataset.tool)===index));
 };
 for(const [i,t] of tools.entries()){
  if(!target(t[1]))continue;
  const b=button(t[0],()=>choose(i));b.dataset.tool=String(i);launch.append(b);
 }
 const all=button('全部工具',()=>choose(-1));all.dataset.tool='-1';launch.append(all);
 analysis.querySelector('.panel-head')!.after(launch,notice);
 function task(key:keyof typeof paths,name:string,sub:string,fn:()=>void){
  const b=button('',fn),label=document.createElement('strong'),caption=document.createElement('span');
  label.textContent=name;caption.textContent=sub;b.append(icon(key),label,caption);tasks.append(b);
 }
 task('plot','快速看圖','載入示範資料',()=>get('demo').click());
 task('cal','網路校正','SOLT、TRL、多線 TRL',()=>{choose(1);go('rfAnalysisPanel');});
 task('kit','校正件設計','規劃傳輸線長度',()=>{choose(6);go('rfAnalysisPanel');});
 task('draw','工程繪圖','開啟 RF Visio 畫布',()=>go('rfVisioPanel'));
 const library=document.createElement('div');library.className='local-sources';
 library.append(get('saved'),get('savedList'),get('restore'));bar.querySelector('.project-tools')!.append(library);
 get('saved').textContent='已存原始檔';get('saveBinary').textContent='儲存專案';get('saveProject').textContent='匯出 JSON';
 open.classList.add('project-open');
 const sync=()=>{root.classList.toggle('studio-start',!current.options.length&&!get('plots').querySelector('.plot-card'));choose(selected);};
 const watch=new MutationObserver(sync);
 for(const node of [current,net,get('plots')])watch.observe(node,{childList:true});
 sync();
 group.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();group.classList.add('dropping');}});
 group.addEventListener('dragleave',e=>{if(!group.contains(e.relatedTarget as Node|null))group.classList.remove('dropping');});
 group.addEventListener('drop',e=>{
  e.preventDefault();group.classList.remove('dropping');
  if(!bar.inert&&e.dataTransfer?.files.length){file.files=e.dataTransfer.files;file.dispatchEvent(new Event('change',{bubbles:true}));}
 });
}
