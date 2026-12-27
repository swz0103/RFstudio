import {act,el} from './dom';
import {closePopover,openPopover} from './popover';
const THEME=['#ffffff','#000000','#082850','#1f5fa8','#d6453d','#0f9d78','#8a55d0','#b8860b','#d6458b','#6f7b88'] as const;
const STANDARD=['#c00000','#ff0000','#ffc000','#ffff00','#92d050','#00b050','#00b0f0','#0070c0','#002060','#7030a0'] as const;
const MEMORY='rf-studio-colors';
const NAMES:Record<string,string>={'#ffffff':'白','#000000':'黑','#082850':'深藍','#1f5fa8':'藍','#d6453d':'紅','#0f9d78':'綠','#8a55d0':'紫','#b8860b':'金','#d6458b':'桃紅','#6f7b88':'灰','#c00000':'深紅','#ff0000':'正紅','#ffc000':'橙黃','#ffff00':'黃','#92d050':'淺綠','#00b050':'草綠','#00b0f0':'天藍','#0070c0':'海藍','#002060':'藏青','#7030a0':'深紫'};
/** Part of the way from a colour to white (above 0) or black (below 0). */
function mix(c:string,k:number):string{const to=k>0?255:0,a=Math.abs(k);return '#'+[1,3,5].map(i=>{const v=parseInt(c.slice(i,i+2),16);return Math.round(v+(to-v)*a).toString(16).padStart(2,'0')}).join('')}
const light=(c:string)=>[1,3,5].reduce((n,i,k)=>n+parseInt(c.slice(i,i+2),16)*[.3,.59,.11][k],0);
/** Below each colour its lighter and darker shades, as spreadsheets show them. */
const shades=(c:string)=>c==='#ffffff'?[-.05,-.15,-.25,-.35,-.5].map(k=>mix(c,k)):light(c)<45?[.75,.55,.38,.22,.1].map(k=>mix(c,k)):[.8,.6,.35,-.25,-.5].map(k=>mix(c,k));
function lately():string[]{try{const v:unknown=JSON.parse(localStorage.getItem(MEMORY)??'[]');return Array.isArray(v)?v.filter((c):c is string=>typeof c==='string'&&/^#[0-9a-f]{6}$/.test(c)).slice(0,10):[]}catch{return []}}
const remember=(c:string)=>{if((THEME as readonly string[]).includes(c)||(STANDARD as readonly string[]).includes(c))return;try{localStorage.setItem(MEMORY,JSON.stringify([c,...lately().filter(q=>q!==c)].slice(0,10)))}catch{/* preference only */}};
/** A field that shows a colour and opens a table of colours; 更多顏色 opens the picker of the browser. */
export function colorField(label:string,value:string,set:(v:string)=>void,cls='b-color'):HTMLInputElement{
 const i=el('input',cls);i.type='color';i.value=/^#[0-9a-f]{6}$/i.test(value)?value:'#ffffff';i.setAttribute('aria-label',label);i.title=label;i.setAttribute('aria-haspopup','dialog');let own=false;
 i.onchange=()=>{remember(i.value);set(i.value)};
 i.onclick=e=>{if(own){own=false;return}e.preventDefault();table(i,label,()=>{own=true;i.click()})};return i;
}
function table(i:HTMLInputElement,label:string,more:()=>void){
 const now=i.value.toLowerCase(),box=el('div','b-picker b-colors');box.setAttribute('role','dialog');box.setAttribute('aria-label',label+'表');
 const cell=(c:string,name=NAMES[c]??c)=>{const b=act('',()=>{closePopover(true);if(c===i.value.toLowerCase())return;i.value=c;i.dispatchEvent(new Event('change',{bubbles:true}))},'b-cell-color',name);b.style.background=c;b.setAttribute('aria-pressed',String(c===now));return b};
 const grid=el('div','b-color-grid',...THEME.map(c=>cell(c))),down=el('div','b-color-grid shade'),all=THEME.map(shades);for(let r=0;r<5;r++)down.append(...all.map((s,k)=>cell(s[r],`${NAMES[THEME[k]]} ${r+1}`)));
 const old=lately();box.append(grid,down,el('p','','標準色'),el('div','b-color-grid',...STANDARD.map(c=>cell(c))),...(old.length?[el('p','','最近用過'),el('div','b-color-grid',...old.map(c=>cell(c,c)))]:[]),act('更多顏色…',()=>{closePopover(true);more()},'b-pick b-color-more'));
 openPopover(i,box,'button',()=>box.querySelector<HTMLElement>('[aria-pressed=true]')??box.querySelector('button'),true);
}
