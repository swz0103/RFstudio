import {drawingSelection} from "./selection-tools";
import {initCalibrationSteps} from "./calibration-steps";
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
 // Reuse the live editor nodes so undo, keyboard shortcuts and file I/O
 // continue to use the same history and the same focused document.
 const editor=get('rfVisioPanel'),canvas=editor.querySelector<HTMLElement>('[data-canvas]')!;
 const ribbon=document.createElement('div');ribbon.className='studio-ribbon';
 const editorTitle=editor.querySelector('h2')!;
 editorTitle.nextElementSibling?.remove();
 ribbon.append(editorTitle,editor.querySelector('select[aria-label="RF 元件"]')!);
 for(const name of ['add','connect','undo','redo','zoomout','resetzoom','zoomin','fitpage','save']){
  ribbon.append(editor.querySelector('[data-'+name+']')!);
 }
 const feedback=editor.querySelector<HTMLElement>('[role=status]')!;
 feedback.classList.add('drawing-feedback');
 editor.prepend(ribbon,feedback,canvas);
 get('status').before(editor);drawingSelection(editor);
 const component=editor.querySelector<HTMLSelectElement>('select[aria-label="RF 元件"]')!;
 const insert=editor.querySelector<HTMLButtonElement>('[data-add]')!;
 const toggleTools=button('進階工具',()=>{
  const on=editor.classList.toggle('show-all');
  toggleTools.setAttribute('aria-expanded',String(on));toggleTools.textContent=on?'精簡模式':'進階工具';
 });
 toggleTools.className='drawing-tools';toggleTools.setAttribute('aria-expanded','false');ribbon.append(toggleTools);
 const palette=document.createElement('div');palette.className='drawing-palette';
 const names:Record<string,string>={amplifier:'放大器',attenuator:'衰減器',filter:'濾波器',coupler:'耦合器',splitter:'功分器',mixer:'混頻器',switch:'開關',vna:'網路分析儀',source:'訊號源',load:'負載'};
 const glyphs:Record<string,string>={
  amplifier:'M1 12H5M5 4V20L20 12Z M20 12H23',
  filter:'M1 12H4M4 5H20V19H4Z M20 12H23M7 12C9 4 15 20 17 12',
  splitter:'M1 12H7M7 5H17V19H7Z M7 12H11L17 7H23M11 12L17 17H23',
  mixer:'M1 12H4M20 12H23M12 20V23M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M7 7L17 17M7 17L17 7',
  source:'M20 12H23M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M7 12C9 4 15 20 17 12',
  load:'M1 12H5M5 6H19V18H5Z M19 12H23'
 };
 for(const o of Array.from(component.options))if(names[o.value])o.text=names[o.value];
 const more=document.createElement('dialog');more.className='source-picker';more.setAttribute('aria-label','插入元件');
 const other=document.createElement('div');other.className='extra-symbols';
 more.append(other,button('取消',()=>more.close()));root.append(more);
 for(const o of Array.from(component.options)){
  const b=button(o.text,()=>{if(more.open)more.close();component.value=o.value;insert.click();});
  b.title='插入'+o.text;b.dataset.symbol=o.value;
  if(glyphs[o.value]){
   const symbol=icon('draw');symbol.firstElementChild!.setAttribute('d',glyphs[o.value]);b.prepend(symbol);palette.append(b);
  }else other.append(b);
 }
 palette.append(button('其他元件',()=>more.showModal()));
 const libraryToggle=button('元件庫',()=>{
  palette.hidden=!palette.hidden;
  libraryToggle.setAttribute('aria-expanded',String(!palette.hidden));
 });
 libraryToggle.className='drawing-library-toggle';
 palette.id='drawingSymbolLibrary';
 libraryToggle.setAttribute('aria-controls',palette.id);
 palette.hidden=true;
 libraryToggle.setAttribute('aria-expanded','false');
 ribbon.append(libraryToggle);ribbon.after(palette);
 // Keep the canvas clear after inserting a symbol on a narrow screen.
 palette.addEventListener('click',e=>{
  if(matchMedia('(max-width:760px)').matches&&(e.target as Element).closest('[data-symbol]')){
   palette.hidden=true;libraryToggle.setAttribute('aria-expanded','false');
  }
 });

 // Put the preview before the source inspector on both phone and desktop.
 get('sourceManager').before(get('previewPanel'));
 const caption=intro.querySelector('h2')!;
 function updateEntry(){
  const hash=location.hash;
  caption.textContent=hash==='#plotWorkspace'?'匯入資料建立圖表':hash==='#previewPanel'?'選取檔案預覽曲線':'匯入量測資料';
 }
 window.addEventListener('hashchange',updateEntry);updateEntry();
 // A display layer over the existing SOLT controls. Preserve explicit
 // choices and invalidation on change. Never assign file roles implicitly.
 const setup=get('soltReflectMode').closest<HTMLElement>('.analysis-fields')!;
 const modes:Record<string,string[]>={
  soltReflectMode:['反射量測','雙埠 S2P','分埠 S1P'],
  soltStandardMode:['標準件','理想標準','已知特性'],
  soltIsolationMode:['隔離度','明示為零','實測值'],
  soltMeasuredGrid:['頻點','完全相同','涵蓋 DUT'],
  soltKnownGrid:['已知頻點','完全相同','精確子集']
 };
 const dialog=document.createElement('dialog');dialog.className='source-picker';
 const pickerTitle=document.createElement('h3');pickerTitle.id='sourcePickerTitle';
 dialog.setAttribute('aria-labelledby',pickerTitle.id);
 const filter=document.createElement('input');filter.type='search';filter.placeholder='搜尋檔名';filter.setAttribute('aria-label','搜尋檔名');
 const results=document.createElement('div');results.className='source-choices';
 dialog.append(pickerTitle,filter,results,button('取消',()=>dialog.close()));root.append(dialog);
 function assign(s:HTMLSelectElement,v:string){
  if(s.disabled||!Array.from(s.options).some(o=>o.value===v&&!o.disabled))return;
  s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));
 }
 function pick(s:HTMLSelectElement,title:string){
  pickerTitle.textContent='指定檔案 · '+title;filter.value='';
  const render=()=>{
   results.replaceChildren();
   for(const o of Array.from(s.options)){
    if(!o.value||o.disabled||!o.text.toLowerCase().includes(filter.value.toLowerCase()))continue;
    const b=button(o.text,()=>{assign(s,o.value);dialog.close();});
    b.setAttribute('aria-pressed',String(s.value===o.value));results.append(b);
   }
   if(!results.childElementCount)results.textContent='沒有符合的檔案';
   if(s.value)results.append(button('清除指定',()=>{assign(s,'');dialog.close();}));
   results.append(button('匯入其他檔案',()=>{dialog.close();file.click();}));
  };
  filter.oninput=render;render();dialog.showModal();filter.focus();
 }
 const advanced=button('驗證與批次處理',()=>{
  const on=analysis.classList.toggle('show-verification');
  advanced.setAttribute('aria-expanded',String(on));advanced.textContent=on?'收合進階功能':'驗證與批次處理';
 });
 advanced.className='show-advanced';advanced.setAttribute('aria-expanded','false');
 const soltSection=setup.parentElement!;
 for(const el of Array.from(soltSection.children)){
  if(el===setup||el.matches('h3,#soltStatus,#soltPreview,#soltDataKitPanel')||el===setup.previousElementSibling)continue;
  el.classList.add('solt-extra');
 }
 get('soltStatus').after(advanced);
 const refreshFields:(()=>void)[]=[];
 setup.classList.add('solt-setup');
 for(const s of Array.from(setup.querySelectorAll('select'))){
  const label=s.parentElement!;
  if(label.tagName!=='LABEL')continue;
  const def=modes[s.id],name=def?.[0]??label.firstChild?.textContent?.trim()??s.id;
  const field=document.createElement('div');field.className=def?'setup-mode':'setup-file';
  field.setAttribute('role','group');field.setAttribute('aria-label',name);
  const title=document.createElement('span');title.textContent=name;field.append(title);
  label.classList.add('native-setup');label.after(field);
  const items:HTMLButtonElement[]=[];
  if(def){
   const options=Array.from(s.options).filter(o=>o.value);
   options.forEach((o,i)=>{
    const b=button(def[i+1]??o.text,()=>assign(s,o.value));b.title=o.text;b.dataset.value=o.value;
    field.append(b);items.push(b);
   });
  }else{
   const b=button('',()=>pick(s,name));field.append(b);items.push(b);
  }
  const refresh=()=>{
   field.hidden=label.hidden||s.hidden;
   for(const b of items){
    b.disabled=s.disabled;
    if(def)b.setAttribute('aria-pressed',String(b.dataset.value===s.value));
    else{
     b.textContent=s.value?s.selectedOptions[0].text:'＋ 指定檔案';
     b.title=b.textContent;b.classList.toggle('assigned',!!s.value);
    }
   }
  };
  refreshFields.push(refresh);
  const observe=new MutationObserver(refresh);
  observe.observe(label,{attributes:true,childList:true,subtree:true,attributeFilter:['hidden','disabled','selected']});refresh();
 }
 const redraw=()=>refreshFields.forEach(refresh=>refresh());
 setup.addEventListener('change',redraw);
 const showSteps=initCalibrationSteps(pick);
 let selected=0;
 const choose=(index:number)=>{
  selected=index;redraw();showSteps(index);
  const def=tools[index],empty=!net.options.length,focus=def&&target(def[1]);
  analysis.classList.toggle('focused-solt',index===1);
  const hint=empty&&(!def||!!def[2]);
  notice.hidden=!hint;toolName.textContent=def?.[0]??'選擇分析工具';explain.textContent=def?.[2]??'匯入量測檔開始分析，或直接設計 TRL 與 PCB 校正件。';
  panels.forEach(el=>{
   const network=index===0&&(el===focus||el.matches('.analysis-fields,#analysisMeta')||el.contains(get('analysisRenormZ'))||el.contains(get('analysisStability')));
   el.classList.toggle('studio-off',hint||!!def&&!network&&el!==focus);
  });
  for(const el of Array.from(launch.querySelectorAll<HTMLButtonElement>('button[data-tool]')))el.setAttribute('aria-pressed',String(Number(el.dataset.tool)===index));
 };
 for(const [i,t] of tools.entries()){
  if(!target(t[1]))continue;
  const b=button(t[0],()=>choose(i));b.dataset.tool=String(i);launch.append(b);
 }
 const moreTools=button('更多分析',()=>{
  const on=launch.classList.toggle('expanded');
  moreTools.textContent=on?'收合工具':'更多分析';moreTools.setAttribute('aria-expanded',String(on));
 });
 moreTools.className='more-analysis';moreTools.setAttribute('aria-expanded','false');launch.append(moreTools);
 const all=button('展開全部',()=>choose(-1));all.dataset.tool='-1';launch.append(all);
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
 const projectJump=button('專案管理',()=>{
  const el=get('saveBinary');el.focus({preventScroll:true});el.scrollIntoView({block:'center'});
 });projectJump.className='project-jump';get('demo').after(projectJump);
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
