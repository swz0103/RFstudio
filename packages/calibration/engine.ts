/**
 * RF calibration engine: one-port SOL (3-term), two-port SOLT (12-term) and T-parameter fixture de-embedding.
 * Pure functions over parsed Networks; every failure names the file or the frequency involved.
 */
import {index,type Network} from '../model/network';
import {C,c,ZERO,ONE,add,sub,mul,div,abs,finite,solve} from './complex';
import {IDEAL,openGamma,shortGamma,loadGamma,thruS,validateDefs,type StandardDefs} from './standards';

export type Method='sol'|'solt'|'deembed';
export interface Named {name:string;net:Network}
export interface CalOptions {z0:number;defs:StandardDefs}
export const DEFAULT_OPTIONS:CalOptions={z0:50,defs:IDEAL};

export const formatFreq=(f:number)=>f>=1e9?`${+(f/1e9).toPrecision(6)} GHz`:f>=1e6?`${+(f/1e6).toPrecision(6)} MHz`:f>=1e3?`${+(f/1e3).toPrecision(6)} kHz`:`${+f.toPrecision(6)} Hz`;
export class CalibrationError extends Error {constructor(message:string,readonly freqHz?:number){super(message);this.name='CalibrationError'}}
const ill=(f:number,what:string)=>new CalibrationError(`${formatFreq(f)} 條件不良：${what}`,f);

export const sAt=(n:Network,k:number,i:number,j:number):C=>{const p=index(n,k,i,j);return c(n.data[p],n.data[p+1])};

/** All inputs must share the same frequency grid; the first one is the reference. */
export function checkGrid(list:readonly Named[]):Float64Array{
 if(!list.length)throw new CalibrationError('沒有輸入檔');
 const ref=list[0],f0=ref.net.freqHz;
 for(const x of list.slice(1)){
  const f=x.net.freqHz;
  if(f.length!==f0.length)throw new CalibrationError(`頻率點數不符：「${x.name}」有 ${f.length} 點，「${ref.name}」有 ${f0.length} 點`);
  for(let k=0;k<f.length;k++){const tol=1e-9*Math.max(Math.abs(f0[k]),1);if(Math.abs(f[k]-f0[k])>tol)throw new CalibrationError(`頻率格點不符：「${x.name}」第 ${k+1} 點為 ${formatFreq(f[k])}，「${ref.name}」為 ${formatFreq(f0[k])}`,f0[k])}
 }
 return f0;
}
const needPorts=(x:Named,ports:number,label:string)=>{if(x.net.ports!==ports)throw new CalibrationError(`「${label}」需要 ${ports} 埠 Touchstone（.s${ports}p），「${x.name}」為 ${x.net.ports} 埠`)};
const checkOptions=(o:CalOptions)=>{if(!Number.isFinite(o.z0)||o.z0<=0)throw new CalibrationError('Z0 須為正數');validateDefs(o.defs)};

function makeNetwork(ports:number,freqHz:Float64Array,z0:number,cells:(k:number)=>C[]):Network{
 const n=ports*ports,data=new Float64Array(freqHz.length*n*2);
 for(let k=0;k<freqHz.length;k++){const v=cells(k);for(let p=0;p<n;p++){data[2*(k*n+p)]=v[p].re;data[2*(k*n+p)+1]=v[p].im}}
 return {ports,freqHz:Float64Array.from(freqHz),data,z0:Array.from({length:ports},()=>({re:z0,im:0})),waveDef:'power',mask:new Uint8Array(freqHz.length*n).fill(1),sourceId:''};
}

// ---------- One-port 3-term model ----------
/** e00 directivity, e11 source match, e10e01 reflection tracking. */
export interface OnePortTerms {ed:C;es:C;er:C}
/**
 * Γm = e00 + e10e01·Γa/(1 − e11·Γa)  ⇔  e00 + Γa·Γm·e11 − Γa·Δe = Γm, Δe = e00e11 − e10e01.
 * Three known standards give a 3×3 linear system in (e00, e11, Δe).
 */
export function solveOnePort(actual:readonly C[],measured:readonly C[],f:number):OnePortTerms{
 const A=actual.map((g,i)=>[ONE,mul(g,measured[i]),sub(ZERO,g)]);
 const x=solve(A,[...measured]);
 if(!x)throw ill(f,'三個標準件的量測值無法區分（檔案可能放錯欄位或重複）');
 const [ed,es,de]=x;const er=sub(mul(ed,es),de);
 if(!(abs(er)>1e-12))throw ill(f,'反射追蹤項趨近於零');
 return {ed,es,er};
}
/** Γa = (Γm − e00) / (e11(Γm − e00) + e10e01) */
export function correctOnePort(t:OnePortTerms,gm:C,f:number):C{
 const d=sub(gm,t.ed),den=add(mul(t.es,d),t.er);
 const g=div(d,den);if(!finite(g)||abs(den)<1e-15)throw ill(f,'修正分母趨近於零');return g;
}
/** Forward model, used by tests and for synthetic data. */
export function measureOnePort(t:OnePortTerms,ga:C):C{return add(t.ed,div(mul(t.er,ga),sub(ONE,mul(t.es,ga))))}

function standardsAt(o:CalOptions,f:number){return [shortGamma(o.defs.short,f,o.z0),openGamma(o.defs.open,f,o.z0),loadGamma()]}

export interface SolInputs {short:Named;open:Named;load:Named;dut:Named}
export function calibrateSol(inp:SolInputs,o:CalOptions=DEFAULT_OPTIONS):{network:Network;terms:OnePortTerms[]}{
 checkOptions(o);
 const labels:[keyof SolInputs,string][]=[['short','Short'],['open','Open'],['load','Load'],['dut','待測物']];
 for(const [k,l] of labels)needPorts(inp[k],1,l);
 const f=checkGrid(labels.map(([k])=>inp[k]));
 const terms:OnePortTerms[]=[];
 const network=makeNetwork(1,f,o.z0,k=>{
  const t=solveOnePort(standardsAt(o,f[k]),[sAt(inp.short.net,k,0,0),sAt(inp.open.net,k,0,0),sAt(inp.load.net,k,0,0)],f[k]);terms.push(t);
  return [correctOnePort(t,sAt(inp.dut.net,k,0,0),f[k])];
 });
 return {network,terms};
}

// ---------- Two-port 12-term SOLT ----------
export interface TwelveTerms {edf:C;esf:C;erf:C;exf:C;elf:C;etf:C;edr:C;esr:C;err:C;exr:C;elr:C;etr:C}
const S4=(n:Network,k:number):[C,C,C,C]=>[sAt(n,k,0,0),sAt(n,k,1,0),sAt(n,k,0,1),sAt(n,k,1,1)];

/** Forward 12-term model (S order: S11,S21,S12,S22). */
export function measureTwelveTerm(e:TwelveTerms,s:readonly C[]):[C,C,C,C]{
 const [s11,s21,s12,s22]=s,ds=sub(mul(s11,s22),mul(s21,s12));
 const df=add(sub(sub(ONE,mul(e.esf,s11)),mul(e.elf,s22)),mul(mul(e.esf,e.elf),ds));
 const dr=add(sub(sub(ONE,mul(e.esr,s22)),mul(e.elr,s11)),mul(mul(e.esr,e.elr),ds));
 return [
  add(e.edf,div(mul(e.erf,sub(s11,mul(e.elf,ds))),df)),
  add(e.exf,div(mul(e.etf,s21),df)),
  add(e.exr,div(mul(e.etr,s12),dr)),
  add(e.edr,div(mul(e.err,sub(s22,mul(e.elr,ds))),dr)),
 ];
}
/**
 * Derive the 12 terms at one frequency. Port-1 / port-2 reflection terms come from SOL on S11 / S22 of the
 * reflect-standard files; load match and transmission tracking from the thru; isolation is taken as zero
 * (or from an optional isolation measurement).
 */
export function solveTwelveTerm(stds:readonly C[],refl:{short:[C,C,C,C];open:[C,C,C,C];load:[C,C,C,C]},thruM:readonly C[],thruA:readonly C[],f:number,iso?:readonly C[]):TwelveTerms{
 const p1=solveOnePort(stds,[refl.short[0],refl.open[0],refl.load[0]],f);
 const p2=solveOnePort(stds,[refl.short[3],refl.open[3],refl.load[3]],f);
 const exf=iso?iso[1]:ZERO,exr=iso?iso[2]:ZERO;
 const [t11,t21,t12,t22]=thruA,dt=sub(mul(t11,t22),mul(t21,t12));
 const load=(t:OnePortTerms,gm:C,a11:C,a22:C,label:string)=>{
  // Γin seen at the reference plane, then remove the thru: Γin = a11 + a21a12·EL/(1 − a22·EL)
  const gin=correctOnePort(t,gm,f),x=sub(gin,a11),den=add(mul(t21,t12),mul(a22,x));
  const el=div(x,den);if(!finite(el)||abs(den)<1e-15)throw ill(f,`Thru 量測無法求出${label}負載匹配`);return el;
 };
 const elf=load(p1,thruM[0],t11,t22,'正向'),elr=load(p2,thruM[3],t22,t11,'反向');
 const df=add(sub(sub(ONE,mul(p1.es,t11)),mul(elf,t22)),mul(mul(p1.es,elf),dt));
 const dr=add(sub(sub(ONE,mul(p2.es,t22)),mul(elr,t11)),mul(mul(p2.es,elr),dt));
 if(!(abs(t21)>1e-12)||!(abs(t12)>1e-12))throw ill(f,'Thru 定義傳輸為零');
 const etf=div(mul(sub(thruM[1],exf),df),t21),etr=div(mul(sub(thruM[2],exr),dr),t12);
 if(!(abs(etf)>1e-12)||!(abs(etr)>1e-12))throw ill(f,'Thru 傳輸量測趨近於零（Thru 檔案是否正確？）');
 return {edf:p1.ed,esf:p1.es,erf:p1.er,exf,elf,etf,edr:p2.ed,esr:p2.es,err:p2.er,exr,elr,etr};
}
/** Classic 12-term correction (e.g. Keysight AN 1287-3). Returns [S11,S21,S12,S22]. */
export function correctTwelveTerm(e:TwelveTerms,m:readonly C[],f:number):[C,C,C,C]{
 const n11=div(sub(m[0],e.edf),e.erf),n21=div(sub(m[1],e.exf),e.etf),n12=div(sub(m[2],e.exr),e.etr),n22=div(sub(m[3],e.edr),e.err);
 const a=add(ONE,mul(n11,e.esf)),b=add(ONE,mul(n22,e.esr)),nn=mul(n21,n12);
 const d=sub(mul(a,b),mul(nn,mul(e.elf,e.elr)));
 if(!(abs(d)>1e-15))throw ill(f,'12 項修正分母趨近於零');
 const s=[
  div(sub(mul(n11,b),mul(e.elf,nn)),d),
  div(mul(n21,add(ONE,mul(n22,sub(e.esr,e.elf)))),d),
  div(mul(n12,add(ONE,mul(n11,sub(e.esf,e.elr)))),d),
  div(sub(mul(n22,a),mul(e.elr,nn)),d),
 ] as [C,C,C,C];
 if(!s.every(finite))throw ill(f,'修正結果非有限值');return s;
}

export interface SoltInputs {short:Named;open:Named;load:Named;thru:Named;dut:Named;isolation?:Named}
export function calibrateSolt(inp:SoltInputs,o:CalOptions=DEFAULT_OPTIONS):{network:Network;terms:TwelveTerms[]}{
 checkOptions(o);
 const labels:[keyof SoltInputs,string][]=[['short','Short'],['open','Open'],['load','Load'],['thru','Thru'],['dut','待測物']];
 if(inp.isolation)labels.push(['isolation','Isolation']);
 for(const [k,l] of labels)needPorts(inp[k]!,2,l);
 const f=checkGrid(labels.map(([k])=>inp[k]!));
 const terms:TwelveTerms[]=[];
 const network=makeNetwork(2,f,o.z0,k=>{
  const e=solveTwelveTerm(standardsAt(o,f[k]),{short:S4(inp.short.net,k),open:S4(inp.open.net,k),load:S4(inp.load.net,k)},S4(inp.thru.net,k),thruS(o.defs,f[k]),f[k],inp.isolation?S4(inp.isolation.net,k):undefined);terms.push(e);
  const [s11,s21,s12,s22]=correctTwelveTerm(e,S4(inp.dut.net,k),f[k]);
  return [s11,s12,s21,s22]; // row-major storage: S11,S12,S21,S22
 });
 return {network,terms};
}

// ---------- De-embedding with T-parameters ----------
/** [b1;a1] = T·[a2;b2]: T = 1/S21·[[−Δ, S11],[−S22, 1]]. Matrices are [T11,T12,T21,T22]. */
export function s2t(s:readonly C[],f:number):[C,C,C,C]{
 const [s11,s21,s12,s22]=s;if(!(abs(s21)>1e-15))throw ill(f,'夾具 S21 為零，無法轉成 T 參數');
 const d=sub(mul(s11,s22),mul(s21,s12));
 return [div(sub(ZERO,d),s21),div(s11,s21),div(sub(ZERO,s22),s21),div(ONE,s21)];
}
export function t2s(t:readonly C[],f:number):[C,C,C,C]{
 const [t11,t12,t21,t22]=t;if(!(abs(t22)>1e-15))throw ill(f,'T22 為零，無法轉回 S 參數');
 return [div(t12,t22),div(ONE,t22),sub(t11,div(mul(t12,t21),t22)),div(sub(ZERO,t21),t22)];
}
export const tmul=(a:readonly C[],b:readonly C[]):[C,C,C,C]=>[add(mul(a[0],b[0]),mul(a[1],b[2])),add(mul(a[0],b[1]),mul(a[1],b[3])),add(mul(a[2],b[0]),mul(a[3],b[2])),add(mul(a[2],b[1]),mul(a[3],b[3]))];
export function tinv(t:readonly C[],f:number):[C,C,C,C]{
 const d=sub(mul(t[0],t[3]),mul(t[1],t[2]));if(!(abs(d)>1e-15))throw ill(f,'T 矩陣奇異，無法反算夾具');
 return [div(t[3],d),div(sub(ZERO,t[1]),d),div(sub(ZERO,t[2]),d),div(t[0],d)];
}
export interface DeembedInputs {fixtureA:Named;fixtureB?:Named;dut:Named}
/**
 * Two-port: T_DUT = T_A⁻¹ · T_M · T_B⁻¹ (fixture files ordered left-to-right: A port 1 = VNA side, B port 1 = DUT side).
 * One-port: Γ = (Γm − a11)/(a22(Γm − a11) + a21a12), i.e. the fixture acts as a 3-term error box.
 */
export function deembed(inp:DeembedInputs,o:CalOptions=DEFAULT_OPTIONS):{network:Network}{
 checkOptions(o);
 needPorts(inp.fixtureA,2,'夾具 A');
 const ports=inp.dut.net.ports;
 if(ports!==1&&ports!==2)throw new CalibrationError(`待測物須為 .s1p 或 .s2p，「${inp.dut.name}」為 ${ports} 埠`);
 if(ports===2&&!inp.fixtureB)throw new CalibrationError('雙埠去嵌入需要夾具 B');
 const list:Named[]=[inp.fixtureA,inp.dut];if(ports===2){needPorts(inp.fixtureB!,2,'夾具 B');list.splice(1,0,inp.fixtureB!)}
 const f=checkGrid(list);
 const network=makeNetwork(ports,f,o.z0,k=>{
  const a=S4(inp.fixtureA.net,k);
  if(ports===1)return [correctOnePort({ed:a[0],es:a[3],er:mul(a[1],a[2])},sAt(inp.dut.net,k,0,0),f[k])];
  const t=tmul(tmul(tinv(s2t(a,f[k]),f[k]),s2t(S4(inp.dut.net,k),f[k])),tinv(s2t(S4(inp.fixtureB!.net,k),f[k]),f[k]));
  const [s11,s21,s12,s22]=t2s(t,f[k]);return [s11,s12,s21,s22];
 });
 return {network};
}

// ---------- Output ----------
/** Touchstone 1.x, RI format, Hz. Two-port data in the standard N11 N21 N12 N22 order. */
export function toTouchstone(n:Network,comment:readonly string[]=[]):string{
 const lines=comment.map(l=>'! '+l.replace(/[\r\n]+/g,' '));
 lines.push(`# Hz S RI R ${+n.z0[0].re.toPrecision(12)}`);
 const order=n.ports===2?[[0,0],[1,0],[0,1],[1,1]]:Array.from({length:n.ports*n.ports},(_,p)=>[Math.floor(p/n.ports),p%n.ports]);
 const g=(x:number)=>x.toPrecision(12);
 for(let k=0;k<n.freqHz.length;k++){
  const v=[g(n.freqHz[k])];for(const [i,j] of order){const p=index(n,k,i,j);v.push(g(n.data[p]),g(n.data[p+1]))}
  lines.push(v.join(' '));
 }
 return lines.join('\n')+'\n';
}
