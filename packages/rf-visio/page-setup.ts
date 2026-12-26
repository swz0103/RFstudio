/** Paper, colour and grid of one page, in drawing units of 1/96 inch. What is left out follows the program. */
export interface PageSetup{readonly width?:number;readonly height?:number;readonly color?:string;/** Distance of the thin grid lines; every fifth is stronger. */readonly gap?:number;/** Steps in which things move. */readonly snap?:number;/** Where the grid starts. */readonly x?:number;readonly y?:number;readonly look?:'dots';/** Draw crossing wires without a bridge. */readonly flat?:true;/** How the wires of this page run, when not at right angles. */readonly wires?:'straight'|'curved';/** Lines pulled out of the rulers: parts stop at them, prints and pictures leave them out. */readonly guides?:readonly {readonly axis:'x'|'y';readonly position:number}[]}
export const MM=96/25.4;
export const PAPER={width:1123,height:794},GRID={gap:20,snap:10};
export const PAPERS:readonly (readonly [string,string,number,number])[]=[['a4','A4 橫式',297,210],['a4p','A4 直式',210,297],['a3','A3 橫式',420,297],['a3p','A3 直式',297,420],['letter','Letter 橫式',279.4,215.9],['wide','16:9 簡報',338.7,190.5]];
export function validatePageSetup(value:unknown):PageSetup|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('頁面設定格式錯誤');const v=value as Record<string,unknown>,out:Record<string,unknown>={};
 const limits:Record<string,readonly [number,number]>={width:[50,20000],height:[50,20000],gap:[2,2000],snap:[.5,2000],x:[-1e5,1e5],y:[-1e5,1e5]};
 for(const [k,[lo,hi]] of Object.entries(limits)){const n=v[k];if(n===undefined)continue;if(typeof n!=='number'||!Number.isFinite(n)||n<lo||n>hi)throw Error('頁面設定超出範圍');out[k]=n}
 if((out.width===undefined)!==(out.height===undefined))throw Error('頁面設定格式錯誤');
 if(v.color!==undefined){if(typeof v.color!=='string'||!/^#[0-9a-f]{6}$/i.test(v.color))throw Error('頁面設定格式錯誤');out.color=v.color}
 if(v.look!==undefined){if(v.look!=='dots')throw Error('頁面設定格式錯誤');out.look=v.look}if(v.flat!==undefined){if(v.flat!==true)throw Error('頁面設定格式錯誤');out.flat=true}
 if(v.wires!==undefined){if(v.wires!=='straight'&&v.wires!=='curved')throw Error('頁面設定格式錯誤');out.wires=v.wires}
 if(v.guides!==undefined){const g=v.guides;if(!Array.isArray(g)||g.length>100||g.some(q=>!q||q.axis!=='x'&&q.axis!=='y'||typeof q.position!=='number'||!Number.isFinite(q.position)||Math.abs(q.position)>1e5))throw Error('頁面設定格式錯誤');if(g.length)out.guides=g.map(q=>({axis:q.axis as unknown,position:q.position as unknown}))}
 return Object.keys(out).length?out as PageSetup:undefined;
}
export const paperOf=(p:PageSetup|undefined)=>({width:p?.width??PAPER.width,height:p?.height??PAPER.height});
export const gridOf=(p:PageSetup|undefined)=>({gap:p?.gap??GRID.gap,snap:p?.snap??GRID.snap,x:p?.x??0,y:p?.y??0});
