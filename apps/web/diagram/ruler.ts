import {MM} from '../../../packages/rf-visio/page-setup';
import {el} from '../dom';
/** Width of a ruler on the screen. */
export const RULER=20;
const STEPS=[1,2,5,10,20,50,100,200,500,1000,2000],KEEP='rf-diagram-ruler';
/** Millimetres between two numbers, so that they stand at least 48 pixels apart. */
export const rulerStep=(pixelsPerMm:number)=>STEPS.find(s=>s*pixelsPerMm>=48)??STEPS[STEPS.length-1]!;
interface View{readonly x:number;readonly y:number;readonly zoom:number}
interface Box{readonly x:number;readonly y:number;readonly width:number;readonly height:number}
/** Rulers in millimetres along the top and the left edge. Zero is the corner of the paper; the selection and the pointer are marked. */
export class Rulers{
 readonly root=el('div','bd-rulers');private readonly top=el('canvas','bd-ruler top');private readonly side=el('canvas','bd-ruler side');private readonly markX=el('i','bd-mark x');private readonly markY=el('i','bd-mark y');
 constructor(){this.root.setAttribute('aria-hidden','true');this.root.append(this.top,this.side,el('i','bd-corner'),this.markX,this.markY);try{this.root.hidden=(localStorage.getItem(KEEP)??(innerWidth>900?'1':'0'))==='0'}catch{/* preference only */}}
 get on(){return !this.root.hidden}
 set on(v:boolean){this.root.hidden=!v;try{localStorage.setItem(KEEP,v?'1':'0')}catch{/* preference only */}}
 /** Space the rulers take from the page. */
 get edge(){return this.on?RULER:0}
 point(at:{x:number;y:number}|null){this.root.classList.toggle('live',!!at);if(at){this.markX.style.transform=`translateX(${at.x}px)`;this.markY.style.transform=`translateY(${at.y}px)`}}
 draw(v:View,chosen:Box|undefined,width:number,height:number){
  if(!this.on||!width||!height)return;
  this.line(this.top,width,v.x,v.zoom,chosen&&[chosen.x,chosen.width],false);this.line(this.side,height,v.y,v.zoom,chosen&&[chosen.y,chosen.height],true);
 }
 private line(c:HTMLCanvasElement,length:number,origin:number,zoom:number,chosen:readonly [number,number]|undefined,upright:boolean){
  const k=devicePixelRatio||1,w=Math.round((upright?RULER:length)*k),h=Math.round((upright?length:RULER)*k);if(c.width!==w||c.height!==h){c.width=w;c.height=h}
  const g=c.getContext('2d');if(!g)return;g.setTransform(k,0,0,k,0,0);g.clearRect(0,0,length+RULER,length+RULER);if(upright){/* Drawn as the top ruler, turned a quarter to the left. */g.transform(0,1,1,0,0,0)}
  if(chosen){g.fillStyle='#d3e4fb';g.fillRect(origin+chosen[0]*zoom,0,Math.max(1,chosen[1]*zoom),RULER)}
  const mm=MM*zoom,step=rulerStep(mm),part=step*mm/10>=5?step/10:step/5,first=Math.floor(-origin/mm/part),last=Math.ceil((length-origin)/mm/part),many=Math.round(step/part);
  g.fillStyle='#59636d';g.font='10px Inter,sans-serif';g.textBaseline='alphabetic';
  for(let i=first;i<=last;i++){
   const at=Math.round(origin+i*part*mm),whole=i%many===0,half=i*2%many===0;g.fillRect(at,RULER-(whole?RULER:half?7:4),1,whole?RULER:half?7:4);if(!whole)continue;
   const text=String(+(i*part).toFixed(3)).replace('-','−');if(!upright){g.fillText(text,at+3,9);continue}
   g.save();g.transform(0,1,1,0,0,0);g.translate(9,at+3);g.rotate(-Math.PI/2);g.textAlign='right';g.fillText(text,0,0);g.restore();
  }
 }
}
