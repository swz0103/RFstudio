/** Numbers as people type them or copy them from a sheet. The rule throughout: what has two readings is refused, never guessed.
 * (H. Thimbleby, P. Cairns, J. R. Soc. Interface 7, 2010, 10.1098/rsif.2010.0112: a field must refuse a text that is no number,
 * and must not go on with a part of it. NIST SP 811, 10.5.2 and 10.5.3: the comma is a decimal sign in much of the world.) */
const DASHES=/[\u2010-\u2015\u2212\ufe58\ufe63]/g;
/** Full-width characters and every kind of dash become plain ones; nothing else does, so 10² does not turn into 102. */
export const plainSigns=(text:string):string=>text.replace(/[\uff01-\uff5e]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).replace(/\u3000/g,' ').replace(DASHES,'-');
const NUMBER=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/,COMMA=/^[+-]?(\d*),(\d+)(?:[eE][+-]?\d+)?$/;
/** A comma in front of exactly three digits also groups thousands, unless a zero or nothing stands before it. */
const grouped=(whole:string,part:string)=>part.length===3&&/^[1-9]\d{0,2}$/.test(whole);
/** The number that a text is, or NaN. One comma is a decimal sign when it can be nothing else. */
export function typedNumber(text:string):number{
 const t=plainSigns(text).trim(),c=COMMA.exec(t);if(c&&grouped(c[1],c[2]))return NaN;
 const s=c?t.replace(',','.'):t,v=NUMBER.test(s)?Number(s):NaN;return Number.isFinite(v)?v:NaN;
}
/** The same number with a point, or the text as it is when it is no number. */
export const clearNumber=(text:string):string=>Number.isNaN(typedNumber(text))?text:plainSigns(text).trim().replace(',','.');
/** Why a text with a comma is not read, or undefined. */
export function commaDoubt(text:string):string|undefined{
 const t=plainSigns(text).trim(),c=COMMA.exec(t);return c&&grouped(c[1],c[2])?`「${t}」可以讀成 ${t.replace(',','.')}，也可以讀成 ${t.replace(',','')}。小數點請用「.」`:undefined;
}
