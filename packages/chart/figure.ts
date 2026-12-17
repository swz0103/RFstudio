import {renderPlot,type Plot,type Curve} from './multi';
/** Compose independent vector panels into one exportable figure. No raster
 * conversion; each panel preserves its axes, aspect ratio and source data.
 * Use export-local identities to avoid clip-path collisions, even when
 * an existing plot ID resembles another plot's inset ID. */
export function renderFigure(panels:readonly {plot:Plot;curves:Curve[]}[],columns:number,gap:number):string{
 if(!panels.length||panels.length>24||![1,2,3].includes(columns)||!Number.isFinite(gap)||gap<0||gap>100)throw Error('組圖需 1–24 張圖、1–3 欄及 0–100 間距');
 const width=900,cols=Math.min(columns,panels.length);
 const rendered=panels.map(({plot,curves},i)=>{
  const svg=renderPlot({...plot,id:'figure-panel-'+i},curves);
  const match=svg.match(/^<svg\b[^>]*\bviewBox="0 0 ([\d.]+) ([\d.]+)"/);
  if(!match)throw Error('圖表尺寸無效');const w=Number(match[1]),h=Number(match[2]);if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('圖表尺寸無效');
  return {svg,height:width*h/w};
 });
 let y=gap;const body:string[]=[];
 for(let i=0;i<rendered.length;i+=cols){const row=rendered.slice(i,i+cols),height=Math.max(...row.map(r=>r.height));for(const [j,r] of row.entries())body.push(r.svg.replace(/^<svg\b/, `<svg x="${gap+j*(width+gap)}" y="${y+(height-r.height)/2}" width="${width}" height="${r.height}" overflow="hidden"`));y+=height+gap;}
 const totalWidth=cols*width+(cols+1)*gap;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${y}" viewBox="0 0 ${totalWidth} ${y}"><rect width="${totalWidth}" height="${y}" fill="white"/>${body.join('')}</svg>`;
}
