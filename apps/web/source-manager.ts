import type {Source} from '../../packages/model/source';
import {sourceLabel} from '../../packages/model/source';
import type {Plot} from '../../packages/model/plot';
import type {ParsedSource} from '../../packages/model/dataset';
import {searchSources,sourcePreview,sourceReferences} from '../../packages/app/source-management';
import {icon} from './icons';

interface Actions {select(id:string):void;rename(id:string,value:string):void;remove(id:string):void;removeBatch(ids:readonly string[]):void;clearHistory():void;undo():void;redo():void;download(id:string):void;replace(from:string,to:string):void}
interface State {sources:readonly Source[];plots:readonly Plot[];active:string;usage:ReadonlyMap<string,number>;reason?:string;data?:ParsedSource;sheet:number;canClearHistory:boolean;canUndo:boolean;canRedo:boolean;retainedCount:number;retainedBytes:number}
function sizeLabel(bytes:number){return bytes<1024?`${bytes} B`:bytes<1048576?`${(bytes/1024).toFixed(1)} KiB`:`${(bytes/1048576).toFixed(2)} MiB`;}
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;}
export class SourceManager {
 private state?:State;
 private selected=new Set<string>();
 private readonly batch:HTMLElement;
 private previewSource="";
 private previewPorts:[number,number]=[0,0];
 private readonly query:HTMLInputElement;
 private readonly list:HTMLElement;
 private readonly detail:HTMLElement;
 constructor(private readonly root:HTMLElement,private readonly actions:Actions){
  this.query=root.querySelector<HTMLInputElement>('#sourceSearch')!;this.list=root.querySelector<HTMLElement>('#sourceList')!;this.detail=root.querySelector<HTMLElement>('#sourceDetail')!;
  this.batch=el('div');this.batch.className='tool-row source-batch';this.list.before(this.batch);
  this.query.oninput=()=>this.renderList();
 }
 private readonly openFolds=new Set<string>();
 /** Collapsed by default; stays as the user left it while the detail re-renders. */
 private fold(key:string,title:string){const d=el('details');d.className='source-fold '+key;d.open=this.openFolds.has(key);const sum=el('summary',title);d.append(sum);const remember=(open:boolean)=>{if(open)this.openFolds.add(key);else this.openFolds.delete(key)};sum.onclick=()=>remember(!d.open);d.ontoggle=()=>remember(d.open);return d}
 resetSelection(){this.selected.clear();this.query.value='';}
 update(state:State){this.state=state;const live=new Set(state.sources.map(v=>v.id));for(const id of this.selected)if(!live.has(id))this.selected.delete(id);this.renderList();this.renderDetail();}
 private renderList(){const s=this.state;if(!s)return;const items=searchSources(s.sources,this.query.value);const countEl=this.root.querySelector<HTMLElement>('#sourceCount')!,total=sizeLabel(s.sources.reduce((n,x)=>n+x.bytes.byteLength,0));countEl.textContent=`${this.query.value.trim()?`${items.length} / `:''}${s.sources.length} 個${s.retainedCount?` · 歷史另保留 ${s.retainedCount} 個來源`:''}`;countEl.title=`${s.sources.length} 個來源 · ${total} 原檔${s.retainedCount?` · 歷史另保留 ${s.retainedCount} 個來源 (${sizeLabel(s.retainedBytes)})`:''}`;
  const fragment=document.createDocumentFragment();for(const f of items){const row=el('div');row.className='source-batch-item';const check=el('input');check.type='checkbox';check.checked=this.selected.has(f.id);check.setAttribute('aria-label',`批次選取 ${sourceLabel(f)}`);check.onchange=()=>{if(check.checked)this.selected.add(f.id);else this.selected.delete(f.id);this.renderBatch(items)};const b=el('button');b.type='button';b.className='source-item';b.setAttribute('aria-pressed',String(f.id===s.active));b.dataset.sourceId=f.id;const text=el('span');text.className='source-item-text';const used=s.usage.get(f.id)??0;text.append(el('strong',sourceLabel(f)));const count=el('small',used?`${used} 條曲線`:'未使用');count.className='source-item-count';b.title=`${f.name} · ${sizeLabel(f.bytes.byteLength)} · ${used} 條曲線`;b.append(icon(/\.(s\d+p|ts)$/i.test(f.name)?'wave':'table'),text,count);b.onclick=()=>{this.actions.select(f.id);this.list.querySelector<HTMLButtonElement>(`[data-source-id="${f.id}"]`)?.focus({preventScroll:true})};row.append(check,b);fragment.append(row)}if(!items.length)fragment.append(el('p',s.sources.length?'沒有符合的來源':'尚未匯入資料'));this.list.replaceChildren(fragment);this.renderBatch(items);
 }
 private renderBatch(items:readonly Source[]){const s=this.state;if(!s)return;const button=(text:string,fn:()=>void,disabled=false)=>{const b=el('button',text);b.type='button';b.disabled=disabled;b.onclick=fn;return b};const picking=this.selected.size>0||this.query.value.trim()!=='';this.batch.classList.toggle('picking',picking);
  const parts:HTMLElement[]=[];
  if(picking)parts.push(el('span',`已選 ${this.selected.size} 個`),button('選取搜尋結果',()=>{for(const f of items)this.selected.add(f.id);this.renderList()},!items.length),button('取消選取',()=>{this.selected.clear();this.renderList()},!this.selected.size),button('批次移除',()=>this.actions.removeBatch([...this.selected]),!this.selected.size));
  if(s.canClearHistory){const clear=button('清除工作區歷史',()=>this.actions.clearHistory());clear.className='batch-history';parts.push(clear)}
  this.batch.replaceChildren(...parts);this.batch.hidden=!parts.length;
 }
 private renderDetail(){const s=this.state;if(!s)return;const f=s.sources.find(v=>v.id===s.active);this.detail.replaceChildren();if(!f||!s.data){this.detail.append(el('p','請選擇來源以查看原始數據'));return;}
  const heading=el('h3',sourceLabel(f));this.detail.append(heading);
  // Property grid: one fact per row; the long hash is truncated on screen, full text kept for copy and tooltips.
  const grid=el('dl');grid.className='prop-grid';const prop=(k:string,v:string|Node)=>{const dt=el('dt',k),dd=el('dd');dd.append(v);grid.append(dt,dd);return dd};
  const form=el('form');form.className='tool-row';const input=el('input');input.type='text';input.maxLength=160;input.value=f.alias??'';input.placeholder='留空恢復原始檔名';input.setAttribute('aria-label','資料顯示名稱');const rename=el('button','套用名稱');rename.type='submit';form.append(input,rename);form.onsubmit=e=>{e.preventDefault();this.actions.rename(f.id,input.value)};prop('顯示名稱',form);prop('曲線',`${s.usage.get(f.id)??0} 條`);this.detail.append(grid);const more=this.fold('source-facts','檔案資訊');const facts=el('dl');facts.className='prop-grid';const fact=(k:string,v:string|Node)=>{const dd=el('dd');dd.append(v);facts.append(el('dt',k),dd)};fact('原始檔',f.name);fact('大小',sizeLabel(f.bytes.byteLength));const hash=el('code',f.id);hash.className='hash-value';hash.title=f.id;fact('SHA-256',hash);more.append(facts);this.detail.append(more);
  const row=el('div');row.className='tool-row source-actions';const button=(text:string,action:()=>void,glyph:string)=>{const b=el('button');b.type='button';b.className='with-icon';b.append(icon(glyph),text);b.onclick=action;return b};const remove=button('移除工作區來源',()=>this.actions.remove(f.id),'trash');remove.disabled=!!s.reason;row.append(button('下載原始檔',()=>this.actions.download(f.id),'export'),remove);if(s.canClearHistory)row.append(button('清除圖表歷史',()=>this.actions.clearHistory(),'migrate'));this.detail.append(row);
  const note=el('p',s.reason??'移除只影響目前工作區，可復原；歷史保留原檔與解析快取，清除歷史後才釋放。名稱變更不改寫既有曲線名稱。');note.className='notice source-note';this.detail.append(note);
  if((s.usage.get(f.id)??0)>0&&s.sources.length>1){
   const panel=el('details');panel.className='source-dependencies';panel.append(el('summary','替換圖表資料來源'));
   const form=el('form');form.className='tool-row';const target=el('select');target.setAttribute('aria-label','替換目標來源');
   const placeholder=el('option','請選擇已匯入來源');placeholder.value='';target.append(placeholder);
   for(const other of s.sources){if(other.id===f.id)continue;const o=el('option',`${sourceLabel(other)} · ${other.id.slice(0,12)}`);o.value=other.id;target.append(o)}
   const apply=el('button','驗證並替換');apply.type='submit';apply.disabled=true;target.onchange=()=>{apply.disabled=!target.value};form.append(target,apply);form.onsubmit=e=>{e.preventDefault();if(target.value)this.actions.replace(f.id,target.value)};
   panel.append(el('p','僅重新綁定目前全部相關圖表（含隱藏及衍生曲線）。要求相同座標網格及相容欄位／參考阻抗，不插值。保留兩份原始檔與曲線名稱；可復原。'),form);this.detail.append(panel);
  }
  const references=sourceReferences(s.plots,f.id);if(references.total){const deps=el('details');deps.className='source-dependencies';deps.append(el('summary',`目前圖表相依性（${references.total} 條曲線）`));const ul=el('ul');for(const r of references.rows)ul.append(el('li',`${r.plotTitle||'未命名圖表'} / ${r.traceName||'未命名曲線'}${r.hidden?' · 隱藏':''}${r.derived?' · 衍生':''}`));deps.append(ul);if(references.total>references.rows.length)deps.append(el('p',`僅顯示前 ${references.rows.length} 條；移除保護仍檢查全部曲線。`));this.detail.append(deps);}
  if(this.previewSource!==f.id){this.previewSource=f.id;this.previewPorts=[0,0];}
  const previewBox=this.fold('source-preview','數據預覽');this.detail.append(previewBox);
  if(s.data.net){const row=el('div');row.className='tool-row';const portSelect=(label:string,k:0|1)=>{const select=el('select');select.setAttribute('aria-label',label);for(let n=0;n<s.data!.net!.ports;n++){const option=el('option',String(n+1));option.value=String(n);select.append(option)}select.value=String(this.previewPorts[k]);select.onchange=()=>{this.previewPorts[k]=Number(select.value);this.renderDetail();this.detail.querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)?.focus({preventScroll:true})};return select};row.append('輸出埠 i',portSelect('預覽輸出埠',0),'輸入埠 j',portSelect('預覽輸入埠',1));previewBox.append(row);}
  const preview=sourcePreview(s.data,s.sheet,...this.previewPorts);previewBox.append(el('p',`${preview.description} · 顯示前 ${preview.rows.length}/${preview.rowCount} 列、${preview.columns.length}/${preview.columnCount} 欄`));const wrap=el('div');wrap.className='source-table';wrap.tabIndex=0;wrap.setAttribute('aria-label','數據預覽，可水平捲動');const table=el('table'),head=el('thead'),hr=el('tr');for(const c of preview.columns){const th=el('th',c);th.scope='col';hr.append(th)}head.append(hr);const body=el('tbody');for(const r of preview.rows){const tr=el('tr');for(const v of r)tr.append(el('td',v===null||!Number.isFinite(v)?'—':String(v)));body.append(tr)}table.append(head,body);wrap.append(table);previewBox.append(wrap);
 }
}
