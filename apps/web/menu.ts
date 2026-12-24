/** Right-click menus. The browser's own menu is suppressed inside the app except in text fields. */
export type MenuItem={label:string;icon?:Node;shortcut?:string;checked?:boolean;disabled?:boolean;run:()=>void}|'-';

const textField=(t:EventTarget|null)=>{
 if(!(t instanceof Element))return false;
 const el=t.closest('input,textarea,[contenteditable=""],[contenteditable=true]');
 if(!el)return false;
 if(el instanceof HTMLInputElement)return !['checkbox','radio','button','submit','reset','color','range','file','image'].includes(el.type);
 return true;
};

let settled=false,menu:HTMLDivElement|undefined,restoreFocus:HTMLElement|null=null;

export function closeContextMenu(){
 if(!menu)return;
 menu.remove();menu=undefined;
 if(restoreFocus&&document.contains(restoreFocus))restoreFocus.focus({preventScroll:true});
 restoreFocus=null;
}

export function openContextMenu(items:MenuItem[],x:number,y:number,label='內容功能表'){
 closeContextMenu();
 const list=items.filter((it,i,a)=>it!=='-'||(i>0&&i<a.length-1&&a[i-1]!=='-'));
 if(!list.length)return;
 restoreFocus=document.activeElement as HTMLElement|null;
 const m=document.createElement('div');m.className='context-menu';m.setAttribute('role','menu');m.setAttribute('aria-label',label);m.tabIndex=-1;
 for(const it of list){
  if(it==='-'){const s=document.createElement('div');s.className='menu-sep';s.setAttribute('role','separator');m.append(s);continue}
  const b=document.createElement('button');b.type='button';
  b.setAttribute('role',it.checked===undefined?'menuitem':'menuitemradio');
  if(it.checked!==undefined)b.setAttribute('aria-checked',String(it.checked));
  if(it.disabled)b.setAttribute('aria-disabled','true');
  const l=document.createElement('span');l.className='menu-label';
  l.append(it.icon??Object.assign(document.createElement('span'),{className:'menu-gutter'}),document.createTextNode(it.label));b.append(l);
  if(it.shortcut){const k=document.createElement('kbd');k.textContent=it.shortcut;b.append(k)}
  b.onclick=()=>{if(it.disabled)return;closeContextMenu();it.run()};
  b.onpointerenter=()=>{if(!it.disabled)b.focus({preventScroll:true})};
  m.append(b);
 }
 m.onkeydown=e=>{
  const enabled=Array.from(m.querySelectorAll<HTMLButtonElement>('button:not([aria-disabled=true])'));
  const at=enabled.indexOf(document.activeElement as HTMLButtonElement);
  const go=(i:number)=>{e.preventDefault();enabled[(i+enabled.length)%enabled.length]?.focus()};
  if(e.key==='ArrowDown')go(at+1);
  else if(e.key==='ArrowUp')go(at<0?-1:at-1);
  else if(e.key==='Home')go(0);
  else if(e.key==='End')go(-1);
  else if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();closeContextMenu()}
  else if(e.key==='Enter'||e.key===' '){e.preventDefault();(document.activeElement as HTMLElement|null)?.click()}
  e.stopPropagation();
 };
 m.oncontextmenu=e=>e.preventDefault();
 document.body.append(m);menu=m;
 // Never off-screen: flip to the other side of the pointer when needed, then clamp.
 const r=m.getBoundingClientRect(),pad=4;
 let left=x,top=y;
 if(left+r.width>innerWidth-pad)left=Math.max(pad,x-r.width);
 if(top+r.height>innerHeight-pad)top=Math.max(pad,y-r.height);
 left=Math.min(left,innerWidth-r.width-pad);top=Math.min(top,innerHeight-r.height-pad);
 m.style.left=Math.max(pad,left)+'px';m.style.top=Math.max(pad,top)+'px';
 m.focus({preventScroll:true});
 // A list that was scrolled just before the click reports it only now; that must not close the menu.
 settled=false;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(menu===m)settled=true}));
}

/** Install once at startup. `other` may offer a menu where no page has handled the event. */
export function initMenus(other?:(t:Element,x:number,y:number)=>boolean){
 document.addEventListener('contextmenu',e=>{
  if(menu&&menu.contains(e.target as Node)){e.preventDefault();return}
  if(textField(e.target)){closeContextMenu();return}
  if(e.defaultPrevented&&!other)return;
  e.preventDefault();
  const t=e.target as Element|null;if(!t||!t.closest)return;
  // Not while a modal dialog is up (its content lives in the top layer).
  if(document.querySelector('dialog[open]')&&!t.closest('dialog[open]')){closeContextMenu();return}
  let x=e.clientX,y=e.clientY;
  // Keyboard (Menu key / Shift+F10): place the menu at the focused element.
  if(x===0&&y===0){const r=t.getBoundingClientRect();x=r.left+Math.min(24,r.width/2);y=r.top+Math.min(r.height,24)}
  if(!other?.(t,x,y))closeContextMenu();
 });
 document.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target as Node))closeContextMenu()},true);
 addEventListener('resize',()=>closeContextMenu());
 addEventListener('blur',()=>closeContextMenu());
 document.addEventListener('scroll',e=>{if(menu&&settled&&!menu.contains(e.target as Node))closeContextMenu()},true);
}
