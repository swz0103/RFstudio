/** A small reader for the XML inside office files. It works the same in the page, in a worker and in tests. */
export interface XmlNode{readonly name:string;readonly at:Readonly<Record<string,string>>;readonly nodes:readonly (XmlNode|string)[]}
const NAMED:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
const plain=(t:string)=>t.includes('&')?t.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi,(all,k:string)=>{if(k[0]!=='#')return NAMED[k]??all;const n=k[1]==='x'||k[1]==='X'?parseInt(k.slice(2),16):parseInt(k.slice(1),10);return n>0&&n<0x110000?String.fromCodePoint(n):''}):t;
const local=(n:string)=>n.slice(n.indexOf(':')+1);
export function parseXml(text:string):XmlNode{
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('XML 含有不支援的宣告');
 const root:{name:string;at:Record<string,string>;nodes:(XmlNode|string)[]}={name:'',at:{},nodes:[]},stack=[root];
 const token=/<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy;let last=0;
 for(let m=token.exec(text);m;m=token.exec(text)){last=token.lastIndex;const top=stack[stack.length-1];
  if(m[1]!==undefined)top.nodes.push(m[1]);else if(m[6]!==undefined)top.nodes.push(plain(m[6]));
  else if(m[2]!==undefined){if(stack.length<2||top.name!==local(m[2]))throw Error('XML 標籤沒有成對');stack.pop()}
  else if(m[3]!==undefined){const at:Record<string,string>={};for(const q of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))at[local(q[1])]=plain(q[2]??q[3]);const node={name:local(m[3]),at,nodes:[]};top.nodes.push(node);if(!m[5]){if(stack.length>200)throw Error('XML 層數過多');stack.push(node)}}
 }
 if(last!==text.length||stack.length!==1)throw Error('XML 不完整');const first=root.nodes.find((n):n is XmlNode=>typeof n!=='string');if(!first)throw Error('XML 是空的');return first;
}
export const children=(n:XmlNode|undefined,name:string):XmlNode[]=>n?n.nodes.filter((c):c is XmlNode=>typeof c!=='string'&&c.name===name):[];
export const child=(n:XmlNode|undefined,name:string):XmlNode|undefined=>children(n,name)[0];
export const textOf=(n:XmlNode|undefined):string=>n?n.nodes.map(c=>typeof c==='string'?c:textOf(c)).join(''):'';
