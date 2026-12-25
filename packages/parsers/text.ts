/** Text of a measurement file. Instruments and spreadsheets do not always write UTF-8. */
export function decodeText(bytes:ArrayBuffer):{text:string;encoding:'utf-8'|'utf-16'|'big5'|'latin-1'}{
 const a=new Uint8Array(bytes);
 if(a[0]===0xff&&a[1]===0xfe||a.length>3&&a[0]&&!a[1]&&a[2]&&!a[3])return {text:new TextDecoder('utf-16le').decode(bytes),encoding:'utf-16'};
 if(a[0]===0xfe&&a[1]===0xff)return {text:new TextDecoder('utf-16be').decode(bytes),encoding:'utf-16'};
 for(const encoding of ['utf-8','big5'] as const)try{return {text:new TextDecoder(encoding,{fatal:true}).decode(bytes),encoding}}catch{/* The next one. */}
 return {text:new TextDecoder('windows-1252').decode(bytes),encoding:'latin-1'};
}
