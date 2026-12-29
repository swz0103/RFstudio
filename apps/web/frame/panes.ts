import {el,iconAct} from '../dom';
const kept=(k:string)=>{try{return JSON.parse(localStorage.getItem(k)??'null') as unknown}catch{return null}};
export const recall=<T,>(key:string,ok:(v:unknown)=>v is T,start:T):T=>{const v=kept(key);return ok(v)?v:start};
export const keep=(key:string,v:unknown)=>{try{localStorage.setItem(key,JSON.stringify(v))}catch{/* preference only */}};
/** Follow the pointer from a press until it is let go. */
export function drag(e:PointerEvent,move:(m:PointerEvent)=>void,done?:(m:PointerEvent)=>void){
 e.preventDefault();const go=(m:PointerEvent)=>{if(m.pointerId===e.pointerId)move(m)},end=(m:PointerEvent)=>{if(m.pointerId!==e.pointerId)return;removeEventListener('pointermove',go);removeEventListener('pointerup',end);removeEventListener('pointercancel',end);done?.(m)};
 addEventListener('pointermove',go);addEventListener('pointerup',end);addEventListener('pointercancel',end);
}
/** An edge the user pulls to make a pane wider; two presses give the width it started with. */
export function grip(pane:HTMLElement,side:'left'|'right',key:string,start:number,lo:number,hi:number){
 let width=recall(key,(v):v is number=>typeof v==='number'&&v>=lo&&v<=hi,start);const set=(v:number)=>{width=Math.round(Math.max(lo,Math.min(hi,v)));pane.style.setProperty('--w',width+'px');bar.setAttribute('aria-valuenow',String(width))};
 const bar=el('div','w-grip '+side);bar.tabIndex=0;bar.setAttribute('role','separator');bar.setAttribute('aria-orientation','vertical');bar.setAttribute('aria-label','調整窗格寬度');bar.setAttribute('aria-valuemin',String(lo));bar.setAttribute('aria-valuemax',String(hi));bar.title='拖曳調整寬度，連按兩下回到原本';
 const out=side==='right'?1:-1;bar.onpointerdown=e=>{if(e.button)return;const x=e.clientX,w=width;drag(e,m=>set(w+out*(m.clientX-x)),()=>keep(key,width))};bar.ondblclick=()=>{set(start);keep(key,width)};
 bar.onkeydown=e=>{const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(d){e.preventDefault();e.stopPropagation();set(width+out*d*16);keep(key,width)}};set(width);pane.classList.add('w-pane');pane.append(bar);
}
/** Settings that stand beside the page, which makes room for them, or float over it and are moved by their head, as the user likes. Gives the button that changes between the two. */
export function floating(box:HTMLElement,head:string,key:string):HTMLButtonElement{
 const pin=iconAct('pin','',()=>{keep(key,!box.classList.contains('w-docked'));dock(!box.classList.contains('w-docked'))}),dock=(on:boolean)=>{box.classList.toggle('w-docked',on);box.style.left=box.style.right=box.style.top='';pin.setAttribute('aria-pressed',String(on));pin.setAttribute('aria-label','固定在右邊');pin.title=on?'改成浮動視窗':'固定在右邊'};
 pin.classList.add('w-pin');dock(recall(key,(v):v is boolean=>typeof v==='boolean',true));
 box.classList.add('w-float');box.addEventListener('pointerdown',e=>{const t=e.target as Element;if(e.button||!t.closest(head)||box.classList.contains('w-docked')&&innerWidth>900||t.closest('button,input,select'))return;
  const frame=box.offsetParent as HTMLElement|null;if(!frame)return;const r=box.getBoundingClientRect(),f=frame.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;
  drag(e,m=>{box.style.right='auto';box.style.left=Math.max(4,Math.min(f.width-r.width-4,m.clientX-f.left-dx))+'px';box.style.top=Math.max(4,Math.min(f.height-60,m.clientY-f.top-dy))+'px'})});
 // A smaller program window must not leave it out of reach.
 addEventListener('resize',()=>{const f=box.offsetParent as HTMLElement|null;if(f&&box.style.left&&parseFloat(box.style.left)+box.offsetWidth>f.clientWidth){box.style.left='';box.style.right=''}});
 return pin;
}
/** Pull with the right button. A press without a pull still calls the menu: some systems ask for it on the press and
 * others on the release, so the request is held back until it is clear which one was meant. */
export function rightPull(on:Element,start:(e:PointerEvent)=>{move(dx:number,dy:number):void;end(dx:number,dy:number,ok:boolean):void}|undefined,/** The wheel pressed down does the same. */wheel=false){
 let held=false,called:EventTarget|null=null,swallow=false;
 on.addEventListener('contextmenu',e=>{if(!e.isTrusted)return;if(!held&&!swallow)return;e.preventDefault();e.stopImmediatePropagation();if(held)called=e.target;swallow=false},true);
 if(wheel)on.addEventListener('mousedown',e=>{if((e as MouseEvent).button===1)e.preventDefault()});
 on.addEventListener('pointerdown',ev=>{
  const e=ev as PointerEvent;if(e.button!==2&&!(wheel&&e.button===1)||held)return;const work=start(e);if(!work)return;held=true;called=null;swallow=false;let moved=false;const x=e.clientX,y=e.clientY;
  const move=(m:PointerEvent)=>{if(m.pointerId!==e.pointerId||!moved&&Math.hypot(m.clientX-x,m.clientY-y)<5)return;moved=true;work.move(m.clientX-x,m.clientY-y)};
  const end=(m:PointerEvent)=>{
   if(m.pointerId!==e.pointerId)return;held=false;removeEventListener('pointermove',move,true);removeEventListener('pointerup',end,true);removeEventListener('pointercancel',end,true);
   if(moved){work.end(m.clientX-x,m.clientY-y,m.type==='pointerup');if(!called&&e.button===2){swallow=true;setTimeout(()=>{swallow=false},120)}}
   else if(called)called.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,composed:true,clientX:x,clientY:y,button:2}));
  };
  addEventListener('pointermove',move,true);addEventListener('pointerup',end,true);addEventListener('pointercancel',end,true);
 },true);
}
