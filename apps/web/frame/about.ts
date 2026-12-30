import {act,byId,el} from '../dom';
import {faults} from '../faults';
import type {BenchHost} from '../host';
import {madeBy,PROGRAM} from '../program';
import {icon} from './icons';
/** What helps to find a fault: the program, the browser, how much is open, and the errors. No names, no measured numbers. */
function diagnosis(host:BenchHost,page:string):string{
 const sources=host.sources(),bytes=sources.reduce((n,s)=>n+s.bytes.byteLength,0);
 return [madeBy+(PROGRAM.date?' '+PROGRAM.date:''),navigator.userAgent,`畫面 ${innerWidth}×${innerHeight}，比例 ${devicePixelRatio}，在「${page}」`,`${sources.length} 個檔案（${(bytes/1e6).toFixed(1)} MB），${host.plots().length} 張圖，${host.diagram()?.pages.length??0} 頁方塊圖，${host.history().past} 步可以復原`,
  ...(faults().length?faults().map(f=>`[${f.at}]${f.times>1?` ${f.times} 次`:''} ${f.text}`):['沒有記錄到錯誤'])].join('\n');
}
export function openAbout(host:BenchHost,page:string){
 if(document.querySelector('dialog[open]'))return;
 const d=el('dialog','w-keys w-about'),shut=act('',()=>d.close(),'b-icon','關閉'),text=el('textarea','b-input'),row=(k:string,v:string)=>v?[el('dt','',k),el('dd','',v)]:[];shut.append(icon('x'));d.setAttribute('aria-label','關於 RF Studio');
 text.readOnly=true;text.value=diagnosis(host,page);text.setAttribute('aria-label','診斷資料');
 const copy=act('複製診斷資料',()=>void navigator.clipboard.writeText(text.value).then(()=>{copy.textContent='已複製'},()=>{text.select();copy.textContent='請按 Ctrl+C'}),'b-primary');
 const fonts=el('details','',el('summary','','字型授權（SIL Open Font License 1.1）'),el('pre','',byId('licences').textContent));
 d.append(el('header','',el('h2','','關於 RF Studio'),shut),el('div','w-about-body',
  el('dl','',...row('版本',PROGRAM.version),...row('建置',[PROGRAM.commit,PROGRAM.date].filter(Boolean).join('，')),...row('這個專案存檔時的版本',host.project.savedBy)),
  el('p','','量測資料只在這台電腦上處理，程式不連線。'),
  el('h3','','回報問題'),el('p','b-note','下面是要附上的資料，沒有檔名也沒有量測數值；錯誤訊息裡若有不想給的內容，貼上後可以刪掉。'),text,el('div','b-actions',copy),
  el('h3','','授權'),el('p','b-note','英數字型 Inter，中文字型 Noto Sans TC（思源黑體），兩者都在程式內。'),fonts));
 d.onclick=e=>{if(e.target===d)d.close()};d.onclose=()=>d.remove();byId('bench').append(d);d.showModal();
}
