/** Guided mode projects the existing controls. It never chooses a standard,
 * asserts an acquisition condition or owns solver results. */
type PickSource=(select:HTMLSelectElement,title:string)=>void;
type Family='trl'|'mtrl'|'kit';
const byId=(id:string)=>document.getElementById(id)!;
const select=(id:string)=>byId(id) as HTMLSelectElement;
const node=<T extends keyof HTMLElementTagNameMap>(tag:T,text='',className='')=>{
 const elem=document.createElement(tag);elem.textContent=text;elem.className=className;return elem;
};
function action(title:string,fn:()=>void,style=''){
 const elem=node('button',title,style);elem.type='button';elem.onclick=fn;return elem;
}
const translations:Record<string,string>={
 db:'幅度 (dB)',smith:'Smith 圖',residual:'複數殘差',
 'separate-s1p':'分埠 S1P','paired-s2p':'雙埠 S2P',open:'開路',short:'短路',load:'負載',thru:'直通',
 'thru-ends':'直通兩端','thru-midpoint':'直通中點',resolved:'已處理',measured:'實測',
 'explicit-zero-assumption':'明示為零','indirect-reciprocal':'間接估算（本機）',strict:'嚴格一致',
 'measured-qr':'實測 QR（實驗）','approximate-flush':'零長直通',phase:'固定相位',
 'measured-ratio':'實測傳輸比',delay:'已知延遲',exact:'完全相同','exact-subset':'涵蓋原始頻點','exact-overlap':'僅精確交集'
};
export function initCalibrationSteps(pick:PickSource){
 const modes=[makeGuide('trl','單線 TRL',2),makeGuide('mtrl','多線 TRL',3),makeGuide('kit','校正件萃取',5)];
 return (index:number)=>modes.forEach(show=>show(index));
 function makeGuide(prefix:Family,name:string,index:number){
  const kit=prefix==='kit',multi=prefix==='mtrl';
  const status=byId(prefix+'Status'),section=status.closest('section')!;
  const guide=node('div','','cal-guide'),head=node('div','','cal-top'),tabs=node('div','','cal-tabs');
  const view=node('div','','cal-view'),foot=node('div','','cal-foot'),progress=node('span','','cal-progress');
  const change=action('完整設定',()=>{full=!full;display();},'cal-switch');
  let active=false,full=false,step=0;
  head.append(node('h3',name),node('span',kit?'候選模型':'研究版','cal-badge'),change);
  guide.append(head,tabs,view,foot);section.prepend(guide);
  const run=byId(kit?'kitDirectFit':prefix+'Run') as HTMLButtonElement;
  const outputs=[status,byId(prefix+'Plot'),...(kit?[byId('kitResult')]:[])];
  for(const output of outputs)if(output.parentElement===section)output.classList.add('cal-output');
  const tip=node('p','','cal-tip');tip.setAttribute('role','status');
  let slots:HTMLSelectElement[]=[];
  const originalInputs=new Map<HTMLElement,Comment>();
  function restore(){
   for(const [input,placeholder] of originalInputs)placeholder.replaceWith(input);
   originalInputs.clear();
  }
  // Move real numeric/attestation fields, retaining their listeners, values,
  // constraints and focus. Restore their exact positions on every view change.
  function field(host:HTMLElement,id:string,title:string){
   const input=byId(id) as HTMLInputElement;
   if(input.disabled)return;
   const placeholder=document.createComment(id);
   input.before(placeholder);originalInputs.set(input,placeholder);
   const wrap=node('label','','cal-number');
   if(input.type==='checkbox'){wrap.className='cal-ack';wrap.append(input,node('span',title));}
   else wrap.append(node('span',title),input);
   host.append(wrap);
  }
  function moveOutput(host:HTMLElement,id:string){
   const output=byId(id);const placeholder=document.createComment(id);
   output.before(placeholder);originalInputs.set(output,placeholder);host.append(output);
  }
  function choices(host:HTMLElement,id:string,title:string){
   const control=select(id);if(control.disabled)return;
   const group=node('div','','cal-choices');group.setAttribute('role','group');group.setAttribute('aria-label',title);
   group.append(node('span',title));
   for(const o of Array.from(control.options)){
    if(!o.value||o.disabled)continue;
    const b=action((id==='kitPlotMode'&&o.value==='phase'?'相位 (°)':translations[o.value]??o.text),()=>{
     if(control.value===o.value)return;
     control.value=o.value;control.dispatchEvent(new Event('change',{bubbles:true}));
     view.querySelector<HTMLButtonElement>('button[data-choice="'+id+'"][aria-pressed="true"]')?.focus({preventScroll:true});
    });
    b.dataset.choice=id;b.dataset.value=o.value;b.title=o.text;
    b.setAttribute('aria-pressed',String(control.value===o.value));group.append(b);
   }
   host.append(group);
  }
  function slot(host:HTMLElement,id:string,title:string,format:string){
   const control=select(id);if(control.disabled)return;
   slots.push(control);
   const b=action('',()=>pick(control,title),'cal-file');b.dataset.role=id;
   const option=control.selectedOptions[0],label=control.value&&option?option.text:'選擇 '+format+' 檔案';
   b.classList.toggle('has-source',!!control.value);
   b.append(node('strong',title),node('span',label),node('small',control.value?'更換':'＋'));
   b.title=label;host.append(b);
  }
  function grid(style='cal-grid'){const g=node('div','',style);view.append(g);return g;}
  function filePage(){
   view.append(node('p',kit?'選擇校正件類型，再指定已量測或模擬的特性檔。':'依量測用途指定檔案，已匯入的檔案可直接搜尋。','cal-copy'));
   if(kit){
    choices(view,'kitKind','標準件類型');
    slot(grid(),'kitSource','校正件特性',select('kitKind').value==='thru'?'S2P':'S1P');
   }else if(multi){
    const count=byId('mtrlCount') as HTMLInputElement;
    const bar=grid('cal-count');
    function increment(delta:number){
     const value=count.valueAsNumber;
     count.value=String(Math.min(16,Math.max(3,(Number.isInteger(value)?value:3)+delta)));
     count.dispatchEvent(new Event('input',{bubbles:true}));
    }
    const minus=action('−',()=>increment(-1)),plus=action('＋',()=>increment(1));
    minus.setAttribute('aria-label','減少校正線');plus.setAttribute('aria-label','增加校正線');
    minus.disabled=count.valueAsNumber<=3;plus.disabled=count.valueAsNumber>=16;
    bar.append(node('strong','校正線數量（含直通）'),minus,node('b',count.value),plus);
    const lines=grid('cal-lines');
    for(let i=0;i<16;i++)if(!byId('mtrlSourceField'+i).hidden){
     slot(lines,'mtrlSource'+i,i?'傳輸線 '+i:'直通','S2P');
    }
    const rest=grid();slot(rest,'mtrlR1','反射 · 埠 1','S1P');slot(rest,'mtrlR2','反射 · 埠 2','S1P');slot(rest,'mtrlDut','待測件','S2P');
   }else{
    choices(view,'trlReflectInput','反射量測');
    const files=grid(),paired=select('trlReflectInput').value==='paired-s2p';
    slot(files,'trlThru','直通','S2P');slot(files,'trlLine','傳輸線','S2P');
    slot(files,'trlR1',paired?'雙埠反射':'反射 · 埠 1',paired?'S2P':'S1P');
    if(!paired)slot(files,'trlR2','反射 · 埠 2','S1P');
    slot(files,'trlDut','待測件','S2P');
    const batch=select('trlBatchSources');
    const extra=grid();
    const selected=Array.from(batch.selectedOptions);
    if(selected.length)extra.append(node('strong','額外待測件（'+selected.length+' / 15）'));
    for(const o of selected){
     const remove=action('移除 '+o.text,()=>{o.selected=false;batch.dispatchEvent(new Event('change',{bubbles:true}));});
     extra.append(remove);
    }
    const proxy=node('select');proxy.hidden=true;proxy.append(new Option('',''));
    const used=new Set([...slots.map(q=>q.value),...selected.map(o=>o.value)]);
    for(const o of Array.from(batch.options))if(o.value&&!used.has(o.value))proxy.append(new Option(o.text,o.value));
    proxy.onchange=()=>{const chosen=Array.from(batch.options).find(o=>o.value===proxy.value);if(chosen&&selected.length<15){chosen.selected=true;batch.dispatchEvent(new Event('change',{bubbles:true}));}};
    extra.append(proxy);
    const add=action('新增批次 DUT',()=>pick(proxy,'額外待測件'),'cal-file');
    add.disabled=selected.length>=15||proxy.options.length<=1;extra.append(add);
   }
   view.append(tip);
  }
  function conditions(){
   if(kit){
    view.append(node('p','以指定頻段直接萃取候選參數。容差用於模型比對，不代表儀器精度。','cal-copy'));
    const g=grid();field(g,'kitMin','起始頻率 (GHz)');field(g,'kitMax','截止頻率 (GHz)');field(g,'kitLimit','最大 |ΔS| 容差');
    field(view,'kitKnown','我已確認此檔案是明確參考面上的獨立標準件特性。未確認時只能比較候選模型。');
    const options=node('details');options.append(node('summary','進階候選模型搜尋'));
    if(select('kitKind').value!=='thru'){
     if(['open','short'].includes(select('kitKind').value))field(options,'kitAutomaticOrder','自動比較多項式階數（Open／Short）');
     field(options,'kitAutomaticMinimax','全頻最大誤差精修');
    }
    if(options.childElementCount>1){options.open=true;view.append(options);}
    return;
   }
   if(!multi)choices(view,'trlSolver','求解方式');
   const dimensions=grid();
   if(multi){
    view.insertBefore(node('p','依實際量測標準件輸入各線長度，不從檔名推定。','cal-copy'),dimensions);
    for(let i=0;i<16;i++)if(!byId('mtrlSourceField'+i).hidden){
     field(dimensions,'mtrlLength'+i,(i?'傳輸線 '+i:'直通')+' 長度 (mm)');
    }
    field(dimensions,'mtrlOffset','反射偏移 (mm)');
   }
   else{
    field(dimensions,'trlThruM','直通長度 (mm)');field(dimensions,'trlLineM','傳輸線長度 (mm)');
    field(dimensions,'trlFitTolerance','標準件最大 |ΔS|');
    choices(dimensions,'trlLineEstimate','傳播估計');field(dimensions,'trlLineHint','近似相位 (°)');field(dimensions,'trlLineDelayPs','單程延遲 (ps)');
   }
   field(dimensions,prefix+'Min','最低相速 (m/s)');field(dimensions,prefix+'Max','最高相速 (m/s)');
   const settings=grid();
   choices(settings,prefix+'Reflect','反射標準');choices(settings,prefix+'Plane','輸出參考面');
   choices(view,multi?'mtrlSwitch':'trlSwitchMode','切換項');
   choices(view,multi?'mtrlIso':'trlIsolationMode','隔離度');
   const sources=grid();
   slot(sources,prefix+'Forward','正向切換項','S1P');slot(sources,prefix+'Reverse','反向切換項','S1P');
   if(!multi){
    slot(sources,'trlIsolationSource','隔離量測','S2P');
    choices(view,'trlMeasuredGrid','頻點對應');
    const band=grid();field(band,'trlBandStartGHz','起始 GHz（選填）');field(band,'trlBandStopGHz','截止 GHz（選填）');
   }
   if(select(multi?'mtrlSwitch':'trlSwitchMode').value==='indirect-reciprocal')
    view.append(node('p','間接估算請切換至完整設定，指定互易元件並匯出本機工作檔。','cal-tip'));
  }
  function results(){
   view.append(node('p',kit?'候選模型需另以獨立量測驗證，才能評估實體準確度。':'僅供研究。請以獨立證據確認參考阻抗與參考面。','cal-copy'));
   const review=grid('cal-review');
   for(const [id,label] of slotsForReview()){
    const s=select(id);review.append(node('span',label),node('strong',s.value?s.selectedOptions[0]?.text:'未指定'));
   }
   if(!kit)field(view,prefix+'Attest',multi?'確認共同誤差盒、相同反射標準、線端偏移，以及切換項與隔離度狀態。':'確認共同誤差盒、直通中點的相同反射標準，以及切換項與隔離度狀態。');
   const ops=grid('cal-actions');
   const execute=action(kit?'直接萃取':'執行校正',()=>run.click(),'cal-primary');
   execute.disabled=run.disabled;ops.append(execute);
   for(const [id,title] of (kit?[['kitExport','匯出模型'],['kitComparison','比對 CSV']]:[[prefix+'Csv','診斷 CSV']])){
    const source=byId(id) as HTMLButtonElement;if(!source.disabled)ops.append(action(title,()=>source.click()));
   }
   if(!kit&&!multi){
    const batch=select('trlBatchSources');
    if(batch.selectedOptions.length){
     const source=byId('trlBatchRun') as HTMLButtonElement;
     const button=action('執行批次校正（'+(batch.selectedOptions.length+1)+' 件）',()=>source.click(),'cal-primary');
     button.disabled=source.disabled;ops.append(button);
     if(byId('trlBatchResults').childElementCount)moveOutput(view,'trlBatchResults');
    }
    view.append(node('h3','獨立參考與驗證'));
    const impedance=grid();
    field(impedance,'trlNaturalZ','獨立線路特徵阻抗 (Ω)');
    field(impedance,'trlTargetZ','目標阻抗 (Ω)');
    field(view,'trlReferenceEvidence','線路阻抗證據');
    field(view,'trlReferenceAttest','確認獨立表徵的常數實數線路阻抗');
    slot(grid(),'trlVerifyReference','獨立 DUT 參考','S2P');
    choices(view,'trlVerifyGrid','頻率比對政策');
    field(view,'trlVerifyTolerance','最大複數 |ΔS| 容差');
    field(view,'trlVerifyPlaneEvidence','相同參考面證據');
    const reviewActions=grid('cal-actions');
    for(const [id,title] of [['trlS2p','匯出校正 S2P'],['trlVerifyRun','獨立驗證與匯出']]){
     const source=byId(id) as HTMLButtonElement;
     const button=action(title,()=>source.click());button.disabled=source.disabled;reviewActions.append(button);
    }
    moveOutput(view,'trlVerificationView');
   }
   if(kit){
    const summary=byId('kitAutomaticStatus').textContent;
    if(summary)view.append(node('p',summary,'cal-copy'));
    if(byId('kitResult').childElementCount){
     view.append(node('h3','模型曲線與誤差'));
     choices(view,'kitPlotElement','S 參數');
     choices(view,'kitPlotMode','曲線形式');
     const model=byId('kitModelExport') as HTMLButtonElement;
     if(!model.disabled)ops.append(action('匯出候選模型 SnP',()=>model.click()));
    }
   }
   if(run.disabled)view.append(node('p',kit?'請先指定相容的標準件檔案。':'確認檔案、量測條件和上方聲明後即可執行。','cal-tip'));
  }
  function slotsForReview(){
   if(kit)return [['kitKind','類型'],['kitSource','特性檔']];
   return [[prefix+'Dut','待測件'],[prefix+'Reflect','反射'],[prefix+'Plane','參考面'],[multi?'mtrlSwitch':'trlSwitchMode','切換項'],[multi?'mtrlIso':'trlIsolationMode','隔離度']];
  }
  function go(next:number){
   step=next;display();
   guide.scrollIntoView({block:'start'});tabs.querySelector<HTMLButtonElement>('[aria-current]')?.focus({preventScroll:true});
  }
  function display(){
   restore();
   guide.hidden=!active;
   section.classList.toggle('guided',active&&!full);
   section.classList.toggle('show-outcome',step===2);
   if(!active)return;
   change.textContent=full?'返回引導':'完整設定';change.setAttribute('aria-pressed',String(full));
   for(const e of [tabs,view,foot])e.hidden=full;
   if(full)return;
   tabs.replaceChildren();view.replaceChildren();foot.replaceChildren();slots=[];
   (kit?['選擇校正件','確認頻段','萃取結果']:['指定檔案','量測條件','校正結果']).forEach((label,i)=>{
    const b=action('',()=>go(i));b.append(node('span',String(i+1)),node('strong',label));if(step===i)b.setAttribute('aria-current','step');tabs.append(b);
   });
   if(step===0)filePage();else if(step===1)conditions();else results();
   if(step===0){
    const used=slots.map(s=>s.value).filter(Boolean);
    progress.textContent='已指定 '+used.length+' / '+slots.length;
    tip.textContent=new Set(used).size!==used.length?'有檔案重複指定，請確認各項量測來源。':'';
    foot.append(progress);
   }else foot.append(action('上一步',()=>go(step-1)));
   if(step<2)foot.append(action(step?'檢視並確認':'下一步',()=>go(step+1),'cal-primary'));
  }
  section.addEventListener('change',event=>{
   const target=event.target;
   if(active&&!full&&(target instanceof HTMLSelectElement||target instanceof HTMLInputElement&&target.type==='checkbox'))display();
  });
  byId('mtrlCount').addEventListener('input',()=>{if(active&&!full&&multi&&step===0)display();});
  const watch=new MutationObserver(()=>{if(active&&!full&&step===2)display();});
  watch.observe(status,{childList:true,subtree:true,characterData:true});
  for(const b of [run,byId(kit?'kitExport':prefix+'Csv'),...(kit?[byId('kitComparison'),byId('kitModelExport'),byId('kitAutomaticStatus')]:[]),...(!kit&&!multi?[byId('trlS2p'),byId('trlVerifyRun'),byId('trlBatchRun')]:[])])
   watch.observe(b,{attributes:true,attributeFilter:['disabled'],childList:true});
  return (tool:number)=>{active=index===tool;display();};
 }
}
