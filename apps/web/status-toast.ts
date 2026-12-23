/** Short transient message in the status bar (e.g. 「已儲存」 after a verified save). Presentation only. */
let timer:ReturnType<typeof setTimeout>|undefined;
export function statusToast(text:string,ms=2200){
 let t=document.getElementById('statusToast');
 if(!t){
  t=document.createElement('span');t.id='statusToast';t.className='status-toast';t.setAttribute('aria-live','polite');
  const meta=document.getElementById('statusMeta');(meta??document.body).prepend(t);
 }
 t.textContent=text;t.classList.remove('show');void t.offsetWidth;t.classList.add('show');t.hidden=false;
 clearTimeout(timer);
 timer=setTimeout(()=>{t!.classList.remove('show');t!.hidden=true},ms);
}
