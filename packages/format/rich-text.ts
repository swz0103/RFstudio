/** Text as engineers write it: S_{21} or S_21, 10^{-3}, \mu, \Omega, \b{bold} and \i{italic}. A word before the sign needs
 * braces, so a file name such as `board_2` stays as typed. */
const SYMBOLS:Record<string,string>={alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',phi:'φ',chi:'χ',psi:'ψ',omega:'ω',
 Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',pm:'±',times:'×',cdot:'·',deg:'°',infty:'∞',le:'≤',ge:'≥',ne:'≠',approx:'≈',sqrt:'√',angle:'∠',partial:'∂',ohm:'Ω'};
export interface Part{readonly text:string;readonly level:-1|0|1;readonly bold?:boolean;readonly italic?:boolean}
type Look=Omit<Part,'text'>;
/** `S_21`, `x^2` and `10^-3` without braces, when a single letter or a number stands before the sign and nothing after it. */
const SHORT=/(?<![\p{L}\p{N}_.\\}])(?:(\p{L})_([A-Za-z0-9]{1,2})|(\p{L}|\d+)\^([-−+]?\d{1,3}))(?![\p{L}\p{N}_^{]|\.[\p{L}\p{N}])/gu;
/** Where the brace opened just before `from` closes, or -1. */
function closing(s:string,from:number):number{let deep=1;for(let i=from;i<s.length;i++){if(s[i]==='{')deep++;else if(s[i]==='}'&&!--deep)return i}return -1}
function read(s:string,look:Look,out:Part[]){
 const say=(text:string,l=look)=>{if(!text)return;const last=out[out.length-1];if(last&&last.level===l.level&&!!last.bold===!!l.bold&&!!last.italic===!!l.italic)out[out.length-1]={...last,text:last.text+text};else out.push({...l,text})};
 const words=(t:string)=>{let last=0;for(const m of t.matchAll(SHORT)){const base=m[1]??m[3]!,small=m[2]??m[4]!;say(t.slice(last,m.index)+base);say(small,{...look,level:m[1]?-1:1});last=m.index+m[0].length}say(t.slice(last))};
 let last=0;const sign=/_\{|\^\{|\\b\{|\\i\{/g;
 for(let m=sign.exec(s);m;m=sign.exec(s)){const from=m.index+m[0].length,end=closing(s,from);if(end<0)continue;
  words(s.slice(last,m.index));const k=m[0];read(s.slice(from,end),k==='_{'?{...look,level:-1}:k==='^{'?{...look,level:1}:k==='\\b{'?{...look,bold:true}:{...look,italic:true},out);last=sign.lastIndex=end+1}
 words(s.slice(last));
}
/** The runs of a text that look alike, in order. */
export function textParts(source:string):Part[]{
 const text=source.replace(/\\([A-Za-z]+) ?/g,(whole,name:string)=>Object.prototype.hasOwnProperty.call(SYMBOLS,name)?SYMBOLS[name]:whole),out:Part[]=[];
 if(/[_^\\]/.test(text))read(text,{level:0},out);else out.push({text,level:0});return out.length?out:[{text:'',level:0}];
}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export const plainText=(s:string)=>textParts(s).map(p=>p.text).join('');
/** SVG text content. Ordinary text comes out exactly as plain escaping would give it. */
export function richText(s:string):string{
 let out='',shift=0;
 for(const p of textParts(s)){const at=p.level===1?-.38:p.level===-1?.24:0,move=at-shift;shift=at;
  const look=(p.bold?' font-weight="700"':'')+(p.italic?' font-style="italic"':'');
  if(p.level){out+=`<tspan dy="${+(move/.72).toFixed(3)}em" font-size="72%"${look}>${esc(p.text)}</tspan>`;continue}
  out+=move||look?`<tspan${move?` dy="${+move.toFixed(3)}em"`:''}${look}>${esc(p.text)}</tspan>`:esc(p.text)}
 return out;
}
/** The written form of runs of text: what `textParts` reads back. */
export const richSource=(parts:readonly Part[]):string=>parts.map(p=>{let t=p.text;if(!t||/[{}]/.test(t))return t;if(p.level)t=(p.level>0?'^{':'_{')+t+'}';if(p.italic)t='\\i{'+t+'}';return p.bold?'\\b{'+t+'}':t}).join('');
