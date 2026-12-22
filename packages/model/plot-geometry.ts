import {defaults,type Plot} from './plot';
import {validateAspectRatio} from './plot-view';
/** Shared intrinsic geometry for render, pointer projection and export. Publication width is fixed; compact display is opt-in.
 * custom ratio describes the entire SVG, including the bottom legend. */
export function chartGeometry(p:Pick<Plot,'settings'|'aspectRatio'>,visibleCount:number,dual:boolean,compact=false){
  validateAspectRatio(p.aspectRatio);
  const cfg=p.settings??defaults(),w=compact?480:900;
  const style=cfg.legendStyle??{background:'#ffffff',opacity:.94,border:true,columns:0};
  const cols=compact?Math.min(2,Math.max(1,visibleCount)):style.columns?Math.min(style.columns,Math.max(1,visibleCount)):cfg.legend==='bottom'?Math.min(5,Math.max(1,visibleCount)):Math.min(5,Math.max(1,Math.ceil(visibleCount/18)));
  const rows=Math.ceil(visibleCount/cols),lw=Math.min(w,cols*175+10),lh=rows*20+10;
  const bottomExtra=cfg.legend==='bottom'?(p.aspectRatio===undefined?Math.max(0,lh-30):visibleCount?lh:0):0;
  const baseHeight=compact?370:520;
  const H=p.aspectRatio===undefined?(cfg.legend==='bottom'?baseHeight+bottomExtra:Math.max(baseHeight,lh+60)):Math.round(w/p.aspectRatio);
  const h=p.aspectRatio===undefined?baseHeight:H-bottomExtra;
  if(p.aspectRatio!==undefined&&(h<300||(cfg.legend!=='bottom'&&cfg.legend!=='none'&&lh+60>H)))throw Error('圖表比例無法容納圖例，請增加高度或調整圖例欄數');
  return {legendY:p.aspectRatio===undefined?h-40:h-8,layout:{width:w,height:h,left:compact?68:76,right:dual?(compact?68:76):22,top:45,bottom:65},H,cols,lw,lh,style,cx:w/2,cy:h/2-5,radius:Math.min(350,h/2-58)};
}
