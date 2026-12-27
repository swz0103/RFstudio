import {pictureSize} from '../../packages/chart/export';
import {act,byId,el,iconAct,refill} from './dom';
import {flag} from './style-buttons';
export interface PreviewSheet{readonly name:string;readonly svg:string;readonly widthMm:number;readonly heightMm:number}
export interface PreviewWork{
 /** Drawn by the same code that writes the file. */sheets():readonly PreviewSheet[];
 /** Rows of settings; `again` draws the window anew. */settings(again:()=>void):(Node|null)[];
 /** The resolution of a picture, or nothing for lines and text. */dpi():number|undefined;clear():boolean;
 write():Promise<void>|void;copy():Promise<void>|void;
}
/** The file as it will be, with its settings beside it, before it is written. */
export function openPreview(work:PreviewWork){
 if(document.querySelector('dialog[open]'))return;
 const box=el('dialog','b-preview'),stage=el('div','b-pv-stage'),side=el('div','b-pv-side'),facts=el('p','b-note'),said=el('p','b-pv-said');let at=0,real=false,urls:string[]=[];said.setAttribute('role','status');
 const free=()=>{for(const u of urls)URL.revokeObjectURL(u);urls=[]};
 const size=()=>{const img=stage.querySelector('img');if(!img)return;const w=Number(img.dataset.w),h=Number(img.dataset.h),css=96/25.4,k=real?css:Math.min((stage.clientWidth-48)/w,(stage.clientHeight-48)/h);img.style.width=w*k+'px';img.style.height=h*k+'px'};
 const draw=()=>{
  free();let sheets:readonly PreviewSheet[]=[],why='';try{sheets=work.sheets()}catch(e){why=(e as Error).message}
  at=Math.max(0,Math.min(at,sheets.length-1));const s=sheets[at],dpi=work.dpi(),turn=(n:number)=>()=>{at=(at+n+sheets.length)%sheets.length;draw()};
  if(s){
   const img=el('img');img.alt='輸出後的樣子';img.dataset.w=String(s.widthMm);img.dataset.h=String(s.heightMm);img.classList.toggle('clear',work.clear());const u=URL.createObjectURL(new Blob([s.svg],{type:'image/svg+xml;charset=utf-8'}));urls.push(u);img.src=u;refill(stage,img);
   const mm=(v:number)=>Number(v.toFixed(1));let dots='',large=false;if(dpi)try{const q=pictureSize(s.widthMm,s.heightMm,dpi);dots=`　${q.width} × ${q.height} 像素`}catch(e){dots='　'+(e as Error).message;large=true}facts.textContent=`${mm(s.widthMm)} × ${mm(s.heightMm)} mm`+dots;facts.classList.toggle('bad',large);
  }else{refill(stage,el('p','b-note',why||'沒有圖可以輸出'));facts.textContent=''}
  const go=act('輸出',()=>void work.write(),'b-primary'),copy=act('複製圖片',()=>void work.copy());go.disabled=copy.disabled=!s;
  refill(side,...[el('div','b-pv-rows',...work.settings(draw)),facts,said,el('div','b-pv-go',go,copy)]);
  const pages=el('div','b-pv-pages',...(sheets.length>1?[iconAct('M14 6l-6 6 6 6','上一頁',turn(-1)),el('span','',`${s.name}　${at+1} / ${sheets.length}`),iconAct('M10 6l6 6-6 6','下一頁',turn(1))]:[])),views=el('div','b-pv-view',flag('符合視窗',!real,()=>{real=false;draw()}),flag('實際大小',real,()=>{real=true;draw()},'和印在紙上一樣大'));
  refill(foot,pages,views);size();
 };
 const foot=el('div','b-pv-foot'),status=byId('status'),told=()=>{said.textContent=(status.textContent??'').trim();said.classList.toggle('bad',/失敗|無法|不允許/.test(said.textContent))},watch=new MutationObserver(told),wide=new ResizeObserver(()=>size());
 box.setAttribute('aria-label','輸出預覽');box.append(el('div','b-pv-main',el('div','b-pv-head',el('b','','輸出預覽'),iconAct('close','關閉預覽',()=>box.close())),el('div','b-pv-body',el('div','b-pv-left',stage,foot),side)));
 byId('bench').append(box);watch.observe(status,{childList:true,characterData:true,subtree:true});wide.observe(stage);box.onclick=e=>{if(e.target===box)box.close()};box.onclose=()=>{watch.disconnect();wide.disconnect();free();box.remove()};box.showModal();draw();
}
