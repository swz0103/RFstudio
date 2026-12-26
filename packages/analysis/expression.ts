/** Arithmetic typed by the user, for worksheet columns and fit models. The text is parsed into a
 * tree; nothing is ever passed to the script engine. */
export type Node=
 |{readonly t:'n';readonly v:number}
 |{readonly t:'v';readonly name:string}
 |{readonly t:'u';readonly a:Node}
 |{readonly t:'b';readonly op:'+'|'-'|'*'|'/'|'^';readonly a:Node;readonly b:Node}
 |{readonly t:'f';readonly name:string;readonly args:readonly Node[]}
 /** Only in the formula of a cell: a range, and a function that takes any number of values and ranges. */
 |{readonly t:'r';readonly a:{readonly column:string;readonly row:number};readonly b:{readonly column:string;readonly row:number}}
 |{readonly t:'g';readonly name:string;readonly args:readonly Node[]};
const GATHERING:Record<string,string>={sum:'sum',average:'average',mean:'average',count:'count',min:'min',max:'max',stdev:'stdev',median:'median'};
const FUNCTIONS:Record<string,readonly [number,(...v:number[])=>number]>={
 sin:[1,Math.sin],cos:[1,Math.cos],tan:[1,Math.tan],asin:[1,Math.asin],acos:[1,Math.acos],atan:[1,Math.atan],atan2:[2,Math.atan2],
 sinh:[1,Math.sinh],cosh:[1,Math.cosh],tanh:[1,Math.tanh],exp:[1,Math.exp],ln:[1,Math.log],log:[1,Math.log10],log10:[1,Math.log10],log2:[1,Math.log2],
 sqrt:[1,Math.sqrt],abs:[1,Math.abs],sign:[1,Math.sign],round:[1,Math.round],floor:[1,Math.floor],ceil:[1,Math.ceil],pow:[2,Math.pow],min:[2,Math.min],max:[2,Math.max]};
const isFunction=(name:string)=>Object.prototype.hasOwnProperty.call(FUNCTIONS,name);
export const applyFunction=(name:string,args:readonly number[])=>FUNCTIONS[name][1](...args);
export const MAX_FORMULA=400;
/** `^` binds tighter than a leading minus and groups to the right, as in written mathematics. */
export function parseExpression(source:string,cells=false):Node{
 const text=source.trim().replace(/−/g,'-').replace(/×/g,'*').replace(/÷/g,'/');
 if(!text)throw Error('請輸入公式');if(text.length>MAX_FORMULA)throw Error('公式太長');
 let i=0,depth=0;
 const skip=()=>{while(i<text.length&&/\s/.test(text[i]))i++},peek=()=>{skip();return text[i]};
 const fail=():never=>{skip();throw Error(i>=text.length?'公式還沒寫完':`公式第 ${i+1} 個字看不懂：${text[i]}`)};
 const atom=():Node=>{
  const c=peek();if(c===undefined)return fail();
  if(c==='('){i++;const v=sum();if(peek()!==')')return fail();i++;return v}
  const rest=text.slice(i),num=/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
  if(num){i+=num[0].length;return {t:'n',v:Number(num[0])}}
  const quoted=/^\[([^\]]+)\]/.exec(rest);if(quoted){i+=quoted[0].length;return {t:'v',name:quoted[1].trim()}}
  const place=()=>{skip();const m=cells?/^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})(?![A-Za-z0-9_\u0370-\u03ff]|\s*\()/.exec(text.slice(i)):null;if(m)i+=m[0].length;return m&&{column:m[1].toUpperCase(),row:Number(m[2])-1}};
  const first=place();if(first){if(peek()!==':')return {t:'v',name:first.column+(first.row+1)};i++;const last=place();return last?{t:'r',a:first,b:last}:fail()}
  const word=/^[A-Za-z_\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*/.exec(rest);if(!word)return fail();
  i+=word[0].length;const plain=word[0].toLowerCase(),name=cells&&!isFunction(word[0])&&isFunction(plain)?plain:word[0];
  if(peek()==='('){
   const many=cells&&Object.prototype.hasOwnProperty.call(GATHERING,plain)?GATHERING[plain]:undefined;
   if(many){i++;const args=[sum()];while(peek()===','){i++;args.push(sum())}if(peek()!==')')return fail();i++;return {t:'g',name:many,args}}
   if(!isFunction(name))throw Error('沒有這個函數：'+name);
   i++;const args=[sum()];while(peek()===','){i++;args.push(sum())}
   if(peek()!==')')return fail();i++;
   if(args.length!==FUNCTIONS[name][0])throw Error(`${name} 需要 ${FUNCTIONS[name][0]} 個值`);
   return {t:'f',name,args};
  }
  if(isFunction(name))throw Error(`${name} 後面要接括號`);
  return name==='pi'||name==='π'?{t:'n',v:Math.PI}:{t:'v',name};
 };
 const power=():Node=>{const a=atom();if(peek()==='^'){i++;return {t:'b',op:'^',a,b:unary()}}return a};
 const unary=():Node=>{if(++depth>200)throw Error('公式太複雜');try{const c=peek();if(c==='-'){i++;return {t:'u',a:unary()}}if(c==='+'){i++;return unary()}return power()}finally{depth--}};
 const product=():Node=>{let a=unary();for(let c=peek();c==='*'||c==='/';c=peek()){i++;a={t:'b',op:c,a,b:unary()}}return a};
 const sum=():Node=>{if(++depth>200)throw Error('公式太複雜');let a=product();for(let c=peek();c==='+'||c==='-';c=peek()){i++;a={t:'b',op:c,a,b:product()}}depth--;return a};
 const out=sum();if(peek()!==undefined)fail();return out;
}
/** Names used in the formula, in the order they first appear. */
export function expressionNames(n:Node,out:string[]=[]):string[]{
 if(n.t==='v'){if(!out.includes(n.name))out.push(n.name)}else if(n.t==='u')expressionNames(n.a,out);
 else if(n.t==='b'){expressionNames(n.a,out);expressionNames(n.b,out)}else if(n.t==='f'||n.t==='g')for(const a of n.args)expressionNames(a,out);
 return out;
}
/** `slot` says where a name's value is found in the array the result is called with. */
export function compileExpression(n:Node,slot:(name:string)=>number):(v:ArrayLike<number>)=>number{
 if(n.t==='r'||n.t==='g')throw Error('整欄的公式不能用範圍');
 if(n.t==='n'){const v=n.v;return ()=>v}
 if(n.t==='v'){const k=slot(n.name);return v=>v[k]}
 if(n.t==='u'){const a=compileExpression(n.a,slot);return v=>-a(v)}
 if(n.t==='f'){const f=FUNCTIONS[n.name][1],a=n.args.map(q=>compileExpression(q,slot));return a.length===1?v=>f(a[0](v)):v=>f(a[0](v),a[1](v))}
 const a=compileExpression(n.a,slot),b=compileExpression(n.b,slot);
 switch(n.op){case '+':return v=>a(v)+b(v);case '-':return v=>a(v)-b(v);case '*':return v=>a(v)*b(v);case '/':return v=>a(v)/b(v);case '^':return v=>a(v)**b(v)}
}
