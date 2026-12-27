/** The parts a diagram is made of: name, place in the library, ports, size and drawing. No DOM. */
export type Port={id:string;x:number;y:number};
export type SymbolGroup='放大'|'變頻'|'濾波'|'訊號源'|'控制'|'分路與合路'|'被動元件'|'GaN'|'MMIC'|'CMOS'|'數位'|'天線'|'儀器與接頭'|'圖形';
/** Letters inside a symbol. They stay upright and readable when the symbol is turned or mirrored. */
export interface Mark{readonly text:string;readonly x:number;readonly y:number;readonly size:number}
export interface SymbolSpec{
 readonly name:string;readonly group:SymbolGroup;readonly ports:readonly Port[];readonly width:number;readonly height:number;
 /** SVG shapes in a 100×100 box. `fill="none"` marks lines, `currentColor` the stroke colour. */
 readonly glyph:string;readonly marks?:readonly Mark[];
 /** How a signal passes: allowed pairs of ports, from input to output. Empty for ends of a chain. */
 readonly through?:readonly (readonly [string,string])[];
 /** Loses signal and adds no noise of its own beyond that loss, so its noise figure equals its loss. */
 readonly passive?:boolean;
 /** Other words people search for. */
 readonly words?:string;
}
const L:Port={id:'in',x:0,y:.5},R:Port={id:'out',x:1,y:.5},two=[L,R] as const,split=[L,{id:'out1',x:1,y:.25},{id:'out2',x:1,y:.75}] as const;
const pass=[['in','out']] as const,both=[['in','out'],['out','in']] as const;
const line=(d:string)=>`<path fill="none" d="${d}"/>`,solid=(d:string)=>`<path fill="currentColor" stroke="none" d="${d}"/>`;
const box='<rect x="0" y="0" width="100" height="100" rx="5"/>',round='<ellipse cx="50" cy="50" rx="50" ry="50"/>',triangle='<path d="M0 0L100 50L0 100Z"/>';
const wave=(y:number,cut=false)=>line(`M22 ${y}C31 ${y-15} 41 ${y-15} 50 ${y}S69 ${y+15} 78 ${y}`)+(cut?line(`M41 ${y+11}L59 ${y-11}`):'');
const waves=(a:boolean,b:boolean,c:boolean)=>box+wave(26,a)+wave(50,b)+wave(74,c);
const arrow=line('M12 90L84 18')+solid('M92 10L87 27L75 15Z');
/** Bench instruments seen from the front: case, feet, screen, knob and keys. */
const front='<rect x="0" y="0" width="100" height="92" rx="3"/><rect x="9" y="92" width="11" height="8"/><rect x="80" y="92" width="11" height="8"/>',keys=(x:number,y:number,cols:number,rows:number,w=5,h=7,dx=8,dy=12)=>Array.from({length:cols*rows},(_,i)=>`<rect x="${x+i%cols*dx}" y="${y+Math.floor(i/cols)*dy}" width="${w}" height="${h}" rx="1"/>`).join(''),knob=(x:number,y:number,r=6)=>`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r*1.4}"/>`,screen=(w=56,h=52)=>`<rect x="6" y="9" width="${w}" height="${h}" rx="1.500"/>`;
const mark=(text:string,size=26,x=50,y=50):readonly Mark[]=>[{text,x,y,size}];
const fet:readonly Port[]=[{id:'gate',x:0,y:.5},{id:'drain',x:.7,y:0},{id:'source',x:.7,y:1}],amplify=[['gate','drain'],['source','drain']] as const;
/** Sizes are given in whole mm, chosen so that every port lies on a whole mm too. */
export const MM=96/25.4;
const at=(v:Partial<SymbolSpec>&Pick<SymbolSpec,'name'|'group'|'glyph'>):SymbolSpec=>({ports:two,...v,width:(v.width??16)*MM,height:(v.height??16)*MM});

export const catalog={
 amplifier:at({name:'放大器',group:'放大',glyph:triangle,through:pass,words:'amp gain block'}),
 lna:at({name:'低雜訊放大器',group:'放大',glyph:triangle,marks:mark('LNA',20,30),through:pass,words:'lna low noise'}),
 pa:at({name:'功率放大器',group:'放大',glyph:triangle,marks:mark('PA',24,31),through:pass,words:'pa power'}),
 vga:at({name:'可變增益放大器',group:'放大',glyph:triangle+arrow,through:pass,words:'vga agc'}),
 limiter:at({name:'限幅器',group:'放大',glyph:box+line('M18 74H36L64 26H82'),through:pass,passive:true,words:'limiter'}),
 detector:at({name:'檢波器',group:'放大',glyph:box+line('M12 50H34M66 50H88M66 30V70')+solid('M34 30L66 50L34 70Z'),words:'detector diode 功率偵測'}),
 mixer:at({name:'混頻器',group:'變頻',glyph:round+line('M14.600 14.600L85.400 85.400M85.400 14.600L14.600 85.400'),ports:[L,R,{id:'lo',x:.5,y:1}],through:both,passive:true,words:'mixer lo'}),
 shm:at({name:'次諧波混頻器',group:'變頻',glyph:round+line('M14.600 14.600L85.400 85.400M85.400 14.600L14.600 85.400'),marks:mark('×2',19,50,80),ports:[L,R,{id:'lo',x:.5,y:1}],through:both,passive:true,words:'subharmonic mixer shm lo'}),
 iq:at({name:'IQ 混頻器',group:'變頻',glyph:box,marks:mark('IQ',32),ports:[L,{id:'i',x:1,y:.25},{id:'q',x:1,y:.75},{id:'lo',x:.5,y:1}],through:[['in','i'],['in','q'],['i','in'],['q','in']],passive:true,words:'iq modulator demodulator 調變 解調'}),
 multiplier:at({name:'倍頻器',group:'變頻',glyph:box,marks:mark('×N',34),through:pass,words:'multiplier doubler'}),
 doubler:at({name:'二倍頻器',group:'變頻',glyph:box,marks:mark('×2',34),through:pass,words:'doubler x2 frequency'}),
 quadrupler:at({name:'四倍頻器',group:'變頻',glyph:box,marks:mark('×4',34),through:pass,words:'quadrupler x4 frequency'}),
 divider:at({name:'除頻器',group:'變頻',glyph:box,marks:mark('÷N',34),through:pass,words:'divider prescaler'}),
 filter:at({name:'濾波器',group:'濾波',glyph:waves(false,false,false),through:both,passive:true,words:'filter'}),
 lowpass:at({name:'低通濾波器',group:'濾波',glyph:waves(true,true,false),through:both,passive:true,words:'lpf low pass'}),
 highpass:at({name:'高通濾波器',group:'濾波',glyph:waves(false,true,true),through:both,passive:true,words:'hpf high pass'}),
 bandpass:at({name:'帶通濾波器',group:'濾波',glyph:waves(true,false,true),through:both,passive:true,words:'bpf band pass'}),
 bandstop:at({name:'帶止濾波器',group:'濾波',glyph:waves(false,true,false),through:both,passive:true,words:'bsf notch band stop'}),
 diplexer:at({name:'雙工器',group:'濾波',glyph:box+line('M0 50H20V25H34M20 50V75H34M80 25H100M80 75H100')+line('M36 25C43 12 50 12 57 25S71 38 78 25M36 75C43 62 50 62 57 75S71 88 78 75'),ports:split,through:[['in','out1'],['in','out2'],['out1','in'],['out2','in']],passive:true,words:'diplexer duplexer'}),
 source:at({name:'訊號源',group:'訊號源',glyph:round+line('M22 50C31 24 41 24 50 50S69 76 78 50'),ports:[R],words:'source generator oscillator 本振 lo'}),
 vco:at({name:'壓控振盪器',group:'訊號源',glyph:round+line('M22 50C31 24 41 24 50 50S69 76 78 50')+arrow,words:'vco'}),
 pll:at({name:'鎖相迴路',group:'訊號源',glyph:box,marks:mark('PLL'),words:'pll synthesizer 頻率合成器'}),
 crystal:at({name:'石英振盪器',group:'訊號源',glyph:box+'<rect x="42" y="26" width="16" height="48"/>'+line('M32 26V74M68 26V74M14 50H32M68 50H100'),ports:[R],words:'crystal xo tcxo reference 參考'}),
 attenuator:at({name:'衰減器',group:'控制',glyph:box+line('M10 50H22L28 32L39 68L50 32L61 68L72 32L78 50H90'),through:both,passive:true,words:'attenuator pad'}),
 vatt:at({name:'可調衰減器',group:'控制',glyph:box+line('M10 50H22L28 32L39 68L50 32L61 68L72 32L78 50H90')+arrow,through:both,passive:true,words:'variable attenuator dsa'}),
 phaseshifter:at({name:'相移器',group:'控制',glyph:box+arrow,marks:mark('φ',42),through:both,passive:true,words:'phase shifter'}),
 delay:at({name:'延遲線',group:'控制',glyph:box,marks:mark('τ',46),through:both,passive:true,words:'delay line'}),
 spst:at({name:'單刀單擲開關',group:'控制',glyph:line('M0 50H22M27 47L74 20M78 50H100')+'<circle cx="25" cy="50" r="4"/><circle cx="75" cy="50" r="4"/>',through:both,passive:true,words:'switch spst'}),
 switch:at({name:'單刀雙擲開關',group:'控制',glyph:line('M0 50H22M27.500 47L72 27M79 25H100M79 75H100')+'<circle cx="25" cy="50" r="4"/><circle cx="75" cy="25" r="4"/><circle cx="75" cy="75" r="4"/>',ports:split,through:[['in','out1'],['in','out2'],['out1','in'],['out2','in']],passive:true,words:'switch spdt'}),
 sp4t:at({name:'單刀四擲開關',group:'控制',height:24,glyph:line('M0 50H22M27.500 47L72 15M79 12.500H100M79 37.500H100M79 62.500H100M79 87.500H100')+'<circle cx="25" cy="50" r="3.500"/>'+[12.5,37.5,62.5,87.5].map(y=>`<circle cx="75" cy="${y}" r="3.500"/>`).join(''),ports:[L,...[1,2,3,4].map(n=>({id:'out'+n,x:1,y:(2*n-1)/8}))],through:[1,2,3,4].flatMap(n=>[['in','out'+n],['out'+n,'in']] as [string,string][]),passive:true,words:'switch sp4t'}),
 splitter:at({name:'功分器',group:'分路與合路',glyph:box+line('M0 50H28C46 50 46 25 64 25H100M28 50C46 50 46 75 64 75H100'),ports:split,through:[['in','out1'],['in','out2']],passive:true,words:'splitter wilkinson divider'}),
 wilkinson:at({name:'Wilkinson 功分器',group:'分路與合路',glyph:box+line('M0 50H16M16 50V25H26M54 25H100M16 50V75H26M54 75H100M72 25V36L78 39L66 44L78 49L66 54L78 59L72 62V75')+'<rect x="26" y="19" width="28" height="12"/><rect x="26" y="69" width="28" height="12"/>',ports:split,through:[['in','out1'],['in','out2']],passive:true,words:'wilkinson power divider combiner 威爾金森'}),
 combiner:at({name:'合成器',group:'分路與合路',glyph:box+line('M100 50H72C54 50 54 25 36 25H0M72 50C54 50 54 75 36 75H0'),ports:[{id:'in1',x:0,y:.25},{id:'in2',x:0,y:.75},R],through:[['in1','out'],['in2','out']],passive:true,words:'combiner wilkinson'}),
 coupler:at({name:'定向耦合器',group:'分路與合路',glyph:box+line('M0 25H100M0 75H100M36 34L64 66M64 34L36 66'),ports:[{id:'in',x:0,y:.25},{id:'out',x:1,y:.25},{id:'coupled',x:1,y:.75},{id:'isolated',x:0,y:.75}],through:[['in','out'],['out','in'],['in','coupled']],passive:true,words:'directional coupler'}),
 hybrid:at({name:'90° 電橋',group:'分路與合路',glyph:box+line('M0 25H18L82 75H100M0 75H18L82 25H100'),marks:mark('90°',17,50,14),ports:[{id:'in1',x:0,y:.25},{id:'in2',x:0,y:.75},{id:'out1',x:1,y:.25},{id:'out2',x:1,y:.75}],through:[['in1','out1'],['in1','out2'],['in2','out1'],['in2','out2']],passive:true,words:'hybrid quadrature branch line rat race'}),
 hybrid180:at({name:'180° 電橋',group:'分路與合路',glyph:box+line('M0 25H18L82 75H100M0 75H18L82 25H100'),marks:mark('180°',16,50,14),ports:[{id:'in1',x:0,y:.25},{id:'in2',x:0,y:.75},{id:'out1',x:1,y:.25},{id:'out2',x:1,y:.75}],through:[['in1','out1'],['in1','out2'],['in2','out1'],['in2','out2']],passive:true,words:'180 hybrid rat race ring 環形'}),
 balun:at({name:'巴倫',group:'分路與合路',glyph:box+line('M0 50H18V24H34M34 24C48 24 48 41 34 41C48 41 48 59 34 59C48 59 48 76 34 76M100 25H66M66 25C52 25 52 41.600 66 41.600C52 41.600 52 58.300 66 58.300C52 58.300 52 75 66 75H100'),ports:split,through:[['in','out1'],['in','out2'],['out1','in'],['out2','in']],passive:true,words:'balun transformer 平衡'}),
 circulator:at({name:'循環器',group:'分路與合路',glyph:round+line('M27 60C22 34 44 18 63 28C74 34 78 46 74 58')+solid('M71 73L64 54L83 57Z'),ports:[{id:'p1',x:0,y:.5},{id:'p2',x:1,y:.5},{id:'p3',x:.5,y:1}],through:[['p1','p2'],['p2','p3'],['p3','p1']],passive:true,words:'circulator'}),
 isolator:at({name:'隔離器',group:'分路與合路',glyph:round+line('M20 50H66')+solid('M84 50L62 37V63Z'),through:pass,passive:true,words:'isolator'}),
 resistor:at({name:'電阻',group:'被動元件',height:6,glyph:line('M0 50H14L21 6L35 94L49 6L63 94L77 6L85 50H100'),through:both,passive:true,words:'resistor r'}),
 capacitor:at({name:'電容',group:'被動元件',height:8,glyph:line('M0 50H43M57 50H100M43 2V98M57 2V98'),through:both,passive:true,words:'capacitor c'}),
 inductor:at({name:'電感',group:'被動元件',height:6,glyph:line('M0 50H12C12 0 31 0 31 50C31 0 50 0 50 50C50 0 69 0 69 50C69 0 88 0 88 50H100'),through:both,passive:true,words:'inductor l'}),
 diode:at({name:'二極體',group:'被動元件',height:8,glyph:line('M0 50H30M70 50H100M70 5V95')+'<path d="M30 5L70 50L30 95Z"/>',through:both,passive:true,words:'diode'}),
 transistor:at({name:'電晶體',group:'被動元件',width:20,height:20,glyph:round+line('M0 50H30M30 26V74M42 26V74M42 34H70V0M42 66H70V100'),ports:[{id:'gate',x:0,y:.5},{id:'drain',x:.7,y:0},{id:'source',x:.7,y:1}],through:[['gate','drain'],['source','drain']],words:'transistor fet bjt hemt'}),
 ground:at({name:'接地',group:'被動元件',width:10,height:8,glyph:line('M50 0V40M0 40H100M20 68H80M40 96H60'),ports:[{id:'in',x:.5,y:0}],words:'ground gnd'}),
 biastee:at({name:'偏壓器',group:'被動元件',glyph:box+line('M0 50H28M38 50H100M28 34V66M38 34V66M66 50V60C78 60 78 69 66 69C78 69 78 78 66 78C78 78 78 87 66 87H50V100'),ports:[L,R,{id:'dc',x:.5,y:1}],through:both,passive:true,words:'bias tee dc'}),
 ganhemt:at({name:'GaN HEMT',group:'GaN',width:20,height:20,glyph:line('M0 50H42M42 18V82M42 30H70V0M42 70H70V100'),marks:mark('GaN',15,86,50),ports:fet,through:amplify,words:'gan hemt transistor 氮化鎵 電晶體'}),
 ganpa:at({name:'GaN 功率放大器',group:'GaN',width:20,height:20,glyph:triangle,marks:[{text:'GaN',x:29,y:42,size:17},{text:'PA',x:29,y:61,size:17}],through:pass,words:'gan pa power amplifier 氮化鎵'}),
 hybridpa:at({name:'混成功率放大器',group:'GaN',width:24,height:24,glyph:triangle+line('M0 50H22M22 38V62M27 40V60M27 43H40V26H52M27 57H40V66M34 66H46M36.500 70H43.500M39 74H41')+solid('M39 57L32 53.500V60.500Z'),through:pass,words:'hybrid pa hemt cell 混成'}),
 gandriver:at({name:'GaN 驅動放大器',group:'GaN',width:20,height:20,glyph:triangle,marks:[{text:'GaN',x:29,y:42,size:17},{text:'DRV',x:29,y:61,size:15}],through:pass,words:'gan driver amplifier 驅動級'}),
 ganlna:at({name:'GaN 低雜訊放大器',group:'GaN',width:20,height:20,glyph:triangle,marks:[{text:'GaN',x:29,y:42,size:17},{text:'LNA',x:29,y:61,size:15}],through:pass,words:'gan lna 氮化鎵 高耐受'}),
 doherty:at({name:'Doherty 放大器',group:'GaN',width:24,height:22,glyph:box+line('M0 50H12M12 26V74M12 26H34M12 74H34M58 26H88M58 74H88M88 26V74M88 50H100')+'<path d="M34 12L58 26L34 40Z"/><path d="M34 60L58 74L34 88Z"/><rect x="66" y="20" width="16" height="12"/><rect x="16" y="68" width="13" height="12"/>',through:pass,words:'doherty main peak 主放大器 峰值 高效率'}),
 ganswitch:at({name:'GaN 射頻開關',group:'GaN',glyph:box+line('M0 50H22M27.500 47L72 27M79 25H100M79 75H100')+'<circle cx="25" cy="50" r="4"/><circle cx="75" cy="25" r="4"/><circle cx="75" cy="75" r="4"/>',marks:mark('GaN',16,30,82),ports:split,through:[['in','out1'],['in','out2'],['out1','in'],['out2','in']],passive:true,words:'gan switch spdt'}),
 mmic:at({name:'GaN MMIC',group:'GaN',width:24,glyph:box+'<path d="M12 28L34 50L12 72Z"/><path d="M40 20L70 50L40 80Z"/>'+line('M34 50H40M70 50H100M0 50H12'),marks:mark('MMIC',17,80,20),through:pass,words:'gan mmic 單晶 微波積體電路'}),
 match:at({name:'匹配網路',group:'GaN',glyph:box+line('M0 50H14C14 32 28 32 28 50C28 32 42 32 42 50C42 32 56 32 56 50H100M72 50V66M60 66H84M60 74H84M72 74V90M64 90H80'),through:both,passive:true,words:'matching network lc 阻抗匹配'}),
 matchpcb:at({name:'電路板匹配網路',group:'GaN',width:22,height:12,glyph:box+line('M0 50H22M22 32V68M28 32V68M28 50H56M84 50H100M43 50V62M35 62H51M35 69H51M43 69V80M36 80H50M39 85H47')+'<rect x="56" y="40" width="28" height="20"/><circle cx="43" cy="50" r="2.500" fill="currentColor"/>',through:both,passive:true,words:'matching network on pcb 匹配'}),
 harmonic:at({name:'諧波調諧網路',group:'GaN',glyph:box+line('M0 50H100M34 50V62M22 62H46M22 70H46M34 70V84M66 50V84M26 84H42M58 84H74'),marks:[{text:'2f',x:34,y:32,size:18},{text:'3f',x:66,y:32,size:18}],through:both,passive:true,words:'harmonic tuning class f 諧波 終端'}),
 choke:at({name:'射頻扼流圈',group:'GaN',width:8,glyph:line('M50 0V14C100 14 100 38 50 38C100 38 100 62 50 62C100 62 100 86 50 86V100'),ports:[{id:'in',x:.5,y:0},{id:'out',x:.5,y:1}],words:'rf choke rfc 偏壓 汲極'}),
 gatebias:at({name:'閘極負偏壓',group:'GaN',width:20,height:12,glyph:box,marks:mark('−VGG',34),ports:[{id:'out',x:.5,y:1},{id:'right',x:1,y:.5}],words:'gate bias negative vgg 負壓'}),
 drainbias:at({name:'汲極電源',group:'GaN',width:20,height:12,glyph:box,marks:mark('+VDD',34),ports:[{id:'out',x:.5,y:1},{id:'left',x:0,y:.5}],words:'drain supply vdd 28v 48v 供電'}),
 sequencer:at({name:'偏壓時序控制',group:'GaN',width:24,glyph:box+line('M12 40H34V22H88M12 78H56V58H88'),ports:[{id:'gate',x:.25,y:1},{id:'drain',x:.75,y:1},{id:'in',x:0,y:.5}],words:'bias sequencer 上電順序 保護'}),
 // A Schottky gate sits on the channel itself, so HEMTs have one bar; the insulated gate of a MOSFET has two.
 phemt:at({name:'pHEMT',group:'MMIC',width:20,height:20,glyph:line('M0 50H42M42 18V82M42 30H70V0M42 70H70V100'),ports:fet,through:amplify,words:'phemt mhemt fet gaas 電晶體 砷化鎵'}),
 dualgate:at({name:'雙閘極 FET',group:'MMIC',width:20,height:18,glyph:line('M0 33.333H42M0 66.667H42M42 14V86M42 22H70V0M42 78H70V100'),ports:[{id:'gate',x:0,y:2/3},{id:'gate2',x:0,y:1/3},{id:'drain',x:.7,y:0},{id:'source',x:.7,y:1}],through:[['gate','drain']],words:'dual gate fet cascode'}),
 cascode:at({name:'疊接組態',group:'MMIC',width:20,height:31,glyph:line('M0 74.194H37M37 56V92M37 62H70V38M37 86H70V100M0 25.806H37M37 8V44M37 14H70V0M37 38H70'),ports:[{id:'gate',x:0,y:23/31},{id:'gate2',x:0,y:8/31},{id:'drain',x:.7,y:0},{id:'source',x:.7,y:1}],through:[['gate','drain']],words:'cascode stacked fet 堆疊'}),
 npn:at({name:'HBT（NPN）',group:'MMIC',width:20,height:20,glyph:line('M0 50H36M36 18V82M36 38L70 16V0M36 62L70 84V100')+solid('M67 82L49 80L58 66Z'),ports:[{id:'gate',x:0,y:.5},{id:'drain',x:.7,y:0},{id:'source',x:.7,y:1}],through:amplify,words:'hbt npn bjt 雙極 電晶體 inp gaas sige'}),
 pnp:at({name:'PNP 電晶體',group:'MMIC',width:20,height:20,glyph:line('M0 50H36M36 18V82M36 38L70 16V0M36 62L70 84V100')+solid('M39 36L57 34L48 20Z'),ports:[{id:'gate',x:0,y:.5},{id:'source',x:.7,y:0},{id:'drain',x:.7,y:1}],through:amplify,words:'pnp bjt 雙極'}),
 schottky:at({name:'蕭特基二極體',group:'MMIC',height:8,glyph:line('M0 50H30M70 50H100M60 22V5H70V95H80V78')+'<path d="M30 5L70 50L30 95Z"/>',through:both,passive:true,words:'schottky diode 混頻'}),
 pin:at({name:'PIN 二極體',group:'MMIC',height:8,glyph:line('M0 50H24M76 50H100M64 5V95M76 5V95')+'<path d="M24 5L64 50L24 95Z"/>',through:both,passive:true,words:'pin diode switch'}),
 tline:at({name:'微帶線',group:'MMIC',width:22,height:6,glyph:line('M0 50H12M88 50H100')+'<rect x="12" y="8" width="76" height="84"/>',through:both,passive:true,words:'microstrip mlin tlin transmission line 傳輸線'}),
 quarter:at({name:'四分之一波長線',group:'MMIC',width:22,height:8,glyph:line('M0 50H12M88 50H100')+'<rect x="12" y="4" width="76" height="92"/>',marks:mark('λ/4',62),through:both,passive:true,words:'quarter wave transformer 轉換'}),
 cpw:at({name:'共面波導',group:'MMIC',width:22,height:12,glyph:line('M0 50H12M88 50H100')+'<rect x="12" y="34" width="76" height="32"/>'+line('M12 16H88M12 84H88M20 2V16M36 2V16M52 2V16M68 2V16M84 2V16M20 84V98M36 84V98M52 84V98M68 84V98M84 84V98'),through:both,passive:true,words:'cpw gcpw coplanar waveguide'}),
 openstub:at({name:'開路殘段',group:'MMIC',width:6,glyph:line('M50 0V14')+'<rect x="14" y="14" width="72" height="84"/>',ports:[{id:'in',x:.5,y:0}],words:'open stub mlef 開路 stub'}),
 shortstub:at({name:'短路殘段',group:'MMIC',width:8,height:20,glyph:line('M50 0V10M50 72V80M10 80H90M28 89H72M42 98H58')+'<rect x="20" y="10" width="60" height="62"/>',ports:[{id:'in',x:.5,y:0}],words:'short stub mlsc 短路 stub'}),
 radial:at({name:'扇形殘段',group:'MMIC',height:14,glyph:'<path d="M46 14L4 78C30 104 70 104 96 78L54 14Z"/>'+line('M50 0V14'),ports:[{id:'in',x:.5,y:0}],words:'radial stub mrstub 扇形'}),
 taper:at({name:'漸變線',group:'MMIC',width:20,height:10,glyph:line('M0 50H10M90 50H100')+'<path d="M10 4L90 34V66L10 96Z"/>',through:both,passive:true,words:'taper mtaper'}),
 step:at({name:'線寬階梯',group:'MMIC',width:20,height:10,glyph:line('M0 50H8M92 50H100')+'<path d="M8 6H50V30H92V70H50V94H8Z"/>',through:both,passive:true,words:'step mstep'}),
 bend:at({name:'斜切轉角',group:'MMIC',width:12,height:12,glyph:'<path d="M0 32H40L68 60V100H32V68H0Z"/>',ports:[L,{id:'out',x:.5,y:1}],through:both,passive:true,words:'bend mitred mbend corner 轉角'}),
 tee:at({name:'T 型接合',group:'MMIC',width:12,height:10,glyph:'<path d="M0 22H100V78H70V100H30V78H0Z"/>',ports:[L,R,{id:'branch',x:.5,y:1}],through:[['in','out'],['out','in'],['in','branch'],['branch','out']],passive:true,words:'tee mtee junction'}),
 crossing:at({name:'十字接合',group:'MMIC',glyph:'<path d="M0 36H36V0H64V36H100V64H64V100H36V64H0Z"/>',ports:[L,R,{id:'top',x:.5,y:0},{id:'bottom',x:.5,y:1}],through:both,passive:true,words:'cross junction microstrip'}),
 coupled:at({name:'耦合線',group:'MMIC',width:22,height:12,glyph:line('M0 25H12M88 25H100M0 75H12M88 75H100')+'<rect x="12" y="10" width="76" height="30"/><rect x="12" y="60" width="76" height="30"/>',ports:[{id:'in',x:0,y:.25},{id:'out',x:1,y:.25},{id:'coupled',x:0,y:.75},{id:'isolated',x:1,y:.75}],through:[['in','isolated'],['isolated','in'],['in','out'],['out','in'],['in','coupled']],passive:true,words:'coupled lines mclin 耦合'}),
 lange:at({name:'Lange 耦合器',group:'MMIC',width:24,glyph:box+line('M0 25H86M0 75H14V41.700H86M100 25H86V58.300H14M100 75H14M50 25V58.300M56 41.700V75'),ports:[{id:'in',x:0,y:.25},{id:'isolated',x:0,y:.75},{id:'out',x:1,y:.25},{id:'coupled',x:1,y:.75}],through:[['in','out'],['in','coupled']],passive:true,words:'lange coupler interdigitated 90 度'}),
 marchand:at({name:'Marchand 巴倫',group:'MMIC',width:24,glyph:box+line('M0 25H92M8 34H45M55 34H92M8 34V62M92 34V62M0 75H45V34M100 75H55V34M4 62H12M88 62H96'),ports:[{id:'in',x:0,y:.25},{id:'out1',x:0,y:.75},{id:'out2',x:1,y:.75}],through:[['in','out1'],['in','out2']],passive:true,words:'marchand balun'}),
 tfr:at({name:'薄膜電阻',group:'MMIC',height:6,glyph:line('M0 50H18M82 50H100M30 92L50 8M50 92L70 8')+'<rect fill="none" x="18" y="8" width="64" height="84"/>',through:both,passive:true,words:'thin film resistor tfr tan nicr'}),
 spiral3:at({name:'三埠螺旋電感',group:'MMIC',height:12,glyph:line('M0 50H12C12 6 31 6 31 50C31 6 50 6 50 50C50 6 69 6 69 50C69 6 88 6 88 50H100M50 50V100M12 0H88'),ports:[L,R,{id:'tap',x:.5,y:1}],through:both,passive:true,words:'tapped inductor t-coil 中心抽頭'}),
 xfmr:at({name:'變壓器',group:'MMIC',height:14,glyph:line('M0 14.286H34V20C52 20 52 40 34 40C52 40 52 60 34 60C52 60 52 80 34 80V85.714H0M100 14.286H66V20C48 20 48 40 66 40C48 40 48 60 66 60C48 60 48 80 66 80V85.714H100'),ports:[{id:'in1',x:0,y:1/7},{id:'in2',x:0,y:6/7},{id:'out1',x:1,y:1/7},{id:'out2',x:1,y:6/7}],through:[['in1','out1'],['out1','in1'],['in2','out2'],['out2','in2']],passive:true,words:'transformer coupled coil 磁耦合'}),
 shuntc:at({name:'旁路電容',group:'MMIC',width:10,glyph:line('M50 0V34M8 34H92M8 48H92M50 48V74M12 74H88M28 86H72M42 98H58'),ports:[{id:'in',x:.5,y:0}],words:'bypass capacitor shunt decoupling 去耦 接地電容'}),
 shuntr:at({name:'接地電阻',group:'MMIC',width:10,height:20,glyph:line('M50 0V10L82 16L18 27L82 38L18 49L82 60L50 66V80M12 80H88M28 89H72M42 98H58'),ports:[{id:'in',x:.5,y:0}],words:'shunt resistor stabilization 穩定'}),
 via:at({name:'背孔接地',group:'MMIC',width:10,height:12,glyph:line('M50 0V20M50 56V72M8 72H92M26 85H74M42 98H58')+'<ellipse cx="50" cy="38" rx="28" ry="18"/><ellipse cx="50" cy="38" rx="10" ry="7" fill="currentColor"/>',ports:[{id:'in',x:.5,y:0}],words:'via hole ground backside 接地孔'}),
 airbridge:at({name:'空氣橋',group:'MMIC',height:10,glyph:line('M0 70H22C22 10 78 10 78 70H100M42 100V52M58 100V52'),ports:[{id:'in',x:0,y:.7},{id:'out',x:1,y:.7}],through:both,passive:true,words:'air bridge crossover'}),
 bondwire:at({name:'打線',group:'MMIC',height:6,glyph:line('M8 74C22 4 78 4 92 74')+solid('M0 74H16V92H0ZM84 74H100V92H84Z'),ports:[{id:'in',x:0,y:5/6},{id:'out',x:1,y:5/6}],through:both,passive:true,words:'bond wire ribbon 金線 接合線'}),
 gsg:at({name:'GSG 探針墊',group:'MMIC',width:12,glyph:'<rect x="0" y="0" width="72" height="26"/><rect x="0" y="37" width="72" height="26"/><rect x="0" y="74" width="72" height="26"/>'+line('M72 50H100'),marks:[{text:'G',x:36,y:13,size:28},{text:'S',x:36,y:50,size:28},{text:'G',x:36,y:87,size:28}],ports:[R],words:'gsg pad probe rf 探針'}),
 gsgprobe:at({name:'GSG 探針',group:'儀器與接頭',width:22,height:14,glyph:'<path d="M0 22H46L66 34V66L46 78H0Z"/>'+line('M66 38L100 30M66 50H100M66 62L100 70'),marks:mark('GSG',26,30),ports:[L,R],through:both,passive:true,words:'gsg probe tip 探針'}),
 dcprobe:at({name:'DC 探針',group:'儀器與接頭',width:22,height:8,glyph:'<rect x="0" y="22" width="46" height="56" rx="4"/>'+line('M46 50H66L100 75'),marks:mark('DC',44,23),ports:[L,{id:'tip',x:1,y:.75}],words:'dc probe needle 探針'}),
 dcpad:at({name:'DC 銲墊',group:'MMIC',width:10,height:12,glyph:'<rect x="0" y="0" width="100" height="78"/>'+line('M50 78V100'),marks:mark('DC',44,50,39),ports:[{id:'in',x:.5,y:1}],words:'dc pad bias 銲墊'}),
 rfpad:at({name:'RF 銲墊',group:'MMIC',width:12,height:12,glyph:'<rect x="0" y="12" width="76" height="76"/>'+line('M76 50H100'),marks:mark('RF',38,38),ports:[R],words:'rf pad 銲墊'}),
 rfport:at({name:'端口',group:'MMIC',width:12,height:6,glyph:'<path d="M0 0H72L100 50L72 100H0Z"/>',ports:[R],words:'port term rf in out 輸入 輸出 50 ohm'}),
 node:at({name:'接點',group:'MMIC',width:2,height:2,glyph:'<circle cx="50" cy="50" r="50" fill="currentColor"/>',ports:[L,R,{id:'top',x:.5,y:0},{id:'bottom',x:.5,y:1}],through:[['in','out'],['out','in'],['in','top'],['in','bottom'],['top','out'],['bottom','out']],passive:true,words:'node junction dot 連接點 節點'}),
 vsource:at({name:'直流電壓源',group:'MMIC',width:12,glyph:'<ellipse cx="50" cy="50" rx="48" ry="33"/>'+line('M50 0V17M50 83V100M38 38H62M50 30V46M38 64H62'),ports:[{id:'in',x:.5,y:0},{id:'out',x:.5,y:1}],words:'dc voltage source vdd vgg'}),
 acsource:at({name:'交流訊號源',group:'MMIC',width:12,glyph:'<ellipse cx="50" cy="50" rx="48" ry="33"/>'+line('M50 0V17M50 83V100M24 50C33 32 42 32 50 50S67 68 76 50'),ports:[{id:'in',x:.5,y:0},{id:'out',x:.5,y:1}],words:'ac source signal'}),
 nmos:at({name:'NMOS',group:'CMOS',width:20,height:20,glyph:line('M0 50H28M28 24V76M40 16V84M40 28H70V0M40 72H70V100')+solid('M66 72L51 64V80Z'),ports:fet,through:amplify,words:'nmos n mosfet 電晶體 cmos'}),
 pmos:at({name:'PMOS',group:'CMOS',width:20,height:20,glyph:line('M0 50H17M28 24V76M40 16V84M40 28H70V0M40 72H70V100')+'<circle cx="22.500" cy="50" r="5.500"/>'+solid('M44 28L59 20V36Z'),ports:[{id:'gate',x:0,y:.5},{id:'source',x:.7,y:0},{id:'drain',x:.7,y:1}],through:amplify,words:'pmos p mosfet 電晶體 cmos'}),
 inverter:at({name:'反相器',group:'CMOS',glyph:'<path d="M0 0L86 50L0 100Z"/><circle cx="93" cy="50" r="7"/>',through:pass,words:'inverter not buffer 緩衝'}),
 tgate:at({name:'傳輸閘',group:'CMOS',glyph:'<path d="M18 16L82 50L18 84Z"/><path fill="none" d="M82 16L18 50L82 84Z"/>'+line('M0 50H18M82 50H100M50 0V32M50 74V100')+'<circle cx="50" cy="70" r="4.500"/>',ports:[L,R,{id:'en',x:.5,y:0},{id:'enb',x:.5,y:1}],through:both,passive:true,words:'transmission gate pass switch 開關'}),
 diffpair:at({name:'差動對',group:'CMOS',width:28,height:20,glyph:line('M0 45H14M14 25V65M21 20V70M21 30H35.714V0M21 60H35.714V76M100 45H86M86 25V65M79 20V70M79 30H64.286V0M79 60H64.286V76M35.714 76H64.286M50 76V100'),ports:[{id:'in1',x:0,y:.45},{id:'in2',x:1,y:.45},{id:'out1',x:5/14,y:0},{id:'out2',x:9/14,y:0},{id:'tail',x:.5,y:1}],through:[['in1','out1'],['in1','out2'],['in2','out1'],['in2','out2']],words:'differential pair 差動 cmos'}),
 crosspair:at({name:'交叉耦合對',group:'CMOS',width:30,height:22,glyph:line('M30 0V26H20M20 18V70M13 24V64M30 76V62H20M70 0V26H80M80 18V70M87 24V64M70 76V62H80M30 76H70M50 76V100M30 12L87 44M70 12L13 44'),ports:[{id:'out1',x:.3,y:0},{id:'out2',x:.7,y:0},{id:'tail',x:.5,y:1}],words:'cross coupled pair negative gm 負電阻 振盪器'}),
 mirror:at({name:'電流鏡',group:'CMOS',width:27,height:20,glyph:line('M22.222 0V26H31M31 18V74M22.222 100V66H31M38 26V66M77.778 0V26H69M69 18V74M77.778 100V66H69M62 26V66M38 46H62M50 46V12H22.222'),ports:[{id:'in',x:2/9,y:0},{id:'out',x:7/9,y:0},{id:'gnd1',x:2/9,y:1},{id:'gnd2',x:7/9,y:1}],words:'current mirror 偏壓 cmos'}),
 isource:at({name:'電流源',group:'CMOS',width:12,glyph:'<ellipse cx="50" cy="50" rx="48" ry="33"/>'+line('M50 0V17M50 83V100M50 32V58')+solid('M50 72L36 54H64Z'),ports:[{id:'in',x:.5,y:0},{id:'out',x:.5,y:1}],words:'current source 偏壓'}),
 varactor:at({name:'變容器',group:'CMOS',height:10,glyph:line('M0 50H43M57 50H100M43 8V92M57 8V92M18 90L76 16')+solid('M84 5L80 30L67 16Z'),through:both,passive:true,words:'varactor 變容二極體 可變電容'}),
 spiral:at({name:'螺旋電感',group:'CMOS',glyph:box+line('M0 50H12V88H88V12H24V76H76V24H36V64H64V38H50V50H100'),through:both,passive:true,words:'spiral inductor 晶片電感 on-chip'}),
 mim:at({name:'MIM 電容',group:'CMOS',glyph:box+line('M0 50H42M58 50H100M42 26V74M58 26V74'),marks:mark('MIM',16,50,88),through:both,passive:true,words:'mim capacitor mom 晶片電容'}),
 opamp:at({name:'運算放大器',group:'CMOS',width:18,height:18,glyph:triangle+line('M9 27.778H21M15 22V34M9 72.222H21'),ports:[{id:'in',x:0,y:5/18},{id:'in2',x:0,y:13/18},R],through:[['in','out'],['in2','out']],words:'opamp ota operational'}),
 comparator:at({name:'比較器',group:'CMOS',width:18,height:18,glyph:triangle+line('M9 27.778H21M15 22V34M9 72.222H21M36 62H46V40H56'),ports:[{id:'in',x:0,y:5/18},{id:'in2',x:0,y:13/18},R],through:[['in','out'],['in2','out']],words:'comparator latch'}),
 ldo:at({name:'低壓差穩壓器',group:'CMOS',width:20,height:14,glyph:box,marks:mark('LDO',34),ports:[L,R,{id:'gnd',x:.5,y:1}],words:'ldo regulator 電源'}),
 bandgap:at({name:'能隙參考',group:'CMOS',width:20,height:14,glyph:box,marks:mark('BGR',34),ports:[R],words:'bandgap reference 參考電壓'}),
 vdd:at({name:'電源端 VDD',group:'CMOS',width:10,height:8,glyph:line('M50 100V20M4 20H96'),ports:[{id:'out',x:.5,y:1}],words:'vdd supply rail 供電'}),
 dff:at({name:'正反器',group:'CMOS',height:19,glyph:box+line('M0 64L16 74L0 84'),marks:[{text:'D',x:14,y:26,size:20},{text:'Q',x:86,y:26,size:20}],ports:[{id:'in',x:0,y:5/19},{id:'out',x:1,y:5/19},{id:'clk',x:0,y:14/19}],through:pass,words:'flip flop dff latch 數位'}),
 adc:at({name:'類比轉數位',group:'數位',width:20,height:14,glyph:'<path d="M0 50L24 0H100V100H24Z"/>',marks:mark('ADC',30,58),through:pass,words:'adc'}),
 dac:at({name:'數位轉類比',group:'數位',width:20,height:14,glyph:'<path d="M100 50L76 0H0V100H76Z"/>',marks:mark('DAC',30,42),through:pass,words:'dac'}),
 dsp:at({name:'數位處理',group:'數位',glyph:box,marks:mark('DSP'),words:'dsp fpga baseband 基頻'}),
 antenna:at({name:'天線',group:'天線',width:12,height:14,glyph:line('M0 0H100L50 50ZM50 0V100'),ports:[{id:'in',x:.5,y:1}],words:'antenna'}),
 array:at({name:'陣列天線',group:'天線',width:24,height:14,glyph:line('M2 0H30L16 36ZM36 0H64L50 36ZM70 0H98L84 36ZM16 0V64H84V0M50 0V100'),ports:[{id:'in',x:.5,y:1}],words:'antenna array phased 相控陣'}),
 vna:at({name:'網路分析儀',group:'儀器與接頭',width:32,height:24,glyph:front+screen(56,54)+line('M6 26H15C19 26 19 48 22 48S25 27 31 27S36 45 39 45S43 28 49 28C52 28 52 40 55 40S57 26 62 26')+knob(78,20)+keys(70,38,3,3)+knob(25,79,4)+knob(75,79,4)+line('M25 84.600V100M75 84.600V100'),ports:[{id:'p1',x:.25,y:1},{id:'p2',x:.75,y:1}],words:'vna network analyzer'}),
 spectrum:at({name:'頻譜分析儀',group:'儀器與接頭',width:32,height:18,glyph:front+screen(60,56)+line('M6 56L10 52L13 57L17 51L21 56L25 53L29 57L32 50L34 24L36 50L40 57L44 52L48 56L52 51L56 57L60 53L66 56')+keys(72,10,3,4,5,7,9,12)+knob(85,70),ports:[{id:'in',x:0,y:.5},{id:'side',x:1,y:.5}],words:'spectrum signal analyzer sa 訊號分析儀'}),
 siggen:at({name:'訊號產生器',group:'儀器與接頭',width:32,height:18,glyph:front+screen(50,46)+line('M6 25H56M6 40H56M31 9V25')+knob(72,36)+keys(66,10,4,1,5,7,8,12)+keys(84,28,2,3,5,7,8,12)+keys(8,68,6,1,5,8,8,12)+knob(88,78,4),ports:[{id:'out',x:1,y:.5},{id:'side',x:0,y:.5}],words:'signal generator sg 訊號源'}),
 supply:at({name:'電源供應器',group:'儀器與接頭',width:36,height:10,glyph:front+'<rect x="4" y="22" width="62" height="42"/>'+line('M19.500 22V64M35 22V64M50.500 22V64')+keys(71,16,1,3,7,12,8,22)+keys(82,16,3,3,3.500,12,5.500,22),ports:[{id:'v1',x:.25,y:0},{id:'v2',x:.75,y:0}],words:'dc power supply 電源 偏壓'}),
 powermeter:at({name:'功率計',group:'儀器與接頭',glyph:round+line('M22 62A32 32 0 0 1 78 62M50 66L67 38')+'<circle cx="50" cy="66" r="3.500" fill="currentColor"/>',ports:[L],words:'power meter'}),
 load:at({name:'匹配負載',group:'儀器與接頭',width:14,height:10,glyph:line('M0 50H12L18 18L30 82L42 18L54 82L66 18L72 50H84M84 16V84M92 30V70M100 42V58'),ports:[L],words:'load termination 50 ohm 終端'}),
 short:at({name:'短路',group:'儀器與接頭',width:10,height:10,glyph:line('M0 50H50M50 8V92')+line('M50 24L82 8M50 50L82 34M50 76L82 60'),ports:[L],words:'short'}),
 open:at({name:'開路',group:'儀器與接頭',width:10,height:10,glyph:line('M0 50H66')+'<circle cx="82" cy="50" r="14"/>',ports:[L],words:'open'}),
 connector:at({name:'接頭',group:'儀器與接頭',width:8,height:8,glyph:round+'<circle cx="50" cy="50" r="13" fill="currentColor"/>',through:both,passive:true,words:'connector sma n 2.92'}),
 cable:at({name:'纜線或傳輸線',group:'儀器與接頭',width:24,height:6,glyph:'<path d="M10 0H90C103 0 103 100 90 100H10C-3 100 -3 0 10 0Z"/>'+line('M10 0C23 0 23 100 10 100'),through:both,passive:true,words:'cable coax transmission line'}),
 dut:at({name:'待測物',group:'儀器與接頭',width:22,height:14,glyph:box,marks:mark('DUT',32),through:both,words:'dut device under test'}),
 block:at({name:'方塊',group:'圖形',width:24,height:14,glyph:box,through:both,words:'block box'}),
 rectangle:at({name:'矩形',group:'圖形',width:32,height:20,glyph:'<rect x="0" y="0" width="100" height="100"/>',ports:[],words:'rectangle 外框'}),
 ellipse:at({name:'橢圓',group:'圖形',width:26,height:18,glyph:round,ports:[],words:'ellipse circle 圓'}),
 semicircle:at({name:'半圓',group:'圖形',width:28,height:14,glyph:'<path d="M0 100A50 100 0 0 1 100 100Z"/>',ports:[],words:'half circle semicircle'}),
 quartercircle:at({name:'四分之一圓',group:'圖形',glyph:'<path d="M0 0A100 100 0 0 1 100 100H0Z"/>',ports:[],words:'quarter circle'}),
 arc:at({name:'圓弧',group:'圖形',width:28,height:14,glyph:line('M0 100A50 100 0 0 1 100 100'),ports:[],words:'arc 弧線'}),
 roundbox:at({name:'圓角矩形',group:'圖形',width:32,height:20,glyph:'<rect x="0" y="0" width="100" height="100" rx="12"/>',ports:[],words:'rounded rectangle'}),
 triangle:at({name:'三角形',group:'圖形',width:22,height:18,glyph:'<path d="M50 0L100 100H0Z"/>',ports:[],words:'triangle'}),
 rhombus:at({name:'菱形',group:'圖形',width:20,height:20,glyph:'<path d="M50 0L100 50L50 100L0 50Z"/>',ports:[],words:'diamond rhombus'}),
 trapezoid:at({name:'梯形',group:'圖形',width:26,glyph:'<path d="M20 0H80L100 100H0Z"/>',ports:[],words:'trapezoid'}),
 hexagon:at({name:'六邊形',group:'圖形',width:24,height:20,glyph:'<path d="M25 0H75L100 50L75 100H25L0 50Z"/>',ports:[],words:'hexagon'}),
 blockarrow:at({name:'粗箭頭',group:'圖形',width:24,height:14,glyph:'<path d="M0 28H62V0L100 50L62 100V72H0Z"/>',ports:[],words:'block arrow'}),
 annotation:at({name:'文字',group:'圖形',width:26,height:8,glyph:'',ports:[],words:'text label'}),
 image:at({name:'圖片',group:'圖形',width:64,height:42,glyph:'',ports:[],words:'image photo picture 照片'}),
} satisfies Record<string,SymbolSpec>;
export type SymbolKind=keyof typeof catalog;
export const spec=(kind:SymbolKind):SymbolSpec=>catalog[kind];
export const symbols=Object.fromEntries(Object.entries(catalog).map(([k,v])=>[k,(v as SymbolSpec).ports])) as Record<SymbolKind,readonly Port[]>;
export const GROUPS:readonly SymbolGroup[]=['放大','變頻','濾波','訊號源','控制','分路與合路','被動元件','GaN','MMIC','CMOS','數位','天線','儀器與接頭','圖形'];
/** Parts a library search returns, best first: name, then other words. */
export function findSymbols(query:string):SymbolKind[]{
 const q=query.trim().toLowerCase(),all=Object.keys(catalog) as SymbolKind[];if(!q)return all;
 const score=(k:SymbolKind)=>{const c=spec(k),n=c.name.toLowerCase(),w=[k as string,...(c.words??'').toLowerCase().split(' ')];return n===q||k===q?5:n.startsWith(q)?4:w.includes(q)?3:n.includes(q)?2:w.some(v=>v.startsWith(q))||c.group.toLowerCase().includes(q)?1:0};
 return all.map((k,i)=>({k,i,s:score(k)})).filter(v=>v.s).sort((a,b)=>b.s-a.s||a.i-b.i).map(v=>v.k);
}
