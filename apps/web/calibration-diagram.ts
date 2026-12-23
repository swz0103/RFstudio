/**
 * Explanatory artwork for the calibration page: a benchtop VNA, test cables and a top view of an RF
 * calibration substrate (grounded CPWG in ENIG, via fences, edge-launch SMA, 0402 parts, silkscreen).
 * Every standard / fixture / DUT is a `.cal-std[data-slot]` group so the page can link it to its upload slot
 * (hover highlight, click to upload, `.done` check badge). Pure string output, no external assets.
 *
 * Reference planes are drawn only where the finished calibration puts them:
 *  - SOL / SOLT: the standards are defined from the SMA-to-board launch, so the plane is the board edge x
 *    on every connector (port 1 left, port 2 right).
 *  - TRL: the solver places the planes at the middle of the thru or at its two ends; the user picks which.
 *  - De-embedding: measurement planes at the connectors, DUT planes exactly at the package pins.
 */
export type Method='sol'|'solt'|'trl'|'deembed';
/** Slot names double as `data-slot` values. TRL lines are line1…line15, line0 is the thru. */
export type SlotKey=string;
export interface DiagramState {
 done:ReadonlySet<SlotKey>;custom:boolean;
 /** TRL only: number of transmission lines beside the thru, reflect standard and output plane of the calibration. */
 trl?:{lines:number;reflect:string;plane:string};
}

const W=960,HEIGHT:Record<Exclude<Method,'trl'>,number>={sol:704,solt:812,deembed:640};
const n=(v:number)=>+v.toFixed(2);
// Grounded-CPWG geometry shared by every line on the board (consistent widths, gap and via fence).
const TW=7,GAP=4.5,VOFF=13,VSTEP=15,VR=2.6;

const DEFS=`<defs>
<linearGradient id="pcbMask" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#17643f"/><stop offset=".55" stop-color="#105335"/><stop offset="1" stop-color="#0b4329"/></linearGradient>
<linearGradient id="pcbPour" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22794e"/><stop offset="1" stop-color="#1a6641"/></linearGradient>
<radialGradient id="pcbSheen" cx=".22" cy="0" r="1"><stop offset="0" stop-color="#fff" stop-opacity=".15"/><stop offset=".45" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="pcbGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbeab0"/><stop offset=".4" stop-color="#e9c66d"/><stop offset=".8" stop-color="#c99b3c"/><stop offset="1" stop-color="#aa7e27"/></linearGradient>
<radialGradient id="pcbGoldR" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fdf0c4"/><stop offset=".55" stop-color="#e1ba5c"/><stop offset="1" stop-color="#a77c26"/></radialGradient>
<radialGradient id="pcbDrill" cx=".6" cy=".65" r=".7"><stop offset="0" stop-color="#3a3f45"/><stop offset=".7" stop-color="#15181b"/><stop offset="1" stop-color="#050607"/></radialGradient>
<radialGradient id="pcbHole" cx=".5" cy=".5" r=".5"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></radialGradient>
<linearGradient id="pcbSteel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfcfd"/><stop offset=".3" stop-color="#dfe3e8"/><stop offset=".62" stop-color="#a3aab4"/><stop offset=".85" stop-color="#cfd4da"/><stop offset="1" stop-color="#8c939d"/></linearGradient>
<linearGradient id="pcbFlange" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#eef0f3"/><stop offset=".5" stop-color="#c2c8cf"/><stop offset="1" stop-color="#9aa1ab"/></linearGradient>
<linearGradient id="pcbNut" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9bfc7"/><stop offset=".18" stop-color="#f3f5f7"/><stop offset=".34" stop-color="#cdd2d8"/><stop offset=".5" stop-color="#9aa1ab"/><stop offset=".66" stop-color="#d8dce1"/><stop offset=".84" stop-color="#eef0f2"/><stop offset="1" stop-color="#868d97"/></linearGradient>
<linearGradient id="pcbBoot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a5566"/><stop offset=".35" stop-color="#2a3340"/><stop offset="1" stop-color="#161b23"/></linearGradient>
<linearGradient id="pcbBootV" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4a5566"/><stop offset=".35" stop-color="#2a3340"/><stop offset="1" stop-color="#161b23"/></linearGradient>
<pattern id="pcbThread" width="2.6" height="20" patternUnits="userSpaceOnUse"><rect width="2.6" height="20" fill="url(#pcbSteel)"/><rect width=".9" height="20" fill="#4b525c" opacity=".35"/></pattern>
<linearGradient id="pcbChip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d4148"/><stop offset="1" stop-color="#1b1d21"/></linearGradient>
<linearGradient id="pcbCap" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfae80"/><stop offset="1" stop-color="#8f6f48"/></linearGradient>
<linearGradient id="pcbQfn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a4f57"/><stop offset=".5" stop-color="#2c3036"/><stop offset="1" stop-color="#1c1f23"/></linearGradient>
<linearGradient id="vnaChassis" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8f9fb"/><stop offset=".55" stop-color="#e8ebef"/><stop offset="1" stop-color="#d4d8de"/></linearGradient>
<linearGradient id="vnaHandle" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5a616b"/><stop offset=".45" stop-color="#3a3f47"/><stop offset="1" stop-color="#262a30"/></linearGradient>
<pattern id="vnaBrush" width="7" height="2" patternUnits="userSpaceOnUse"><rect width="7" height="1" fill="#fff" opacity=".35"/></pattern>
<linearGradient id="vnaBezel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3038"/><stop offset="1" stop-color="#111419"/></linearGradient>
<linearGradient id="vnaScreen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1c2e"/><stop offset="1" stop-color="#0a1320"/></linearGradient>
<linearGradient id="vnaGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".10"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="vnaKey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dde1e6"/></linearGradient>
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
/** Straight CPWG segment (pour clearance, ENIG copper, specular line). */
const trace=(x1:number,x2:number,y:number,w=TW)=>{const a=Math.min(x1,x2),b=Math.max(x1,x2);
 return `<rect class="pcb-gap" x="${n(a)}" y="${n(y-w/2-GAP)}" width="${n(b-a)}" height="${n(w+2*GAP)}"/>`+
  `<rect x="${n(a)}" y="${n(y-w/2)}" width="${n(b-a)}" height="${w}" fill="url(#pcbGold)"/>`+
  `<rect class="pcb-spec" x="${n(a)}" y="${n(y-w/2+1)}" width="${n(b-a)}" height=".9"/>`};
const via=(x:number,y:number,r=VR)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="url(#pcbGoldR)"/><circle cx="${n(x)}" cy="${n(y)}" r="${n(r*.48)}" fill="url(#pcbDrill)"/>`;
/** Stitching-via fence on both sides of a line, evenly spaced over [x1,x2]. */
function fence(x1:number,x2:number,y:number){
 if(x2-x1<4)return '';
 const count=Math.max(1,Math.round((x2-x1)/VSTEP)),step=(x2-x1)/count;let s='';
 for(let i=0;i<=count;i++){const x=x1+i*step;s+=via(x,y-VOFF)+via(x,y+VOFF)}
 return `<g class="pcb-vias">${s}</g>`;
}
/** Isolated signal pad with its clearance ring. */
const pad=(x:number,y:number,w:number,h:number,rx=1.2)=>`<rect class="pcb-pad-gap" x="${n(x-GAP)}" y="${n(y-GAP)}" width="${n(w+2*GAP)}" height="${n(h+2*GAP)}" rx="${rx+2}"/><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${rx}" fill="url(#pcbGold)"/>`;
/** Exposed ground copper bonded to the pour (no clearance), with an optional via field. */
function groundPad(x:number,y:number,w:number,h:number,cols=0,rows=0){
 let v='';for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)v+=via(x+w*(i+.5)/cols,y+h*(j+.5)/rows,2.3);
 return `<rect class="pcb-gnd" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="1.5" fill="url(#pcbGold)"/>${v}`;
}
const silk=(x:number,y:number,t:string,size=10,anchor='start',cls='')=>`<text class="pcb-silk${cls?' '+cls:''}" x="${n(x)}" y="${n(y)}" font-size="${size}" text-anchor="${anchor}">${t}</text>`;
/** Horizontal 0402 chip centred at (cx,cy): resistor (black, marked) or capacitor (tan). */
function chip(cx:number,cy:number,mark:string,cap=false){
 const L=20,Wd=10,t=4.2;
 return `<g filter="url(#partShadow)"><rect x="${n(cx-L/2)}" y="${n(cy-Wd/2)}" width="${L}" height="${Wd}" rx=".8" fill="${cap?'url(#pcbCap)':'url(#pcbChip)'}"/>`+
  `<rect x="${n(cx-L/2)}" y="${n(cy-Wd/2)}" width="${t}" height="${Wd}" rx=".8" fill="url(#pcbSteel)"/><rect x="${n(cx+L/2-t)}" y="${n(cy-Wd/2)}" width="${t}" height="${Wd}" rx=".8" fill="url(#pcbSteel)"/></g>`+
  (cap?'':`<text class="pcb-mark" x="${n(cx)}" y="${n(cy+1.9)}" text-anchor="middle">${mark}</text>`);
}

// ---------- Standards: drawn from the line end x towards +x ----------
type End=(x:number,y:number)=>string;
/** Mirror artwork about x=cx; chip markings are re-placed unmirrored so they stay readable. */
function mirror(cx:number,g:string){
 const marks:string[]=[];
 const body=g.replace(/<text class="pcb-mark" x="([\d.]+)"([^>]*)>([^<]*)<\/text>/g,(_,x,rest,t)=>{marks.push(`<text class="pcb-mark" x="${n(2*cx-+x)}"${rest}>${t}</text>`);return ''});
 return `<g transform="translate(${n(2*cx)} 0) scale(-1 1)">${body}</g>${marks.join('')}`;
}
/** SHORT: the line runs straight into ground copper tied to the pour by a via field. */
const shortEnd:End=(x,y)=>groundPad(x,y-VOFF-4,24,2*VOFF+8,3,3);
/** OPEN: the line stops in a rounded end with its clearance. */
const openEnd:End=(x,y)=>`<circle class="pcb-gap" cx="${n(x)}" cy="${n(y)}" r="${TW/2+GAP}"/><circle cx="${n(x)}" cy="${n(y)}" r="${TW/2}" fill="url(#pcbGold)"/>`;
/** LOAD: line → end pad → 49.9 Ω chip → ground copper with vias. */
const loadEnd:End=(x,y)=>pad(x,y-5,10,10)+groundPad(x+22,y-VOFF-4,20,2*VOFF+8,1,3)+chip(x+16,y,'49R9');
/** Where the via fence stops before each end (x offset back from the line end). */
const FENCE_BACK={short:6,open:12,load:10};

/** QFN-20 land pattern + package. Signal pins: middle left/right; supply: middle top. */
function qfn(cx:number,cy:number){
 const s=34,p=5,pitch=5.2,len=5;let lands='',pins='';
 for(let i=0;i<p;i++){const o=(i-(p-1)/2)*pitch;
  lands+=`<rect x="${n(cx+o-1.6)}" y="${n(cy-s/2-len-1.5)}" width="3.2" height="${len+3}" fill="url(#pcbGold)"/><rect x="${n(cx+o-1.6)}" y="${n(cy+s/2-1.5)}" width="3.2" height="${len+3}" fill="url(#pcbGold)"/>`+
   `<rect x="${n(cx-s/2-len-1.5)}" y="${n(cy+o-1.6)}" width="${len+3}" height="3.2" fill="url(#pcbGold)"/><rect x="${n(cx+s/2-1.5)}" y="${n(cy+o-1.6)}" width="${len+3}" height="3.2" fill="url(#pcbGold)"/>`;
  pins+=`<rect x="${n(cx+o-1.1)}" y="${n(cy-s/2-.8)}" width="2.2" height="2" fill="url(#pcbSteel)"/><rect x="${n(cx+o-1.1)}" y="${n(cy+s/2-1.2)}" width="2.2" height="2" fill="url(#pcbSteel)"/>`+
   `<rect x="${n(cx-s/2-.8)}" y="${n(cy+o-1.1)}" width="2" height="2.2" fill="url(#pcbSteel)"/><rect x="${n(cx+s/2-1.2)}" y="${n(cy+o-1.1)}" width="2" height="2.2" fill="url(#pcbSteel)"/>`;}
 // Exposed paddle (ground) peeks out around the body; ground vias ring the package.
 let ring='';for(const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]])ring+=via(cx+dx*(s/2+11),cy+dy*(s/2+11),2.3);
 for(const d of [-1,1])ring+=via(cx+d*(s/2+11),cy-12,2.3)+via(cx+d*(s/2+11),cy+12,2.3);
 return `<rect class="pcb-pad-gap" x="${n(cx-s/2-len-4)}" y="${n(cy-s/2-len-4)}" width="${n(s+2*len+8)}" height="${n(s+2*len+8)}" rx="3"/>${lands}`+
  `<rect x="${n(cx-s/2+3)}" y="${n(cy-s/2+3)}" width="${s-6}" height="${s-6}" fill="url(#pcbGold)"/>${ring}`+
  `<g filter="url(#partShadow)"><rect x="${n(cx-s/2)}" y="${n(cy-s/2)}" width="${s}" height="${s}" rx="2" fill="url(#pcbQfn)"/></g>${pins}`+
  `<circle cx="${n(cx-s/2+5)}" cy="${n(cy-s/2+5)}" r="1.7" fill="#5b616a"/><text class="pcb-chiptext" x="${cx}" y="${n(cy+3)}" text-anchor="middle">LNA</text>`;
}
const PIN=17+6.5; // QFN centre → outer edge of a side land (where a line meets the pin)
/** Amplifier: QFN with DC-block caps on in/out, supply line decoupled to ground. outX undefined → 50 Ω termination. */
function amp(cx:number,y:number,inX:number,outX?:number){
 const pinL=cx-PIN,pinR=cx+PIN;
 let g=qfn(cx,y)+trace(inX,pinL,y)+chip((inX+pinL)/2+30,y,'',true);
 g+=outX!==undefined?trace(pinR,outX,y)+chip((pinR+outX)/2-30,y,'',true)
  :trace(pinR,pinR+10,y)+pad(pinR+10,y-5,10,10)+groundPad(pinR+32,y-VOFF-4,20,2*VOFF+8,1,3)+chip(pinR+26,y,'49R9');
 // supply: top middle pin → line up → pad → decoupling cap → ground copper with vias
 const top=y-PIN,vy=y-70;
 g+=`<rect class="pcb-gap" x="${n(cx-2.5-GAP)}" y="${n(vy+5)}" width="${n(5+2*GAP)}" height="${n(top-vy-5-1)}"/><rect x="${n(cx-2.5)}" y="${n(vy+5)}" width="5" height="${n(top-vy-5+2)}" fill="url(#pcbGold)"/>`+
  pad(cx-5,vy-5,15,10)+groundPad(cx+22,vy-8,16,16,1,2)+chip(cx+16,vy,'',true)+silk(cx-12,vy+3.5,'VCC',8,'end','dim');
 return g;
}
/** Edge-launch SMA clamped on the board edge x0, body pointing left (mirrored for the right edge). */
function sma(x0:number,y:number,isMirror=false,mated=false){
 const g=groundPad(x0,y-21,20,9)+groundPad(x0,y+12,20,9)+
 `<g filter="url(#partShadow)">
<rect x="${x0-7}" y="${y-22}" width="9" height="44" rx="1.6" fill="url(#pcbFlange)"/>
<rect x="${x0+1}" y="${y-20}" width="15" height="7" rx="1" fill="url(#pcbFlange)"/><rect x="${x0+1}" y="${y+13}" width="15" height="7" rx="1" fill="url(#pcbFlange)"/>
<rect x="${x0-31}" y="${y-9.5}" width="25" height="19" rx="1.5" fill="url(#pcbSteel)"/>
<rect x="${x0-53}" y="${y-7.6}" width="23" height="15.2" rx="1" fill="url(#pcbThread)"/>
${mated?`<rect x="${x0-79}" y="${y-11.5}" width="28" height="23" rx="2" fill="url(#pcbNut)"/><path d="M${x0-79} ${y-4}h28M${x0-79} ${y+4}h28" stroke="#6f7680" stroke-width=".5" opacity=".6"/><rect x="${x0-99}" y="${y-6.5}" width="21" height="13" rx="1.5" fill="url(#pcbSteel)"/><path d="M${x0-99} ${y-6}L${x0-PLUG_END} ${y-4.6}V${y+4.6}L${x0-99} ${y+6}z" fill="url(#pcbBoot)"/>`
 :`<rect x="${x0-58}" y="${y-8.4}" width="6" height="16.8" rx="1.6" fill="#c7302e"/><rect x="${x0-58}" y="${y-8.4}" width="6" height="5" rx="1.6" fill="#fff" opacity=".25"/>`}
</g>
<rect x="${x0-2}" y="${y-1.2}" width="12" height="2.4" rx="1.1" fill="url(#pcbGold)" stroke="#9a7424" stroke-width=".4"/>`;
 return isMirror?mirror(x0,g):g;
}
const PLUG_END=121;
function cable(d:string){
 return `<g class="pcb-cable"><path d="${d}" stroke="#0b1520" stroke-width="11" opacity=".2" filter="url(#cableShadow)" transform="translate(4 7)"/>`+
  `<path d="${d}" stroke="#1b2532" stroke-width="10.5"/><path d="${d}" stroke="#2e3b4f" stroke-width="8"/>`+
  `<path d="${d}" stroke="#6e84a3" stroke-width="2.6" opacity=".5" transform="translate(-.6 -1.8)"/><path d="${d}" stroke="#c9d6e8" stroke-width=".9" opacity=".5" transform="translate(-.9 -2.6)"/></g>`;
}
/** Dressed cable: straight down from the port boot, across above the board, down beside it, straight into the plug. */
function portCable(px:number,py:number,endX:number,y:number,gapY:number,right=false,lane?:number){
 const k=right?-1:1,outX=lane??endX-k*44,r=22;
 return cable(`M${px} ${py}V${gapY-r}Q${px} ${gapY} ${px-k*r} ${gapY}H${outX+k*r}Q${outX} ${gapY} ${outX} ${gapY+r}V${y-r}Q${outX} ${y} ${outX+k*r} ${y}H${endX}`);
}
function board(x:number,y:number,w:number,h:number,title:string,spec='GCPWG 50 Ω · RO4350B 0.254 mm · ENIG'){
 const holes=[[x+18,y+18],[x+w-18,y+18],[x+18,y+h-18],[x+w-18,y+h-18]].map(([a,b])=>`<circle cx="${a}" cy="${b}" r="12" class="pcb-pad-gap"/><circle cx="${a}" cy="${b}" r="10" fill="url(#pcbGoldR)"/><circle cx="${a}" cy="${b}" r="6" fill="#f4f1e8"/><circle cx="${a}" cy="${b}" r="6" fill="url(#pcbHole)"/>`).join('');
 const fid=(a:number,b:number)=>`<circle cx="${a}" cy="${b}" r="6.5" class="pcb-pad-gap"/><circle cx="${a}" cy="${b}" r="2.6" fill="url(#pcbGoldR)"/>`;
 return `<g filter="url(#pcbShadow)"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#cdb57a"/></g>`+
  `<rect x="${x+1.6}" y="${y+1.6}" width="${w-3.2}" height="${h-3.2}" rx="9" fill="url(#pcbMask)"/>`+
  `<rect x="${x+1.6}" y="${y+6}" width="${w-3.2}" height="${h-12}" rx="4" fill="url(#pcbPour)" opacity=".8"/>`+
  `<rect x="${x+1.6}" y="${y+1.6}" width="${w-3.2}" height="${h-3.2}" rx="9" fill="#fff" filter="url(#pcbNoise)"/>`+
  `<rect x="${x+1.6}" y="${y+1.6}" width="${w-3.2}" height="${h-3.2}" rx="9" fill="url(#pcbSheen)"/>`+
  `<rect x="${x+1.6}" y="${y+1.6}" width="${w-3.2}" height="${h-3.2}" rx="9" fill="none" stroke="#fff" stroke-opacity=".12"/>`+
  holes+fid(x+w-46,y+h-18)+fid(x+46,y+h-18)+
  silk(x+w-62,y+h-14.5,title,9,'end','pcb-title')+(spec?silk(x+62,y+h-14.5,spec,7.5,'start','dim'):'');
}

// ---------- Benchtop VNA (front view, generic, no branding) ----------
const VW=480,VH=192;
function vna(x:number,y:number,used:[boolean,boolean]){
 const w=VW,h=VH,sx=x+18,sy=y+16,sw=286,sh=h-32,bayX=x+318,bayY=y+118,py=y+h-36;
 const px1=x+356,px2=x+438;
 // touchscreen content
 const gx=sx+24,gy=sy+22,gw=sw-24-58,gh=sh-22-18;
 let grid='',lab='';for(let i=0;i<=10;i++)grid+=`M${n(gx+i*gw/10)} ${gy}V${n(gy+gh)}`;
 for(let j=0;j<=6;j++){grid+=`M${gx} ${n(gy+j*gh/6)}H${n(gx+gw)}`;lab+=`<text class="vna-axis" x="${gx-3}" y="${n(gy+j*gh/6+2.3)}" text-anchor="end">${j===0?'0':'−'+j*10}</text>`}
 const curve=(fn:(t:number)=>number)=>{let d='';for(let i=0;i<=90;i++){const t=i/90;d+=(i?'L':'M')+n(gx+t*gw)+' '+n(gy+fn(t)*gh)}return d};
 const f11=(t:number)=>.2+.06*Math.sin(t*9)+(Math.abs(t-.52)<.1?.46*Math.cos((t-.52)/.1*Math.PI/2)**2:0);
 const s11=curve(f11),s21=curve(t=>.06+.015*Math.sin(t*14)+(t>.8?(t-.8)**2*2.2:0));
 const mx=gx+.52*gw,my=gy+f11(.52)*gh;
 const menu=['Cal','Meas','Format','Marker','Sweep','Save'].map((t,i)=>`<rect x="${sx+sw-52}" y="${n(sy+22+i*21)}" width="46" height="17" rx="3" class="vna-soft${i===0?' on':''}"/><text class="vna-softt${i===0?' on':''}" x="${sx+sw-29}" y="${n(sy+33.4+i*21)}" text-anchor="middle">${t}</text>`).join('');
 const screen=`<rect x="${sx-6}" y="${sy-6}" width="${sw+12}" height="${sh+12}" rx="6" fill="url(#vnaBezel)"/><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="2" fill="url(#vnaScreen)"/>`+
  `<rect x="${sx}" y="${sy}" width="${sw}" height="15" fill="#16283f"/>`+
  `<circle cx="${sx+8}" cy="${sy+7.5}" r="2.4" fill="#ffd24d"/><text class="vna-hud" x="${sx+14}" y="${sy+10.2}">S11 LogM 10 dB/</text>`+
  `<circle cx="${sx+86}" cy="${sy+7.5}" r="2.4" fill="#5fd0ff"/><text class="vna-hud" x="${sx+92}" y="${sy+10.2}">S21 LogM 10 dB/</text>`+
  `<text class="vna-hud ok" x="${sx+sw-6}" y="${sy+10.2}" text-anchor="end">● Cor</text>`+
  `<path d="${grid}" class="vna-grid"/>${lab}`+
  `<path d="${s21}" fill="none" stroke="#5fd0ff" stroke-width="1.2" stroke-linejoin="round"/><path d="${s11}" fill="none" stroke="#ffd24d" stroke-width="1.3" stroke-linejoin="round"/>`+
  `<path d="M${n(mx)} ${n(my-2)}l-3.4 -6h6.8z" fill="#ffd24d"/><text class="vna-hud y" x="${n(mx)}" y="${n(my-10)}" text-anchor="middle">1</text>`+
  `<rect x="${n(gx+gw-78)}" y="${gy+4}" width="74" height="22" rx="2" class="vna-readout"/>`+
  `<text class="vna-hud y" x="${n(gx+gw-74)}" y="${gy+13}">M1 5.200 GHz</text><text class="vna-hud" x="${n(gx+gw-8)}" y="${gy+22.5}" text-anchor="end">−18.42 dB</text>`+
  `<text class="vna-axis" x="${gx}" y="${sy+sh-5}">Start 10 MHz</text><text class="vna-axis" x="${n(gx+gw)}" y="${sy+sh-5}" text-anchor="end">Stop 20 GHz</text>`+
  menu+`<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="2" fill="url(#vnaGlass)"/>`;
 const keyLabels=['Freq','Span','Power','Avg','BW','Trig','Cal','Mkr','Preset'];
 const keys=keyLabels.map((t,i)=>{const kx=x+322+(i%3)*33,ky=y+30+Math.floor(i/3)*21;return `<rect x="${kx}" y="${ky}" width="29" height="16" rx="3" fill="url(#vnaKey)" class="vna-hard${t==='Cal'?' cal':''}"/><text class="vna-keyt${t==='Cal'?' cal':''}" x="${n(kx+14.5)}" y="${n(ky+10.6)}" text-anchor="middle">${t}</text>`}).join('');
 const kx=x+w-34,ky=y+60;
 const knurl=(cx:number,cy:number,r1:number,r2:number,m:number)=>`<path class="vna-knurl" d="${Array.from({length:m},(_,i)=>{const a=i*2*Math.PI/m;return `M${n(cx+r1*Math.cos(a))} ${n(cy+r1*Math.sin(a))}L${n(cx+r2*Math.cos(a))} ${n(cy+r2*Math.sin(a))}`}).join('')}"/>`;
 const knob=`<circle cx="${kx}" cy="${ky+1}" r="21" fill="#aab1ba"/><circle cx="${kx}" cy="${ky}" r="19.5" fill="url(#vnaKnob)"/>${knurl(kx,ky,16.5,19,28)}<circle cx="${kx}" cy="${ky}" r="12" fill="url(#vnaKnob)" opacity=".7"/><circle cx="${kx-5}" cy="${ky-7}" r="2" fill="#8a919b"/>`;
 const power=`<g transform="translate(${x+w-34} ${y+101})"><circle r="9" fill="url(#vnaKey)" stroke="#aeb5bf" stroke-width=".8"/><path d="M0 -4.6V-.8M-3.1 -3.1a4.4 4.4 0 1 0 6.2 0" fill="none" stroke="#2e9d5b" stroke-width="1.4" stroke-linecap="round"/></g>`;
 const port=(cx:number,label:string,on:boolean)=>`<text class="vna-label" x="${cx-4}" y="${bayY+14}" text-anchor="middle">${label}</text>`+
  `<circle cx="${cx+24}" cy="${bayY+11}" r="2.4" class="vna-led${on?' on':''}"/>`+
  `<circle cx="${cx}" cy="${py}" r="16" fill="#b4bac2"/><circle cx="${cx}" cy="${py}" r="14.5" fill="url(#vnaPort)"/>${knurl(cx,py,11.6,14,32)}`+
  `<circle cx="${cx}" cy="${py}" r="9" fill="url(#pcbSteel)" stroke="#8c939d" stroke-width=".6"/><circle cx="${cx}" cy="${py}" r="5.2" fill="#eef0ea"/><circle cx="${cx}" cy="${py}" r="1.9" fill="url(#pcbGoldR)"/>`+
  (on?`<path d="M${cx-6.5} ${py+13}L${cx-5} ${py+34}H${cx+5}L${cx+6.5} ${py+13}z" fill="url(#pcbBootV)"/>`:'');
 return `<g class="cal-vna"><g filter="url(#vnaShadow)"><rect x="${x-11}" y="${y+18}" width="17" height="${h-36}" rx="5" fill="url(#vnaHandle)"/><rect x="${x+w-6}" y="${y+18}" width="17" height="${h-36}" rx="5" fill="url(#vnaHandle)"/>`+
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="url(#vnaChassis)"/></g>`+
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="url(#vnaBrush)" opacity=".6"/><rect x="${x+.5}" y="${y+.5}" width="${w-1}" height="${h-1}" rx="7.5" fill="none" stroke="#c2c7ce"/>`+
  `<path d="M${x+10} ${y+1.4}H${x+w-10}" stroke="#fff" stroke-width="1.4"/>`+
  screen+`<text class="vna-model" x="${x+322}" y="${y+21}">2-PORT VNA · 10 MHz – 20 GHz</text>`+keys+knob+power+
  `<rect x="${bayX}" y="${bayY}" width="${w-318-12}" height="${h-bayY+y-8}" rx="5" class="vna-portbay"/>`+
  port(px1,'PORT 1',used[0])+port(px2,'PORT 2',used[1])+`</g>`;
}
const VNA_X=240,VNA_Y=6;
const PORT_Y=VNA_Y+VH-36+34,PORT1X=VNA_X+356,PORT2X=VNA_X+438;

/** Calibrated reference plane: short marker crossing the line exactly at x. */
const planeMark=(x:number,y:number,half=25)=>`<g class="cal-plane"><path class="cal-plane-glow" d="M${n(x)} ${y-half}V${y+half}"/><path class="cal-plane-line" d="M${n(x)} ${y-half}V${y+half}"/></g>`;
/** Label pill above the board with a stem pointing down to x. */
function planeTag(x:number,y:number,label:string,anchor:'start'|'middle'|'end'='middle'){
 const w=[...label].reduce((a,c)=>a+(c.charCodeAt(0)>255?11:6.4),0)+18,left=anchor==='middle'?-w/2:anchor==='start'?-10:-w+10;
 return `<g class="cal-plane-tag" transform="translate(${n(x)} ${n(y)})"><path class="cal-plane-stem" d="M0 2V12"/><rect x="${n(left)}" y="-18" width="${n(w)}" height="20" rx="10"/><text x="${n(left+w/2)}" y="-4" text-anchor="middle">${label}</text></g>`;
}
const caption=(x:number,y:number,t:string)=>`<text class="cal-caption" x="${x}" y="${y}" text-anchor="middle">${t}</text>`;
const badge=(x:number,y:number)=>`<g class="cal-badge" transform="translate(${n(x)} ${n(y)})"><circle r="10"/><path d="M-4.4 .3l2.9 2.9 5.6-6.1"/></g>`;
/** Clickable standard: highlight outline + hit area + artwork + optional check badge. */
function group(key:SlotKey,box:[number,number,number,number],art:string,s:DiagramState,title:string,badgeAt:[number,number]){
 const [x,y,w,h]=box,done=s.done.has(key);
 return `<g class="cal-std${done?' done':''}" data-slot="${key}"><title>${title}</title>`+
  `<rect class="cal-hl" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="9"/><rect class="cal-hit" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="9"/>`+
  `<g class="cal-art">${art}</g>${done?badge(badgeAt[0],badgeAt[1]):''}</g>`;
}

// ---------- Layouts ----------
const BX=230,BW=500,R=BX+BW,CX=BX+BW/2,LAUNCH=26,BY=272;
const GAP_Y=BY-40; // cable run between the VNA and the board
function sol(s:DiagramState){
 const by=BY,bh=392,keys:SlotKey[]=['short','open','load','dut'],ys=[by+64,by+136,by+208,by+324];
 const next=keys.find(k=>!s.done.has(k))??'dut',ry=ys[keys.indexOf(next)];
 const ex=BX+290,labX=BX+372;
 const sub=s.custom?['L(f) = L0…L3','C(f) = C0…C3','49.9 Ω']:['Γ = −1','Γ = +1','Γ = 0'];
 let out=board(BX,by,BW,bh,'SOL CAL KIT · REV D');
 const ampX=ex-30;
 const art:Record<string,(y:number)=>string>={
  short:y=>trace(BX,ex,y)+fence(BX+LAUNCH,ex-FENCE_BACK.short,y)+shortEnd(ex,y),
  open:y=>trace(BX,ex,y)+fence(BX+LAUNCH,ex-FENCE_BACK.open,y)+openEnd(ex,y),
  load:y=>trace(BX,ex,y)+fence(BX+LAUNCH,ex-FENCE_BACK.load,y)+loadEnd(ex,y),
  dut:y=>fence(BX+LAUNCH,ampX-PIN-16,y)+amp(ampX,y,BX),
 };
 const label:Record<string,string>={short:'SHORT',open:'OPEN',load:'LOAD',dut:'DUT'};
 keys.forEach((k,i)=>{const y=ys[i],dut=k==='dut';
  const a=art[k](y)+sma(BX,y,false,k===next)+silk(BX+36,y-23,`J${i+1}`,8,'start','dim')+
   silk(labX,y-1,label[k],13,'start','pcb-label')+silk(labX,y+14,dut?'量測 → 修正':sub[i],9,'start','dim');
  out+=group(k,dut?[BX-PLUG_END-6,y-86,BW+PLUG_END+2,116]:[BX-PLUG_END-6,y-30,BW+PLUG_END+2,60],a,s,label[k],[R-28,y]);
 });
 // Plane: standards start at the launch → the board-edge x on every port-1 connector.
 out+=ys.map(y=>planeMark(BX,y)).join('')+planeTag(BX,by-6,'參考面','middle');
 out+=caption(CX,by+bh+30,'校正完成後的參考面 ＝ SMA 接頭與 PCB 走線交界（標準件定義起點）');
 out+=vna(VNA_X,VNA_Y,[true,false])+portCable(PORT1X,PORT_Y,BX-PLUG_END,ry,GAP_Y);
 return out;
}
function solt(s:DiagramState){
 const by=BY,bh=496,ys=[0,62,124,186,296,370].map(d=>by+62+d);
 const keys:SlotKey[]=['short','open','load','thru','dut','isolation'];
 const next=keys.slice(0,5).find(k=>!s.done.has(k))??'dut',ry=ys[keys.indexOf(next)];
 let out=board(BX,by,BW,bh,'SOLT CAL KIT · REV D');
 // Each side: line from the connector to the standard, fenced over its whole length; right side mirrored.
 const pair=(y:number,end:End,stop:number,back:number)=>{const e=CX-stop,side=trace(BX,e,y)+fence(BX+LAUNCH,e-back,y)+end(e,y);return side+mirror(CX,side)};
 const art:Record<SlotKey,(y:number)=>string>={
  short:y=>pair(y,shortEnd,36,FENCE_BACK.short),
  open:y=>pair(y,openEnd,22,FENCE_BACK.open),
  load:y=>pair(y,loadEnd,52,FENCE_BACK.load),
  thru:y=>trace(BX,R,y)+fence(BX+LAUNCH,R-LAUNCH,y),
  dut:y=>fence(BX+LAUNCH,CX-PIN-16,y)+fence(CX+PIN+16,R-LAUNCH,y)+amp(CX,y,BX,R),
  isolation:y=>pair(y,loadEnd,52,FENCE_BACK.load),
  fixtureA:()=>'',fixtureB:()=>'',
 };
 const label:Record<string,string>={short:'SHORT',open:'OPEN',load:'LOAD',thru:'THRU',dut:'DUT',isolation:'ISOLATION · OPT'};
 keys.forEach((k,i)=>{const y=ys[i],dut=k==='dut';
  const a=art[k](y)+sma(BX,y,false,k===next)+sma(R,y,true,k===next)+
   silk(BX+36,y-23,label[k],8.5,'start','pcb-label sm')+silk(R-36,y-23,`J${2*i+1} · J${2*i+2}`,8,'end','dim');
  out+=group(k,dut?[BX-PLUG_END-6,y-86,BW+2*PLUG_END+12,114]:[BX-PLUG_END-6,y-29,BW+2*PLUG_END+12,58],a,s,label[k],dut?[CX+70,y-28]:[CX,y-20]);
 });
 out+=ys.map(y=>planeMark(BX,y)+planeMark(R,y)).join('');
 out+=planeTag(BX,by-6,'參考面 1','middle')+planeTag(R,by-6,'參考面 2','middle');
 out+=caption(CX,by+bh+30,'校正完成後的參考面 ＝ 埠 1、埠 2 的 SMA 接頭與 PCB 走線交界');
 out+=vna(VNA_X,VNA_Y,[true,true])+portCable(PORT1X,PORT_Y,BX-PLUG_END,ry,GAP_Y)+portCable(PORT2X,PORT_Y,R+PLUG_END,ry,GAP_Y,true);
 return out;
}
function deembed(s:DiagramState){
 const by=BY,bh=200,y=by+bh/2,pinL=CX-PIN,pinR=CX+PIN; // DUT planes: outer edge of the side lands
 let out=board(BX,by,BW,bh,'TEST FIXTURE · REV D','');
 out+=`<g class="pcb-dut">${qfn(CX,y)}${silk(CX,y-38,'DUT',9.5,'middle','pcb-label sm')}</g>`;
 const fixA=trace(BX,BX+80,y)+trace(BX+80,BX+130,y,11)+trace(BX+130,pinL,y)+fence(BX+LAUNCH,pinL-18,y)+chip(BX+170,y,'',true)+
  `<rect class="pcb-silk-box" x="${BX+22}" y="${y-48}" width="${n(pinL-BX-30)}" height="96" rx="4"/>`;
 out+=group('fixtureA',[BX-PLUG_END-6,y-58,pinL-BX+PLUG_END+4,116],fixA+silk(BX+30,y-33,'FIXTURE A',9,'start','pcb-label sm')+sma(BX,y,false,true),s,'夾具 A',[pinL-26,y-34]);
 out+=group('fixtureB',[pinR+2,y-58,R-pinR+PLUG_END+4,116],mirror(CX,fixA)+silk(R-30,y-33,'FIXTURE B',9,'end','pcb-label sm')+sma(R,y,true,true),s,'夾具 B',[pinR+26,y-34]);
 out+=planeMark(BX,y)+planeMark(R,y)+planeMark(pinL,y,20)+planeMark(pinR,y,20);
 out+=planeTag(BX,by-6,'量測面 1','middle')+planeTag(R,by-6,'量測面 2','middle')+planeTag(pinL,by-6,'DUT 參考面','end')+planeTag(pinR,by-6,'DUT 參考面','start');
 out+=`<path class="cal-plane-guide" d="M${n(pinL)} ${by+bh+3}V${by+bh+22}M${n(pinR)} ${by+bh+3}V${by+bh+22}M${BX} ${by+bh+3}V${by+bh+22}M${R} ${by+bh+3}V${by+bh+22}"/>`;
 // Brackets aligned with the planes: A = connector→DUT pin, B = DUT pin→connector, M spans both connectors.
 const yb=by+bh+22;
 out+=`<path class="cal-bracket" d="M${BX} ${yb}v6H${n(pinL)}v-6M${n(pinR)} ${yb}v6H${R}v-6"/>`+
  `<text class="cal-brlabel" x="${n((BX+pinL)/2)}" y="${yb+22}" text-anchor="middle">T<tspan dy="3" font-size="9">A</tspan></text><text class="cal-brlabel" x="${n((pinR+R)/2)}" y="${yb+22}" text-anchor="middle">T<tspan dy="3" font-size="9">B</tspan></text>`;
 const eq=`<text class="cal-eq" x="${CX}" y="${yb+92}" text-anchor="middle">T<tspan dy="3" font-size="9">DUT</tspan><tspan dy="-3"> = T</tspan><tspan dy="3" font-size="9">A</tspan><tspan dy="-3">⁻¹ · T</tspan><tspan dy="3" font-size="9">M</tspan><tspan dy="-3"> · T</tspan><tspan dy="3" font-size="9">B</tspan><tspan dy="-3">⁻¹</tspan></text>`;
 out+=group('dut',[BX-8,yb+32,BW+16,72],`<path class="cal-bracket" d="M${BX} ${yb+38}v6H${R}v-6"/><text class="cal-std-name" x="${CX}" y="${yb+68}" text-anchor="middle">量測 M（含夾具）</text>${eq}`,s,'量測 M',[R-10,yb+62]);
 out+=caption(CX,yb+126,'去嵌入後的參考面 ＝ DUT 接腳（已移除夾具 A、B）');
 out+=vna(VNA_X,VNA_Y,[true,true])+portCable(PORT1X,PORT_Y,BX-PLUG_END,y,GAP_Y)+portCable(PORT2X,PORT_Y,R+PLUG_END,y,GAP_Y,true);
 return out;
}

/** One separate board per standard: TRL lines differ in length, so each has its own right edge. */
function coupon(x:number,y:number,w:number,h:number){
 const box=(e:number,ry:number,rest:string)=>`<rect x="${n(x+e)}" y="${n(y+ry)}" width="${n(w-2*e)}" height="${n(h-2*ry)}" ${rest}/>`;
 return `<g filter="url(#pcbShadow)">${box(0,0,'rx="6" fill="#cdb57a"')}</g>`+box(1.6,1.6,'rx="5" fill="url(#pcbMask)"')+box(1.6,4,'rx="3" fill="url(#pcbPour)" opacity=".8"')+
  box(1.6,1.6,'rx="5" fill="#fff" filter="url(#pcbNoise)"')+box(1.6,1.6,'rx="5" fill="url(#pcbSheen)"');
}
const TRL_LAUNCH=112,TRL_THRU=64,TRL_SHOWN=4;
/** Rows shown for the lines: the thru, then up to three lines, the longest always last. */
export const trlRows=(lines:number)=>{const all=Array.from({length:lines+1},(_,i)=>i);return lines<TRL_SHOWN?all:[0,1,2,lines]};
function trl(s:DiagramState){
 const o=s.trl??{lines:1,reflect:'short',plane:'thru-ends'},rows=trlRows(o.lines),PITCH=88,H=62,x0=BX;
 // Distance from each connector to its plane: at the end of the launch, or half a thru further.
 const at=TRL_LAUNCH+(o.plane==='thru-midpoint'?TRL_THRU/2:0),mid=TRL_LAUNCH+TRL_THRU/2;
 let out='',y=BY+34;
 const next=[...rows.map(i=>'line'+i),'r1','dut'].find(k=>!s.done.has(k))??'dut';let ry=y,rEnd=x0+2*mid,widest=rEnd;
 const row=(key:string,w:number,art:string,label:string,title:string,h=H,up=H/2)=>{
  const xr=x0+w,mated=key===next;widest=Math.max(widest,xr);if(mated){ry=y;rEnd=xr;}
  out+=group(key,[x0-PLUG_END-6,y-up-3,w+2*PLUG_END+12,h+6],coupon(x0,y-up,w,h)+art+sma(x0,y,false,mated)+sma(xr,y,true,mated)+silk(x0+26,y-19,label,8.5,'start','pcb-label sm'),s,title,[xr-26,y-up+2]);
  out+=planeMark(x0+at,y,24)+(at===mid&&key==='line0'?'':planeMark(xr-at,y,24));
 };
 const extra=(k:number)=>rows.length>2?46+(k-1)*54:104;
 rows.forEach((i,k)=>{
  const w=2*TRL_LAUNCH+TRL_THRU+(k?extra(k):0);
  row('line'+i,w,trace(x0,x0+w,y)+fence(x0+LAUNCH,x0+w-LAUNCH,y),i?(o.lines>1?'LINE '+i:'LINE'):'THRU',i?'傳輸線'+(o.lines>1?' '+i:''):'直通');y+=PITCH;
 });
 // Reflect: the same standard on both ports, its reference at the middle of the thru.
 const cut=x0+mid,half=trace(x0,cut,y)+fence(x0+LAUNCH,cut-(o.reflect==='open'?FENCE_BACK.open:FENCE_BACK.short),y)+(o.reflect==='open'?openEnd:shortEnd)(cut,y);
 const refW=2*mid+(o.reflect==='open'?26:44);
 row('r1',refW,half+mirror(x0+refW/2,half),o.reflect==='open'?'OPEN':'SHORT','反射');y+=PITCH+44;
 const dw=2*(at+PIN),cx=x0+dw/2;
 row('dut',dw,fence(x0+LAUNCH,cx-PIN-16,y)+fence(cx+PIN+16,x0+dw-LAUNCH,y)+amp(cx,y,x0,x0+dw),'DUT','待測件',122,90);
 const split=at===mid,tag=BY-6;
 out+=split?planeTag(x0+mid,tag,'參考面 1 ＝ 2（直通中點）'):planeTag(x0+at,tag,'參考面 1','end')+planeTag(x0+at+TRL_THRU,tag,'參考面 2','start');
 const foot=y+62;
 out+=caption(CX,foot,split?'校正完成後的參考面 ＝ 直通線的中點':'校正完成後的參考面 ＝ 直通線的兩端');
 out+=vna(VNA_X,VNA_Y,[true,true])+portCable(PORT1X,PORT_Y,x0-PLUG_END,ry,GAP_Y-14)+portCable(PORT2X,PORT_Y,rEnd+PLUG_END,ry,GAP_Y-14,true,Math.max(widest+PLUG_END+44,PORT2X+70));
 return {out,height:foot+22};
}

export function schematic(method:Method,s:DiagramState):string{
 const long=method==='trl'?trl(s):undefined;
 const body=long?.out??(method==='sol'?sol(s):method==='solt'?solt(s):deembed(s)),height=long?.height??HEIGHT[method as Exclude<Method,'trl'>];
 return `<svg class="cal-svg cal-pcb" viewBox="40 0 ${W-80} ${n(height)}" role="img" aria-label="校正示意圖" xmlns="http://www.w3.org/2000/svg">${DEFS}${body}</svg>`;
}
