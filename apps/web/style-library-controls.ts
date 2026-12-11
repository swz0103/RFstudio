import {StyleLibrary,STYLE_BYTES,STYLE_LIMIT,captureStyle,applyStyle} from '../../packages/model/style-library';
import type {Plot,Settings} from '../../packages/model/plot';
import {download} from './browser-export';

export function styleLibraryPanel(library:StyleLibrary,plot:Plot,apply:(settings:Settings)=>boolean,report:(message:string)=>void):HTMLDetailsElement{
 const panel=document.createElement('details');panel.className='style-library';
 const summary=document.createElement('summary');summary.textContent='我的樣式庫';panel.append(summary);
 const note=document.createElement('p');note.className='notice';note.textContent='本次工作階段共用 · 僅外觀設定，不包含量測資料、座標範圍或標記。請匯出備份。';panel.append(note);
 const name=document.createElement('input');name.type='text';name.maxLength=64;name.placeholder='例如：論文白底';name.setAttribute('aria-label','新樣式名稱');
 const selected=document.createElement('select');selected.setAttribute('aria-label','已存樣式');
 const count=document.createElement('p');count.className='notice';
 const make=(label:string,action:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{try{action()}catch(e){report(String(e))}};return b};
 const add=make('儲存目前樣式',()=>{library.add(captureStyle(plot,name.value));refresh(name.value.trim());notify();name.value='';report('已儲存樣式至本次工作階段')});
 const use=make('套用已存樣式',()=>{const v=library.entries.find(e=>e.kind===plot.kind&&e.name===selected.value);if(!v)throw Error('請選擇有效樣式');if(apply(applyStyle(plot,v)))report('已套用樣式，可復原')});
 const remove=make('刪除樣式',()=>{if(!selected.value)return;if(!confirm(`刪除樣式「${selected.value}」？不影響已套用的圖表。`))return;library.remove(plot.kind,selected.value);refresh();notify();report('已刪除樣式')});
 const refresh=(preferred=selected.value)=>{const all=library.entries,entries=all.filter(v=>v.kind===plot.kind);selected.replaceChildren();for(const e of entries){const opt=document.createElement('option');opt.value=e.name;opt.textContent=e.name;selected.append(opt)}if(entries.some(e=>e.name===preferred))selected.value=preferred;use.disabled=remove.disabled=!entries.length;selected.disabled=!entries.length;count.textContent=`${entries.length} 筆 ${plot.kind.toUpperCase()} 樣式 · 全部 ${all.length}/${STYLE_LIMIT} 筆`};
 const row=(...children:HTMLElement[])=>{const el=document.createElement('div');el.className='plot-controls library-row';el.append(...children);panel.append(el)};
 row(name,add);row(selected,use,remove);panel.append(count);
 const input=document.createElement('input');input.type='file';input.accept='.json';input.setAttribute('aria-label','匯入樣式庫');let seq=0;
 const label=document.createElement('label');label.className='button';label.append('匯入樣式庫',input);
 input.onchange=async()=>{const f=input.files?.[0],ticket=++seq;input.value='';if(!f)return;try{if(f.size>STYLE_BYTES)throw Error('樣式庫檔案超過容量限制');const text=await f.text();if(ticket!==seq||!panel.isConnected)return;const candidate=new StyleLibrary();candidate.replace(text);if(!confirm(`以 ${candidate.entries.length} 筆樣式取代本次工作階段樣式庫？圖表不會改變。`))return;library.replace(text);refresh();notify();report('已匯入樣式庫')}catch(e){if(ticket===seq&&panel.isConnected)report(String(e))}};
 row(make('匯出樣式庫',()=>download(new Blob([library.encode()],{type:'application/json'}),'RF_Studio_Styles.rfstyles.json')),label);
 // Refresh only mounted panels, without subscriptions retaining removed DOM.
 const notify=()=>{for(const other of Array.from(document.querySelectorAll('.style-library'))){if(other!==panel)other.dispatchEvent(new Event('style-library-change'))}};
 panel.addEventListener('style-library-change',()=>refresh());
 panel.addEventListener('toggle',()=>{if(panel.open)refresh()});selected.addEventListener('focus',()=>refresh());refresh();return panel;
}
