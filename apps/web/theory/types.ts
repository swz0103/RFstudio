import type {PaperId} from './papers';
/* The chapters of 「原理」 are data: the page draws them, the build sets their formulas, and the tests read them.
 * In a text, $…$ is a formula in TeX, **…** is bold, [[name]] is a paper and [[#chapter]] is another chapter. */
export type ChapterId='model'|'sol'|'solt'|'lrm'|'lrrm'|'trl'|'mtrl'|'deembed'|'adapter'|'pads'|'part'|'compare'|'papers';
export type Block=
 |{readonly p:string}
 |{/** Number beside it. */readonly n:number;readonly tex:string}
 |{/** A derivation: why the line above is true. */readonly why:string;readonly body:readonly Block[]}
 |{readonly figure:string}
 |{readonly head:readonly string[];readonly rows:readonly (readonly string[])[];/** The last row adds the others up. */readonly sum?:boolean;readonly note?:string}
 |{/** Where to read on. */readonly next:ChapterId};
/** Beside a section. `@` in a title stands for the frequency. Rows are a label and the name of a value, or with `plain` a text. */
export interface Side{readonly title:string;readonly rows:readonly (readonly [string,string])[];readonly plain?:boolean;readonly foot?:string}
export interface Section{readonly title:string;/** Number of the step, when the calculation goes in steps. */readonly step?:number;readonly body:readonly Block[];/** `files` are the files in use. */readonly side?:readonly (Side|'files')[]}
export interface Chapter{readonly id:ChapterId;readonly name:string;readonly icon:string;/** What to look for. */readonly words:string;readonly lead:string;readonly sections:readonly Section[];/** In the order in which the text names them. */readonly papers:readonly PaperId[]}
export const p=(text:string):Block=>({p:text}),eq=(n:number,tex:string):Block=>({n,tex}),why=(head:string,...body:readonly Block[]):Block=>({why:head,body}),figure=(name:string):Block=>({figure:name}),next=(id:ChapterId):Block=>({next:id});
export const table=(head:readonly string[],rows:readonly (readonly string[])[],more:{sum?:boolean;note?:string}={}):Block=>({head,rows,...more});
export const side=(title:string,rows:readonly (readonly [string,string])[],foot?:string):Side=>({title,rows,...(foot?{foot}:{})});
export const facts=(title:string,rows:readonly (readonly [string,string])[],foot?:string):Side=>({title,rows,plain:true,...(foot?{foot}:{})});
export type Piece={readonly text:string}|{readonly tex:string}|{readonly strong:readonly Piece[]}|{readonly paper:PaperId}|{readonly chapter:ChapterId};
/** A text in its parts. */
export function pieces(text:string):Piece[]{
 const out:Piece[]=[];let at=0;
 for(const m of text.matchAll(/\*\*(.+?)\*\*|\$([^$]+)\$|\[\[(#?)(\w+)\]\]/g)){if(m.index>at)out.push({text:text.slice(at,m.index)});at=m.index+m[0].length;out.push(m[1]!==undefined?{strong:pieces(m[1])}:m[2]!==undefined?{tex:m[2]}:m[3]?{chapter:m[4] as ChapterId}:{paper:m[4] as PaperId})}
 if(at<text.length)out.push({text:text.slice(at)});return out;
}
