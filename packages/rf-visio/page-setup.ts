import {MM} from './symbols';
/** Paper, colour and grid of one page, in drawing units of 1/96 inch. What is left out follows the program. */
export interface PageSetup{readonly width?:number;readonly height?:number;readonly color?:string;/** Distance of the thin grid lines, every fifth stronger; left out, the grid follows the ruler and the zoom. */readonly gap?:number;/** Steps in which things move; left out, the marks of the ruler. */readonly snap?:number;/** Where grid and rulers start. */readonly x?:number;readonly y?:number;readonly look?:'dots';/** Draw crossing wires without a bridge. */readonly flat?:true;/** Wires turn in sharp corners. */readonly sharp?:true;/** How the wires of this page run, when not at right angles. */readonly wires?:'straight'|'curved';/** Lines pulled out of the rulers: parts stop at them, prints and pictures leave them out. */readonly guides?:readonly {readonly axis:'x'|'y';readonly position:number}[]}
export {MM};
export const PAPER={width:1123,height:794};
export const PAPERS:readonly (readonly [string,string,number,number])[]=[['a4','A4 橫式',297,210],['a4p','A4 直式',210,297],['a3','A3 橫式',420,297],['a3p','A3 直式',297,420],['letter','Letter 橫式',279.4,215.9],['wide','16:9 簡報',338.7,190.5]];
export function validatePageSetup(value:unknown):PageSetup|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('頁面設定格式錯誤');const v=value as Record<string,unknown>,out:Record<string,unknown>={};
 const limits:Record<string,readonly [number,number]>={width:[50,20000],height:[50,20000],gap:[2,2000],snap:[.5,2000],x:[-1e5,1e5],y:[-1e5,1e5]};
 for(const [k,[lo,hi]] of Object.entries(limits)){const n=v[k];if(n===undefined)continue;if(typeof n!=='number'||!Number.isFinite(n)||n<lo||n>hi)throw Error('頁面設定超出範圍');out[k]=n}
 if((out.width===undefined)!==(out.height===undefined))throw Error('頁面設定格式錯誤');
 if(v.color!==undefined){if(typeof v.color!=='string'||!/^#[0-9a-f]{6}$/i.test(v.color))throw Error('頁面設定格式錯誤');out.color=v.color}
 if(v.look!==undefined){if(v.look!=='dots')throw Error('頁面設定格式錯誤');out.look=v.look}if(v.flat!==undefined){if(v.flat!==true)throw Error('頁面設定格式錯誤');out.flat=true}if(v.sharp!==undefined){if(v.sharp!==true)throw Error('頁面設定格式錯誤');out.sharp=true}
 if(v.wires!==undefined){if(v.wires!=='straight'&&v.wires!=='curved')throw Error('頁面設定格式錯誤');out.wires=v.wires}
 if(v.guides!==undefined){const g=v.guides;if(!Array.isArray(g)||g.length>100||g.some(q=>!q||q.axis!=='x'&&q.axis!=='y'||typeof q.position!=='number'||!Number.isFinite(q.position)||Math.abs(q.position)>1e5))throw Error('頁面設定格式錯誤');if(g.length)out.guides=g.map(q=>({axis:q.axis as unknown,position:q.position as unknown}))}
 return Object.keys(out).length?out as PageSetup:undefined;
}
export const paperOf=(p:PageSetup|undefined)=>({width:p?.width??PAPER.width,height:p?.height??PAPER.height});
const NICE=[.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100,200,500,1000,2000],into=(whole:number,v:number)=>Math.abs(whole/v-Math.round(whole/v))<1e-9;
/** The scale at this size on the screen, in millimetres: numbers on the ruler, grid lines between them, and the finest marks. Each divides the one before, so the grid always meets the ruler. */
export function scaleAt(pixelsPerMm:number):{readonly step:number;readonly line:number;readonly tick:number}{
 const pick=(from:number,pixels:number,whole?:number)=>NICE.find(v=>v>=from&&v*pixelsPerMm>=pixels&&(whole===undefined||into(whole,v)));
 const step=pick(1,48)??2000,line=pick(0,9.5,step)??step;return {step,line,tick:pick(0,3.2,line)??line};
}
/** Files read from Visio before the grid followed the view kept its millimetre grid as fixed numbers. */
const follows=(p:PageSetup|undefined)=>p?.gap===undefined||p.gap===18.898&&p.snap===3.78;
/** Height in the drawing at which Y is zero: the lower edge of the paper, unless the page has a start of its own. A start
 * closer to the top than one step only says where the lines run, as in files from Visio; it is counted on to the last line of the paper. */
function zeroY(p:PageSetup|undefined):number{
 const h=paperOf(p).height,turn=follows(p)?10*MM:p!.gap!,near=Math.round(h/turn)*turn,end=Math.abs(near-h)<.6?near:h;if(p?.y===undefined)return end;if(p.y>=turn)return p.y;
 const up=(((end-p.y)%turn)+turn)%turn;return end-(turn-up<.02?0:up);
}
/** The grid as it is at this view: it follows the ruler and the zoom unless the page has a distance of its own. */
export function gridAt(p:PageSetup|undefined,zoom:number){
 const own=follows(p)?undefined:p!.gap!,s=scaleAt(MM*zoom),snap=p?.gap!==undefined&&own===undefined?undefined:p?.snap;
 return {auto:own===undefined,gap:own??s.line*MM,strong:own===undefined?s.step*MM:own*5,snap:snap??(own===undefined?Math.max(1,s.line)*MM:own),/** Circuit symbols go to the finest marks of the ruler: their ports lie 7, 8 or 10 mm apart and would miss a wider grid. */part:snap??(own===undefined?Math.max(1,s.tick)*MM:own),ownSnap:snap,x:p?.x??0,y:zeroY(p)};
}
/** What a whole page is put to: the grid as it is at full size, whatever the view shows now. */
export const netOf=(p:PageSetup|undefined)=>{const g=gridAt(p,1);return {step:g.snap,x:g.x,y:g.y}};
