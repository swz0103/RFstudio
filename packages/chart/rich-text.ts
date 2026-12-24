/** Text as engineers write it: S_{21}, 10^{-3}, \mu, \Omega. Braces are required, so a file name such as
 * `board_2` stays as typed. */
const SYMBOLS:Record<string,string>={alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',phi:'φ',chi:'χ',psi:'ψ',omega:'ω',
 Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',pm:'±',times:'×',cdot:'·',deg:'°',infty:'∞',le:'≤',ge:'≥',ne:'≠',approx:'≈',sqrt:'√',angle:'∠',partial:'∂',ohm:'Ω'};
export const symbolNames=SYMBOLS;
interface Part{readonly text:string;readonly level:-1|0|1}
function parts(source:string):Part[]{
 const text=source.replace(/\\([A-Za-z]+) ?/g,(whole,name:string)=>Object.prototype.hasOwnProperty.call(SYMBOLS,name)?SYMBOLS[name]:whole),out:Part[]=[];let last=0;
 for(const m of text.matchAll(/([_^])\{([^{}]*)\}/g)){if(m.index>last)out.push({text:text.slice(last,m.index),level:0});if(m[2])out.push({text:m[2],level:m[1]==='^'?1:-1});last=m.index+m[0].length}
 if(last<text.length||!out.length)out.push({text:text.slice(last),level:0});return out;
}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export const plainText=(s:string)=>parts(s).map(p=>p.text).join('');
/** SVG text content. Ordinary text comes out exactly as plain escaping would give it. */
export function richText(s:string):string{
 let out='',shift=0;
 for(const p of parts(s)){const at=p.level===1?-.38:p.level===-1?.24:0,move=at-shift;shift=at;
  if(p.level){out+=`<tspan dy="${+(move/.72).toFixed(3)}em" font-size="72%">${esc(p.text)}</tspan>`;continue}
  out+=move?`<tspan dy="${+move.toFixed(3)}em">${esc(p.text)}</tspan>`:esc(p.text)}
 return out;
}
