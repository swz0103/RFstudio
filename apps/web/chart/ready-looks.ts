import {appearancePreset,gridOf,type Appearance} from '../../../packages/model/appearance';
import {lookAppearance} from '../../../packages/model/origin-style';
import type {Plot} from '../../../packages/model/plot';
import type {BenchHost} from '../host';
import {tiles,type Tile} from '../picture-rows';
import {inkNow,inkOf,type Ink} from './inks';
import {openStyles} from './styles';
const WAVES=['M7 27C16 6 22 6 30 18S46 30 54 12','M7 31C18 24 28 28 36 24S48 20 54 24'],BOX='M6.500 4.500H54.500V34.500H6.500Z',HALF='M6.500 4.500V34.500H54.500',LINES='M6.500 14.500H54.500M6.500 24.500H54.500M22.500 4.500V34.500M38.500 4.500V34.500';
const picture=(frame:string,edge:string,grid:boolean,ink:Ink)=>(grid?`<path d="${LINES}" stroke="#cfd5db" fill="none"/>`:'')+`<path d="${frame}" stroke="${edge}" fill="none"/>`+WAVES.map((d,i)=>{const c=inkOf(ink,i);return `<path d="${d}" stroke="${c.color}"${c.dash?` stroke-dasharray="${c.dash}"`:''} stroke-width="1.6" fill="none"/>`}).join('');
const round=(ink:Ink)=>`<g fill="none" stroke="#b9c1c9"><circle cx="30" cy="20" r="17"/><path d="M13 20H47"/><circle cx="38.500" cy="20" r="8.500"/></g>`+['M40 9C28 6 18 14 22 24S36 32 38 24','M18 27C24 33 34 31 35 23'].map((d,i)=>{const c=inkOf(ink,i);return `<path d="${d}" stroke="${c.color}"${c.dash?` stroke-dasharray="${c.dash}"`:''} stroke-width="1.6" fill="none"/>`}).join('');
interface Ready{readonly name:string;readonly look:'paper'|'open';readonly grid:boolean;readonly ink:Ink}
const READY:readonly Ready[]=[{name:'論文',look:'paper',grid:false,ink:'bench'},{name:'格線',look:'paper',grid:true,ink:'bench'},{name:'簡潔',look:'open',grid:true,ink:'bench'},{name:'Origin',look:'paper',grid:false,ink:'origin'},{name:'黑白',look:'paper',grid:false,ink:'mono'}];
const crossed=(a:Appearance)=>(['x','left'] as const).every(k=>gridOf(a,k,'major').on);
/** Frame, grid and colours of the whole chart at one press. Names, ranges, letters and data stay. */
export function readyLooks(host:BenchHost,p:Plot):HTMLElement{
 const ink=inkNow(p),live=()=>host.plots().find(q=>q.id===p.id)??p,put=(change:(q:Plot)=>void)=>{const q=structuredClone(live());change(q);host.dispatch({type:'replace',plots:host.plots().map(o=>o.id===p.id?q:o)})},wear=(q:Plot,k:Ink)=>q.traces.forEach((t,i)=>Object.assign(t,inkOf(k,i)));
 const own:Tile={name:'我的樣式',on:false,picture:'<path d="m30 8 3.600 7.600 8.200 1-6 5.800 1.500 8.200L30 26.600l-7.300 4 1.500-8.200-6-5.800 8.200-1Z" fill="none" stroke="#59636d" stroke-width="1.500" stroke-linejoin="round"/>',run:e=>openStyles(host,live(),e.currentTarget as HTMLElement)};
 if(p.kind!=='xy')return tiles('一鍵外觀',[...([['bench','彩色'],['origin','Origin'],['mono','黑白']] as const).map(([k,name])=>({name,on:p.traces.length>0&&ink===k,picture:round(k),run:()=>put(q=>wear(q,k))})),own]);
 const a=p.settings?.appearance??appearancePreset('standard');
 return tiles('一鍵外觀',[...READY.map(r=>({name:r.name,picture:picture(r.look==='open'?HALF:BOX,r.look==='open'?'#aab2ba':'#30363c',r.grid,r.ink),
  on:!!a.open===(r.look==='open')&&(!!a.open||a.frame!==false)&&(!!a.open||crossed(a)===r.grid)&&(!p.traces.length||ink===r.ink),
  run:()=>put(q=>{const s=q.settings;if(!s)return;const was=s.appearance??a,now=lookAppearance(r.look,was),axes=now.axes??{};
   s.appearance={...now,...(was.parts?{parts:was.parts}:{}),...(was.marks?{marks:was.marks}:{}),...(r.look==='paper'?{axes:{...axes,...Object.fromEntries((['x','left'] as const).map(k=>[k,{...axes[k],grid:{...gridOf(now,k,'major'),on:r.grid}}]))}}:{})};s.tidy=true;wear(q,r.ink)})})),own]);
}
