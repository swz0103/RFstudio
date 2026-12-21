/** Explanatory SVG schematic for the calibration page: VNA → cables → reference plane(s) → standards / DUT. */
import type {Method} from '../../packages/calibration/engine';
export type SlotKey='short'|'open'|'load'|'thru'|'dut'|'isolation'|'fixtureA'|'fixtureB';
export interface DiagramState {done:ReadonlySet<SlotKey>;custom:boolean}

const DEFS=`<defs>
<linearGradient id="calBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfdfe"/><stop offset="1" stop-color="#e6eaf0"/></linearGradient>
<linearGradient id="calScreen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16365a"/><stop offset="1" stop-color="#0b2240"/></linearGradient>
<linearGradient id="calGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1d27a"/><stop offset=".55" stop-color="#c99a2e"/><stop offset="1" stop-color="#9c7420"/></linearGradient>
<linearGradient id="calPlane" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="var(--accent,#1f5fa8)" stop-opacity="0"/><stop offset=".5" stop-color="var(--accent,#1f5fa8)" stop-opacity=".14"/><stop offset="1" stop-color="var(--accent,#1f5fa8)" stop-opacity="0"/></linearGradient>
<filter id="calShadow" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.6" flood-color="#101828" flood-opacity=".16"/></filter>
</defs>`;

const check=(x:number,y:number)=>`<g class="cal-badge" transform="translate(${x} ${y})"><circle r="8"/><path d="M-3.6 .2l2.4 2.4 4.6-5"/></g>`;
/** Small SVG glyphs, origin at the left terminal, signal enters from the left. */
const glyph={
 short:(x:number,y:number)=>`<path class="g" d="M${x} ${y}h16v8M${x+8} ${y+8}h16M${x+11} ${y+12}h10M${x+14} ${y+16}h4"/>`,
 open:(x:number,y:number)=>`<path class="g" d="M${x} ${y}h18"/><circle class="g hole" cx="${x+21.5}" cy="${y}" r="3.5"/>`,
 load:(x:number,y:number)=>`<path class="g" d="M${x} ${y}h12v3l4 2.2-8 4.4 8 4.4-8 4.4 4 2.2v3M${x+4} ${y+23}h16M${x+7} ${y+27}h10M${x+10} ${y+31}h4"/>`,
 loadH:(x:number,y:number)=>`<path class="g" d="M${x} ${y}h6l2.5-5 5 10 5-10 5 10 2.5-5h4M${x+35} ${y-6}v12"/>`,
};
const plane=(x:number,y1:number,y2:number,label:string,anchor:'start'|'middle'|'end'='middle')=>
 `<g class="cal-plane"><rect x="${x-9}" y="${y1}" width="18" height="${y2-y1}" fill="url(#calPlane)"/><path d="M${x} ${y1}V${y2}"/>`+
 `<g class="cal-plane-tag" transform="translate(${x} ${y1-12})"><rect x="${anchor==='middle'?-31:anchor==='start'?-6:-56}" y="-10" width="62" height="19" rx="9.5"/><text x="${anchor==='middle'?0:anchor==='start'?25:-25}" y="4" text-anchor="middle">${label}</text></g></g>`;
const connector=(x:number,y:number,vertical=false)=>vertical
 ?`<g class="cal-conn"><rect x="${x-6}" y="${y-5}" width="12" height="10" rx="1.5"/><rect x="${x-4}" y="${y+5}" width="8" height="4"/></g>`
 :`<g class="cal-conn"><rect x="${x-5}" y="${y-6}" width="10" height="12" rx="1.5"/></g>`;
const cable=(d:string)=>`<g class="cal-cable"><path class="jacket" d="${d}"/><path class="core" d="${d}"/></g>`;

function vna(x:number,y:number,w:number,h:number,ports:{x:number;y:number;label:string;vertical?:boolean;labelDx?:number}[],compact=false){
 const sx=x+12,sy=y+12,sw=w-24,sh=Math.round(h*.5);
 const grid=Array.from({length:3},(_,i)=>`M${sx} ${sy+sh*(i+1)/4}h${sw}`).join('')+Array.from({length:5},(_,i)=>`M${sx+sw*(i+1)/6} ${sy}v${sh}`).join('');
 let trace='';for(let i=0;i<=40;i++){const t=i/40,px=sx+4+t*(sw-8),py=sy+sh*.5-Math.sin(t*Math.PI*3.2)*sh*.18*(1-t*.5)-(t>.55&&t<.7?sh*.22*Math.sin((t-.55)/.15*Math.PI):0);trace+=(i?'L':'M')+px.toFixed(1)+' '+py.toFixed(1)}
 const knobs=compact?'':`<circle class="knob" cx="${x+w-24}" cy="${y+h-18}" r="8"/><circle class="knob-dot" cx="${x+w-24}" cy="${y+h-23}" r="1.6"/>`+[0,1,2].map(i=>`<rect class="key" x="${sx+i*15}" y="${y+h-24}" width="11" height="7" rx="1.5"/>`).join('');
 const p=ports.map(q=>`<g class="cal-port"><circle cx="${q.x}" cy="${q.y}" r="7.5" fill="url(#calGold)"/><circle cx="${q.x}" cy="${q.y}" r="3" class="pin"/></g><text class="cal-port-label" x="${q.x+(q.labelDx??0)}" y="${q.y+(q.vertical?24:-13)}" text-anchor="middle">${q.label}</text>`).join('');
 return `<g class="cal-vna"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="url(#calBody)" filter="url(#calShadow)"/>`+
  `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="3" fill="url(#calScreen)"/><path class="screen-grid" d="${grid}"/><path class="screen-trace" d="${trace}"/>`+
  (compact?`<text class="cal-vna-label" x="${x+w/2}" y="${y+h-7}" text-anchor="middle">VNA</text>`:`<text class="cal-vna-label" x="${sx}" y="${y+h-9}">VNA</text>`)+`${knobs}${p}</g>`;
}
function card(key:SlotKey,x:number,y:number,w:number,h:number,body:string,s:DiagramState,title:string){
 const done=s.done.has(key);
 return `<g class="cal-std${done?' done':''}" data-slot="${key}"><title>${title}</title><rect class="cal-std-bg" x="${x}" y="${y}" width="${w}" height="${h}" rx="7" filter="url(#calShadow)"/>${body}${done?check(x+w-2,y+2):''}</g>`;
}

function sol(s:DiagramState){
 const P=300,cardX=332,w=236,h=52,ys=[69,139,209,289];
 const sub=s.custom?['L(f) 多項式','C(f) 多項式','Γ = 0','量測 → 修正']:['Γ = −1','Γ = +1','Γ = 0','量測 → 修正'];
 const keys:[SlotKey,string,(x:number,y:number)=>string][]=[['short','Short',glyph.short],['open','Open',glyph.open],['load','Load',glyph.load],['dut','待測物',(x,y)=>`<path class="g" d="M${x} ${y}h8"/><rect class="g dut" x="${x+8}" y="${y-11}" width="26" height="22" rx="3"/><text class="dut-t" x="${x+21}" y="${y+4}" text-anchor="middle">DUT</text>`]];
 let out=vna(22,122,152,130,[{x:174,y:200,label:'埠 1',labelDx:16}]);
 out+=cable(`M182 200C230 200 246 200 ${P-7} 200`)+plane(P,44,352,'參考面')+connector(P,200);
 out+=`<path class="cal-bus" d="M${P} ${ys[0]+h/2}V${ys[3]+h/2}"/>`;
 keys.forEach(([k,label,g],i)=>{const cy=ys[i]+h/2;
  out+=`<path class="cal-stub" data-slot="${k}" d="M${P+3} ${cy}H${cardX}"/>`;
  out+=card(k,cardX,ys[i],w,h,`<path class="g" d="M${cardX} ${cy}h14"/>${g(cardX+14,cy-(k==='short'||k==='load'?8:0))}<text class="cal-std-name" x="${cardX+86}" y="${cy-3}">${label}</text><text class="cal-std-sub" x="${cardX+86}" y="${cy+14}">${sub[i]}</text>`,s,label);
 });
 out+=`<path class="cal-sep" d="M${cardX+12} ${ys[3]-14}H${cardX+w-12}"/>`;
 return out;
}

function solt(s:DiagramState){
 const L=128,R=472,x=L+22,w=R-L-44,h=34,gap=6,y0=118;
 const rows:[SlotKey,string,string][]=[['short','Short',''],['open','Open',''],['load','Load',''],['thru','Thru',''],['dut','待測物',''],['isolation','Isolation','選用']];
 let out=vna(226,10,148,82,[{x:254,y:92,label:'埠 1'},{x:346,y:92,label:'埠 2'}],true);
 out+=cable(`M254 100C254 120 ${L} 92 ${L} ${y0-20}`)+cable(`M346 100C346 120 ${R} 92 ${R} ${y0-20}`);
 out+=plane(L,y0-14,y0+rows.length*(h+gap)+4,'參考面 1','start')+plane(R,y0-14,y0+rows.length*(h+gap)+4,'參考面 2','end');
 out+=connector(L,y0-19,true)+connector(R,y0-19,true);
 rows.forEach(([k,label,tag],i)=>{
  const y=y0+i*(h+gap),cy=y+h/2;let body='';
  const left=(g:(x:number,y:number)=>string)=>g(x+8,cy);
  const right=(g:(x:number,y:number)=>string)=>`<g transform="translate(${2*x+w} 0) scale(-1 1)">${g(x+8,cy)}</g>`;
  if(k==='short'||k==='open'||k==='load'||k==='isolation'){const g=k==='short'?(a:number,b:number)=>glyph.short(a,b-6):k==='open'?glyph.open:glyph.loadH;body=left(g)+right(g)}
  else if(k==='thru')body=`<path class="g thru" d="M${x} ${cy}H${x+w}"/>`;
  else body=`<path class="g" d="M${x} ${cy}H${x+w/2-24}M${x+w/2+24} ${cy}H${x+w}"/><rect class="g dut" x="${x+w/2-24}" y="${cy-11}" width="48" height="22" rx="3"/><text class="dut-t" x="${x+w/2}" y="${cy+4}" text-anchor="middle">DUT</text>`;
  const labelX=x+w/2;
  const name=k==='dut'?'':`<g class="cal-pill"><rect x="${labelX-38}" y="${cy-10}" width="76" height="20" rx="10"/><text class="cal-std-name sm" x="${labelX}" y="${cy+4.5}" text-anchor="middle">${label}${tag?` <tspan class="cal-std-sub">${tag}</tspan>`:''}</text></g>`;
  out+=`<path class="cal-stub" data-slot="${k}" d="M${L} ${cy}H${x}M${x+w} ${cy}H${R}"/>`;
  out+=card(k,x,y,w,h,body+name,s,label);
 });
 return out;
}

function deembed(s:DiagramState){
 const cy=232,M1=44,M2=556,D1=222,D2=378;
 let out=vna(226,10,148,82,[{x:254,y:92,label:'埠 1'},{x:346,y:92,label:'埠 2'}],true);
 out+=cable(`M254 100C254 150 ${M1} 120 ${M1} ${cy-30}`)+cable(`M346 100C346 150 ${M2} 120 ${M2} ${cy-30}`);
 out+=`<path class="g" d="M${M1} ${cy-30}V${cy}H${M1+18}M${M2} ${cy-30}V${cy}H${M2-18}"/>`+connector(M1,cy-35,true)+connector(M2,cy-35,true);
 out+=plane(M1+18,cy-44,cy+44,'量測面','start')+plane(M2-18,cy-44,cy+44,'量測面','end');
 out+=plane(D1,cy-60,cy+44,'DUT 參考面','middle')+plane(D2,cy-60,cy+44,'DUT 參考面','middle');
 const fixture=(k:SlotKey,x1:number,x2:number,label:string)=>{const w=x2-x1-16;return card(k,x1+8,cy-30,w,60,
  `<path class="g" d="M${x1} ${cy}h18M${x2} ${cy}h-18"/><rect class="g fx" x="${x1+26}" y="${cy-9}" width="${w-36}" height="18" rx="2"/><path class="g thin" d="M${x1+34} ${cy}h${w-52}M${x1+26+(w-36)/2} ${cy+9}v8m-5 0h10"/><text class="cal-std-name sm" x="${(x1+x2)/2}" y="${cy-14}" text-anchor="middle">${label}</text>`,s,label)};
 out+=fixture('fixtureA',M1+18,D1,'夾具 A')+fixture('fixtureB',D2,M2-18,'夾具 B');
 out+=`<g class="cal-std-dutbox"><path class="g" d="M${D1} ${cy}h22M${D2} ${cy}h-22"/><rect class="g dut" x="${D1+22}" y="${cy-18}" width="${D2-D1-44}" height="36" rx="4"/><text class="dut-t lg" x="${(D1+D2)/2}" y="${cy+5}" text-anchor="middle">DUT</text></g>`;
 out+=card('dut',M1+18,cy+62,M2-M1-36,40,`<text class="cal-std-name sm" x="${(M1+M2)/2}" y="${cy+80}" text-anchor="middle">量測 M（含夾具）</text><text class="cal-eq" x="${(M1+M2)/2}" y="${cy+95}" text-anchor="middle">T<tspan dy="3" font-size="8">DUT</tspan><tspan dy="-3"> = T</tspan><tspan dy="3" font-size="8">A</tspan><tspan dy="-3">⁻¹ · T</tspan><tspan dy="3" font-size="8">M</tspan><tspan dy="-3"> · T</tspan><tspan dy="3" font-size="8">B</tspan><tspan dy="-3">⁻¹</tspan></text>`,s,'量測 M');
 out+=`<path class="cal-bracket" d="M${M1+18} ${cy+50}v6H${M2-18}v-6"/>`;
 return out;
}

export function schematic(method:Method,s:DiagramState):string{
 const body=method==='sol'?sol(s):method==='solt'?solt(s):deembed(s);
 return `<svg class="cal-svg" viewBox="0 0 600 380" role="img" aria-label="校正示意圖" xmlns="http://www.w3.org/2000/svg">${DEFS}${body}</svg>`;
}
