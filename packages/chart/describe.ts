import {plainText} from '../format/rich-text';
import type {Curve} from '../model/curve';
import type {Plot} from '../model/plot';
const short=(v:number)=>String(Number(v.toPrecision(5))).replace('-','−');
const KIND={xy:'折線圖',smith:'Smith 圖',polar:'極座標圖'} as const,MANY=8;
/** The chart in words, for someone who cannot see it. The values themselves stand in the table below the chart. */
export function describePlot(p:Plot,curves:readonly Curve[]):string{
 const seen=curves.filter(c=>!c.hidden),names=seen.slice(0,MANY).map(c=>plainText(c.name)).join('、'),out=[plainText(p.title).trim(),KIND[p.kind]].filter(Boolean);
 if(p.kind==='xy'&&seen.length){const xs=seen.flatMap(c=>c.points.length?[c.points[0].x,c.points[c.points.length-1].x]:[]).filter(Number.isFinite),label=plainText(p.settings?.axisTitles?.x||seen[0].xLabel||'X');if(xs.length)out.push(`${label} 從 ${short(Math.min(...xs))} 到 ${short(Math.max(...xs))}`)}
 out.push(seen.length?`${seen.length} 條曲線：${names}${seen.length>MANY?' 等':''}`:'沒有曲線');return out.join('，');
}
