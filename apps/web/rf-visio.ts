import {addShape,connect,removeShape,symbols,SymbolKind,Endpoint,styleShapes,defaultStyle,ShapeStyle} from "../../packages/rf-visio/drawing";
import {history,apply,undo,redo,parseDrawing} from "../../packages/rf-visio/editor";
import {beginDrag,previewDrag,finishDrag,Drag} from "../../packages/rf-visio/interaction";
import {alignShapes,distributeShapes,Alignment} from "../../packages/rf-visio/arrange";
import {renderSvg} from "../../packages/rf-visio/svg";
import {download} from "./browser-export";
export function initRfVisio():void {
 const panel=document.createElement("section");panel.className="panel";panel.id="rfVisioPanel";panel.tabIndex=-1;panel.hidden=true;
 panel.innerHTML='<h2>RF Visio</h2><p>RF 工程繪圖 · 獨立文件</p><div class="tool-row"><select aria-label="RF 元件"></select><button data-zoomout>−</button><button data-zoomin>＋</button><button data-resetzoom>100%</button><button data-add>新增元件</button><button data-delete>刪除</button><button data-undo>復原</button><button data-redo>重做</button><button data-connect>連接 Port</button><button data-save>儲存工程圖</button><button data-svg>匯出 SVG</button><label>開啟工程圖<input type="file" accept=".rfdiagram"></label></div><div class="tool-row"><button data-all>全選</button><button data-clear>取消選取</button><button data-left>靠左</button><button data-center>水平置中</button><button data-right>靠右</button><button data-top>靠上</button><button data-middle>垂直置中</button><button data-bottom>靠下</button><button data-horizontal>水平等距</button><button data-vertical>垂直等距</button></div><fieldset data-style><legend>物件外觀</legend><label>線寬 <input data-prop="strokeWidth" type="number" min=".25" max="20" step=".25"></label><label>線色 <input data-prop="stroke" type="color"></label><label>線型 <select data-prop="lineType"><option value="solid">實線</option><option value="dash">虛線</option><option value="dot">點線</option></select></label><label>填色 <input data-prop="fill" type="color"></label><button data-nofill>無填色</button><label>不透明度 <input data-prop="opacity" type="number" min="0" max="1" step=".05"></label><label>字級 <input data-prop="fontSize" type="number" min="6" max="96"></label><label>文字顏色 <input data-prop="textColor" type="color"></label><button data-resetstyle>預設樣式</button><span data-styleinfo></span></fieldset><p role="status"></p><div data-canvas style="overflow:auto;touch-action:none;border:1px solid #aab7c6;background:white"></div>';
 const root=document.getElementById("workspace");if(!root)return;
 root.append(panel);
 const nav=document.querySelector(".work-nav");const link=document.createElement("a");link.href="#rfVisioPanel";link.textContent="RF Visio";nav?.append(link);
 const canvas=panel.querySelector<HTMLElement>("[data-canvas]")!,select=panel.querySelector("select")!,status=panel.querySelector<HTMLElement>("[role=status]")!;
 for(const kind of Object.keys(symbols)){const o=document.createElement("option");o.value=kind;o.textContent=kind;select.append(o);}
 let zoom=1;let h=history(),selected=new Set<string>(),drag:Drag|null=null,serial=0,from:Endpoint|null=null,connecting=false;
 const fields=Array.from(panel.querySelectorAll<HTMLInputElement|HTMLSelectElement>("[data-prop]"));
 const syncStyle=()=>{const shapes=h.present.shapes.filter(s=>selected.has(s.id));panel.querySelector<HTMLFieldSetElement>("[data-style]")!.disabled=!shapes.length;const mixed:string[]=[];for(const field of fields){const key=field.dataset.prop as keyof ShapeStyle;const values=shapes.map(s=>(s.style??defaultStyle)[key]);const v=values[0]??defaultStyle[key];if(values.some(x=>x!==v))mixed.push(key);field.value=v==="none"?"#ffffff":String(v);}panel.querySelector("[data-styleinfo]")!.textContent=shapes.length+" 個物件"+(mixed.length?" · 部分屬性不同":"");};
 const id=()=>crypto.randomUUID?.()??Date.now().toString(36)+"-"+(++serial);
 const render=(d=h.present)=>{canvas.innerHTML=renderSvg(d);const svg=canvas.querySelector("svg")!;svg.style.display="block";svg.style.maxWidth="none";svg.style.width=(1000*zoom)+"px";svg.style.height="auto";
 selected=new Set([...selected].filter(id=>d.shapes.some(s=>s.id===id)));for(const s of d.shapes.filter(s=>selected.has(s.id))){const r=document.createElementNS("http://www.w3.org/2000/svg","rect");for(const [k,v] of Object.entries({x:s.x-4,y:s.y-4,width:s.width+8,height:s.height+8,fill:"none",stroke:"#3078d4","stroke-dasharray":"4 3","pointer-events":"none"}))r.setAttribute(k,String(v));svg.append(r);}
 if(!drag)syncStyle();
 if(connecting)for(const s of d.shapes)for(const p of symbols[s.kind]){const c=document.createElementNS("http://www.w3.org/2000/svg","circle");c.setAttribute("cx",String(s.x+p.x*s.width));c.setAttribute("cy",String(s.y+p.y*s.height));c.setAttribute("r","6");c.setAttribute("fill",from?.shapeId===s.id&&from.portId===p.id?"#e58b22":"#3078d4");c.dataset.shape=s.id;c.dataset.port=p.id;svg.append(c);}
 };
 const commit=(d:typeof h.present)=>{h=apply(h,d);render();};
 const point=(e:PointerEvent)=>{const r=canvas.querySelector("svg")!.getBoundingClientRect();return {x:(e.clientX-r.left)*1000/r.width,y:(e.clientY-r.top)*700/r.height};};
 const button=(key:string,fn:()=>void)=>{panel.querySelector<HTMLButtonElement>("[data-"+key+"]")!.onclick=()=>{try{fn()}catch(e){status.textContent=String(e)}};};
 for(const field of fields)field.onchange=()=>{try{const key=field.dataset.prop as keyof ShapeStyle;const value=field.type==="number"?Number(field.value):field.value;commit(styleShapes(h.present,[...selected],{[key]:value}));}catch(e){status.textContent=String(e);syncStyle();}};
 button("nofill",()=>commit(styleShapes(h.present,[...selected],{fill:"none"})));button("resetstyle",()=>commit(styleShapes(h.present,[...selected],defaultStyle)));
 const setZoom=(z:number)=>{zoom=Math.max(.1,Math.min(8,z));render();status.textContent="縮放 "+Math.round(zoom*100)+"%";};
 button("zoomout",()=>setZoom(zoom/1.25));button("zoomin",()=>setZoom(zoom*1.25));button("resetzoom",()=>setZoom(1));
 canvas.addEventListener("wheel",e=>{if(!e.ctrlKey||drag)return;e.preventDefault();const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top,old=zoom,sx=canvas.scrollLeft,sy=canvas.scrollTop;setZoom(zoom*(e.deltaY<0?1.25:.8));canvas.scrollLeft=(sx+x)*zoom/old-x;canvas.scrollTop=(sy+y)*zoom/old-y;},{passive:false});
 button("add",()=>{const kind=select.value as SymbolKind;const newId=id();selected=new Set([newId]);commit(addShape(h.present,{id:newId,kind,x:40+(h.present.shapes.length%8)*110,y:40+Math.floor(h.present.shapes.length/8)%6*100,width:80,height:55,label:kind}));});
 button("delete",()=>{if(selected.size){commit([...selected].reduce((d,id)=>removeShape(d,id),h.present));selected.clear();render();}});
 button("all",()=>{selected=new Set(h.present.shapes.map(s=>s.id));render();});button("clear",()=>{selected.clear();render();});
 for(const mode of ["left","center","right","top","middle","bottom"] as Alignment[])button(mode,()=>commit(alignShapes(h.present,[...selected],mode)));
 for(const axis of ["horizontal","vertical"] as const)button(axis,()=>commit(distributeShapes(h.present,[...selected],axis)));
 button("undo",()=>{h=undo(h);render();});button("redo",()=>{h=redo(h);render();});
 button("connect",()=>{connecting=!connecting;from=null;status.textContent=connecting?"依序選取兩個 Port":"已離開連線模式";render();});
 button("save",()=>download(new Blob([JSON.stringify(h.present)],{type:"application/json"}),"drawing.rfdiagram"));
 button("svg",()=>download(new Blob([renderSvg(h.present)],{type:"image/svg+xml"}),"drawing.svg"));
 panel.querySelector<HTMLInputElement>('input[type="file"]')!.onchange=async e=>{try{const f=(e.target as HTMLInputElement).files?.[0];if(!f)return;if(f.size>5_000_000)throw Error("文件過大");const d=parseDrawing(await f.text());selected.clear();from=null;connecting=false;commit(d);}catch(e){status.textContent=String(e)}};
 canvas.onpointerdown=e=>{if(e.button!==0||drag)return;if(connecting){const t=e.target as SVGElement;if(!t.dataset.shape||!t.dataset.port)return;const to={shapeId:t.dataset.shape,portId:t.dataset.port};if(!from){from=to;render();}else{try{commit(connect(h.present,{id:id(),from,to}));from=null;render();}catch(e){status.textContent=String(e)}}return;}
 const candidate=beginDrag(h.present,point(e),[...selected]);if(e.ctrlKey||e.shiftKey||e.metaKey){if(candidate){if(selected.has(candidate.id))selected.delete(candidate.id);else selected.add(candidate.id);}render();return;}drag=candidate;selected=new Set(drag?drag.ids:[]);if(drag)canvas.setPointerCapture(e.pointerId);render();};
 canvas.onpointermove=e=>{if(drag&&canvas.hasPointerCapture(e.pointerId))render(previewDrag(drag,point(e),10));};
 canvas.onpointerup=e=>{if(!drag||!canvas.hasPointerCapture(e.pointerId))return;try{h=finishDrag(h,drag,point(e),10);}catch(e){status.textContent=String(e)}finally{drag=null;render();}};
 canvas.onpointercancel=e=>{if(canvas.hasPointerCapture(e.pointerId)){drag=null;render();}};canvas.onlostpointercapture=()=>{if(drag){drag=null;render();}};
 render();
}
