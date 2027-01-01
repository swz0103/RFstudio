import {typedNumber} from '../../packages/model/typed-number';
import {pointGlyph} from '../../packages/chart/curve-render';
import {chartFontStack,type ChartFont,type TextLook} from '../../packages/model/appearance';
import {lineDashes,type LineLook} from '../../packages/model/line-look';
import type {PointSymbol} from '../../packages/model/trace-style';
import {fontOptions} from '../../packages/format/fonts';
import {act,choice,el,entry,refill} from './dom';
import {openPopover} from './popover';
import {colorField} from './colors';
import {deed,deeds} from './picture-rows';
/** Everything about the look of one thing behind one button that shows that look. The panel stays short, and the
 * settings are where the look is seen. */
export const row=(name:string,...v:(Node|null)[])=>el('div','b-row',el('span','',name),el('div','b-cell',...v));
export const flag=(text:string,on:boolean,run:()=>void,title='')=>{const b=act(text,run,'b-flag');b.setAttribute('aria-pressed',String(on));if(title)b.title=title;return b};
export const paint=(label:string,value:string,set:(v:string)=>void)=>colorField(label,value,set);
const NS='http://www.w3.org/2000/svg';
function picture(w:number,h:number,inside:string){const s=document.createElementNS(NS,'svg');s.setAttribute('viewBox',`0 0 ${w} ${h}`);s.setAttribute('width',String(w));s.setAttribute('height',String(h));s.setAttribute('aria-hidden','true');s.innerHTML=inside;return s}
const stroke=(l:LineLook,w:number)=>picture(w,14,`<path d="M1 7H${w-1}" stroke="${l.color}" stroke-width="${Math.min(6,l.width)}" stroke-dasharray="${l.dash}" fill="none"/>`);
type Refuse=(why:string)=>void;
/** A number typed into a small field; anything outside the limits is refused with the reason. */
export function amount(label:string,value:number,lo:number,hi:number,set:(v:number)=>void,refuse:Refuse,unit=''):HTMLElement{
 const i=entry(label,String(Number(value.toFixed(2))),t=>{const v=typedNumber(t);if(!Number.isFinite(v)||v<lo||v>hi){refuse(`${label}要在 ${lo} 到 ${hi}${unit&&' '+unit} 之間`);i.value=i.defaultValue=String(Number(value.toFixed(2)));return}set(v)},true);i.dataset.narrow='';return unit?el('span','b-unit',i,el('span','b-dash',unit)):i;
}
let pressed=false;for(const [k,v] of [['pointerdown',true],['pointerup',false],['pointercancel',false]] as const)document.addEventListener(k,()=>{pressed=v},true);
/** `body` is asked again after every change, so the box shows what is set now. */
export function styleButton(label:string,face:()=>Node[],body:(again:()=>void)=>(Node|null)[]):HTMLButtonElement{
 const b=act('',()=>{
  const box=el('div','b-picker b-look');let last:string|null=null;box.addEventListener('focusin',e=>{last=(e.target as Element).getAttribute('aria-label')});
  // A press that ends typing in a field is meant for what is under it, so that has to stay until the press is over.
  const again=()=>{if(pressed){document.addEventListener('pointerup',()=>setTimeout(()=>{if(box.isConnected)again()}),{once:true});return}const at=document.activeElement,name=at instanceof HTMLElement&&box.contains(at)?at.getAttribute('aria-label'):at===document.body?last:null;refill(box,...body(again).filter((n):n is Node=>!!n) as HTMLElement[]);if(name&&!box.contains(document.activeElement))box.querySelector<HTMLElement>(`[aria-label="${CSS.escape(name)}"]`)?.focus();const now=face();for(const n of Array.from(document.querySelectorAll(`#bench [aria-label="${CSS.escape(label)}"].b-face`)))n.replaceChildren(...now.map(q=>q.cloneNode(true)))};
  box.setAttribute('role','dialog');box.setAttribute('aria-label',label);again();openPopover(b,box,'button,input,select',()=>box.querySelector<HTMLElement>('input,select,button'),true);
 },'b-face',label);b.setAttribute('aria-haspopup','dialog');b.append(...face());return b;
}
const DASH_NAMES=['實線','虛線','點線','點虛線'];
/** Four usual lines to press, and strokes and gaps of the user's own. */
function dashRows(name:string,l:LineLook,set:(dash:string)=>void,refuse:Refuse):HTMLElement[]{
 const known=(lineDashes as readonly string[]).includes(l.dash),pick=el('div','b-dashes',...lineDashes.map((d,i)=>{const b=act('',()=>set(d),'b-dash-pick',name+DASH_NAMES[i]);b.setAttribute('aria-pressed',String(d===l.dash));b.append(stroke({color:'#171c21',width:1.6,dash:d},34));return b}));
 const [a,g]=(l.dash||'5 3').split(' ').map(Number),two=(on:number,off:number)=>set(`${Number(on.toFixed(2))} ${Number(off.toFixed(2))}`),out=[row('線型',pick)];
 out.push(row('自訂',amount(name+'線段長',a,.1,100,v=>two(v,g),refuse),el('span','b-dash','／'),amount(name+'間隔長',g,.1,100,v=>two(a,v),refuse)));if(known)out[1].classList.add('quiet');out[1].title='線段長與間隔長';return out;
}
/** Colour, thickness and dashes of a line. `name` stands before the name of every field. */
export function lineButton(name:string,start:LineLook,set:(c:Partial<LineLook>)=>void,refuse:Refuse,more:(again:()=>void)=>(Node|null)[]=()=>[],plain=false):HTMLButtonElement{
 const now={...start},put=(c:Partial<LineLook>,again:()=>void)=>{Object.assign(now,c);set(c);again()};
 const b=styleButton((name||'線條')+'樣式',()=>[stroke(now,96)],again=>[row('顏色',paint(name+'顏色',now.color,color=>put({color},again))),row('粗細',amount(name?name+'粗細':'線寬',now.width,.1,10,width=>put({width},again),refuse)),...(plain?[]:dashRows(name,now,dash=>put({dash},again),refuse)),...more(again)]);
 b.classList.add('wide');return b;
}
/** Letters of one part. `base` is what it looks like without settings of its own; sizes are in points on paper. */
export function textButton(name:string,start:TextLook,base:{font:ChartFont;pt:number;bold:boolean;color:string},set:(t:TextLook|undefined)=>void,refuse:Refuse):HTMLButtonElement{
 let now:TextLook={...start};const put=(c:Partial<TextLook>,again:()=>void)=>{const q={...now,...c};for(const k of Object.keys(q) as (keyof TextLook)[])if(q[k]===undefined)delete q[k];now=q;set(Object.keys(q).length?q:undefined);again()};
 const face=()=>{const s=el('span','b-face-text','Aa 字');s.style.cssText=`font-family:${chartFontStack(now.font??base.font)};font-weight:${now.bold??base.bold?700:400};font-style:${now.italic?'italic':'normal'};color:${now.color??base.color}`;return [s,el('span','b-face-note',Number((base.pt*(now.scale??1)).toFixed(1))+' pt')]};
 const b=styleButton(name+'樣式',face,again=>[
  row('字體',choice(name+'字體',[['','和整張圖相同'],...fontOptions] as [ChartFont|'',string][],now.font??'',f=>put({font:f||undefined},again))),
  row('大小',amount(name+'大小',base.pt*(now.scale??1),Math.max(1,Number((base.pt*.3).toFixed(1))),Number((base.pt*5).toFixed(1)),v=>put({scale:Math.abs(v-base.pt)<.01?undefined:Number((v/base.pt).toFixed(4))},again),refuse,'pt')),
  row('字樣',Object.assign(flag('B',now.bold??base.bold,()=>put({bold:(now.bold??base.bold)?base.bold?false:undefined:base.bold?undefined:true},again),'粗體'),{ariaLabel:name+'粗體'}),Object.assign(flag('I',!!now.italic,()=>put({italic:now.italic?undefined:true},again),'斜體'),{ariaLabel:name+'斜體'}),paint(name+'顏色',now.color??base.color,color=>put({color},again))),
  Object.keys(now).length?deeds(deed('back','改回和整張圖相同',()=>{now={};set(undefined);again()})):null]);
 b.classList.add('wide');return b;
}
export interface SymbolLook{shape:PointSymbol;size:number;/** Undefined is the colour of the curve. */fill?:string;edge?:string}
const SHAPES:readonly (readonly [PointSymbol,string])[]=[['circle','圓'],['square','方'],['diamond','菱形'],['triangle','三角'],['down','倒三角'],['left','左三角'],['right','右三角'],['pentagon','五邊形'],['hexagon','六邊形'],['star','星形'],['cross','叉'],['plus','十字']];
const strokes=(s:PointSymbol)=>s==='cross'||s==='plus';
const sample=(l:SymbolLook,color:string,r=Math.min(7,l.size))=>picture(20,20,`<g fill="${strokes(l.shape)?'none':l.fill??color}" stroke="${l.edge??color}" stroke-width="1.4">${pointGlyph(10,10,r,l.shape)}</g>`);
/** Shape, size, fill and edge of points and markers. */
export function symbolButton(name:string,start:SymbolLook,color:string,most:number,set:(l:SymbolLook)=>void,refuse:Refuse,more:(again:()=>void)=>(Node|null)[]=()=>[]):HTMLButtonElement{
 let now={...start};const put=(c:Partial<SymbolLook>,again:()=>void)=>{now={...now,...c};set(now);again()};
 return styleButton(name+'樣式',()=>[sample(now,color)],again=>[
  el('div','b-shapes',...SHAPES.map(([k,t])=>{const b=act('',()=>put({shape:k},again),'b-shape',t);b.setAttribute('aria-pressed',String(k===now.shape));b.append(sample({...now,shape:k,fill:strokes(k)?undefined:now.fill},color,5.5));return b})),
  row('大小',amount(name+'大小',now.size,1,most,size=>put({size},again),refuse)),
  strokes(now.shape)?null:row('填色',flag('同曲線',now.fill===undefined,()=>put({fill:undefined},again)),flag('空心',now.fill==='#ffffff',()=>put({fill:'#ffffff'},again)),paint(name+'填色',now.fill??color,fill=>put({fill},again))),
  row('外框',Object.assign(flag('同曲線',now.edge===undefined,()=>put({edge:undefined},again)),{ariaLabel:'外框同曲線'}),paint(name+'外框顏色',now.edge??color,edge=>put({edge},again))),...more(again)]);
}
/** Colour and how much shows through, for areas. `more` adds rows of the thing itself. */
export function areaButton(name:string,start:{color:string;opacity:number},set:(c:{color?:string;opacity?:number})=>void,refuse:Refuse,more:(again:()=>void)=>(Node|null)[]=()=>[]):HTMLButtonElement{
 const now={...start},put=(c:{color?:string;opacity?:number},again:()=>void)=>{Object.assign(now,c);set(c);again()};
 return styleButton(name+'樣式',()=>[picture(22,14,`<rect x="1" y="1" width="20" height="12" rx="2" fill="${now.color}" fill-opacity="${now.opacity}" stroke="${now.color}"/>`)],again=>[row('顏色',paint(name+'顏色',now.color,color=>put({color},again))),opacityRow(name,now.opacity,opacity=>put({opacity},again),refuse),...more(again)]);
}
/** 0 % is solid, as in Office and Visio. */
export const opacityRow=(name:string,opacity:number,set:(v:number)=>void,refuse:Refuse,most=100)=>row('透明度',amount(name+'透明度',(1-opacity)*100,0,most,v=>set(Number((1-v/100).toFixed(4))),refuse,'%'));
/** The colours of a map from low to high; each can be changed, up to nine. */
export function scaleButton(name:string,start:readonly string[],set:(v:string[])=>void,more:(again:()=>void)=>(Node|null)[]):HTMLButtonElement{
 let now=[...start];const put=(v:string[],again:()=>void)=>{now=v;set(v);again()},id='b-scale-'+Math.random().toString(36).slice(2);
 return styleButton(name+'樣式',()=>[picture(44,14,`<defs><linearGradient id="${id}">${now.map((c,i)=>`<stop offset="${i/(now.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient></defs><rect width="44" height="14" rx="2" fill="url(#${id})"/>`)],again=>[
  el('div','b-swatches',...now.map((c,i)=>paint(`${name}第 ${i+1} 色`,c,v=>put(now.map((q,k)=>k===i?v:q),again))),now.length<9?act('＋',()=>put([...now,now.at(-1)!],again),'b-link','多一色'):null,now.length>2?act('−',()=>put(now.slice(0,-1),again),'b-link','少一色'):null),...more(again)]);
}
