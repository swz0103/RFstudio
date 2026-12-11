/** Transient inspection camera. All coordinates are intrinsic SVG units, never RF units. */
export interface Frame {width:number;height:number}
export interface Camera {x:number;y:number;scale:number}
export interface Fraction {x:number;y:number}
export const MAX_CAMERA_SCALE=8;
export const defaultCamera=():Camera=>({x:0,y:0,scale:1});
function finite(...values:number[]){if(!values.every(Number.isFinite))throw Error('檢視座標無效');}
function clamp(v:number,lo:number,hi:number){return Math.max(lo,Math.min(hi,v));}
export function constrainCamera(frame:Frame,camera:Camera):Camera{
 const {width:w,height:h}=frame;finite(w,h,camera.x,camera.y,camera.scale);if(w<=0||h<=0||camera.scale<=0)throw Error('檢視範圍無效');
 const scale=clamp(camera.scale,1,MAX_CAMERA_SCALE);return {x:clamp(camera.x,0,w-w/scale),y:clamp(camera.y,0,h-h/scale),scale};
}
/** Keep the same intrinsic point beneath the anchor, subject to canvas boundaries. */
export function transformCamera(frame:Frame,start:Camera,from:Fraction,to:Fraction,factor:number):Camera{
 const a=constrainCamera(frame,start);finite(from.x,from.y,to.x,to.y,factor);if(factor<=0)throw Error('檢視縮放倍率無效');
 const scale=clamp(a.scale*factor,1,MAX_CAMERA_SCALE);
 return constrainCamera(frame,{scale,x:a.x+frame.width*(from.x/a.scale-to.x/scale),y:a.y+frame.height*(from.y/a.scale-to.y/scale)});
}
export function cameraViewBox(frame:Frame,camera:Camera):string{
 const c=constrainCamera(frame,camera);return `${c.x} ${c.y} ${frame.width/c.scale} ${frame.height/c.scale}`;
}
