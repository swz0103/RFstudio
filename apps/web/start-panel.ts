/** First steps for an empty workspace, plus file drop anywhere on it. Only triggers existing controls. */
const byId=(id:string)=>document.getElementById(id);
const make=(text:string,className:string,run:()=>void)=>{const b=document.createElement('button');b.type='button';b.className=className;b.textContent=text;b.onclick=run;return b};
export function initStartPanel(){
 const host=byId('startPanel');if(!host)return;
 const state=(name:string,title:string,hint:string,...actions:HTMLElement[])=>{
  const box=document.createElement('div');box.className='start-state '+name;
  const h=document.createElement('h2');h.textContent=title;const row=document.createElement('div');row.className='start-actions';row.append(...actions);
  const p=document.createElement('p');p.textContent=hint;box.append(h,row,p);return box;
 };
 /** Adds a chart and, when a source is active, puts the selected trace on it straight away. */
 const firstChart=()=>{byId('addPlot')?.click();Array.from(document.querySelectorAll<HTMLButtonElement>('#plots .plot-card button')).find(b=>b.textContent==='加入曲線')?.click()};
 host.append(
  state('start-nodata','把量測檔拖到這裡','S1P–S16P、CSV、TXT、XLSX',make('選擇檔案','start-primary',()=>byId('file')?.click()),make('載入示範','start-secondary',()=>byId('demo')?.click())),
  state('start-ready','資料已就緒','畫出上方選取的參數',make('畫成圖表','start-primary',firstChart)),
 );
 initDrop();
}
function initDrop(){
 const main=byId('workspace');if(!main)return;
 const hasFiles=(e:DragEvent)=>!!e.dataTransfer&&Array.from(e.dataTransfer.types).includes('Files');
 // The calibration and diagram pages have their own drop targets.
 const active=()=>!main.classList.contains('cal-open')&&!main.classList.contains('diagram-mode');
 const clear=()=>main.classList.remove('file-over');
 addEventListener('dragover',e=>{if(!hasFiles(e))return;e.preventDefault();if(active())main.classList.add('file-over')});
 addEventListener('dragleave',e=>{if(!e.relatedTarget)clear()});
 addEventListener('drop',e=>{
  clear();if(!hasFiles(e))return;const handled=e.defaultPrevented;e.preventDefault();
  if(handled||!active()||byId('dataTools')?.inert)return;
  const files=Array.from(e.dataTransfer!.files);if(!files.length)return;
  const project=files.length===1&&/\.rfproject$/i.test(files[0].name),input=byId(project?'project':'file');
  if(!(input instanceof HTMLInputElement))return;
  input.files=e.dataTransfer!.files;input.dispatchEvent(new Event('change',{bubbles:true}));
 });
}
