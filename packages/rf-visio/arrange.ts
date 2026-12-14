import {Drawing,Shape,shapeBounds} from "./drawing";
export type Alignment="left"|"center"|"right"|"top"|"middle"|"bottom";
function selection(d:Drawing,ids:readonly string[],min:number):Shape[]{
 const set=new Set(ids),s=d.shapes.filter(s=>set.has(s.id));
 if(s.length!==set.size||s.length<min)throw Error("Invalid selection");
 return s;
}
export function alignShapes(d:Drawing,ids:readonly string[],mode:Alignment):Drawing{
 const s=selection(d,ids,2).map(shapeBounds),left=Math.min(...s.map(x=>x.x)),right=Math.max(...s.map(x=>x.x+x.width)),top=Math.min(...s.map(x=>x.y)),bottom=Math.max(...s.map(x=>x.y+x.height));
 const set=new Set(ids);
 return {...d,shapes:d.shapes.map(x=>{if(!set.has(x.id))return x;
 const b=shapeBounds(x);
 switch(mode){
 case "left":return {...x,x:x.x+left-b.x};
 case "center":return {...x,x:x.x+(left+right-b.width)/2-b.x};
 case "right":return {...x,x:x.x+right-b.x-b.width};
 case "top":return {...x,y:x.y+top-b.y};
 case "middle":return {...x,y:x.y+(top+bottom-b.height)/2-b.y};
 case "bottom":return {...x,y:x.y+bottom-b.y-b.height};
 }})};
}
export function distributeShapes(d:Drawing,ids:readonly string[],axis:"horizontal"|"vertical"):Drawing{
 const s=selection(d,ids,3).map(x=>({id:x.id,...shapeBounds(x)})),pos=axis==="horizontal"?"x":"y",size=axis==="horizontal"?"width":"height";
 s.sort((a,b)=>a[pos]-b[pos]);
 const start=s[0][pos],end=Math.max(...s.map(x=>x[pos]+x[size]));
 const gap=(end-start-s.reduce((n,x)=>n+x[size],0))/(s.length-1);
 if(gap<0)throw Error("Insufficient space for non-overlapping distribution");
 let cursor=start;const positions=new Map<string,number>();
 for(const x of s){positions.set(x.id,cursor);cursor+=x[size]+gap;}
 return {...d,shapes:d.shapes.map(x=>positions.has(x.id)?{...x,[pos]:x[pos]+positions.get(x.id)!-shapeBounds(x)[pos]}:x)};
}
