/** Impedance of PCB lines from their cross-section (quasi-static, no loss). Lengths in any one unit. */
export type LineKind='microstrip'|'stripline'|'cpwg';
export interface Stack{readonly kind:LineKind;/** Microstrip and CPWG: board height. Stripline: distance between the ground planes. */readonly height:number;readonly er:number;readonly thickness:number;/** CPWG only. */readonly gap:number;
 /** Stripline only: from the copper to the nearer ground plane. Nothing when it is in the middle. */readonly near?:number}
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
/** Grounded coplanar line by conformal mapping. Below the copper as if it were flat, over the ground plane (G. Ghione,
 * C. U. Naldi, Electron. Lett. 19, 1983, 10.1049/el:19830500), above it with the side walls of the copper. */
function cpwg(w:number,gap:number,t:number,h:number,er:number):LineSize{
 const s=w+2*gap,above=ratio(wallsFlattened(w/2,w/2+gap,t)),below=ratio(Math.tanh(Math.PI*w/(4*h))/Math.tanh(Math.PI*s/(4*h))),eeff=(above+er*below)/(above+below);return {z0:ETA/2/Math.sqrt(eeff)/(above+below),eeff};
}
/** The flat line with the same field above it as copper of thickness t with its edges at a (strip) and b (ground), as the
 * ratio of its two edges. The map dz/dq = √((q²−A²)(q²−D²)/((q²−B²)(q²−G²))) takes the top of the strip to 0…A, its side
 * to A…B, the gap to B…G and the side of the ground to G…D; the four lengths a, t, b−a and t give A, B, G and D (S. Zhao,
 * S. Withington, D. J. Goldie, C. N. Thomas, Supercond. Sci. Technol. 2018, 10.1088/1361-6668/aacc53, eqs 36 and 38–41;
 * there both halves have half the thickness, here the copper stands on the board and the whole of it is above). */
function wallsFlattened(a:number,b:number,t:number):number{
 if(!(t>1e-6*Math.min(a,b-a)))return a/b;
 type Four=[number,number,number,number];const want=[a,t,b-a,t].map(Math.log),N=96;
 const points=(x:Four):Four=>{const A=Math.exp(x[0]),B=A+Math.exp(x[1]),G=B+Math.exp(x[2]);return [A,B,G,G+Math.exp(x[3])]};
 // q = from + (to−from) sin²s takes the roots at both ends away; the midpoint rule converges fast on what is left.
 const length=(from:number,to:number,[A,B,G,D]:Four)=>{let sum=0;for(let i=0;i<N;i++){const s=(i+.5)*Math.PI/2/N,sine=Math.sin(s),q=from+(to-from)*sine*sine;sum+=sine*Math.cos(s)*Math.sqrt(Math.abs((q-A)*(q+A)*(q-D)*(q+D)/((q-B)*(q+B)*(q-G)*(q+G))))}return sum*(to-from)*Math.PI/N};
 const miss=(x:Four)=>{const p=points(x);return want.map((v,i)=>Math.log(length(i?p[i-1]:0,p[i],p))-v)},size=(v:readonly number[])=>Math.hypot(...v);
 let x:Four=[Math.log(a),Math.log(Math.min(t,a)*.6),Math.log(Math.max(b-a-t,(b-a)*.2)),Math.log(Math.min(t,a)*.6)],f=miss(x);
 for(let k=0;k<60&&size(f)>1e-11;k++){
  const J=f.map(()=>[0,0,0,0]);for(let j=0;j<4;j++){const y:Four=[...x];y[j]+=1e-6;const g=miss(y);for(let i=0;i<4;i++)J[i][j]=(g[i]-f[i])/1e-6}
  const d=solve(J,f);if(!d.every(Number.isFinite))break;let step=Math.min(1,2/Math.max(...d.map(Math.abs))),next=x,g=f;
  for(;;step/=2){next=x.map((v,j)=>v-step*d[j]) as Four;g=miss(next);if(size(g)<size(f)||step<1e-6)break}
  if(!(size(g)<size(f)))break;x=next;f=g;
 }
 if(!(size(f)<1e-6))throw Error('間隙比銅箔窄太多，算不出來');const [,B,G]=points(x);return B/G;
}
/** Gauss elimination with pivots, for the four equations above. */
function solve(J:readonly number[][],f:readonly number[]):number[]{
 const m=J.map((row,i)=>[...row,f[i]]),n=f.length;
 for(let c=0;c<n;c++){let p=c;for(let i=c+1;i<n;i++)if(Math.abs(m[i][c])>Math.abs(m[p][c]))p=i;[m[c],m[p]]=[m[p],m[c]];for(let i=0;i<n;i++)if(i!==c){const k=m[i][c]/m[c][c];for(let j=c;j<=n;j++)m[i][j]-=k*m[c][j]}}
 return m.map((row,i)=>row[n]/row[i]);
}
/** From the copper of a stripline to the nearer and to the farther ground plane. */
export const planes=(s:Stack):readonly [number,number]=>{const near=s.near??(s.height-s.thickness)/2;return [near,s.height-s.thickness-near]};
export function lineOf(s:Stack,width:number):LineSize{
 if(!(width>0&&s.height>0&&s.er>=1&&s.thickness>=0))throw Error('尺寸要大於 0，介電常數至少 1');
 if(s.kind==='stripline'){
  const [near,far]=planes(s);if(!(near>0&&far>=near*(1-1e-9)))throw Error('銅箔離地的距離要大於 0，不超過一半');if(s.thickness>=near+s.thickness/2)throw Error('銅箔太厚');
  // Half of each of two centred lines side by side (R. E. Canright, IEEE Southeastcon 1990, 10.1109/SECON.1990.117950).
  const [a,b]=[near,far].map(h=>stripline(width,2*h+s.thickness,s.thickness,s.er).z0);return {z0:2/(1/a+1/b),eeff:s.er};
 }
 if(s.kind==='cpwg'){if(!(s.gap>0))throw Error('間隙要大於 0');return cpwg(width,s.gap,s.thickness,s.height,s.er)}
 return microstrip(width/s.height,s.thickness/s.height,s.er);
}
/** Width for a wanted impedance; undefined when no practical width (0.01 to 40 heights) gives it. */
export function widthFor(s:Stack,ohms:number):number|undefined{
 let lo=s.height*.01,hi=s.height*40;if(!(ohms<=lineOf(s,lo).z0&&ohms>=lineOf(s,hi).z0))return undefined;
 for(let i=0;i<80;i++){const m=Math.sqrt(lo*hi);if(lineOf(s,m).z0>ohms)lo=m;else hi=m}return Math.sqrt(lo*hi);
}
/** Effective permittivity at a frequency; lengths in millimetres here. `known` is false outside the sizes and frequencies
 * the authors give for their formula. The impedance has no such single answer on a line that is not TEM, so it stays the
 * quasi-static one. */
export function permittivityAt(s:Stack,width:number,ghz:number):{readonly eeff:number;readonly known:boolean}{
 const {eeff}=lineOf(s,width),h=s.height,er=s.er,u=width/h;if(!(ghz>=0))throw Error('頻率要大於 0');
 if(s.kind==='stripline'||er===1)return {eeff,known:true};
 if(s.kind==='microstrip'){
  // M. Kirschning, R. H. Jansen, Electron. Lett. 18, 1982, 10.1049/el:19820186: within 0.6 % of the field solution.
  const fn=ghz*h,p1=.27488+(.6315+.525/(1+.0157*fn)**20)*u-.065683*Math.exp(-8.7513*u),p2=.33622*(1-Math.exp(-.03442*er)),p3=.0363*Math.exp(-4.6*u)*(1-Math.exp(-((fn/38.7)**4.97))),p4=1+2.751*(1-Math.exp(-((er/15.916)**8)));
  return {eeff:er-(er-eeff)/(1+p1*p2*((.1844+p3*p4)*fn)**1.5763),known:u>=.1&&u<=100&&er<=20&&fn<=.13*299.792458};
 }
 // G. Hasnain, A. Dienes, J. R. Whinnery, IEEE Trans. Microw. Theory Tech. 34(6), 1986, 10.1109/TMTT.1986.1133427.
 const p=Math.log(u),slot=299.792458/(4*h*Math.sqrt(er-1)),g=Math.exp((.54-.64*p+.015*p*p)*Math.log(width/s.gap)+.43-.86*p+.54*p*p),root=Math.sqrt(eeff),x=ghz/slot;
 return {eeff:x>0?(root+(Math.sqrt(er)-root)/(1+g*x**-1.8))**2:eeff,known:u>=.1&&u<=5&&width/s.gap>=.1&&width/s.gap<=5&&er>=1.5&&er<=50&&x<=10};
}
