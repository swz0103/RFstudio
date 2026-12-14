/** RF engineering drawing model. No dependency on calibration or DOM. */
export type SymbolKind = "amplifier" | "attenuator" | "filter" | "coupler" | "splitter" | "mixer" | "switch" | "vna" | "source" | "load";
export type Port = { id: string; x: number; y: number };
const left = {id:"in",x:0,y:.5};
const right = {id:"out",x:1,y:.5};
export const symbols: Record<SymbolKind, readonly Port[]> = {
 amplifier:[left,right], attenuator:[left,right], filter:[left,right],
 coupler:[{id:"in",x:0,y:.25},{id:"out",x:1,y:.25},{id:"coupled",x:1,y:.75},{id:"isolated",x:0,y:.75}],
 splitter:[left,{id:"out1",x:1,y:.25},{id:"out2",x:1,y:.75}],
 mixer:[left,right,{id:"lo",x:.5,y:1}], switch:[left,{id:"out1",x:1,y:.25},{id:"out2",x:1,y:.75}],
 vna:[{id:"p1",x:.25,y:1},{id:"p2",x:.75,y:1}], source:[right],load:[left]
};
export type ShapeStyle={stroke:string;strokeWidth:number;lineType:"solid"|"dash"|"dot";fill:string;opacity:number;fontSize:number;textColor:string};
export const defaultStyle:Readonly<ShapeStyle>=Object.freeze({stroke:"#243247",strokeWidth:2,lineType:"solid",fill:"none",opacity:1,fontSize:12,textColor:"#243247"});
export function validateStyle(value:unknown):ShapeStyle{
 if(!value||typeof value!=="object")throw Error("Invalid style");
 const s=value as ShapeStyle;
 const color=(x:unknown)=>typeof x==="string"&&/^#[0-9a-f]{6}$/i.test(x);
 if(!color(s.stroke)||!color(s.textColor)||!(s.fill==="none"||color(s.fill))||!["solid","dash","dot"].includes(s.lineType)||!Number.isFinite(s.strokeWidth)||s.strokeWidth<.25||s.strokeWidth>20||!Number.isFinite(s.opacity)||s.opacity<0||s.opacity>1||!Number.isFinite(s.fontSize)||s.fontSize<6||s.fontSize>96)throw Error("Invalid style");
 return {stroke:s.stroke,strokeWidth:s.strokeWidth,lineType:s.lineType,fill:s.fill,opacity:s.opacity,fontSize:s.fontSize,textColor:s.textColor};
}
export type Shape = {id:string; kind:SymbolKind; x:number; y:number; width:number; height:number; label:string;style?:ShapeStyle;rotation?:number;flipX?:boolean;flipY?:boolean};
export type Endpoint = {shapeId:string; portId:string};
export type Connector = {id:string; from:Endpoint; to:Endpoint};
export type Drawing = {version:1; shapes:Shape[]; connectors:Connector[]};
export function emptyDrawing(): Drawing {return {version:1,shapes:[],connectors:[]};}
export function portPosition(d:Drawing,e:Endpoint): {x:number;y:number} {
 const s=d.shapes.find(s=>s.id===e.shapeId);
 if(!s) throw new Error("Unknown shape");
 const p=symbols[s.kind].find(p=>p.id===e.portId);
 if(!p) throw new Error("Unknown port");
 return transformPoint(s,p.x*s.width,p.y*s.height);
}
export function addShape(d:Drawing,s:Shape):Drawing {
 if((s.rotation!==undefined&&!Number.isFinite(s.rotation))||(s.flipX!==undefined&&typeof s.flipX!=='boolean')||(s.flipY!==undefined&&typeof s.flipY!=='boolean'))throw Error('Invalid transform');
 if(!s.id || d.shapes.some(x=>x.id===s.id)||!Object.prototype.hasOwnProperty.call(symbols,s.kind)||![s.x,s.y,s.width,s.height].every(Number.isFinite)||s.width<=0||s.height<=0) throw new Error("Invalid shape");
 return {...d,shapes:[...d.shapes,{...s,...(s.style===undefined?{}:{style:validateStyle(s.style)})}]};
}
export function connect(d:Drawing,c:Connector):Drawing {
 if(!c.id||d.connectors.some(x=>x.id===c.id)|| (c.from.shapeId===c.to.shapeId&&c.from.portId===c.to.portId)) throw new Error("Invalid connector");
 portPosition(d,c.from);portPosition(d,c.to);
 return {...d,connectors:[...d.connectors,{...c,from:{...c.from},to:{...c.to}}]};
}
export function moveShape(d:Drawing,id:string,x:number,y:number):Drawing {
 if(!Number.isFinite(x)||!Number.isFinite(y)||!d.shapes.some(s=>s.id===id)) throw new Error("Invalid move");
 return {...d,shapes:d.shapes.map(s=>s.id===id?{...s,x,y}:s)};
}
export function removeShape(d:Drawing,id:string):Drawing {
 return {...d,shapes:d.shapes.filter(s=>s.id!==id),connectors:d.connectors.filter(c=>c.from.shapeId!==id&&c.to.shapeId!==id)};
}

export function styleShapes(d:Drawing,ids:readonly string[],patch:Partial<ShapeStyle>):Drawing{
 const set=new Set(ids);
 if(!set.size||[...set].some(id=>!d.shapes.some(s=>s.id===id)))throw Error("Invalid selection");
 return {...d,shapes:d.shapes.map(s=>set.has(s.id)?{...s,style:validateStyle({...defaultStyle,...s.style,...patch})}:s)};
}

export function setGeometry(d:Drawing,id:string,patch:Partial<Pick<Shape,"x"|"y"|"width"|"height">>,lockAspect=false):Drawing{
 const s=d.shapes.find(s=>s.id===id);if(!s)throw Error("Unknown shape");
 const n={...s,x:patch.x??s.x,y:patch.y??s.y,width:patch.width??s.width,height:patch.height??s.height};
 if(lockAspect){if(patch.width!==undefined)n.height=s.height*n.width/s.width;else if(patch.height!==undefined)n.width=s.width*n.height/s.height;}
 if(![n.x,n.y,n.width,n.height,n.x+n.width,n.y+n.height].every(Number.isFinite)||n.width<=0||n.height<=0)throw Error("Invalid geometry");
 return {...d,shapes:d.shapes.map(s=>s.id===id?n:s)};
}

export function transformPoint(s:Shape,x:number,y:number,inverse=false):{x:number;y:number}{
 const a=(s.rotation??0)*Math.PI/180,c=Math.cos(a),q=Math.sin(a),fx=s.flipX?-1:1,fy=s.flipY?-1:1;
 if(inverse){const u=x-s.x-s.width/2,v=y-s.y-s.height/2;return {x:(c*u+q*v)*fx+s.width/2,y:(-q*u+c*v)*fy+s.height/2};}
 const u=(x-s.width/2)*fx,v=(y-s.height/2)*fy;
 return {x:s.x+s.width/2+c*u-q*v,y:s.y+s.height/2+q*u+c*v};
}
export function orientShapes(d:Drawing,ids:readonly string[],action:"rotate"|"flipX"|"flipY",angle=90):Drawing{
 const set=new Set(ids);if(!set.size||[...set].some(id=>!d.shapes.some(s=>s.id===id))||!Number.isFinite(angle))throw Error("Invalid orientation");
 return {...d,shapes:d.shapes.map(s=>!set.has(s.id)?s:action==="rotate"?{...s,rotation:((s.rotation??0)+angle)%360}:action==="flipX"?{...s,flipX:!s.flipX}:{...s,flipY:!s.flipY})};
}

export function shapeBounds(s:Shape):{x:number;y:number;width:number;height:number}{
 const a=(s.rotation??0)%360*Math.PI/180,c=Math.abs(Math.cos(a)),q=Math.abs(Math.sin(a));
 const width=c*s.width+q*s.height,height=q*s.width+c*s.height;
 return {x:s.x+(s.width-width)/2,y:s.y+(s.height-height)/2,width,height};
}
