/** Impedance of PCB lines from their cross-section (quasi-static: no loss, no dispersion). Lengths in any one unit. */
export type LineKind='microstrip'|'stripline'|'cpwg';
export interface Stack{readonly kind:LineKind;/** Microstrip and CPWG: board height. Stripline: distance between the ground planes. */readonly height:number;readonly er:number;readonly thickness:number;/** CPWG only. */readonly gap:number}
export interface LineSize{readonly z0:number;readonly eeff:number}
const ETA=376.730313668;
/** K(k)/K(k') through the arithmetic-geometric mean. */
function ratio(k:number):number{const agm=(b:number)=>{let a=1;for(let i=0;i<40&&Math.abs(a-b)>1e-15*a;i++)[a,b]=[(a+b)/2,Math.sqrt(a*b)];return a};return agm(k)/agm(Math.sqrt(1-k*k))}
/** Hammerstad and Jensen, 1980. */
function microstrip(u:number,t:number,er:number):LineSize{
 const z01=(u:number)=>{const f=6+(2*Math.PI-6)*Math.exp(-((30.666/u)**.7528));return ETA/(2*Math.PI)*Math.log(f/u+Math.sqrt(1+(2/u)**2))};
 const d1=t>0?t/Math.PI*Math.log(1+4*Math.E/(t/Math.tanh(Math.sqrt(6.517*u))**2)):0,dr=.5*(1+1/Math.cosh(Math.sqrt(er-1)))*d1,u1=u+d1,ur=u+dr;
 const a=1+Math.log((ur**4+(ur/52)**2)/(ur**4+.432))/49+Math.log(1+(ur/18.1)**3)/18.7,b=.564*((er-.9)/(er+3))**.053,e=(er+1)/2+(er-1)/2*(1+10/ur)**(-a*b);
 return {z0:z01(ur)/Math.sqrt(e),eeff:e*(z01(u1)/z01(ur))**2};
}
/** Wheeler, 1978, with conductor thickness. */
function stripline(w:number,b:number,t:number,er:number):LineSize{
 const x=t/b,m=2/(1+2*x/(3*(1-x))),dw=x>0?x/(Math.PI*(1-x))*(1-.5*Math.log((x/(2-x))**2+(.0796*x/(w/b+1.1*x))**m)):0,v=w/(b-t)+dw,q=8/(Math.PI*v);
 return {z0:30/Math.sqrt(er)*Math.log(1+q/2*(q+Math.sqrt(q*q+6.27))),eeff:er};
}
/** Conformal mapping, thin conductor, ground below. */
function cpwg(w:number,gap:number,h:number,er:number):LineSize{
 const s=w+2*gap,q1=ratio(w/s),q2=ratio(Math.tanh(Math.PI*w/(4*h))/Math.tanh(Math.PI*s/(4*h))),eeff=(q1+er*q2)/(q1+q2);return {z0:ETA/2/Math.sqrt(eeff)/(q1+q2),eeff};
}
export function lineOf(s:Stack,width:number):LineSize{
 if(!(width>0&&s.height>0&&s.er>=1&&s.thickness>=0))throw Error('尺寸要大於 0，介電常數至少 1');
 if(s.kind==='stripline'){if(s.thickness>=s.height/2)throw Error('銅箔太厚');return stripline(width,s.height,s.thickness,s.er)}
 if(s.kind==='cpwg'){if(!(s.gap>0))throw Error('間隙要大於 0');return cpwg(width,s.gap,s.height,s.er)}
 return microstrip(width/s.height,s.thickness/s.height,s.er);
}
/** Width for a wanted impedance; undefined when no practical width (0.01 to 40 heights) gives it. */
export function widthFor(s:Stack,ohms:number):number|undefined{
 let lo=s.height*.01,hi=s.height*40;if(!(ohms<=lineOf(s,lo).z0&&ohms>=lineOf(s,hi).z0))return undefined;
 for(let i=0;i<80;i++){const m=Math.sqrt(lo*hi);if(lineOf(s,m).z0>ohms)lo=m;else hi=m}return Math.sqrt(lo*hi);
}
