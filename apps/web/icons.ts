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
