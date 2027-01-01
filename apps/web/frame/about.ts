import {act,byId,el} from '../dom';
import {faults} from '../faults';
import type {BenchHost} from '../host';
import {madeBy,PROGRAM,readable} from '../program';
import {icon} from './icons';
/** What helps to find a fault: the program, the browser, how much is open, and the errors. No names, no measured numbers. */
function diagnosis(host:BenchHost,page:string):string{
 const sources=host.sources(),bytes=sources.reduce((n,s)=>n+s.bytes.byteLength,0);
 return [madeBy+(PROGRAM.date?' '+PROGRAM.date:''),...(host.project.savedBy?['專案由 '+host.project.savedBy+' 存檔']:[]),navigator.userAgent,`畫面 ${innerWidth}×${innerHeight}，比例 ${devicePixelRatio}，在「${page}」`,`${sources.length} 個檔案（${(bytes/1e6).toFixed(1)} MB），${host.plots().length} 張圖，${host.diagram()?.pages.length??0} 頁方塊圖，${host.history().past} 步可以復原`,
  ...(faults().length?faults().map(f=>`[${f.at}]${f.times>1?` ${f.times} 次`:''} ${f.text}`):['沒有記錄到錯誤'])].join('\n');
}
export function openAbout(host:BenchHost,page:string){
 if(document.querySelector('dialog[open]'))return;
 const d=el('dialog','w-keys w-about'),shut=act('',()=>d.close(),'b-icon','關閉'),text=el('textarea','b-input'),row=(k:string,v:string)=>v?[el('dt','',k),el('dd','',v)]:[];shut.append(icon('x'));d.setAttribute('aria-label','關於 RF Studio');
 text.readOnly=true;text.value=diagnosis(host,page);text.setAttribute('aria-label','診斷資料');
 const inside=el('details','',el('summary','','看內容'),text),copy=act('複製診斷資料',()=>void navigator.clipboard.writeText(text.value).then(()=>{copy.textContent='已複製'},()=>{inside.open=true;text.select();copy.textContent='請按 Ctrl+C'}),'b-link b-accent'),by=readable(host.project.savedBy);
 const others=el('details','',el('summary','','授權全文'),el('pre','',byId('licences').textContent));
 d.append(el('header','',el('h2','','關於 RF Studio'),shut),el('div','w-about-body',
  // Which build it is matters to whoever looks for a fault, so it stands in what is copied; an older program that saved the project is worth a line.
  el('dl','',...row('版本',PROGRAM.version+(PROGRAM.date?`（${PROGRAM.date}）`:'')),...row('這個專案存檔時的版本',by===readable(madeBy)?'':by)),
  el('p','','量測資料只在這台電腦上處理，程式不連線。'),
  el('h3','','回報問題'),el('p','b-note','把診斷資料貼到回報裡。沒有檔名和量測數值，貼上後也可以刪改。'),copy,inside,
  el('h3','','授權'),el('p','b-note','RF Studio 以 Apache License 2.0 開源，Logo 除外，© 2026 swz0103。內含字型 Inter 與 Noto Sans TC，部分校正計算依照 scikit-rf。'),others));
 d.onclick=e=>{if(e.target===d)d.close()};d.onclose=()=>d.remove();byId('bench').append(d);d.showModal();
}
