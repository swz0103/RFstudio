import {Drawing,Shape} from "./drawing";
export type Alignment="left"|"center"|"right"|"top"|"middle"|"bottom";
function selection(d:Drawing,ids:readonly string[],min:number):Shape[]{
 const set=new Set(ids),s=d.shapes.filter(s=>set.has(s.id));
 if(s.length!==set.size||s.length<min)throw Error("Invalid selection");
 return s;
}
export function alignShapes(d:Drawing,ids:readonly string[],mode:Alignment):Drawing{
 const s=selection(d,ids,2),left=Math.min(...s.map(x=>x.x)),right=Math.max(...s.map(x=>x.x+x.width)),top=Math.min(...s.map(x=>x.y)),bottom=Math.max(...s.map(x=>x.y+x.height));
 const set=new Set(ids);
 return {...d,shapes:d.shapes.map(x=>{if(!set.has(x.id))return x;
 switch(mode){
 case "left":return {...x,x:left};
 case "center":return {...x,x:(left+right-x.width)/2};
 case "right":return {...x,x:right-x.width};
 case "top":return {...x,y:top};
 case "middle":return {...x,y:(top+bottom-x.height)/2};
 case "bottom":return {...x,y:bottom-x.height};
 }})};
}
export function distributeShapes(d:Drawing,ids:readonly string[],axis:"horizontal"|"vertical"):Drawing{
 const s=selection(d,ids,3),pos=axis==="horizontal"?"x":"y",size=axis==="horizontal"?"width":"height";
 s.sort((a,b)=>a[pos]-b[pos]);
 const start=s[0][pos],end=s[s.length-1][pos]+s[s.length-1][size];
 const gap=(end-start-s.reduce((n,x)=>n+x[size],0))/(s.length-1);
 if(gap<0)throw Error("Insufficient space for non-overlapping distribution");
 let cursor=start;const positions=new Map<string,number>();
 for(const x of s){positions.set(x.id,cursor);cursor+=x[size]+gap;}
 return {...d,shapes:d.shapes.map(x=>positions.has(x.id)?{...x,[pos]:positions.get(x.id)!}:x)};
}
