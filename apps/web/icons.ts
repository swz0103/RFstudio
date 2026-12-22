/** Presentation-only stroke icons (24×24). Decorative: always aria-hidden, accessible names stay on the buttons. */
const paths:Record<string,string>={
 import:'M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
 demo:'M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9',
 open:'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h7.5A1.5 1.5 0 0 1 20 8.5V10M3 6.5V18a1 1 0 0 0 1 1h13.2a1 1 0 0 0 .95-.68L21 11H7.4a1 1 0 0 0-.95.68L4 19',
 save:'M5 3h11l3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM8 3v5h7V3M8 21v-6h8v6',
 saveAs:'M12 21H7a2 2 0 0 1-2-2V3h11l3 3v4M8 3v5h7V3M8 21v-6h4M14.5 21v-2.5l5-5 2.5 2.5-5 5z',
 undo:'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
 redo:'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
 plus:'M12 5v14M5 12h14',
 panel:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 4v16',
 chart:'M4 4v16h16M7 15l4-5 3 3 5-7',
 export:'M12 3v12M7 10l5 5 5-5M4 21h16',
 list:'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
 trash:'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
 migrate:'M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4',
 binary:'M6 3h9l4 4v14H6zM14 3v5h5M9 12v5M13 12h2v5h-2z',
 json:'M9 4H7a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h2M15 4h2a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-2',
 folderIn:'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM12 10v6M9 13l3 3 3-3',
 zip:'M6 3h12v18H6zM12 3v2M12 7v2M12 11v2M10.5 15h3v3h-3z',
 nav:'M4 4h5v16H4zM13 6h7M13 12h7M13 18h7',
 keyboard:'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
 info:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
 chevronUp:'M6 15l6-6 6 6',
 wave:'M5 3h10l4 4v14H5zM14 3v5h5M8 15c1.5-4 2.5-4 4 0s2.5 4 4 0',
 table:'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h8M11 10v8',
 chevronDown:'M6 9l6 6 6-6',
 focus:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
 copy:'M8 8h12v12H8zM4 16V4h12',
 edit:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
 grid:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
 moon:'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
 calibrate:'M12 3v3M12 18v3M3 12h3M18 12h3M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 11v2',
 diagram:'M3 9h5v6H3zM16 4h5v6h-5zM16 14h5v6h-5zM8 12h4V7h4M12 12v5h4',
};
export function icon(name:keyof typeof paths|string):SVGSVGElement{
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','ui-icon');
 const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',paths[name]??'');svg.append(path);return svg;
}
/** Prefix existing controls with icons without changing their text (tests and screen readers use the text). */
export function decorate(map:Record<string,string>){
 for(const [id,name] of Object.entries(map)){
  const el=document.getElementById(id);if(!el)continue;
  const host=el instanceof HTMLInputElement?el.closest('label'):el;
  if(!host||host.querySelector(':scope > .ui-icon'))continue;
  host.classList.add('with-icon');host.prepend(icon(name));
 }
}
