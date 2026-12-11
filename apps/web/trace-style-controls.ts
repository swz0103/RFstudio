import {TraceStyle,validateTraceStyle} from '../../packages/model/trace-style';
export function traceStyleControls(initial:TraceStyle,apply:(style:TraceStyle)=>void,report:(error:unknown)=>void):HTMLElement {
 const row=document.createElement('span');row.className='plot-controls';
 const select=(label:string,options:string[][],value:string)=>{const s=document.createElement('select');s.setAttribute('aria-label',label);for(const [v,l] of options){const o=document.createElement('option');o.value=v;o.textContent=l;s.append(o);}s.value=value;return s;};
 const display=select('曲線顯示方式',[['line','折線'],['points','散佈'],['both','折線＋資料點']],initial.display??'line');
 const symbol=select('資料點符號',[['circle','圓形'],['square','方形'],['diamond','菱形']],initial.symbol??'circle');
 const number=(label:string,min:number,max:number,value:number)=>{const n=document.createElement('input');n.type='number';n.min=String(min);n.max=String(max);n.step='.1';n.value=String(value);n.setAttribute('aria-label',label);n.style.width='65px';return n;};
 const width=number('曲線線寬',.2,10,initial.width??1.8),size=number('資料點大小',1,8,initial.pointSize??3);const count=number('指定資料點數',1,10000,initial.pointCount??100);count.step='1';count.placeholder='全部';count.value=initial.pointCount===undefined?'':String(initial.pointCount);const save=document.createElement('button');save.textContent='套用曲線樣式';
 save.onclick=()=>{try{const next={display:display.value as TraceStyle['display'],symbol:symbol.value as TraceStyle['symbol'],width:width.valueAsNumber,pointSize:size.valueAsNumber,pointCount:count.value.trim()===''?undefined:count.valueAsNumber};validateTraceStyle(next);apply(next);}catch(e){report(e);}};
 row.append(display,symbol,'線寬',width,'點大小',size,'指定點數（空白＝全部）',count,save);return row;
}
