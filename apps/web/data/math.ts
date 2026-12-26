import type {Node as Expression} from '../../../packages/analysis/expression';
import {el} from '../dom';
type Part=HTMLElement|string;
const RANK={'+':1,'-':1,'*':2,'/':2,'^':4} as const,rank=(n:Expression)=>n.t==='b'?RANK[n.op]:n.t==='u'?1:9;
const GREEK:Record<string,string>={alpha:'α',beta:'β',gamma:'γ',tau:'τ',lambda:'λ',sigma:'σ',mu:'μ',omega:'ω'};
/** A typed formula set as written mathematics: fractions, powers and roots. */
export function mathParts(n:Expression):Part[]{
 const wrap=(q:Expression,min:number):Part[]=>rank(q)<min?['(',...mathParts(q),')']:mathParts(q),box=(cls:string,...p:Part[])=>el('span',cls,...p);
 switch(n.t){
  case 'n':return [n.v===Math.PI?'π':String(n.v).replace('-','−')];
  case 'v':{const m=/^([A-Za-z\u0370-\u03ff]+?)_?(\d+)$/.exec(n.name)??(/^(x)(c)$/.exec(n.name)),name=m?m[1]:n.name,v=box('b-math-v',el('i','',GREEK[name]??name));if(m)v.append(el('sub','',m[2]));return [v]}
  case 'u':return ['−',...wrap(n.a,2)];
  case 'f':return n.name==='sqrt'?['√',box('b-root',...mathParts(n.args[0]))]:n.name==='exp'?[box('b-math-v',el('i','','e'),el('sup','',...mathParts(n.args[0])))]:n.name==='abs'?['|',...mathParts(n.args[0]),'|']:[n.name+'(',...n.args.flatMap((a,i)=>i?[', ',...mathParts(a)]:mathParts(a)),')'];
  case 'b':if(n.op==='/')return [box('b-frac',box('',...mathParts(n.a)),box('',...mathParts(n.b)))];
   if(n.op==='^')return [...wrap(n.a,5),el('sup','',...mathParts(n.b))];
   if(n.op==='*')return [...wrap(n.a,2),n.b.t==='n'?' · ':'\u2009',...wrap(n.b,2)];
   return [...mathParts(n.a),n.op==='+'?' + ':' − ',...wrap(n.b,n.op==='-'?2:1)];
  default:return [];
 }
}
