import {defaults,type Plot} from './plot';
import {validateAspectRatio} from './plot-view';
/** Shared intrinsic geometry for render, pointer projection and export. The published width is fixed;
 * custom ratio describes the entire SVG, including the bottom legend.
 * `compact` is a narrower, display-only layout for phones; exports never use it. */
export function chartGeometry(p:Pick<Plot,'settings'|'aspectRatio'>,visibleCount:number,dual:boolean,compact=false){
  validateAspectRatio(p.aspectRatio);
  const cfg=p.settings??defaults(),w=compact?480:900,base=compact?370:520,side=compact?68:76;
  const style=cfg.legendStyle??{background:'#ffffff',opacity:.94,border:true,columns:0};
  const cols=style.columns?Math.min(style.columns,compact?2:5,Math.max(1,visibleCount)):cfg.legend==='bottom'?Math.min(compact?2:5,Math.max(1,visibleCount)):Math.min(5,Math.max(1,Math.ceil(visibleCount/18)));
  const rows=Math.ceil(visibleCount/cols),lw=Math.min(w,cols*175+10),lh=rows*20+10;
  const bottomExtra=cfg.legend==='bottom'?(p.aspectRatio===undefined?Math.max(0,lh-30):visibleCount?lh:0):0;
  const H=p.aspectRatio===undefined?(cfg.legend==='bottom'?base+bottomExtra:Math.max(base,lh+60)):Math.round(w/p.aspectRatio);
  const h=p.aspectRatio===undefined?base:H-bottomExtra;
  if(p.aspectRatio!==undefined&&(h<300||(cfg.legend!=='bottom'&&cfg.legend!=='none'&&lh+60>H)))throw Error('圖表比例無法容納圖例，請增加高度或調整圖例欄數');
  return {legendY:p.aspectRatio===undefined?h-40:h-8,layout:{width:w,height:h,left:side,right:dual?side:22,top:45,bottom:65},H,cols,lw,lh,style,cx:w/2,cy:h/2-5,radius:Math.min(350,h/2-58)};
}
