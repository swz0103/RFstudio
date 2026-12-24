import {initCalibrationSchematic} from "./calibration-schematic";
import {initCalibrationSteps} from "./calibration-steps";
/** Shows the shared calibration and analysis panel one tool at a time. Presentation only: the
 * existing handlers remain the owners of their actions. Returns the function that selects a tool. */
export function initAnalysisTools(root:HTMLElement):(index:number)=>void{
 const get=(id:string)=>document.getElementById(id)!;
 const button=(text:string,action:()=>void)=>{
  const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;return b;
 };
 const file=get('file') as HTMLInputElement;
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
 const net=get('analysisSource') as HTMLSelectElement;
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
 const showSteps=initCalibrationSteps(pick),showDiagram=initCalibrationSchematic(pick);
 let selected=0;
 const choose=(index:number)=>{
  selected=index;redraw();showSteps(index);showDiagram(tools[index]&&(!tools[index][2]||net.options.length)?index:-1);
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
 new MutationObserver(()=>choose(selected)).observe(net,{childList:true});choose(selected);
 return choose;
}
