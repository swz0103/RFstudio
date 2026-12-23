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
/** Format pane collapse: a view preference shared by every chart, remembered across sessions. */
const PANE_KEY='rf-studio-format-collapsed';
function formatCollapsed(){return document.documentElement.dataset.formatPane==='collapsed'}
export function setFormatCollapsed(c:boolean,save=true){
  if(c)document.documentElement.dataset.formatPane='collapsed';else delete document.documentElement.dataset.formatPane;
  for(const b of Array.from(document.querySelectorAll<HTMLButtonElement>('.insp-collapse')))syncCollapse(b);
  if(save)try{localStorage.setItem(PANE_KEY,c?'1':'0')}catch{/* preference only */}
}
function syncCollapse(b:HTMLButtonElement){const c=formatCollapsed(),label=c?'展開格式窗格 (Ctrl+F2)':'收合格式窗格 (Ctrl+F2)';b.setAttribute('aria-label',label);b.title=label;b.setAttribute('aria-expanded',String(!c))}
function collapseButton(){const b=document.createElement('button');b.type='button';b.className='insp-collapse';b.dataset.glyph='pane-right';b.onclick=()=>setFormatCollapsed(!formatCollapsed());syncCollapse(b);return b}
try{if(localStorage.getItem(PANE_KEY)==='1')setFormatCollapsed(true,false)}catch{/* preference only */}
addEventListener('keydown',e=>{if(e.key==='F2'&&e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();setFormatCollapsed(!formatCollapsed())}});
const CATEGORIES=[['series','數列'],['axes','座標軸'],['look','外觀'],['layout','版面']] as const;
type Category=typeof CATEGORIES[number][0];
const scrollByPlot=new Map<string,number>();
export function plotInspector(card:HTMLElement, single:boolean, plotId=''){
  card.classList.toggle('plot-single',single);
  const chart=document.createElement('div');chart.className='plot-canvas';
  const inspector=document.createElement('aside');inspector.className='plot-inspector';inspector.setAttribute('aria-label','圖表屬性設定');inspector.dataset.plot=plotId;
  const title=document.createElement('h4'),titleText=document.createElement('span');titleText.className='insp-title';titleText.textContent='圖表屬性';title.append(titleText);title.append(collapseButton());title.addEventListener('click',e=>{if(formatCollapsed()&&!(e.target as HTMLElement).closest('.insp-collapse'))setFormatCollapsed(false)});inspector.append(title);
  // Excel-style task-pane tabs; they jump to a category instead of hiding the others.
  const tabs=document.createElement('nav');tabs.className='insp-tabs';tabs.setAttribute('aria-label','屬性分類');
  for(const [key,label] of CATEGORIES){const b=document.createElement('button');b.type='button';b.className='insp-tab';b.dataset.cat=key;b.dataset.glyph='cat-'+key;b.textContent=label;b.setAttribute('aria-pressed',String(key==='series'));b.onclick=()=>jump(inspector,key);tabs.append(b)}
  inspector.append(tabs);
  for(const type of ['wheel','pointerdown','keydown','touchstart'])inspector.addEventListener(type,e=>{if(!(e.target as HTMLElement).closest('.insp-tabs'))delete inspector.dataset.jump},{passive:true});
  inspector.addEventListener('scroll',()=>{scrollByPlot.set(plotId,inspector.scrollTop);spy(inspector)},{passive:true});
  const section=(label:string,...children:HTMLElement[])=>{
    const group=document.createElement('section');group.className='inspector-section';
    const heading=document.createElement('h4');heading.textContent=label;group.append(heading,...children);inspector.append(group);
    return group;
  };
  const fold=(key:string,label:string,...children:HTMLElement[])=>{
    const group=document.createElement('section');group.className='inspector-fold';const d=disclosure(key,label);d.body.append(...children);group.append(d.button,d.body);inspector.append(group);
    return group;
  };
  const category=(key:Category)=>{const h=document.createElement('h5');h.className='insp-cat';h.dataset.cat=key;h.dataset.glyph='cat-'+key;h.textContent=CATEGORIES.find(c=>c[0]===key)![1];inspector.append(h)};
  const divider=(label:string)=>{const h=document.createElement('p');h.className='inspector-divider';h.textContent=label;inspector.append(h)};
  card.append(chart,inspector);
  return {chart,inspector,section,fold,category,divider};
}
function headerHeight(inspector:HTMLElement){let h=0;for(const el of Array.from(inspector.querySelectorAll<HTMLElement>(':scope > h4, :scope > .insp-tabs')))h+=el.offsetHeight;return h}
/** Category whose first group was opened from its tab: it stays open while the chart redraws. */
const openByTab=new Map<string,string>();
const firstGroup=(inspector:HTMLElement,key:string)=>{const g=inspector.querySelector(`:scope > .insp-cat[data-cat="${key}"]`)?.nextElementSibling;return g instanceof HTMLDetailsElement?g:null};
function jump(inspector:HTMLElement,key:string){
  const target=inspector.querySelector<HTMLElement>(`:scope > .insp-cat[data-cat="${key}"]`);if(!target)return;
  // A tab whose category starts with one group opens that group: one click instead of two.
  const first=firstGroup(inspector,key),plot=inspector.dataset.plot??'';if(first){for(const d of Array.from(inspector.querySelectorAll<HTMLDetailsElement>(':scope > details')))d.open=d===first;openByTab.set(plot,key)}else openByTab.delete(plot);
  inspector.scrollTo({top:Math.max(0,target.offsetTop-headerHeight(inspector)-2),behavior:'smooth'});inspector.dataset.jump=key;setActive(inspector,key);
}
function setActive(inspector:HTMLElement,key:string){for(const b of Array.from(inspector.querySelectorAll<HTMLButtonElement>(':scope > .insp-tabs > button')))b.setAttribute('aria-pressed',String(b.dataset.cat===key))}
function spy(inspector:HTMLElement){
  if(inspector.dataset.jump){setActive(inspector,inspector.dataset.jump);return}
  const top=inspector.scrollTop+headerHeight(inspector)+Math.min(120,inspector.clientHeight*.3);let key='series';
  for(const h of Array.from(inspector.querySelectorAll<HTMLElement>(':scope > .insp-cat')))if(h.offsetTop<=top)key=h.dataset.cat!;
  if(inspector.scrollTop+inspector.clientHeight>=inspector.scrollHeight-2){const all=inspector.querySelectorAll<HTMLElement>(':scope > .insp-cat');const last=all[all.length-1];if(last&&last.offsetTop>top-inspector.clientHeight)key=last.dataset.cat!}
  setActive(inspector,key);
}
/** Excel-style rows: a text label followed by its control(s) becomes "label | value". Layout only. */
export function formRows(root:HTMLElement){
  for(const row of Array.from(root.querySelectorAll<HTMLElement>('details .plot-controls, .fold-body .plot-controls'))){
    if(row.dataset.form)continue;row.dataset.form='1';
    const nodes:ChildNode[]=Array.from(row.childNodes);if(!nodes.some(n=>n.nodeType===3&&n.textContent!.trim()))continue;
    row.classList.add('form-rows');const out:Node[]=[];let current:HTMLElement|undefined;
    const loose=document.createElement('div');loose.className='frow frow-free';
    for(const n of nodes){
      if(n.nodeType===3){const text=n.textContent!.trim();if(!text)continue;current=document.createElement('div');current.className='frow';const lab=document.createElement('span');lab.className='flabel';lab.textContent=text;const val=document.createElement('span');val.className='fvalue';current.append(lab,val);out.push(current);continue}
      if(current)current.querySelector('.fvalue')!.append(n);else{loose.append(n);if(!out.includes(loose))out.push(loose)}
    }
    row.replaceChildren(...out);
  }
}
/** Committing a field with Tab or Enter redraws the pane and would drop the keyboard focus.
 * The browser has already let go of the field when its change arrives, so note the place at key press. */
let place:{plot?:string;at:number}|null=null;
const stops=(inspector:HTMLElement)=>Array.from(inspector.querySelectorAll<HTMLElement>('input,select,button,textarea,summary,a[href]')).filter(e=>e.offsetParent&&!e.matches(':disabled')&&e.tabIndex>=0);
addEventListener('keydown',e=>{
  place=null;const field=e.target,pane=field instanceof HTMLElement&&field.matches('input,select')?field.closest<HTMLElement>('.plot-inspector'):null;
  if(!pane||(e.key!=='Tab'&&e.key!=='Enter'))return;
  place={plot:pane.dataset.plot,at:stops(pane).indexOf(field as HTMLElement)+(e.key==='Enter'?0:e.shiftKey?-1:1)};
  // Only a redraw caused by this very key press may use it.
  setTimeout(()=>{place=null});
},true);
function keepFocus(root:HTMLElement){
  if(!place)return;const {plot,at}=place;
  setTimeout(()=>{
    if(document.activeElement&&document.activeElement!==document.body)return;
    const now=Array.from(root.querySelectorAll<HTMLElement>('.plot-inspector')).find(i=>i.dataset.plot===plot),next=now&&stops(now)[at];if(!now||!next)return;
    next.focus({preventScroll:true});
    const r=next.getBoundingClientRect(),pane=now.getBoundingClientRect();
    if(r.top<pane.top+headerHeight(now)||r.bottom>pane.bottom)next.scrollIntoView({block:'nearest'});
  });
}
/** Before a render: scroll events arrive a frame late, so read the current positions directly. */
export function rememberInspectors(root:HTMLElement){
  keepFocus(root);
  for(const inspector of Array.from(root.querySelectorAll<HTMLElement>('.plot-inspector')))if(inspector.dataset.plot&&inspector.clientHeight)scrollByPlot.set(inspector.dataset.plot,inspector.scrollTop);
}
/** After a render: lay out rows and put each format pane back where the user left it. */
export function restoreInspectors(root:HTMLElement){
  for(const inspector of Array.from(root.querySelectorAll<HTMLElement>('.plot-inspector'))){
    formRows(inspector);accordion(inspector);
    // Fields that receive the focus must not end up underneath the pane's fixed title and tabs.
    inspector.style.scrollPaddingTop=headerHeight(inspector)+8+'px';
    const plot=inspector.dataset.plot??'',kept=openByTab.get(plot),group=kept?firstGroup(inspector,kept):null;if(group)group.open=true;
    inspector.addEventListener('click',e=>{if((e.target as Element).closest('summary'))openByTab.delete(plot)});const top=scrollByPlot.get(inspector.dataset.plot??'');
    if(top!==undefined)inspector.scrollTop=top;spy(inspector);
  }
}
/** One advanced group open at a time keeps the pane short. */
function accordion(inspector:HTMLElement){
  const groups=Array.from(inspector.querySelectorAll<HTMLDetailsElement>(':scope > details'));
  for(const d of groups)d.addEventListener('toggle',()=>{if(d.open)for(const other of groups)if(other!==d&&other.open)other.open=false});
}

/** Where each existing group lives in the task pane. Rarely used groups start folded. */
const PLACES:[Category,string,boolean][]=[
  ['series','曲線設定',false],['series','標記',false],['series','跨圖表曲線配置',true],
  ['axes','圖表屬性與註解',false],['axes','同步 X 軸',true],['axes','Inset 局部放大圖',true],
  ['look','圖表外觀與模板',false],['look','Smith 格線與刻度',false],['look','Polar 格線與刻度',false],['look','我的樣式庫',false],
  ['layout','名稱與匯出',false],['layout','版面配置',true],['layout','多圖組版',true],['layout','數據操作與匯出',false],
];
/** Sort finished groups into the four categories. Moves nodes only: every control keeps its handler. */
export function arrangeInspector(inspector:HTMLElement,plotId:string){
  const groups=Array.from(inspector.children).filter((e):e is HTMLElement=>e instanceof HTMLElement&&!e.matches('.insp-tabs')&&e!==inspector.firstElementChild);
  const nameOf=(e:HTMLElement)=>(e.querySelector(':scope > h4, :scope > summary')?.textContent??'').trim();
  const place=(e:HTMLElement)=>{const n=nameOf(e),i=PLACES.findIndex(p=>n.startsWith(p[1]));return i};
  const sorted=groups.map(e=>({e,i:place(e)})).sort((a,b)=>(a.i<0?2.5:a.i)-(b.i<0?2.5:b.i));
  let last:Category|undefined;
  for(const {e,i} of sorted){
    const cat=i<0?'series':PLACES[i][0];
    if(cat!==last){const h=document.createElement('h5');h.className='insp-cat';h.dataset.cat=cat;h.dataset.glyph='cat-'+cat;h.textContent=CATEGORIES.find(c=>c[0]===cat)![1];inspector.append(h);last=cat}
    if(i>=0&&PLACES[i][2]&&e instanceof HTMLElement&&e.tagName==='SECTION'){
      const label=nameOf(e);e.querySelector(':scope > h4')!.remove();
      const d=disclosure(plotId+':'+label,label);d.body.append(...Array.from(e.childNodes));e.className='inspector-fold';e.append(d.button,d.body);
    }
    inspector.append(e);
  }
}
