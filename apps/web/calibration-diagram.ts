/**
 * Explanatory artwork for the calibration page: a VNA front panel, test cables and a top view of an RF
 * calibration substrate (solder mask, ENIG traces and pads, stitching vias, edge-launch SMA connectors,
 * silkscreen). Every standard / fixture / DUT is a `.cal-std[data-slot]` group so the page can link it to its
 * upload slot (hover highlight, click to upload, `.done` check badge). Pure string output, no external assets.
 */
import type {Method} from '../../packages/calibration/engine';
export type SlotKey='short'|'open'|'load'|'thru'|'dut'|'isolation'|'fixtureA'|'fixtureB';
export interface DiagramState {done:ReadonlySet<SlotKey>;custom:boolean}

const W=960,HEIGHT:Record<Method,number>={sol:620,solt:700,deembed:590};
const n=(v:number)=>+v.toFixed(2);

const DEFS=`<defs>
<linearGradient id="pcbMask" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17643f"/><stop offset=".55" stop-color="#0f5133"/><stop offset="1" stop-color="#0b4329"/></linearGradient>
<linearGradient id="pcbPour" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d7349"/><stop offset="1" stop-color="#165f3c"/></linearGradient>
<radialGradient id="pcbSheen" cx=".22" cy="0" r="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".45" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="pcbGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbeab0"/><stop offset=".4" stop-color="#e9c66d"/><stop offset=".8" stop-color="#c99b3c"/><stop offset="1" stop-color="#aa7e27"/></linearGradient>
<radialGradient id="pcbGoldR" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fdf0c4"/><stop offset=".55" stop-color="#e1ba5c"/><stop offset="1" stop-color="#a77c26"/></radialGradient>
<radialGradient id="pcbDrill" cx=".6" cy=".65" r=".7"><stop offset="0" stop-color="#3a3f45"/><stop offset=".7" stop-color="#15181b"/><stop offset="1" stop-color="#050607"/></radialGradient>
<radialGradient id="pcbHole" cx=".5" cy=".5" r=".5"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></radialGradient>
<linearGradient id="pcbSteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfcfd"/><stop offset=".3" stop-color="#dfe3e8"/><stop offset=".62" stop-color="#a3aab4"/><stop offset=".85" stop-color="#cfd4da"/><stop offset="1" stop-color="#8c939d"/></linearGradient>
<linearGradient id="pcbFlange" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#e9ecef"/><stop offset=".5" stop-color="#c2c8cf"/><stop offset="1" stop-color="#9aa1ab"/></linearGradient>
<linearGradient id="pcbNut" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9bfc7"/><stop offset=".18" stop-color="#f3f5f7"/><stop offset=".34" stop-color="#cdd2d8"/><stop offset=".5" stop-color="#9aa1ab"/><stop offset=".66" stop-color="#d8dce1"/><stop offset=".84" stop-color="#eef0f2"/><stop offset="1" stop-color="#868d97"/></linearGradient>
<pattern id="pcbThread" width="2.6" height="20" patternUnits="userSpaceOnUse"><rect width="2.6" height="20" fill="url(#pcbSteel)"/><rect width=".9" height="20" fill="#4b525c" opacity=".35"/></pattern>
<linearGradient id="pcbChip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d4148"/><stop offset="1" stop-color="#1b1d21"/></linearGradient>
<linearGradient id="pcbQfn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a4f57"/><stop offset=".5" stop-color="#2c3036"/><stop offset="1" stop-color="#1c1f23"/></linearGradient>
<linearGradient id="vnaBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfdfe"/><stop offset=".55" stop-color="#eceef1"/><stop offset="1" stop-color="#dcdfe4"/></linearGradient>
<linearGradient id="vnaBezel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#30353d"/><stop offset="1" stop-color="#16191e"/></linearGradient>
<linearGradient id="vnaScreen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#10233c"/><stop offset="1" stop-color="#08131f"/></linearGradient>
<linearGradient id="vnaGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".13"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="vnaKnob" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#d5d9df"/><stop offset="1" stop-color="#8a919b"/></radialGradient>
<radialGradient id="vnaPort" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#c9ced5"/><stop offset="1" stop-color="#7d848e"/></radialGradient>
<filter id="pcbShadow" x="-8%" y="-8%" width="116%" height="124%"><feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#0b1a12" flood-opacity=".28"/></filter>
<filter id="vnaShadow" x="-8%" y="-10%" width="116%" height="135%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#101828" flood-opacity=".22"/></filter>
<filter id="partShadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx=".6" dy="1.4" stdDeviation="1" flood-color="#000" flood-opacity=".45"/></filter>
<filter id="cableShadow" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur stdDeviation="3.5"/></filter>
<filter id="calGlow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="3.2" result="b"/><feFlood flood-color="#6fb0ff" flood-opacity=".95"/><feComposite in2="b" operator="in" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="pcbNoise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .07 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
</defs>`;

// ---------- PCB primitives ----------
/** Microstrip: mask clearance, ENIG copper, a specular line. */
const trace=(d:string,w=7)=>`<path class="pcb-gap" d="${d}" stroke-width="${w+9}"/><path class="pcb-trace" d="${d}" stroke-width="${w}"/><path class="pcb-spec" d="${d}" transform="translate(0 -${n(w*.22)})"/>`;
const via=(x:number,y:number,r=3.4)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="url(#pcbGoldR)"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(r*.48)}" fill="url(#pcbDrill)"/>`;
function stitch(x1:number,x2:number,y:number,off=13,step=15){let s='';for(let x=x1;x<=x2+.1;x+=step)s+=via(x,y-off,2.7)+via(x,y+off,2.7);return `<g class="pcb-vias">${s}</g>`}
const pad=(x:number,y:number,w:number,h:number,rx=1.4)=>`<rect class="pcb-pad-gap" x="${n(x-3)}" y="${n(y-3)}" width="${n(w+6)}" height="${n(h+6)}" rx="${rx+2}"/><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${rx}" fill="url(#pcbGold)"/>`;
const silk=(x:number,y:number,t:string,size=10,anchor='start',cls='')=>`<text class="pcb-silk${cls?' '+cls:''}" x="${n(x)}" y="${n(y)}" font-size="${size}" text-anchor="${anchor}">${t}</text>`;
/** 0402 chip between two points on one axis (horizontal or vertical), with marking. */
function chip(cx:number,cy:number,vertical:boolean,mark:string,body='#1e2125'){
 const L=19,Wd=10,cap=4.2;
 const r=(x:number,y:number,w:number,h:number,f:string,extra='')=>`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx=".8" fill="${f}"${extra}/>`;
 const g=vertical
  ?r(cx-Wd/2,cy-L/2,Wd,L,'url(#pcbChip)')+r(cx-Wd/2,cy-L/2,Wd,cap,'url(#pcbSteel)')+r(cx-Wd/2,cy+L/2-cap,Wd,cap,'url(#pcbSteel)')
  :r(cx-L/2,cy-Wd/2,L,Wd,'url(#pcbChip)')+r(cx-L/2,cy-Wd/2,cap,Wd,'url(#pcbSteel)')+r(cx+L/2-cap,cy-Wd/2,cap,Wd,'url(#pcbSteel)');
 return `<g filter="url(#partShadow)"><g fill="${body}">${g}</g></g><text class="pcb-mark" x="${n(cx)}" y="${n(cy+2)}" text-anchor="middle"${vertical?` transform="rotate(-90 ${n(cx)} ${n(cy)})"`:''}>${mark}</text>`;
}
/** Short: the line lands on a pad tied to ground by a via cluster. */
const shortEnd=(x:number,y:number,dir:1|-1)=>{const px=dir>0?x:x-16;return pad(px,y-10,16,20)+via(px+5,y-5,2.6)+via(px+11,y-5,2.6)+via(px+5,y+5,2.6)+via(px+11,y+5,2.6)};
/** Open: the line simply stops (rounded end), with the end-effect fringing hinted by a soft halo. */
const openEnd=(x:number,y:number)=>`<circle cx="${n(x)}" cy="${n(y)}" r="7" class="pcb-fringe"/>`;
/** Load: two 100 Ω 0402s from the line to grounded pads (50 Ω). */
function loadEnd(x:number,y:number){
 return pad(x-5,y-30,10,7)+pad(x-5,y+23,10,7)+via(x,y-33,2.4)+via(x,y+33,2.4)+trace(`M${x} ${y-21}V${y+21}`,5)+chip(x,y-13,true,'101')+chip(x,y+13,true,'101');
}
function qfn(cx:number,cy:number,s=40){
 let pins='';const p=7,len=5,step=s/(p+1);
 for(let i=1;i<=p;i++){const o=-s/2+i*step;
  pins+=`<rect x="${n(cx+o-1.3)}" y="${n(cy-s/2-len+1)}" width="2.6" height="${len}" fill="url(#pcbSteel)"/><rect x="${n(cx+o-1.3)}" y="${n(cy+s/2-1)}" width="2.6" height="${len}" fill="url(#pcbSteel)"/>`+
   `<rect x="${n(cx-s/2-len+1)}" y="${n(cy+o-1.3)}" width="${len}" height="2.6" fill="url(#pcbSteel)"/><rect x="${n(cx+s/2-1)}" y="${n(cy+o-1.3)}" width="${len}" height="2.6" fill="url(#pcbSteel)"/>`;}
 return `<g filter="url(#partShadow)">${pins}<rect x="${n(cx-s/2)}" y="${n(cy-s/2)}" width="${s}" height="${s}" rx="2.5" fill="url(#pcbQfn)"/></g>`+
  `<rect x="${n(cx-s/2+1.5)}" y="${n(cy-s/2+1.5)}" width="${s-3}" height="${s-3}" rx="2" fill="none" stroke="#fff" stroke-opacity=".08"/>`+
  `<circle cx="${n(cx-s/2+6)}" cy="${n(cy-s/2+6)}" r="2" fill="#5b616a"/><text class="pcb-chiptext" x="${cx}" y="${n(cy-1)}" text-anchor="middle">RF</text><text class="pcb-chiptext sm" x="${cx}" y="${n(cy+8)}" text-anchor="middle">AMP</text>`;
}
/** Edge-launch SMA pointing left from board edge x0 (mirror for the right edge). */
function sma(x0:number,y:number,mirror=false,mated=false){
 const g=`${pad(x0,y-3.5,16,7,1)}${pad(x0+1,y-21,20,10)}${pad(x0+1,y+11,20,10)}
<g filter="url(#partShadow)">
<rect x="${x0-7}" y="${y-22}" width="9" height="44" rx="1.6" fill="url(#pcbFlange)"/>
<rect x="${x0+1}" y="${y-21}" width="15" height="6" rx="1" fill="url(#pcbFlange)"/><rect x="${x0+1}" y="${y+15}" width="15" height="6" rx="1" fill="url(#pcbFlange)"/>
<rect x="${x0-31}" y="${y-9.5}" width="25" height="19" rx="1.5" fill="url(#pcbSteel)"/>
<rect x="${x0-53}" y="${y-7.6}" width="23" height="15.2" rx="1" fill="url(#pcbThread)"/>
${mated?`<rect x="${x0-79}" y="${y-11.5}" width="28" height="23" rx="2" fill="url(#pcbNut)"/><path d="M${x0-79} ${y-4}h28M${x0-79} ${y+4}h28" stroke="#6f7680" stroke-width=".5" opacity=".6"/><rect x="${x0-101}" y="${y-6.5}" width="23" height="13" rx="1.5" fill="url(#pcbSteel)"/>`:''}
</g>
<rect x="${x0-1}" y="${y-1.3}" width="13" height="2.6" rx="1.2" fill="url(#pcbGold)"/>`;
 return mirror?`<g transform="translate(${2*x0} 0) scale(-1 1)">${g}</g>`:g;
}
function cable(d:string){
 return `<g class="pcb-cable"><path d="${d}" stroke="#0b1520" stroke-width="12" opacity=".22" filter="url(#cableShadow)" transform="translate(4 7)"/>`+
  `<path d="${d}" stroke="#1d2735" stroke-width="12.5"/><path d="${d}" stroke="#2f3d52" stroke-width="9.5"/>`+
  `<path d="${d}" stroke="#6e84a3" stroke-width="3.2" opacity=".55" transform="translate(-1.1 -2.4)"/><path d="${d}" stroke="#c9d6e8" stroke-width="1" opacity=".55" transform="translate(-1.6 -3.4)"/></g>`;
}
function board(x:number,y:number,w:number,h:number,title:string,spec='50 Ω CPWG · RO4350B 0.254 mm · ENIG'){
 const holes=[[x+20,y+20],[x+w-20,y+20],[x+20,y+h-20],[x+w-20,y+h-20]].map(([a,b])=>`<circle cx="${a}" cy="${b}" r="12.5" class="pcb-pad-gap"/><circle cx="${a}" cy="${b}" r="10.5" fill="url(#pcbGoldR)"/><circle cx="${a}" cy="${b}" r="6.4" fill="#f4f1e8"/><circle cx="${a}" cy="${b}" r="6.4" fill="url(#pcbHole)"/>`).join('');
 const fid=(a:number,b:number)=>`<circle cx="${a}" cy="${b}" r="6.5" class="pcb-pad-gap"/><circle cx="${a}" cy="${b}" r="2.6" fill="url(#pcbGoldR)"/>`;
 return `<g filter="url(#pcbShadow)"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="11" fill="#cdb57a"/></g>`+
  `<rect x="${x+1.6}" y="${y+1.6}" width="${w-3.2}" height="${h-3.2}" rx="10" fill="url(#pcbMask)"/>`+
  `<rect x="${x+34}" y="${y+12}" width="${w-68}" height="${h-24}" rx="7" fill="url(#pcbPour)" opacity=".75"/>`+
  `<rect x="${x+1.6}" y="${y+1.6}" width="${w-3.2}" height="${h-3.2}" rx="10" fill="#fff" filter="url(#pcbNoise)"/>`+
  `<rect x="${x+1.6}" y="${y+1.6}" width="${w-3.2}" height="${h-3.2}" rx="10" fill="url(#pcbSheen)"/>`+
  `<rect x="${x+1.6}" y="${y+1.6}" width="${w-3.2}" height="${h-3.2}" rx="10" fill="none" stroke="#fff" stroke-opacity=".12"/>`+
  holes+fid(x+w-52,y+h-46)+fid(x+w/2+60,y+16)+
  silk(x+w-44,y+h-16,title,9.5,'end','pcb-title')+(spec?silk(x+w-44,y+h-29,spec,7.5,'end','dim'):'');
}
function vna(x:number,y:number,ports:[number,number],used:[boolean,boolean]){
 const w=400,h=152,sx=x+18,sy=y+16,sw=214,sh=104;
 let grid='';for(let i=1;i<8;i++)grid+=`M${sx+6+i*(sw-12)/8} ${sy+16}V${sy+sh-6}`;for(let i=1;i<6;i++)grid+=`M${sx+6} ${sy+16+i*(sh-22)/6}H${sx+sw-6}`;
 const curve=(fn:(t:number)=>number)=>{let d='';for(let i=0;i<=60;i++){const t=i/60;d+=(i?'L':'M')+n(sx+6+t*(sw-12))+' '+n(fn(t))}return d};
 const s11=curve(t=>sy+30+Math.pow(Math.sin(t*Math.PI*1.4),2)*14+(t>.5&&t<.68?Math.sin((t-.5)/.18*Math.PI)*44:0));
 const s21=curve(t=>sy+56-Math.sin(t*Math.PI*.9)*12+Math.sin(t*40)*1.2);
 const keys=[0,1,2,3].map(i=>`<rect x="${sx+sw+12}" y="${sy+4+i*19}" width="34" height="14" rx="3" class="vna-key"/>`).join('');
 const pad3=[0,1,2].flatMap(r=>[0,1,2].map(c=>`<rect x="${x+w-54+c*13}" y="${y+54+r*11}" width="10" height="7.5" rx="2" class="vna-key sm"/>`)).join('');
 const port=(px:number,label:string,on:boolean)=>`<text class="vna-label" x="${px}" y="${y+h-40}" text-anchor="middle">${label}</text>`+
  `<circle cx="${px}" cy="${y+h-20}" r="14.5" fill="#c4c9d0"/><circle cx="${px}" cy="${y+h-20}" r="13" fill="url(#vnaPort)"/>`+
  `<polygon points="${[0,1,2,3,4,5].map(k=>`${n(px+9.5*Math.cos(k*Math.PI/3+Math.PI/6))},${n(y+h-20+9.5*Math.sin(k*Math.PI/3+Math.PI/6))}`).join(' ')}" fill="url(#pcbNut)" stroke="#7b828c" stroke-width=".6"/>`+
  `<circle cx="${px}" cy="${y+h-20}" r="5.2" fill="url(#pcbGoldR)"/><circle cx="${px}" cy="${y+h-20}" r="1.8" fill="#4d3a12"/>`+
  `<circle cx="${px+22}" cy="${y+h-34}" r="2.3" fill="${on?'#3ddc84':'#b9c0c8'}"${on?' class="vna-led"':''}/>`;
 return `<g class="cal-vna"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="url(#vnaBody)" filter="url(#vnaShadow)"/>`+
  `<rect x="${x+.5}" y="${y+.5}" width="${w-1}" height="${h-1}" rx="11.5" fill="none" stroke="#c4c9d0"/><path d="M${x+12} ${y+1.5}H${x+w-12}" stroke="#fff" stroke-width="1.5"/>`+
  `<rect x="${sx-5}" y="${sy-5}" width="${sw+10}" height="${sh+10}" rx="7" fill="url(#vnaBezel)"/><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="3" fill="url(#vnaScreen)"/>`+
  `<rect x="${sx}" y="${sy}" width="${sw}" height="12" fill="#1a3352"/><text class="vna-hud" x="${sx+5}" y="${sy+8.6}">S11 LogMag 10 dB/</text><text class="vna-hud y" x="${sx+sw-5}" y="${sy+8.6}" text-anchor="end">S21 ▸ CAL</text>`+
  `<path d="${grid}" stroke="#ffffff" stroke-opacity=".08" stroke-width=".7" fill="none"/>`+
  `<path d="${s21}" fill="none" stroke="#5fd0ff" stroke-width="1.5"/><path d="${s11}" fill="none" stroke="#ffd24d" stroke-width="1.6"/>`+
  `<path d="M${sx+6+.59*(sw-12)} ${sy+79}l-3.5 -6h7z" fill="#ffd24d"/><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="3" fill="url(#vnaGlass)"/>`+
  keys+`<text class="vna-brand" x="${x+w-16}" y="${y+25}" text-anchor="end">RF STUDIO</text>`+
  `<text class="vna-sub" x="${x+w-16}" y="${y+36}" text-anchor="end">VNA · 10 MHz – 20 GHz</text>`+pad3+
  `<circle cx="${x+w-82}" cy="${y+71}" r="19" fill="#b7bdc5"/><circle cx="${x+w-82}" cy="${y+70}" r="17.5" fill="url(#vnaKnob)"/><circle cx="${x+w-82}" cy="${y+70}" r="11.5" fill="none" stroke="#9aa1ab" stroke-width=".6" stroke-dasharray="1.4 2"/><circle cx="${x+w-88}" cy="${y+62}" r="2" fill="#8a919b"/>`+
  `<rect x="${x+w-178}" y="${y+h-52}" width="160" height="44" rx="6" fill="#e6e9ed" stroke="#cfd4da"/>`+
  port(ports[0],'PORT 1',used[0])+port(ports[1],'PORT 2',used[1])+`</g>`;
}
/** Dashed reference plane with a tag. */
const plane=(x:number,y1:number,y2:number,label:string,tagY=y2+14)=>
 `<g class="cal-plane"><path class="cal-plane-glow" d="M${x} ${y1}V${y2}"/><path class="cal-plane-line" d="M${x} ${y1}V${y2}"/>`+
 `<g class="cal-plane-tag" transform="translate(${x} ${tagY})"><rect x="${-label.length*6-9}" y="-10.5" width="${label.length*12+18}" height="20" rx="10"/><text y="4" text-anchor="middle">${label}</text></g></g>`;
const badge=(x:number,y:number)=>`<g class="cal-badge" transform="translate(${n(x)} ${n(y)})"><circle r="10"/><path d="M-4.4 .3l2.9 2.9 5.6-6.1"/></g>`;
/** A clickable standard: highlight outline + hit area + artwork + optional badge. */
function group(key:SlotKey,box:[number,number,number,number],art:string,s:DiagramState,title:string,faded=false){
 const [x,y,w,h]=box,done=s.done.has(key);
 return `<g class="cal-std${done?' done':''}${faded&&!done?' faded':''}" data-slot="${key}"><title>${title}</title>`+
  `<rect class="cal-hl" x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/><rect class="cal-hit" x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/>`+
  `<g class="cal-art">${art}</g>${done?badge(x+w-22,y+h/2):''}</g>`;
}
/** Cable from a VNA port down to the left (or right) board edge at height y. */
function portCable(px:number,py:number,endX:number,y:number,gapY:number,right=false){
 const k=right?-1:1,outX=endX-k*48;
 return cable(`M${px} ${py}C${px} ${gapY-8} ${px-k*26} ${gapY} ${px-k*70} ${gapY}L${outX+k*46} ${gapY}C${outX+k*14} ${gapY} ${outX} ${gapY+14} ${outX} ${gapY+46}L${outX} ${y-34}C${outX} ${y-12} ${outX+k*14} ${y} ${endX} ${y}`);
}

// ---------- Layouts ----------
const BX=190,BW=580,LAUNCH=26;
function sol(s:DiagramState){
 const by=226,bh=356,rows:[SlotKey,number][]=[['short',282],['open',354],['load',426],['dut',516]];
 const next=(rows.find(([k])=>!s.done.has(k))??rows[3])[0],ry=rows.find(r=>r[0]===next)![1];
 const P=BX+LAUNCH,sx=BX+300,sub=s.custom?['L(f) L0–L3','C(f) C0–C3','2 × 100 Ω ∥','']:['Γ = −1','Γ = +1','Γ = 0',''];
 let out=board(BX,by,BW,bh,'RF STUDIO · SOL CAL KIT · REV B');
 out+=`<path class="pcb-silk-line" d="M${BX+40} ${by+246}H${BX+BW-40}" />`;
 const art:Record<string,string>={
  short:trace(`M${BX} 282H${sx}`)+shortEnd(sx,282,1),
  open:trace(`M${BX} 354H${sx+8}`)+openEnd(sx+8,354),
  load:trace(`M${BX} 426H${sx}`)+loadEnd(sx,426),
  dut:trace(`M${BX} 516H${sx-23}`)+qfn(sx,516),
 };
 const label:Record<string,[string,string]>={short:['SHORT','J1'],open:['OPEN','J2'],load:['LOAD 50 Ω','J3'],dut:['DUT · U1','J4']};
 for(const [k,y] of rows){
  const a=stitch(BX+72,sx-30,y)+art[k]+sma(BX,y,false,k===next)+silk(BX+40,y-19,label[k][1],8.5,'start','dim')+
   silk(sx+44,y-2,label[k][0],13,'start','pcb-label')+silk(sx+44,y+13,k==='dut'?'量測 → 修正':sub[rows.findIndex(r=>r[0]===k)],9,'start','dim');
  out+=group(k,[BX-112,y-31,BW+104,62],a,s,label[k][0]);
 }
 out+=plane(P,by+10,by+bh-10,'參考面');
 out+=vna(280,14,[560,630],[true,false])+portCable(560,154,BX-101,ry,by-30);
 return out;
}
function solt(s:DiagramState){
 const by=222,bh=444,ys=[260,322,384,446,508,580];
 const keys:SlotKey[]=['short','open','load','thru','dut','isolation'];
 const next=keys.slice(0,5).find(k=>!s.done.has(k))??'dut',ry=ys[keys.indexOf(next)];
 const R=BX+BW,cx=BX+BW/2;
 let out=board(BX,by,BW,bh,'RF STUDIO · SOLT CAL KIT · REV B');
 out+=`<path class="pcb-silk-line" d="M${BX+40} ${by+322}H${R-40}"/>`;
 const both=(y:number,end:(x:number,y:number,dir:1|-1)=>string,gap:number)=>trace(`M${BX} ${y}H${cx-gap}`)+trace(`M${cx+gap} ${y}H${R}`)+end(cx-gap,y,1)+end(cx+gap,y,-1);
 const art:Record<string,(y:number)=>string>={
  short:y=>trace(`M${BX} ${y}H${cx-30}`)+trace(`M${cx+30} ${y}H${R}`)+shortEnd(cx-30,y,1)+shortEnd(cx+30,y,-1),
  open:y=>both(y,(x,yy)=>openEnd(x,yy),26),
  load:y=>both(y,(x,yy)=>loadEnd(x,yy),40),
  thru:y=>trace(`M${BX} ${y}H${R}`),
  dut:y=>trace(`M${BX} ${y}H${cx-23}`)+trace(`M${cx+23} ${y}H${R}`)+qfn(cx,y),
  isolation:y=>both(y,(x,yy)=>loadEnd(x,yy),40),
 };
 const label:Record<string,string>={short:'SHORT',open:'OPEN',load:'LOAD 50 Ω',thru:'THRU',dut:'DUT · U1',isolation:'ISOLATION'};
 keys.forEach((k,i)=>{const y=ys[i];
  const a=stitch(BX+150,cx-70,y,12,15)+stitch(cx+70,R-150,y,12,15)+art[k](y)+sma(BX,y,false,k===next)+sma(R,y,true,k===next)+
   silk(BX+40,y-15,label[k],9.5,'start','pcb-label sm')+silk(R-40,y-15,`J${2*i+1} · J${2*i+2}`,8,'end','dim');
  out+=group(k,[BX-112,y-25,BW+224,50],a,s,label[k],k==='isolation');
 });
 out+=plane(BX+LAUNCH,by+10,by+bh-10,'參考面 1')+plane(R-LAUNCH,by+10,by+bh-10,'參考面 2');
 out+=vna(280,10,[540,620],[true,true])+portCable(540,150,BX-101,ry,by-30)+portCable(620,150,R+101,ry,by-30,true);
 return out;
}
function deembed(s:DiagramState){
 const by=262,bh=200,y=362,R=BX+BW,cx=BX+BW/2,A1=BX+LAUNCH,D1=cx-92,D2=cx+92,B2=R-LAUNCH;
 let out=board(BX,by,BW,bh,'FIXTURE · REV B','');
 const fixture=(mirror:boolean)=>{
  const g=trace(`M${BX} ${y}H${BX+110}L${BX+130} ${y-26}H${BX+190}L${BX+210} ${y}H${D1}`)+stitch(BX+40,BX+96,y,13,14)+stitch(BX+222,D1-10,y,13,14)+
   chip(BX+160,y-26,false,'DC')+pad(BX+240,y+22,12,10)+via(BX+246,y+27,2.4)+silk(BX+40,y-46,mirror?'FIXTURE B':'FIXTURE A',10,'start','pcb-label sm')+
   `<rect class="pcb-silk-box" x="${BX+34}" y="${y-62}" width="${D1-BX-42}" height="118" rx="4"/>`;
  return mirror?`<g transform="translate(${2*cx} 0) scale(-1 1)">${g.replace(/<text[^>]*>[^<]*<\/text>/g,'')}</g>`+silk(R-40,y-46,'FIXTURE B',10,'end','pcb-label sm')+`<text class="pcb-mark" x="${2*cx-BX-160}" y="${y-24}" text-anchor="middle">DC</text>`:g;
 };
 out+=group('fixtureA',[BX-104,y-70,D1-BX+100,134],fixture(false)+sma(BX,y,false,true),s,'夾具 A');
 out+=group('fixtureB',[D2+4,y-70,R-D2+100,134],fixture(true)+sma(R,y,true,true),s,'夾具 B');
 out+=`<g class="pcb-dut">${trace(`M${D1} ${y}H${cx-23}`)+trace(`M${cx+23} ${y}H${D2}`)+qfn(cx,y)+silk(cx,y-34,'DUT · U1',10,'middle','pcb-label sm')}</g>`;
 out+=plane(A1,by+10,by+bh-10,'量測面')+plane(B2,by+10,by+bh-10,'量測面')+plane(D1,by+10,by+bh-10,'DUT 參考面')+plane(D2,by+10,by+bh-10,'DUT 參考面');
 const eq=`<text class="cal-eq" x="${cx}" y="${by+bh+94}" text-anchor="middle">T<tspan dy="3" font-size="9">DUT</tspan><tspan dy="-3"> = T</tspan><tspan dy="3" font-size="9">A</tspan><tspan dy="-3">⁻¹ · T</tspan><tspan dy="3" font-size="9">M</tspan><tspan dy="-3"> · T</tspan><tspan dy="3" font-size="9">B</tspan><tspan dy="-3">⁻¹</tspan></text>`;
 out+=group('dut',[A1-6,by+bh+38,B2-A1+12,70],`<path class="cal-bracket" d="M${A1} ${by+bh+42}v8H${B2}v-8"/><text class="cal-std-name" x="${cx}" y="${by+bh+72}" text-anchor="middle">量測 M（含夾具）</text>${eq}`,s,'量測 M');
 out+=vna(280,14,[540,620],[true,true])+portCable(540,154,BX-101,y,by-34)+portCable(620,154,R+101,y,by-34,true);
 return out;
}

export function schematic(method:Method,s:DiagramState):string{
 const body=method==='sol'?sol(s):method==='solt'?solt(s):deembed(s);
 return `<svg class="cal-svg cal-pcb" viewBox="28 0 ${W-56} ${HEIGHT[method]}" role="img" aria-label="校正示意圖" xmlns="http://www.w3.org/2000/svg">${DEFS}${body}</svg>`;
}
