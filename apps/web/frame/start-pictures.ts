/* Larger line drawings for what can be started, 190 by 116, in the one line weight of the icons. */
const wave=(x:number,y:number,w=9)=>`M${x} ${y}q${w/2}-5 ${w} 0t${w} 0`;
const PICTURES:Readonly<Record<string,string>>={
 receiver:`<path d="M12 32h20L22 44zM22 44v14h19M67 58h10M77 44v28l26-14zM103 58h13M142 58h9M151 44v28l26-14zM129 71v8"/><rect x="41" y="45" width="26" height="26" rx="2"/><path d="${wave(45,54)}${wave(45,63)}"/><circle cx="129" cy="58" r="13"/><path d="m120 49 18 18M138 49l-18 18"/><circle cx="129" cy="90" r="11"/><path d="${wave(122,90,7)}"/>`,
 xy:'<path d="M46 20v72h102"/><path d="M52 78c16 0 18-44 36-44s16 30 30 30 14-18 26-18"/>',
 smith:'<clipPath id="rf-start-smith"><circle cx="95" cy="58" r="42"/></clipPath><circle cx="95" cy="58" r="42"/><g clip-path="url(#rf-start-smith)"><path d="M53 58h84"/><circle cx="116" cy="58" r="21"/><circle cx="137" cy="16" r="42"/><circle cx="137" cy="100" r="42"/></g>',
 table:'<rect x="44" y="22" width="102" height="72" rx="2"/><path d="M44 42h102M44 59.500h102M44 77h102M78 22v72M112 22v72"/>',
 cal:'<rect x="42" y="30" width="106" height="56" rx="2"/><path d="M26 50h16v16H26zM148 50h16v16h-16zM42 58h46M102 58h46M88 42v32M102 42v32"/>',
 demo:'<rect x="44" y="22" width="102" height="72" rx="2"/><path d="M84 42v32l28-16z"/>',
};
export function startPicture(name:string):SVGSVGElement{const v=document.createElementNS('http://www.w3.org/2000/svg','svg');v.setAttribute('viewBox','0 0 190 116');v.setAttribute('aria-hidden','true');v.innerHTML=PICTURES[name]??'';return v}
