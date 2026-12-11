import {cameraViewBox,defaultCamera,transformCamera,MAX_CAMERA_SCALE,type Camera,type Fraction} from '../../packages/chart/camera';
/** A local, opt-in inspection lens. It owns no project state and never changes export geometry. */
export function cameraControls(svg:SVGSVGElement):HTMLElement{
 const original=svg.getAttribute('viewBox');const box=svg.viewBox.baseVal;
 if(!original||box.x!==0||box.y!==0||box.width<=0||box.height<=0)throw Error('不支援的檢視畫布');
 const frame={width:box.width,height:box.height},priorTouch=svg.style.touchAction,priorCursor=svg.style.cursor,priorTab=svg.getAttribute('tabindex');
 const panel=document.createElement('div');panel.className='plot-controls camera-controls';panel.setAttribute('aria-label','局部檢視控制');
 const toggle=document.createElement('button');toggle.type='button';toggle.textContent='局部檢視';toggle.setAttribute('aria-pressed','false');
 const detail=document.createElement('span');detail.className='small';detail.setAttribute('role','status');detail.textContent='完整圖表（匯出不受局部檢視影響）';
 let active=false,cam=defaultCamera();const pointers=new Map<number,Fraction>();let gesture:{camera:Camera;center:Fraction;distance:number}|null=null;
 function button(label:string,fn:()=>void){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b;}
 const plus=button('局部放大',()=>zoom(1.25)),minus=button('局部縮小',()=>zoom(.8)),reset=button('重設局部檢視',()=>{cancel();draw(defaultCamera())});
 function draw(next:Camera){cam=next;if(cam.scale===1)svg.setAttribute('viewBox',original!);else svg.setAttribute('viewBox',cameraViewBox(frame,cam));plus.disabled=!active||cam.scale>=MAX_CAMERA_SCALE;minus.disabled=!active||cam.scale<=1;reset.disabled=!active||cam.scale<=1;detail.textContent=active?`局部 ${cam.scale.toFixed(2)}× · 拖曳／雙指／滾輪；匯出完整圖表`:'完整圖表（匯出不受局部檢視影響）';}
 function cancel(){const ids=[...pointers.keys()];pointers.clear();gesture=null;for(const id of ids)if(svg.hasPointerCapture(id))svg.releasePointerCapture(id);svg.style.cursor=active?'grab':priorCursor;}
 function setActive(value:boolean){cancel();active=value;toggle.setAttribute('aria-pressed',String(value));svg.style.touchAction=value?'none':priorTouch;svg.style.cursor=value?'grab':priorCursor;if(value)svg.setAttribute('tabindex','0');else if(priorTab===null)svg.removeAttribute('tabindex');else svg.setAttribute('tabindex',priorTab);draw(defaultCamera());}
 function zoom(factor:number,anchor={x:.5,y:.5}){if(!active)return;cancel();draw(transformCamera(frame,cam,anchor,anchor,factor));}
 toggle.onclick=()=>setActive(!active);panel.append(toggle,plus,minus,reset,detail);draw(cam);
 // The viewBox always keeps its original aspect ratio. Convert client positions through the
 // actual inverse SVG transform, including responsive scaling and letterboxing.
 function fraction(e:{clientX:number;clientY:number}):Fraction|null{const inv=svg.getScreenCTM()?.inverse();if(!inv)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(inv),v=svg.viewBox.baseVal;const x=(p.x-v.x)/v.width,y=(p.y-v.y)/v.height;return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null;}
 function inside(p:Fraction){return p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;}
 function metrics(){const [a,b]=pointers.values();if(!a)return null;return b?{center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.hypot((a.x-b.x)*frame.width,(a.y-b.y)*frame.height)}:{center:a,distance:0};}
 function rebase(){const m=metrics();gesture=m?{camera:{...cam},...m}:null;}
 svg.addEventListener('wheel',e=>{if(!active)return;const p=fraction(e);if(!p||!inside(p))return;e.preventDefault();e.stopImmediatePropagation();zoom(Math.exp(-Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode===1?.04:e.deltaMode===2?.5:.0015)))),p)},{capture:true,passive:false});
 // In inspection mode, a drag over the legend pans the lens rather than editing the legend.
 svg.addEventListener('pointerdown',e=>{if(!active||e.button!==0)return;const p=fraction(e);if(!p||!inside(p))return;e.preventDefault();e.stopImmediatePropagation();if(pointers.size>=2)return;pointers.set(e.pointerId,p);svg.setPointerCapture(e.pointerId);rebase();svg.style.cursor='grabbing'},{capture:true});
 svg.addEventListener('pointermove',e=>{if(!active||!pointers.has(e.pointerId)||!gesture)return;e.preventDefault();e.stopImmediatePropagation();const p=fraction(e);if(!p)return;pointers.set(e.pointerId,p);const m=metrics();if(!m)return;const factor=gesture.distance>1e-6&&m.distance>1e-6?m.distance/gesture.distance:1;draw(transformCamera(frame,gesture.camera,gesture.center,m.center,factor))},{capture:true});
 function end(e:PointerEvent){if(!pointers.has(e.pointerId))return;e.stopImmediatePropagation();pointers.delete(e.pointerId);rebase();if(!pointers.size)svg.style.cursor='grab';}
 svg.addEventListener('pointerup',end,{capture:true});svg.addEventListener('pointercancel',()=>cancel(),{capture:true});svg.addEventListener('lostpointercapture',end,{capture:true});
 svg.addEventListener('dblclick',e=>{if(active){e.preventDefault();e.stopImmediatePropagation();zoom(1.5)}},{capture:true});
 svg.addEventListener('keydown',e=>{if(!active)return;const shifts:Record<string,Fraction>={ArrowLeft:{x:.6,y:.5},ArrowRight:{x:.4,y:.5},ArrowUp:{x:.5,y:.6},ArrowDown:{x:.5,y:.4}};if(Object.hasOwn(shifts,e.key)){cancel();draw(transformCamera(frame,cam,{x:.5,y:.5},shifts[e.key],1))}else if(e.key==='+'||e.key==='=')zoom(1.25);else if(e.key==='-')zoom(.8);else if(e.key==='Home'){cancel();draw(defaultCamera())}else return;e.preventDefault();e.stopPropagation()});
 return panel;
}
