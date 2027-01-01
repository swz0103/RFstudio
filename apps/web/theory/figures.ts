/* Line drawings of the chapters, as SVG text. Grey boxes are what the calibration takes off, green is what it is about. */
const A='#17774f',G='#6c7276',INK='#232323',BOX='#e6eae8';
const tx=(x:number,y:number,s:string,more='')=>`<text x="${x}" y="${y}" ${more}>${s}</text>`,BOLD=`fill="${A}" font-weight="640"`,MID='text-anchor="middle"';
const svg=(height:number,...parts:string[])=>`<svg viewBox="0 0 700 ${height}" class="t-fig">${parts.join('')}</svg>`;
const ink=(d:string)=>`<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,green=(d:string)=>`<path d="${d}" fill="none" stroke="${A}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
const box=(x:number,y:number,w:number,h=40)=>`<rect x="${x}" y="${y-h/2}" width="${w}" height="${h}" rx="${h>34?9:7}" fill="${BOX}"/>`,port=(x:number,y:number)=>`<circle cx="${x}" cy="${y}" r="4" fill="${INK}"/>`;
const words=(...t:string[])=>`<g font-size="14" fill="${INK}">${t.join('')}</g>`,math=(x:number,y:number,s:string,more='')=>`<text x="${x}" y="${y}" font-family="KaTeX_Math" font-style="italic" font-size="21" ${MID} fill="${INK}" ${more}>${s}</text>`,greek=(x:number,y:number,s:string,more='')=>`<text x="${x}" y="${y}" font-family="KaTeX_Main" font-size="20" fill="${A}" ${more}>${s}</text>`;
/** The way of a wave, with its head at the end. `to` is the direction in which it arrives, in degrees. */
const wave=(d:string,x:number,y:number,to:number,paint=INK)=>`<path d="${d}" fill="none" stroke="${paint}" stroke-width="1.6" stroke-linecap="round"/><path d="M-8-4.500 0 0-8 4.500" transform="translate(${x} ${y}) rotate(${to})" fill="none" stroke="${paint}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const plates=(x:number,y:number,h=20)=>green(`M${x-8} ${y-h}v${2*h}M${x+8} ${y-h}v${2*h}`);
/** A board of the left part, a length of line and the right part. */
const board=(y:number,name:string,longer:number,mark='')=>`${tx(0,y+5,name,'font-size="14" font-weight="640" fill="'+INK+'"')}${port(130,y)}${ink(`M130 ${y}H148M${228} ${y}H238`)}${box(148,y,80,30)}${longer?green(`M238 ${y}H${238+longer}`):''}${ink(`M${238+longer} ${y}h10M${328+longer} ${y}h18`)}${box(248+longer,y,80,30)}${port(346+longer,y)}${mark?greek(238+longer/2,y-12,mark,MID):''}`;
const bounce=svg(196,ink('M60 92H200M360 92H520'),box(200,92,160,54),green('M520 66v52'),port(60,92),
 wave('M84 72H176C196 72 196 50 176 50H92',84,50,180),wave('M378 70C430 44 470 44 506 66',509,68,32),wave('M506 116C470 142 420 142 384 116',381,113,217),wave('M378 104C400 112 400 124 378 126',373,126,180,G),
 words(tx(36,116,'埠'),tx(280,97,'接頭和走線',MID),tx(536,97,'元件',BOLD)),
 `<g font-size="13.5" fill="${G}">${tx(130,36,'還沒到元件就彈回來',MID)}${tx(442,30,'走到元件',MID)}${tx(446,164,'從元件反射回來',MID)}${tx(330,160,'又彈回去一次',MID)}</g>`);
const chain=svg(150,ink('M40 62H92M608 62h54M220 62H300M400 62h80'),box(92,62,128),box(480,62,128),green('M300 62h42M358 62h42M342 42v40M358 42v40'),port(40,62),port(662,62),
 words(tx(40,92,'左埠',MID),tx(662,92,'右埠',MID),tx(156,104,'左邊的接頭和走線',MID),tx(350,110,'元件',MID+' '+BOLD),tx(544,104,'右邊的走線和接頭',MID)),math(156,132,'A'),math(350,138,'T',`style="fill:${A}"`),math(544,132,'B'));
const mirror=svg(214,words(tx(0,40,'量到的','font-weight="640"'),tx(0,148,'搬過來之後','font-weight="640"')),ink('M170 46H188M252 46h48M400 46h50M514 46h26M170 154H188M252 154h48'),box(188,46,64,28),box(450,46,64,28),box(188,154,64,28),green('M300 30v32M400 30v32M300 138v32'),port(170,46),port(540,46),port(170,154),
 math(148,52,'w'),`<text x="553" y="52" font-family="KaTeX_Math" font-style="italic" font-size="21" fill="${INK}">m<tspan font-family="KaTeX_Main" font-style="normal" font-size="14" dy="4">2</tspan></text>`,math(148,160,'ζ'),greek(310,52,'Γ'),greek(378,52,'Γ'),greek(310,160,'1/Γ'),
 `<g font-size="13.5" fill="${G}">${tx(590,52,'右埠的讀值')}${tx(360,160,'用直通板換算，等於在左埠量到反射倒過來的板子')}</g>`);
const ground=(x:number,y:number)=>`M${x-14} ${y}h28M${x-9} ${y+6}h18M${x-4} ${y+12}h8`,toGround=(x:number)=>`M${x} 60v44M${x-14} 104h28M${x-14} 112h28M${x} 112v34${ground(x,146)}`,coil=(x:number,y:number)=>`a9 9 0 0 1 18 0a9 9 0 0 1 18 0a9 9 0 0 1 18 0a9 9 0 0 1 18 0`.replace(/^/,`M${x} ${y}`);
const pad=svg(200,ink('M70 60H228M300 60h20M372 60H630'),ink(toGround(150)+toGround(550)),ink(coil(228,60)),green('M320 60h18M354 60h18'),plates(346,60,18),port(70,60),port(630,60),words(tx(150,186,'焊墊到地的電容',MID),tx(550,186,'焊墊到地的電容',MID),tx(264,30,'焊墊的電感',MID),tx(346,104,'元件',MID+' '+BOLD)));
const zig=(x:number,y:number)=>`M${x} ${y}l5-9 10 18 10-18 10 18 10-18 10 18 5-9`;
const part=svg(118,ink('M110 50H180M240 50h42M354 50h48M454 50H590'),ink(zig(180,50)),ink(coil(282,50)),green('M402 50h18M436 50h18'),plates(428,50,18),port(110,50),port(590,50),words(tx(110,80,'左埠',MID),tx(590,80,'右埠',MID)),math(210,96,'R'),math(318,96,'L'),math(428,96,'C',`style="fill:${A}"`));
const load=svg(150,ink('M170 26H460M250 26v20M250 98v20M400 26v40M400 74v44'),`<path d="${zig(0,0)}" transform="translate(250 42) rotate(90)" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`,ink('M386 66h28M386 74h28'+ground(250,118)+ground(400,118)),port(170,26),`<g font-size="13.5" fill="${G}">${tx(480,58,'低頻只剩電阻和電容')}${tx(480,80,'看得出來，所以在這裡算')}</g>`,math(222,78,'R'),math(436,78,'C'));
const lines=svg(150,board(36,'直通',0),board(104,'線',150,'ℓ'),`<g font-size="13.5" fill="${G}">${tx(520,110,'只差中間這一段')}</g>`);
const many=svg(226,board(34,'直通',0),board(86,'線 1',60),board(138,'線 2',140),board(190,'線 3',260));
const adapter=svg(170,ink('M60 62H92M220 62H286M414 62h66M608 62h32'),box(92,62,128),box(480,62,128),`<rect x="286" y="44" width="128" height="36" rx="8" fill="#dcebe3"/>`,port(60,62),port(640,62),words(tx(60,92,'左埠',MID),tx(640,92,'右埠',MID),tx(350,67,'轉接頭',MID+' '+BOLD)),greek(350,106,'t',MID+' style="font-family:KaTeX_Math;font-style:italic"'),`<g font-size="13.5" fill="${G}">${tx(350,142,'儀器以為左右直接相接，少算了這一段',MID)}</g>`);
const halves=svg(150,ink('M90 52H130M570 52h40M330 52h40'),box(130,52,200),box(370,52,200),`<path d="M350 18v74" stroke="${A}" stroke-width="2" stroke-dasharray="5 5" fill="none"/>`,port(90,52),port(610,52),words(tx(90,82,'左埠',MID),tx(610,82,'右埠',MID),tx(230,57,'左半',MID),tx(470,57,'右半',MID),tx(350,112,'從正中央切開',MID+' '+BOLD)));
/** Drawings with their words for a screen reader. */
export const FIGURES:Readonly<Record<string,readonly [string,string]>>={
 bounce:[bounce,'送進去的波，一部分在接頭就彈回來，一部分走到元件再反射回來，其中一些又被接頭彈回元件'],
 chain:[chain,'左埠、左邊的接頭和走線 A、元件 T、右邊的走線和接頭 B、右埠，接成一串'],
 mirror:[mirror,'同一種板子在左埠讀到 w，在右埠讀到 m₂；右邊的讀值用直通板換算後，等於在左埠量到反射是 1/Γ 的板子，讀值是 ζ'],
 pad:[pad,'兩個焊墊到地各有一個電容，中間是焊墊的電感和元件串聯'],part:[part,'左埠和右埠之間，電阻、電感、電容串聯'],load:[load,'匹配是一個電阻並聯一個電容'],
 lines:[lines,'直通是左半和右半直接相接，線是中間多一段長度 ℓ'],many:[many,'直通和三條長度不同的線，左右兩半都一樣'],
 adapter:[adapter,'做直通時，左右兩邊的線中間多接了一個轉接頭，穿透是 t'],halves:[halves,'直通板從正中央切成左半和右半'],
};
/** Readings of the two pairs of boards and the two points worked out from them, inside the unit circle. */
export interface PlaneDots{readonly pairs:readonly {readonly re:number;readonly im:number}[];readonly load?:{readonly re:number;readonly im:number}|undefined;readonly short:{readonly re:number;readonly im:number};readonly open:{readonly re:number;readonly im:number}}
export function plane(d:PlaneDots):string{
 const R=132,cx=200,cy=160,size=(z:{re:number;im:number})=>Math.hypot(z.re,z.im),pairs=d.pairs.filter(z=>size(z)<1.5),far=Math.max(1,...[...pairs,d.short,d.open,...(d.load?[d.load]:[])].map(size)),at=(z:{re:number;im:number})=>[cx+R*z.re/far,cy-R*z.im/far] as const,f=(v:number)=>v.toFixed(1);
 const ring=(z:{re:number;im:number})=>{const [x,y]=at(z);return `<circle cx="${f(x)}" cy="${f(y)}" r="8.500" fill="#fff" stroke="${A}" stroke-width="2.400"/>`},dot=(z:{re:number;im:number},c=INK)=>{const [x,y]=at(z);return `<circle cx="${f(x)}" cy="${f(y)}" r="4.200" fill="${c}"/>`};
 // A name stands outside the circle, on the side of its point.
 const name=(z:{re:number;im:number},s:string)=>{const [x,y]=at(z),a=Math.atan2(y-cy,x-cx),r=Math.hypot(x-cx,y-cy)>R*.55?R+16:Math.hypot(x-cx,y-cy)+18,px=cx+r*Math.cos(a),py=cy+r*Math.sin(a)+5;return tx(Number(f(px)),Number(f(py)),s,`${BOLD} text-anchor="${Math.cos(a)<-.3?'end':Math.cos(a)>.3?'start':'middle'}"`)};
 return svg(330,`<circle cx="${cx}" cy="${cy}" r="${f(R/far)}" fill="#f6f7f7"/><path d="M${cx-R} ${cy}h${2*R}M${cx} ${cy-R}v${2*R}" stroke="#dcdfe0" stroke-width="1.200" fill="none"/>`,ring(d.short),ring(d.open),...pairs.map(z=>dot(z)),d.load?dot(d.load,'#8b9296'):'',words(name(d.short,'理想短路'),name(d.open,'理想開路')),
  words(`<circle cx="452" cy="60" r="4.200"/>`,tx(468,65,'讀值（右邊的已經搬到左邊）'),`<circle cx="452" cy="90" r="7" fill="#fff" stroke="${A}" stroke-width="2.400"/>`,tx(468,95,'算出來的 Γ = +1 和 Γ = −1'),...(d.load?[`<circle cx="452" cy="120" r="4.200" fill="#8b9296"/>`,tx(468,125,'匹配')]:[]),...(pairs.length<d.pairs.length?[tx(468,125,'匹配搬到左邊的讀值太大，在圖外',`style="fill:${G}"`)]:[])));
}
