import {svgCoordinate,reflectionCoordinate} from './coordinate';
import {polarGrid} from './polar';
import {markerNumbers} from '../model/marker';
import {validateRfRadius,rfDisplayRange} from '../model/rf-radius';
import {appearancePreset,validateAppearance,scientificAxes,axisDecoration,chartFontStack} from '../model/appearance';
import {renderScientificAxes} from './axes';
import {defaults,transform} from './settings';
import {axisMap} from './axis-map';
import {tightTarget} from './gutter';
import {viewport} from './viewport';
import {polarAppearanceDefaults} from '../model/polar-appearance';
import {chartGeometry,type ChartDisplay} from '../model/plot-geometry';
import {smithGrid} from './smith';
import {NetworkView,index} from '../model/network';
import type {Curve} from '../model/curve';
import type {Point} from '../model/point';
import {renderCurve,renderLegendSample} from './curve-render';
import {freeAxis,type Axis,type Note,type Plot} from '../model/plot';
import {plainText,richText} from '../format/rich-text';
import {renderBars,renderColorBar,renderErrorBars,renderMap,renderUnder} from './extras';
export type {Kind,Plot,TraceInput,Derivation} from '../model/plot';
export type {Curve} from '../model/curve';
export function complexTrace(n:NetworkView,i:number,j:number):Point[]{if(!Number.isInteger(i)||!Number.isInteger(j)||i<0||j<0||i>=n.ports||j>=n.ports)throw Error('埠超出範圍');return Array.from(n.freqHz,(_,k)=>{const a=index(n,k,i,j);return n.mask.at(a/2)!?{x:n.data.at(a)!,y:n.data.at(a+1)!}:{x:NaN,y:NaN}})}
export function nearest(p:Point[],x:number):number{let best=-1,d=Infinity;for(let i=0;i<p.length;i++){const q=p[i];if(Number.isFinite(q.x)&&Number.isFinite(q.y)&&Math.abs(q.x-x)<d){best=i;d=Math.abs(q.x-x)}}return best}
/** Legend text is limited to the width of 20 Latin characters (a CJK character takes 5/3). File names share
 * their start, while the parameter (S2,1) is at the end, so the middle is shortened. */
export function legendName(name:string):string{
 const plain=plainText(name);if(plain!==name)return [...plain].length<=20?name:legendName(plain);
 const c=[...name],size=(ch:string)=>ch.charCodeAt(0)>0x2e7f?5/3:1,total=(v:string[])=>v.reduce((n,ch)=>n+size(ch),0);
 if(total(c)<=20)return name;
 const take=(v:string[],limit:number)=>{let n=0;return v.filter(ch=>(n+=size(ch))<=limit)};
 const tail=take([...c].reverse(),11).reverse();return take(c,19-total(tail)).join('')+'…'+tail.join('');
}
/** Line width of a workbench curve until the user picks one; fine enough for noisy sweeps in print. */
export const TIDY_LINE=1.3;
/** With a single file the file name in every legend entry says nothing, so only the parameter stays. */
export function shortNames<T extends {name:string}>(curves:readonly T[]):T[]{
 const split=curves.map(c=>/^(S\d+(?:,\d+)?)\s+(.+)$/.exec(c.name));
 return curves.length>0&&split.every(m=>m&&m[2]===split[0]![2])&&new Set(split.map(m=>m![1])).size===curves.length?curves.map((c,i)=>({...c,name:split[i]![1]})):[...curves];
}
/** Notes sit where the user put them; the arrow starts at the side of the text that faces its target. */
function renderNotes(notes:readonly Note[],X:(v:number)=>number,Y:(v:number)=>number,base:number,own:string,interactive:boolean):string{
 let out='';
 for(const [i,n] of notes.entries()){
  const x=X(n.x),y=Y(n.y);if(!Number.isFinite(x)||!Number.isFinite(y))continue;
  const size=n.size??base,color=n.color,font=n.font?` font-family="${chartFontStack(n.font)}"`:own;let part='';
  if(n.to){const tx=X(n.to.x),ty=Y(n.to.y);if(Number.isFinite(tx)&&Number.isFinite(ty)){
   const w=[...plainText(n.text)].reduce((s,ch)=>s+(ch.charCodeAt(0)>0x2e7f?1:.56),0)*size,cx=x+w/2,cy=y-size*.35,sx=tx<x-4?x-4:tx>x+w+4?x+w+4:cx,sy=sx===cx?(ty<cy?y-size:y+size*.35):cy,d=Math.hypot(tx-sx,ty-sy);
   if(d>8){const ux=(tx-sx)/d,uy=(ty-sy)/d,p=(a:number,b:number)=>`${svgCoordinate(tx-ux*a-uy*b)} ${svgCoordinate(ty-uy*a+ux*b)}`,c=color??'#171c21';part+=`<path d="M${svgCoordinate(sx)} ${svgCoordinate(sy)}L${p(7,0)}" stroke="${c}" stroke-width="1.1" fill="none"/><path d="M${p(0,0)}L${p(9,3.4)}L${p(9,-3.4)}Z" fill="${c}"/>`}}}
  part+=`<text x="${x}" y="${y}" text-anchor="start"${font}${n.size?` font-size="${n.size}"`:''}${color?` fill="${color}"`:''}>${richText(n.text)}</text>`;
  out+=interactive?`<g data-note="${i}">${part}</g>`:part;
 }
 return out;
}
/** Name for an axis whose curves are called differently: all the names while that stays short, else the unit they share. */
export function axisName(names:readonly string[]):string{
 const split=names.map(n=>/^(.*?)\s*\(([^()]+)\)$/.exec(n)),unit=split.length&&split.every(m=>m&&m[2]===split[0]![2])?split[0]![2]:'',all=(unit?split.map(m=>m![1]):names).join('、');
 return [...all].reduce((w,c)=>w+(c.charCodeAt(0)>0x2e7f?1:.55),0)<=14?all+(unit&&` (${unit})`):unit?`(${unit})`:'';
}
/** Width of one legend entry in publication-style charts. */
export const legendColumn=(curves:readonly {name:string}[],fontSize:number)=>Math.min(175,Math.ceil(40+Math.max(...curves.map(c=>[...plainText(legendName(c.name))].reduce((n,ch)=>n+(ch.charCodeAt(0)>0x2e7f?1:.6),0)))*fontSize));
export function renderPlot(p:Plot,curves:Curve[],interactive=false,display:ChartDisplay=false):string{
 const compact=display===true;
 const cfg=p.settings??defaults();const appearance=(p.kind==='xy'?cfg.appearance:cfg.rfAppearance)??appearancePreset('standard');validateAppearance(appearance);const ownFont=appearance.textFont?` font-family="${chartFontStack(appearance.textFont)}"`:'';curves=curves.filter(c=>!c.hidden);const mapped=curves.find(c=>c.map),keyed=curves.filter(c=>!c.map).length;if(cfg.tidy)curves=shortNames(curves).map(c=>c.width===undefined?{...c,width:TIDY_LINE}:c);const own=typeof display==='object'?display:undefined,legend=cfg.legend==='none'&&!cfg.legendAuto?'none':own?.corner??(cfg.legend==='none'?'top-right':cfg.legend);const v=p.kind==='xy'?viewport(p,curves,display):null;const dual=v?.dual??false;const g=chartGeometry(p,curves.length,dual,display),{H,style,cx,cy,radius,legendY}=g;let {cols,lh}=g;const {width:w,height:h,left:l,right:r,top:t,bottom:b}=g.layout;let body='';
 const manualRadius=p.kind!=='xy'?cfg.rfRadius:undefined;validateRfRadius(manualRadius,p.kind);const rfRange=v?1:rfDisplayRange(curves,manualRadius);const R=radius/rfRange;if(!v&&(!Number.isFinite(R)||R<=0))throw Error('RF 資料超出可顯示範圍');const dx=v?.x??[0,1],dl=v?.left??[0,1],dr=v?.right??[0,1],maps={x:axisMap(dx,cfg.x),left:axisMap(dl,cfg.left),right:axisMap(dr,cfg.right)};
 const X=p.kind==='xy'?(x:number)=>l+maps.x.at(transform(x,cfg.x))*(w-l-r):(x:number)=>reflectionCoordinate(x,cx,R);
 const Y=(y:number,axis:'left'|'right'='left')=>{if(p.kind!=='xy')return reflectionCoordinate(y,cy,-R);return h-b-maps[axis].at(transform(y,cfg[axis]))*(h-t-b)};
 const tick=(v:number,axis:'x'|'left'|'right')=>Number((cfg[axis].scale==='log'?10**v:v).toPrecision(5)).toString();
 const line=(d:string,c=appearance.gridColor,sw=.7)=>`<path d="${d}" stroke="${c}" stroke-width="${sw}" fill="none"/>`;
 const text=(x:number,y:number,v:string,anchor='middle',font='')=>`<text x="${x}" y="${y}" text-anchor="${anchor}"${font}>${richText(v)}</text>`;
 const editTarget=(key:string,markup:string)=>interactive?`<g data-plot-edit="${key}">${markup}</g>`:markup;
 if(p.kind==='xy'){const drawn=[cfg.x,cfg.left,...(dual?[cfg.right]:[])],sci=scientificAxes(appearance)||drawn.some(a=>a.step!==undefined||a.minorStep!==undefined||a.from!==undefined||a.format||a.reversed||a.break);if(sci){const axes=renderScientificAxes({left:l,right:w-r,top:t,bottom:h-b},{domain:dx,axis:cfg.x},{domain:dl,axis:cfg.left},dual?{domain:dr,axis:cfg.right}:null,appearance,editTarget,typeof display==='object'&&display.tight?tightTarget(h-t-b):typeof display==='object'?Math.max(3,Math.min(9,Math.round((h-t-b)/90))):compact?4:6);body+=axes}else{const n=compact?3:5;for(let k=0;k<=n;k++){const x=l+k*(w-l-r)/n,y=t+k*(h-t-b)/n;body+=(appearance.grid?line(`M${x} ${t}V${h-b} M${l} ${y}H${w-r}`):'')+editTarget('x',text(x,h-b+20,tick(dx[0]+(dx[1]-dx[0])*k/n,'x')))+editTarget('left',text(l-8,y+4,tick(dl[1]-(dl[1]-dl[0])*k/n,'left'),'end'));if(dual)body+=editTarget('right',text(w-r+8,y+4,tick(dr[1]-(dr[1]-dr[0])*k/n,'right'),'start'))}body+=line(`M${l} ${t}V${h-b}H${w-r}`,appearance.axisColor,1)}const joined=(v:readonly (string|undefined)[])=>v.length===1?v[0]!:axisName(v as string[]);const xl=[...new Set(curves.map(c=>c.xLabel).filter(Boolean))],yl=[...new Set(curves.filter(c=>c.axis!=='right').map(c=>c.yLabel).filter(Boolean))],yr=[...new Set(curves.filter(c=>c.axis==='right').map(c=>c.yLabel).filter(Boolean))];const named=cfg.axisTitles??{},pick=(k:'x'|'left'|'right',auto:string)=>named[k]?.trim()?named[k]!:auto;const bold=sci&&axisDecoration(appearance).titleBold?` font-weight="bold" font-size="${appearance.fontSize+1}"`:'';const role=(k:string)=>sci?` data-axis-title="${k}"`:'';const xTitle=pick('x',joined(xl)||'X');if(sci&&appearance.open){const head=(k:'x'|'left'|'right',x:number,y:number,anchor:string,v:string)=>`<text x="${x}" y="${y}" text-anchor="${anchor}" font-weight="600"${ownFont}${role(k)}>${richText(v)}</text>`;body+=editTarget('x',head('x',w-r,h-b+42,'end',xTitle))+editTarget('left',head('left',l,t-16-g.head*20,'start',pick('left',joined(yl)||'Y')))+(dual?editTarget('right',head('right',w-r,t-16-g.head*20,'end',pick('right',joined(yr)||'Y'))):'')}else{body+=editTarget('x',sci?`<text x="${(l+w-r)/2}" y="${h-b+(appearance.tickDirection==='in'?38:44)}" text-anchor="middle"${ownFont}${bold}${role('x')}>${richText(xTitle)}</text>`:text(w/2,h-b+39,xTitle,'middle',ownFont));body+=`<text transform="translate(16 ${h/2-10}) rotate(-90)" text-anchor="middle"${ownFont}${bold}${role('left')}>${richText(pick('left',joined(yl)||'Y'))}</text>`;if(dual)body+=`<text transform="translate(${w-16} ${h/2-10}) rotate(90)" text-anchor="middle"${ownFont}${bold}${role('right')}>${richText(pick('right',joined(yr)||'Y'))}</text>`}}else if(p.kind==='smith'){body+=smithGrid(p.grid,cx,cy,R,cfg.rfAppearance,cfg.smithAppearance).replaceAll("rfUnit","rfUnit-"+p.id.replace(/[^a-zA-Z0-9_-]/g,"_")).replaceAll("smithLabelClear","smithLabelClear-"+p.id.replace(/[^a-zA-Z0-9_-]/g,"_"))}else if(cfg.polarAppearance||cfg.tidy){body+=polarGrid(cx,cy,radius,rfRange,cfg.polarAppearance??polarAppearanceDefaults(cfg.rfAppearance),appearance.grid)}else{for(let k=1;k<=5;k++){if(!appearance.grid&&k!==5)continue;body+=`<circle cx="${cx}" cy="${cy}" r="${radius*k/5}" fill="none" stroke="${cfg.rfAppearance?(k===5?appearance.axisColor:appearance.gridColor):'#cbd7e3'}"/>`;if(appearance.grid)body+=text(cx+radius*k/5-4,cy-5,(radius*k/5/R).toPrecision(2),'end')}if(appearance.grid)for(let a=0;a<360;a+=30){const v=a*Math.PI/180;body+=line(`M${cx} ${cy}L${cx+radius*Math.cos(v)} ${cy-radius*Math.sin(v)}`);body+=text(cx+(radius+16)*Math.cos(v),cy-(radius+16)*Math.sin(v)+4,`${a>180?a-360:a}°`)}}
 const frame={left:l,right:w-r,top:t,bottom:h-b,reversed:{left:p.kind==='xy'&&!!cfg.left.reversed,right:p.kind==='xy'&&!!cfg.right.reversed}},ink=(c:Curve)=>/^#[0-9a-f]{6}$/i.test(c.color)?c.color:'#315d89';
 const spans=(lo:number,size:number,gap?:readonly [number,number])=>gap?[[lo,gap[0]*size],[lo+gap[1]*size,(1-gap[1])*size]]:[[lo,size]],flip=(g?:readonly [number,number])=>g&&[1-g[1],1-g[0]] as const;
 // Nothing is drawn in the blank of a broken axis. A break of one Y axis only cuts the curves of that axis.
 const shown=(axis?:'left'|'right')=>spans(l,w-l-r,maps.x.gap).flatMap(([x,wide])=>spans(t,h-t-b,axis&&flip(maps[axis].gap)).map(([y,high])=>`<rect x="${x}" y="${y}" width="${wide}" height="${high}"/>`)).join('');
 const broken=p.kind==='xy'?(['left','right'] as const).filter(k=>maps[k].gap&&(k==='left'||dual)):[],side=(axis:'x'|'left'|'right'|undefined,markup:string)=>markup&&(broken as readonly string[]).includes(axis??'left')?`<g clip-path="url(#${clip}-${axis??'left'})">${markup}</g>`:markup;
 const clip='plot-clip-'+p.id;const rfClip='rf-limit-'+p.id;if(manualRadius!==undefined){body+=`<defs><clipPath id="${rfClip}"><circle cx="${cx}" cy="${cy}" r="${radius}"/></clipPath></defs>`;if(p.kind==='smith'&&manualRadius>1)body+=`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${cfg.rfAppearance?appearance.axisColor:'#cbd7e3'}"/>`;} if(p.kind==='xy'){body+=`<defs><clipPath id="${clip}">${shown()}</clipPath>${broken.map(k=>`<clipPath id="${clip}-${k}">${shown(k)}</clipPath>`).join('')}</defs><g clip-path="url(#${clip})">`;for(const ref of cfg.references){const v=ref.axis==='x'?X(ref.value):Y(ref.value,ref.axis);if(Number.isFinite(v))body+=side(ref.axis,`<path d="${ref.axis==='x'?`M${v} ${t}V${h-b}`:`M${l} ${v}H${w-r}`}" stroke="#9b7866" stroke-dasharray="5 4"/>`)}for(const c of curves)if(c.map)body+=side(c.axis,renderMap(c,X,Y,frame));for(const [i,c] of curves.entries())if(c.fill||c.err){const under=side(c.axis,renderUnder(c,curves,ink(c),X,Y,frame));body+=interactive?`<g data-plot-curve="${i}">${under}</g>`:under}}
 // A name that would leave the frame goes to the other side of its marker.
 const markerName=(x:number,y:number,name:string)=>{const size=appearance.fontSize,out=p.kind==='xy'&&typeof display==='object'&&!!display.tight,right=out&&x+8+name.length*size*.65>frame.right,low=out&&y-10-size*.75<frame.top;return text(right?x-8:x+8,low?y+size+6:y-10,name,right?'end':'start')};
 const labels=markerNumbers(p.markers);for(const [curveIndex,c] of curves.entries()){if(c.map)continue;const color=ink(c),up=(y:number)=>Y(y,c.axis);const path=c.display==='bars'||c.binWidth!==undefined?renderBars(c,curves,color,X,up,frame)+renderErrorBars(c,'#171c21',X,up,frame):renderErrorBars(c,color,X,up,frame)+renderCurve(c.points,c,color,X,y=>Y(y,c.axis),p.kind==='xy',c.doubt);const clipped=manualRadius===undefined?side(c.axis,path):`<g clip-path="url(#${rfClip})">${path}</g>`;body+=interactive?`<g data-plot-curve="${curveIndex}">${clipped}</g>`:clipped;for(const [i,m] of p.markers.entries()){if(m.traceId!==c.id)continue;const q=c.points[m.index];if(!q||(manualRadius!==undefined&&Math.hypot(q.x,q.y)>manualRadius)||!Number.isFinite(X(q.x))||!Number.isFinite(Y(q.y,c.axis)))continue;body+=`<circle cx="${X(q.x)}" cy="${Y(q.y,c.axis)}" r="4" stroke="${color}" fill="white"/>`+markerName(X(q.x),Y(q.y,c.axis),`M${labels[i]}`)}}
 if(p.kind==='xy'){body+=renderNotes(cfg.notes,X,Y,appearance.fontSize,ownFont,interactive)+'</g>';if(mapped)body+=renderColorBar(mapped,frame,w,richText,appearance.axisColor)}
 if(legend!=='none'&&keyed){const sciLegend=p.kind==='xy'&&scientificAxes(appearance);const colW=sciLegend?legendColumn(curves,appearance.fontSize):175;if(sciLegend&&style.columns){cols=Math.max(1,Math.min(style.columns,keyed,Math.floor((w-l-r-10)/colW)));lh=Math.ceil(keyed/cols)*20+10}let lw=sciLegend?Math.min(style.columns?w:g.lw,cols*colW+10):g.lw;let lx=legend.endsWith('right')?w-lw-25:20,ly=legend==='bottom'?legendY:legend.startsWith('top')?50:Math.max(50,h-80-lh);if(sciLegend&&legend!=='bottom'){lx=legend.endsWith('right')?w-r-lw-10:l+10;ly=legend.startsWith('top')?t+10:Math.max(t+10,h-b-lh-10)}if(appearance.open&&p.kind==='xy'&&legend==='top-right'&&!cfg.legendPosition&&!style.columns){const most=Math.max(1,Math.floor((w-l-r)/colW));if(!g.head||curves.length*colW+10<=w-l-r-(dual?320:160)){cols=curves.length;lh=30;lw=cols*colW+10;lx=dual?(w-lw)/2:w-r-lw+10;ly=t-g.head*20-35}else if(Math.ceil(curves.length/most)<=g.head){cols=Math.min(most,curves.length);lh=Math.ceil(curves.length/cols)*20+10;lw=cols*colW+10;lx=l-8;ly=t-lh+2}}if(typeof display==='object'&&display.above&&!appearance.open){cols=Math.ceil(curves.length/display.above);lh=display.above*20;lw=cols*colW+10;lx=l+(w-l-r-lw)/2;ly=t-lh-7}else if(own?.beside){const wide=Math.min(175,legendColumn(curves,appearance.fontSize));lx=own.beside>0?4:w-wide-4;ly=legend.startsWith('bottom')?H-lh-4:4}else if(cfg.legendPosition){lx=cfg.legendPosition.x*(w-lw);ly=cfg.legendPosition.y*Math.max(0,H-lh)}body+=`<g data-legend="true" data-lw="${lw}" data-lh="${lh}" transform="translate(${lx} ${ly})">`+(sciLegend?`<rect width="${lw}" height="${lh}" fill="${style.background}" fill-opacity="${style.opacity}" stroke="${style.border?appearance.axisColor:'none'}" stroke-width=".8"/>`:`<rect width="${lw}" height="${lh}" rx="3" fill="${style.background}" fill-opacity="${own?.beside&&!cfg.legendPosition?0:style.opacity}" stroke="${style.border?'#b9c9d9':'none'}"/>`);let slot=0;for(const [i,c] of curves.entries()){if(c.map)continue;const k=slot++,x=8+(k%cols)*colW,y=15+Math.floor(k/cols)*20;const item=renderLegendSample(x,y,c.binWidth===undefined?c:{...c,display:'bars'},c.color)+text(x+28,y+4,legendName(c.name),'start',ownFont);body+=interactive?`<g data-plot-curve="${i}">${item}</g>`:item}body+='</g>'}
 if(p.kind==='xy')for(const [insetIndex,inset] of (p.insets??(p.inset?[p.inset]:[])).entries()){
  if(![inset.min,inset.max].every(Number.isFinite)||inset.min>=inset.max||(cfg.x.scale==='log'&&inset.min<=0))throw Error('Invalid inset range');
  const settings=structuredClone(cfg);const plain=({step:_s,break:_b,...a}:Axis)=>freeAxis(a);settings.x={...plain(settings.x),min:inset.min,max:inset.max};settings.left=plain(settings.left);settings.right=plain(settings.right);settings.legend='none';delete settings.legendAuto;settings.references=[];settings.notes=[];settings.appearance={...appearance,title:false};
  const sub:Plot={...p,id:p.id+'-inset'+(insetIndex?'-'+insetIndex:''),inset:undefined,insets:undefined,xLink:undefined,settings,markers:[]};
  const selected=inset.traceIds===undefined?curves:curves.filter(c=>inset.traceIds!.includes(c.id));
  const local=selected.map(c=>({...c,points:c.points.filter(q=>Number.isFinite(q.x)&&q.x>=inset.min&&q.x<=inset.max)}));
  const inside=viewport(sub,local);
  for(const key of ['left','right'] as const){if(key==='right'&&!inside.dual)continue;const scale=settings[key].scale,[a,b]=inside[key],min=scale==='log'?10**a:a,max=scale==='log'?10**b:b;if(Number.isFinite(min)&&Number.isFinite(max)&&min<max&&(scale!=='log'||min>0))settings[key]={...settings[key],min,max};}
  if(inset.left)settings.left={...settings.left,...inset.left};if(inset.right)settings.right={...settings.right,...inset.right};
  const iw=(w-l-r)*.48,ih=(h-t-b)*.47,ix=inset.position.endsWith('right')?w-r-iw-8:l+8,iy=inset.position.startsWith('bottom')?h-b-ih-8:t+8;
  const nested=renderPlot(sub,selected,false,typeof display==='object'&&display.tight?{width:iw,height:ih,tight:true}:false).replace('<svg ',`<svg x="${ix}" y="${iy}" width="${iw}" height="${ih}" overflow="hidden" `);
  body+=`<g data-inset="true">${nested}<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="none" stroke="${appearance.axisColor}"/></g>`;
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${H}" font-family="${chartFontStack(appearance.font)}" font-size="${appearance.fontSize}" fill="${appearance.textColor}"><rect width="${w}" height="${H}" fill="${appearance.background}"/>${appearance.title?editTarget('title',text(w/2,20,p.title,'middle',ownFont)):''}${body}</svg>`
}
