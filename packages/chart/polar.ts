import {validatePolarAppearance,type PolarAppearance} from '../model/polar-appearance';
/** Grid geometry uses the same center, radius and scale as the RF curve renderer.
 * Secondary labels may be omitted, never moved to an incorrect radial/angle position. */
export function polarGrid(cx:number,cy:number,radius:number,range:number,s:PolarAppearance,grid:boolean):string{
 validatePolarAppearance(s);let out='';
 const size=Math.min(s.labelSize,Math.max(5,radius/s.rings*.65));
 type Label={x:number;y:number;value:string;anchor:'start'|'middle'|'end';priority:number};const labels:Label[]=[];
 for(let k=1;k<=s.rings;k++){if(!grid&&k!==s.rings)continue;const r=radius*k/s.rings;out+=`<circle data-polar-ring="${k}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${k===s.rings?s.axisColor:s.gridColor}" stroke-width="${s.lineWidth}"/>`;if(grid&&s.labels)labels.push({x:cx+r-3,y:cy-5,value:Number((range*k/s.rings).toPrecision(3)).toString(),anchor:'end',priority:k===s.rings?0:3});}
 if(grid)for(let a=0;a<360;a+=s.angleStep){const v=a*Math.PI/180;out+=`<path data-polar-angle="${a}" d="M${cx} ${cy}L${cx+radius*Math.cos(v)} ${cy-radius*Math.sin(v)}" stroke="${s.gridColor}" stroke-width="${s.lineWidth}" fill="none"/>`;if(s.labels){const c=Math.cos(v),side=c>.3?'start':c<-.3?'end':'middle';labels.push({x:cx+(radius+(side==='middle'?16:9))*c,y:cy-(radius+(side==='middle'?16:9))*Math.sin(v)+size/3,value:`${a>180?a-360:a}°`,anchor:side,priority:a%90===0?1:2});}}
 // Font-independent conservative bounds: keep labels at their actual coordinates.
 const boxes:{l:number;r:number;t:number;b:number}[]=[];
 for(const a of labels.sort((a,b)=>a.priority-b.priority)){const w=a.value.length*size*.85, l=a.x-(a.anchor==='end'?w:a.anchor==='start'?0:w/2),box={l:l-2,r:l+w+2,t:a.y-size-2,b:a.y+size*.35+2};if(boxes.some(b=>box.l<b.r&&box.r>b.l&&box.t<b.b&&box.b>b.t))continue;boxes.push(box);out+=`<text data-polar-label="true" x="${a.x}" y="${a.y}" text-anchor="${a.anchor}" font-size="${size}" fill="${s.labelColor}">${a.value}</text>`;}
 return out;
}
