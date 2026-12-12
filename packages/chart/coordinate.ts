/** Plot-space projection and curve serialization are separate from RF data.
 * Coordinates are Float64 until the SVG boundary; never round source data. */
export const SVG_CURVE_DIGITS=4;
export function svgCoordinate(value:number):string {
 if(!Number.isFinite(value))throw Error('無效 SVG 座標');
 return value.toFixed(SVG_CURVE_DIGITS);
}
export function linearCoordinate(value:number,lo:number,hi:number,origin:number,span:number):number {
 return origin+(value-lo)/(hi-lo)*span;
}
export function verticalCoordinate(value:number,lo:number,hi:number,bottom:number,height:number):number {
 return bottom-(value-lo)/(hi-lo)*height;
}
export function reflectionCoordinate(value:number,center:number,signedRadius:number):number {
 return center+value*signedRadius;
}
