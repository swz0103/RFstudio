import {act,choice,el,press,refill} from '../dom';
import {parameterGrid,shortName} from '../files';
import type {BenchHost} from '../host';
import {closePopover,openPopover} from '../popover';
let last='';
/** Any parameter or column of any file, drawn in the chart that is open. Pressing one again takes it away. */
export function openAddCurve(host:BenchHost,id:string,from:HTMLElement){
 const plot=()=>host.plots().find(p=>p.id===id),round=plot()?.kind!=='xy',fits=()=>host.sources().filter(s=>{const d=host.parsed(s.id);return !!d&&(!round||!!d.net)}),box=el('div','b-picker b-add-curve');box.setAttribute('role','dialog');box.setAttribute('aria-label','加曲線到這張圖');
 const draw=()=>{const all=fits(),s=all.find(q=>q.id===last)??all.at(-1);last=s?.id??'';
  refill(box,el('p','b-note',s?'點一下就加進這張圖，再點一次拿掉':round?'這種圖只能畫 S 參數檔':'還沒有檔案'),...(s?[choice('曲線來自哪個檔案',all.map(q=>[q.id,shortName(q)] as const),s.id,v=>{last=v;draw()}),parameterGrid(host,[s],plot)??'']:[act('匯入量測檔',()=>{closePopover();press('file')},'b-primary')]))};
 draw();box.addEventListener('click',e=>{if((e.target as Element).closest('.b-param'))draw()});openPopover(from,box,'button,select',()=>box.querySelector<HTMLElement>('.b-param,select,button'));
}
